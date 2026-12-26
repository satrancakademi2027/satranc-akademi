// Authoritative online match logic (pure, testable). MIT — Satranc Akademi.
// The server owns the board, the clocks and the result. Clients only propose moves.

export const CLOCK_MS = 10 * 60 * 1000;      // 10 minutes
export const INCREMENT_MS = 2000;            // +2s per move
export const DISCONNECT_FORFEIT_MS = 120000; // 2 minutes disconnected = forfeit

let _id = 0;
export function newId(prefix) {
  _id = (_id + 1) % 100000;
  return prefix + '-' + Date.now().toString(36) + '-' + _id.toString(36) + Math.random().toString(36).slice(2, 8);
}

export function createMatch(engine, whiteToken, blackToken, now = Date.now()) {
  return {
    id: newId('m'),
    board: engine.initialBoard(),
    castling: { wK: true, wQ: true, bK: true, bQ: true },
    enPassant: null,
    turn: 'w',
    halfMoves: 0,
    positionKeys: [],
    moveLog: [],
    captured: { w: [], b: [] },
    lastMove: null,
    clocks: { w: CLOCK_MS, b: CLOCK_MS },
    lastTickAt: now,
    players: { w: whiteToken, b: blackToken },
    connected: { w: now, b: now },
    drawOfferBy: null,
    rematchRequestedBy: null,
    lastMoveAt: null,
    flags: { w: { fast: 0, engineLike: 0 }, b: { fast: 0, engineLike: 0 } },
    status: 'active', // active | finished
    result: null,     // {winner:'w'|'b'|'draw', reason:string}
    createdAt: now,
    movesPlayed: 0,
  };
}

function positionKeyOf(engine, s) {
  const pos = s.board.map(p => p ? (p.c === 'w' ? p.t.toUpperCase() : p.t) : '.').join('');
  const rights = ['wK', 'wQ', 'bK', 'bQ'].map(k => s.castling[k] ? '1' : '0').join('');
  const ep = (s.enPassant !== null && engine.allLegalMoves(s.board, s.turn, s.castling, s.enPassant).some(m => m.ep)) ? s.enPassant : '-';
  return pos + s.turn + rights + ep;
}

function insufficientMaterial(engine, s) {
  const others = [];
  s.board.forEach((p, i) => { if (p && p.t !== 'k') others.push({ p, i }); });
  if (others.length === 0) return true;
  if (others.length === 1 && ['b', 'n'].includes(others[0].p.t)) return true;
  return others.length > 0 && others.every(x => x.p.t === 'b') &&
    others.every(x => (engine.row(x.i) + engine.col(x.i)) % 2 === (engine.row(others[0].i) + engine.col(others[0].i)) % 2);
}

function finish(s, winner, reason) {
  s.status = 'finished';
  s.result = { winner, reason };
  s.drawOfferBy = null;
}

export function tickClocks(engine, s, now) {
  if (s.status !== 'active') return s;
  const elapsed = Math.max(0, now - s.lastTickAt);
  s.lastTickAt = now;
  s.clocks[s.turn] -= elapsed;
  if (s.clocks[s.turn] <= 0) {
    s.clocks[s.turn] = 0;
    const opp = s.turn === 'w' ? 'b' : 'w';
    // Flag fall loses — unless the opponent has no mating material at all.
    if (insufficientMaterial(engine, { ...s, board: s.board.filter((p, i) => !(p && p.c === opp)) })) {
      finish(s, 'draw', 'Süre doldu ama rakibin mat edecek taşı yoktu.');
    } else {
      finish(s, opp, (opp === 'w' ? 'Beyaz' : 'Siyah') + ', rakibin süresi dolduğu için kazandı.');
    }
  }
  return s;
}

export function checkDisconnectForfeit(s, now) {
  if (s.status !== 'active') return s;
  for (const c of ['w', 'b']) {
    if (now - (s.connected[c] || now) > DISCONNECT_FORFEIT_MS) {
      const opp = c === 'w' ? 'b' : 'w';
      finish(s, opp, (opp === 'w' ? 'Beyaz' : 'Siyah') + ' kazandı — rakibi uzun süre çevrimdışı kaldı.');
      break;
    }
  }
  return s;
}

export function notationOf(engine, s, m) {
  const piece = s.board[m.from];
  const isCap = !!s.board[m.to] || m.ep;
  if (m.castle) return m.castle === 'K' ? 'O-O (kısa rok)' : 'O-O-O (uzun rok)';
  let out = piece.t === 'p' ? (isCap ? engine.FILES[engine.col(m.from)] : '') : engine.PIECES[piece.t].letter;
  if (isCap) out += 'x';
  out += engine.sqName(m.to);
  if (m.promo) out += '=' + engine.PIECES[m.promo].letter;
  return out;
}

