// Satranc Akademi — authoritative online multiplayer (Cloudflare Workers + Durable Objects).
// Free plan friendly: Workers never sleep; a Durable Object per room (SQLite storage) owns the
// board, clocks and result. Clients only propose moves; every move is validated server-side.
// MIT — Satranc Akademi (https://github.com/satrancakademi2027/satranc-akademi)

import * as engine from './engine.js';
import * as M from './match.js';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS },
  });
}

function roomCode() {
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no ambiguous chars (0/O, 1/I/L)
  let code = '';
  for (let i = 0; i < 6; i++) code += alphabet[Math.floor(Math.random() * alphabet.length)];
  return code;
}

function token() {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  return [...b].map(x => x.toString(16).padStart(2, '0')).join('');
}

// ---------- Durable Object: one room ----------

export class Room {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.state = null;      // match state or null when empty
    this.meta = null;       // {code, createdAt, players:{w:{name,token}, b:{name,token}|null}}
    this.sockets = new Map(); // ws -> token
    ctx.blockConcurrencyWhile(async () => {
      try {
        // SQLite storage: this DO is created with new_sqlite_classes, so ctx.storage.sql exists.
        // Guard anyway: if anything goes wrong, keep the room usable in-memory.
        if (ctx.storage.sql) {
          ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT)');
          const m = ctx.storage.sql.exec("SELECT v FROM kv WHERE k='meta'").one();
          const s = ctx.storage.sql.exec("SELECT v FROM kv WHERE k='state'").one();
          if (m) this.meta = JSON.parse(m.v);
          if (s) this.state = JSON.parse(s.v);
        }
      } catch (e) { /* fresh room */ }
      // Fallback code from the DO's own name (idFromName(code)).
      if (!this.meta) {
        try { const nm = ctx.id && ctx.id.name; if (nm && /^[A-Z0-9]{6}$/.test(nm)) this.meta = { code: nm, createdAt: Date.now(), players: { w: null, b: null } }; } catch (e) {}
      }
    });
  }

  save() {
    try {
      const sql = this.ctx.storage.sql; if (!sql) return;
      sql.exec('INSERT OR REPLACE INTO kv VALUES (?, ?)', ['meta', JSON.stringify(this.meta)]);
      sql.exec('INSERT OR REPLACE INTO kv VALUES (?, ?)', ['state', JSON.stringify(this.state)]);
    } catch (e) { /* in-memory state still works for this session */ }
  }

  colorOf(tok) {
    if (!this.meta || !tok) return null;
    if (this.meta.players.w && this.meta.players.w.token === tok) return 'w';
    if (this.meta.players.b && this.meta.players.b.token === tok) return 'b';
    return null;
  }

  snapshotFor(tok) {
    if (!this.state) return null;
    const view = M.publicState(engine, this.state, tok, Date.now());
    view.roomCode = this.meta ? this.meta.code : null;
    view.playerNames = {
      w: (this.meta && this.meta.players.w) ? this.meta.players.w.name : 'Beyaz',
      b: (this.meta && this.meta.players.b) ? this.meta.players.b.name : 'Siyah',
    };
    view.waiting = !!(this.meta && this.meta.players.w && !this.meta.players.b);
    view.opponentConnected = this.opponentOnline(tok);
    return view;
  }

  opponentOnline(tok) {
    const my = this.colorOf(tok);
    if (!my) return false;
    const oppTok = this.meta.players[my === 'w' ? 'b' : 'w']?.token;
    for (const t of this.sockets.values()) if (t === oppTok) return true;
    return false;
  }

  broadcast() {
    for (const [ws, tok] of this.sockets) {
      try { ws.send(JSON.stringify({ type: 'state', state: this.snapshotFor(tok) })); } catch (e) {}
    }
  }

  armAlarm() {
    // Wake up when the running clock could flag, or to check disconnect forfeits.
    const now = Date.now();
    let at = now + 30000;
    if (this.state && this.state.status === 'active') {
      const remaining = this.state.clocks[this.state.turn];
      at = Math.min(at, now + Math.max(1000, remaining));
      for (const c of ['w', 'b']) {
        const deadline = (this.state.connected[c] || now) + M.DISCONNECT_FORFEIT_MS;
        if (deadline > now) at = Math.min(at, deadline);
      }
    }
    this.ctx.storage.setAlarm(at).catch(() => {});
  }

  async alarm() {
    if (!this.state) return;
    const before = this.state.status;
    M.tickClocks(engine, this.state, Date.now());
    M.checkDisconnectForfeit(this.state, Date.now());
    if (this.state.status !== before) { this.save(); this.broadcast(); }
    if (this.state.status === 'active') this.armAlarm();
  }

  async handleHttp(request, url) {
    const now = Date.now();
    const path = url.pathname;

    if (request.method === 'POST' && (path === '/api/rooms' || /^\/api\/rooms\/[A-Z0-9]{6}$/.test(path))) {
      let body = {};
      try { body = await request.json(); } catch (e) {}
      const name = String(body.name || 'Oyuncu').slice(0, 24);
      const pathCode = (path.match(/\/api\/rooms\/([A-Z0-9]{6})/) || [])[1];
      const code = pathCode || roomCode();
      const tok = token();
      this.meta = { code, createdAt: now, players: { w: { name, token: tok }, b: null } };
      this.state = M.createMatch(engine, tok, null, now);
      this.save();
      this.armAlarm();
      return json({ code, token: tok, color: 'w' });
    }

    const joinMatch = path.match(/^\/api\/rooms\/([A-Z0-9]{6})\/join$/);
    if (request.method === 'POST' && joinMatch) {
      if (!this.meta) return json({ error: 'Oda bulunamadı.' }, 404);
      let body = {};
      try { body = await request.json(); } catch (e) {}
      if (this.meta.players.b) {
        // Re-join with the same token is allowed (reconnect); a stranger is rejected.
        if (body.token && this.colorOf(body.token)) {
          return json({ token: body.token, color: this.colorOf(body.token) });
        }
        return json({ error: 'Bu oda dolu.' }, 409);
      }
      const name = String(body.name || 'Rakip').slice(0, 24);
      const tok = token();
      this.meta.players.b = { name, token: tok };
      this.state.players.b = tok;
      this.state.connected.b = now;
      this.state.lastTickAt = now;
      this.save();
      this.broadcast();
      this.armAlarm();
      return json({ token: tok, color: 'b' });
    }

    const stateMatch = path.match(/^\/api\/rooms\/([A-Z0-9]{6})\/state$/);
    if (request.method === 'GET' && stateMatch) {
      const tok = url.searchParams.get('token') || '';
      if (!this.state || !this.colorOf(tok)) return json({ error: 'Geçersiz oturum.' }, 401);
      M.tickClocks(engine, this.state, now);
      M.checkDisconnectForfeit(this.state, now);
      this.save();
      return json(this.snapshotFor(tok));
    }

    if (request.method === 'POST' && path.startsWith('/api/rooms/')) {
      let body = {};
      try { body = await request.json(); } catch (e) {}
      const tok = body.token || '';
      if (!this.state || !this.colorOf(tok)) return json({ error: 'Geçersiz oturum.' }, 401);
      const color = this.colorOf(tok);
      this.state.connected[color] = now;
      let res;
      if (path.endsWith('/move')) res = M.applyMove(engine, this.state, tok, body.from, body.to, body.promo, now);
      else if (path.endsWith('/resign')) res = M.resign(engine, this.state, tok, now);
      else if (path.endsWith('/draw-offer')) res = M.offerDraw(engine, this.state, tok, now);
      else if (path.endsWith('/draw-accept')) res = M.respondDraw(engine, this.state, tok, true, now);
      else if (path.endsWith('/draw-decline')) res = M.respondDraw(engine, this.state, tok, false, now);
      else if (path.endsWith('/draw-claim')) res = M.claimDraw(engine, this.state, tok, now);
      else if (path.endsWith('/rematch')) {
        const prevReq = this.state.rematchRequestedBy;
        res = M.requestRematch(engine, this.state, tok);
        if (res.ok && prevReq && prevReq !== color) {
          // Both agreed: swap colors and start a fresh game.
          const old = this.state;
          const oldW = { ...this.meta.players.w }, oldB = { ...this.meta.players.b };
          const fresh = M.createMatch(engine, old.players.b, old.players.w, now);
          fresh.id = old.id;
          fresh.moveLog = [];
          this.meta.players.w = { name: oldB.name, token: old.players.b };
          this.meta.players.b = { name: oldW.name, token: old.players.w };
          this.state = fresh;
        }
      } else return json({ error: 'Bilinmeyen işlem.' }, 404);
      if (!res.ok) return json({ error: res.error || 'İşlem başarısız.' }, 400);
      this.save();
      this.broadcast();
      this.armAlarm();
      return json(this.snapshotFor(tok));
    }

    return json({ error: 'Bulunamadı.' }, 404);
  }

  async handleWebSocket(request, url) {
    const tok = url.searchParams.get('token') || '';
    if (!this.state || !this.colorOf(tok)) return new Response('unauthorized', { status: 401 });
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ token: tok });
    this.sockets.set(server, tok);
    const color = this.colorOf(tok);
    this.state.connected[color] = Date.now();
    this.save();
    server.send(JSON.stringify({ type: 'state', state: this.snapshotFor(tok) }));
    this.broadcast();
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, message) {
    // Hafif hız limiti: aynı soketten 120ms'den sık gelen mesajlar yok sayılır (ping hariç).
    const _now = Date.now();
    if (!this._msgTimes) this._msgTimes = new Map();
    const _last = this._msgTimes.get(ws) || 0;
    if (_now - _last < 120 && !(typeof message === 'string' && message.includes('"ping"'))) return;
    this._msgTimes.set(ws, _now);
    const att = ws.deserializeAttachment() || {};
    const tok = att.token;
    if (!tok || !this.state) return;
    let msg = {};
    try { msg = JSON.parse(message); } catch (e) { return; }
    const now = Date.now();
    const color = this.colorOf(tok);
    if (color) this.state.connected[color] = now;
    if (msg.type === 'ping') { ws.send(JSON.stringify({ type: 'pong' })); return; }
    let res = null;
    if (msg.type === 'move') res = M.applyMove(engine, this.state, tok, msg.from, msg.to, msg.promo, now);
    else if (msg.type === 'resign') res = M.resign(engine, this.state, tok, now);
    else if (msg.type === 'draw-offer') res = M.offerDraw(engine, this.state, tok, now);
    else if (msg.type === 'draw-accept') res = M.respondDraw(engine, this.state, tok, true, now);
    else if (msg.type === 'draw-decline') res = M.respondDraw(engine, this.state, tok, false, now);
    else if (msg.type === 'draw-claim') res = M.claimDraw(engine, this.state, tok, now);
    else if (msg.type === 'rematch') {
      const prevReq = this.state.rematchRequestedBy;
      res = M.requestRematch(engine, this.state, tok);
      if (res.ok && prevReq && prevReq !== color) {
        const old = this.state;
        const oldW = { ...this.meta.players.w }, oldB = { ...this.meta.players.b };
        const fresh = M.createMatch(engine, old.players.b, old.players.w, now);
        fresh.id = old.id;
        this.meta.players.w = { name: oldB.name, token: old.players.b };
        this.meta.players.b = { name: oldW.name, token: old.players.w };
        this.state = fresh;
      }
    }
    if (res && !res.ok) ws.send(JSON.stringify({ type: 'error', error: res.error }));
    this.save();
    this.broadcast();
    this.armAlarm();
  }

  async webSocketClose(ws, code, reason) {
    this.sockets.delete(ws);
    try { ws.close(code, 'Durable Object is closing WebSocket'); } catch (e) {}
  }

  async fetch(request) {
    try {
      const url = new URL(request.url);
      if (url.pathname.startsWith('/ws/')) return this.handleWebSocket(request, url);
      return this.handleHttp(request, url);
    } catch (e) {
      return json({ error: 'Sunucu hatası: ' + (e && e.message ? e.message : String(e)) }, 500);
    }
  }
}