// Returns {ok:true, move} or {ok:false, error}
export function applyMove(engine, s, token, fromSq, toSq, promo, now = Date.now()) {
  tickClocks(engine, s, now);
  if (s.status !== 'active') return { ok: false, error: 'Oyun bitti.' };
  const color = token === s.players.w ? 'w' : token === s.players.b ? 'b' : null;
  if (!color) return { ok: false, error: 'Bu oyunun oyuncusu değilsin.' };
  if (s.turn !== color) return { ok: false, error: 'Sıra sende değil.' };
  const from = engine.sqIndexOf(fromSq);
  const to = engine.sqIndexOf(toSq);
  if (from < 0 || to < 0) return { ok: false, error: 'Geçersiz kare.' };
  const piece = s.board[from];
  if (!piece || piece.c !== color) return { ok: false, error: 'O karede senin taşın yok.' };
  let candidates = engine.legalMovesFor(s.board, from, s.castling, s.enPassant).filter(m => m.to === to);
  if (!candidates.length) return { ok: false, error: 'Bu hamle yasal değil.' };
  let m = candidates[0];
  if (candidates.some(x => x.promo)) {
    const want = ['q', 'r', 'b', 'n'].includes(promo) ? promo : 'q';
    m = candidates.find(x => x.promo === want) || candidates[0];
  }
  const capturedPiece = m.ep ? s.board[engine.idx(engine.row(m.from), engine.col(m.to))] : s.board[m.to];
  const note = notationOf(engine, s, m);
  // --- Anticheat işaretleme (sunucu tarafı, hafif 1-ply materyal taraması) ---
  // Amaç: cezalandırmak değil, olağandışı desenleri kayda geçirmek. Yanlış pozitif
  // mümkün olduğundan otomatik yasaklama yok; yalnızca oyun kaydında görünür.
  try {
    const dt = s.lastMoveAt === null ? Infinity : Math.max(0, now - s.lastMoveAt);
    const material = (bd, c) => bd.reduce((acc, p) => acc + (p ? (p.c === c ? engine.VALUES[p.t] : -engine.VALUES[p.t]) : 0), 0);
    const before = material(s.board, color);
    let best = -Infinity, chosen = -Infinity;
    for (const cand of engine.allLegalMoves(s.board, color, s.castling, s.enPassant)) {
      const sc = material(engine.applyToBoard(s.board, cand), color);
      if (sc > best) best = sc;
      if (cand.from === m.from && cand.to === m.to && (cand.promo || null) === (m.promo || null)) chosen = sc;
    }
    if (dt < 500) s.flags[color].fast += 1;
    if (dt < 1500 && chosen >= best && best > before) s.flags[color].engineLike += 1;
    s.lastMoveAt = now;
  } catch (e) { /* işaretleme asla oyunu bozmasın */ }
  s.castling = engine.updateCastling(s.castling, s.board, m);
  s.enPassant = engine.nextEnPassant(m, piece);
  s.board = engine.applyToBoard(s.board, m);
  if (capturedPiece) s.captured[color].push(capturedPiece.t);
  s.lastMove = { from: m.from, to: m.to };
  s.turn = color === 'w' ? 'b' : 'w';
  s.halfMoves = (piece.t === 'p' || capturedPiece) ? 0 : s.halfMoves + 1;
  s.positionKeys.push(positionKeyOf(engine, s));
  s.moveLog.push(note);
  s.movesPlayed += 1;
  s.clocks[color] += INCREMENT_MS;
  s.drawOfferBy = null; // moving declines any pending offer
  // End conditions
  const replies = engine.allLegalMoves(s.board, s.turn, s.castling, s.enPassant);
  const checked = engine.inCheck(s.board, s.turn);
  if (replies.length === 0) {
    if (checked) finish(s, color, 'ŞAH MAT! ' + (color === 'w' ? 'Beyaz' : 'Siyah') + ' kazandı.');
    else finish(s, 'draw', 'Pat — yasal hamle kalmadı, oyun berabere.');
  } else if (insufficientMaterial(engine, s)) {
    finish(s, 'draw', 'Mat için yeterli taş kalmadı.');
  } else if (s.halfMoves >= 150) {
    finish(s, 'draw', '75 hamle boyunca piyon sürülmedi ve taş alınmadı.');
  } else if (s.positionKeys.filter(k => k === s.positionKeys[s.positionKeys.length - 1]).length >= 5) {
    finish(s, 'draw', 'Aynı konum beş kez tekrarlandı.');
  }
  return { ok: true, move: { from: m.from, to: m.to, promo: m.promo || null, castle: m.castle || null, note } };
}

export function resign(engine, s, token, now = Date.now()) {
  tickClocks(engine, s, now);
  if (s.status !== 'active') return { ok: false, error: 'Oyun bitti.' };
  const color = token === s.players.w ? 'w' : token === s.players.b ? 'b' : null;
  if (!color) return { ok: false, error: 'Bu oyunun oyuncusu değilsin.' };
  const opp = color === 'w' ? 'b' : 'w';
  finish(s, opp, (opp === 'w' ? 'Beyaz' : 'Siyah') + ' kazandı — rakip terk etti.');
  return { ok: true };
}

export function offerDraw(engine, s, token, now = Date.now()) {
  tickClocks(engine, s, now);
  if (s.status !== 'active') return { ok: false, error: 'Oyun bitti.' };
  const color = token === s.players.w ? 'w' : token === s.players.b ? 'b' : null;
  if (!color) return { ok: false, error: 'Bu oyunun oyuncusu değilsin.' };
  if (s.turn !== color) return { ok: false, error: 'Beraberlik yalnızca kendi sıranda teklif edilebilir.' };
  s.drawOfferBy = color;
  return { ok: true };
}

export function respondDraw(engine, s, token, accept, now = Date.now()) {
  tickClocks(engine, s, now);
  if (s.status !== 'active') return { ok: false, error: 'Oyun bitti.' };
  const color = token === s.players.w ? 'w' : token === s.players.b ? 'b' : null;
  if (!color || s.drawOfferBy !== (color === 'w' ? 'b' : 'w')) return { ok: false, error: 'Bekleyen bir teklif yok.' };
  if (accept) finish(s, 'draw', 'Beraberlik kabul edildi.');
  else s.drawOfferBy = null;
  return { ok: true };
}

export function requestRematch(engine, s, token) {
  if (s.status !== 'finished') return { ok: false, error: 'Oyun bitmedi.' };
  const color = token === s.players.w ? 'w' : token === s.players.b ? 'b' : null;
  if (!color) return { ok: false, error: 'Bu oyunun oyuncusu değilsin.' };
  s.rematchRequestedBy = color;
  return { ok: true };
}

// Claim a draw by threefold repetition or the 50-move rule (either may claim on their turn).
export function claimDraw(engine, s, token, now = Date.now()) {
  tickClocks(engine, s, now);
  if (s.status !== 'active') return { ok: false, error: 'Oyun bitti.' };
  const color = token === s.players.w ? 'w' : token === s.players.b ? 'b' : null;
  if (!color) return { ok: false, error: 'Bu oyunun oyuncusu değilsin.' };
  const key = s.positionKeys[s.positionKeys.length - 1];
  const reps = key ? s.positionKeys.filter(k => k === key).length : 0;
  if (s.halfMoves >= 100) {
    finish(s, 'draw', '50 hamle boyunca piyon sürülmedi ve taş alınmadı — beraberlik talep edildi.');
    return { ok: true };
  }
  if (reps >= 3) {
    finish(s, 'draw', 'Aynı konum üç kez tekrarlandı — beraberlik talep edildi.');
    return { ok: true };
  }
  return { ok: false, error: 'Beraberlik için koşullar oluşmadı (üç tekrar veya 50 hamle gerekli).' };
}

// Public snapshot for a player (their token stripped; opponent token never exposed).
export function publicState(engine, s, token, now = Date.now()) {
  const myColor = token === s.players.w ? 'w' : token === s.players.b ? 'b' : null;
  const view = {
    id: s.id,
    status: s.status,
    result: s.result,
    board: s.board,
    turn: s.turn,
    castling: s.castling,
    enPassant: s.enPassant,
    lastMove: s.lastMove,
    moveLog: s.moveLog,
    captured: s.captured,
    clocks: { ...s.clocks },
    now,
    drawOfferBy: s.drawOfferBy,
    rematchRequestedBy: s.rematchRequestedBy,
    myColor,
    players: { w: 'Beyaz', b: 'Siyah' },
    movesPlayed: s.movesPlayed,
    halfMoves: s.halfMoves,
    positionKeys: s.positionKeys,
    flags: s.flags,
    lastMoveAt: s.lastMoveAt,
    inCheck: s.status === 'active' ? engine.inCheck(s.board, s.turn) : false,
  };
  return view;
}