// ---------- Worker entry ----------

export default {
  async fetch(request, env) {
    try {
      return await handleRequest(request, env);
    } catch (e) {
      console.error('Worker error:', e && e.stack || e);
      return json({ error: 'Sunucu hatası: ' + (e && e.message ? e.message : String(e)) }, 500);
    }
  },
};
async function handleRequest(request, env) {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') return new Response(null, { headers: CORS });

    if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/ws/')) {
      const m = url.pathname.match(/^\/(?:api\/rooms|ws)\/([A-Z0-9]{6})/);
      let code = m ? m[1] : null;
      if (!code && url.pathname === '/api/rooms' && request.method === 'POST') code = roomCode();
      if (!code) return json({ error: 'Oda kodu gerekli.' }, 400);
      const id = env.ROOMS.idFromName(code);
      const stub = env.ROOMS.get(id);
      // Forward to the room DO. For room creation we pass the generated code in the
      // path so the DO (created for that code) can store it; the DO also re-derives
      // nothing else from the URL. Rebuild the request to avoid reusing a consumed body.
      const doPath = url.pathname === '/api/rooms' ? '/api/rooms/' + code : url.pathname;
      const doUrl = new URL(doPath + url.search, url.origin);
      const init = { method: request.method, headers: request.headers };
      if (request.method === 'POST') init.body = await request.text();
      return stub.fetch(new Request(doUrl.toString(), init));
    }

    // Static site (web/ assets)
    if (env.ASSETS) return env.ASSETS.fetch(request);
    return new Response('Satranc Akademi sunucusu çalışıyor.', { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
