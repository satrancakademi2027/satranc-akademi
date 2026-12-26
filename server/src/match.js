// Authoritative, deterministic match rules for the Durable Object.
export const CLOCK_MS = 10 * 60 * 1000;
export const INCREMENT_MS = 2000;
export const DISCONNECT_FORFEIT_MS = 120000;

let idCounter = 0;
export function newId(prefix = 'm') {
  idCounter = (idCounter + 1) % 100000;
  return `${prefix}-${Date.now().toString(36)}-${idCounter.toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function createMatch(engine, whiteToken, blackToken = null, now = Date.now()) {
  const ready = Boolean(whiteToken && blackToken);
  return {
    id: newId(), board: engine.initialBoard(), castling: { wK:true,wQ:true,bK:true,bQ:true },
    enPassant:null, turn:'w', halfMoves:0, positionKeys:[], moveLog:[], captured:{w:[],b:[]},
    lastMove:null, clocks:{w:CLOCK_MS,b:CLOCK_MS}, lastTickAt:now,
    players:{w:whiteToken,b:blackToken}, connected:{w:ready ? now : null,b:ready ? now : null},
    drawOfferBy:null, rematchRequestedBy:null, lastMoveAt:null,
    // Private telemetry only; never used for enforcement or published as an accusation.
    metrics:{w:{fastMoves:0},b:{fastMoves:0}}, status:ready?'active':'waiting', result:null,
    createdAt:now, movesPlayed:0,
  };
}

export function startMatch(s, now = Date.now()) {
  if (s.status === 'waiting' && s.players.w && s.players.b) {
    s.status = 'active'; s.lastTickAt = now; s.connected.w ??= now; s.connected.b ??= now;
  }
  return s;
}
function positionKeyOf(engine,s) {
  const pos=s.board.map(p=>p?(p.c==='w'?p.t.toUpperCase():p.t):'.').join('');
  const rights=['wK','wQ','bK','bQ'].map(k=>s.castling[k]?'1':'0').join('');
  const ep=(s.enPassant!==null&&engine.allLegalMoves(s.board,s.turn,s.castling,s.enPassant).some(m=>m.ep))?s.enPassant:'-';
  return pos+s.turn+rights+ep;
}
function insufficientMaterial(engine,s) {
  const others=[]; s.board.forEach((p,i)=>{if(p&&p.t!=='k')others.push({p,i});});
  if(!others.length)return true; if(others.length===1&&['b','n'].includes(others[0].p.t))return true;
  return others.every(x=>x.p.t==='b')&&others.every(x=>(engine.row(x.i)+engine.col(x.i))%2===(engine.row(others[0].i)+engine.col(others[0].i))%2);
}
function finish(s,winner,reason){s.status='finished';s.result={winner,reason};s.drawOfferBy=null;}
export function tickClocks(engine,s,now) {
  if(s.status!=='active')return s;
  const elapsed=Math.max(0,now-s.lastTickAt); s.lastTickAt=now; s.clocks[s.turn]-=elapsed;
  if(s.clocks[s.turn]<=0){s.clocks[s.turn]=0;const opp=s.turn==='w'?'b':'w';
    // On timeout, only the opponent's remaining material determines whether
    // checkmate is possible. The expired player's pieces must be removed.
    if(insufficientMaterial(engine,{...s,board:s.board.map(p=>p&&p.c===s.turn?null:p)}))finish(s,'draw','Süre doldu ama rakibin mat edecek taşı yoktu.');
    else finish(s,opp,`${opp==='w'?'Beyaz':'Siyah'}, rakibin süresi dolduğu için kazandı.`);
  } return s;
}
export function checkDisconnectForfeit(s,now) {
  // Connection timestamps are presence telemetry only. A stale WebSocket or
  // a temporarily missing browser ping must never decide a chess game.
  return s;
}
export function notationOf(engine,s,m){const piece=s.board[m.from], cap=!!s.board[m.to]||m.ep;if(m.castle)return m.castle==='K'?'O-O (kısa rok)':'O-O-O (uzun rok)';let out=piece.t==='p'?(cap?engine.FILES[engine.col(m.from)]:''):engine.PIECES[piece.t].letter;if(cap)out+='x';out+=engine.sqName(m.to);if(m.promo)out+='='+engine.PIECES[m.promo].letter;return out;}
function playerColor(s,token){return token===s.players.w?'w':token===s.players.b?'b':null;}
export function applyMove(engine,s,token,fromSq,toSq,promo,now=Date.now()) {
  tickClocks(engine,s,now); if(s.status==='waiting')return {ok:false,error:'Rakibin katılması bekleniyor.'}; if(s.status!=='active')return {ok:false,error:'Oyun bitti.'};
  const color=playerColor(s,token);if(!color)return {ok:false,error:'Bu oyunun oyuncusu değilsin.'};if(s.turn!==color)return {ok:false,error:'Sıra sende değil.'};
  const from=engine.sqIndexOf(fromSq),to=engine.sqIndexOf(toSq);if(from<0||to<0)return {ok:false,error:'Geçersiz kare.'};const piece=s.board[from];if(!piece||piece.c!==color)return {ok:false,error:'O karede senin taşın yok.'};
  const candidates=engine.legalMovesFor(s.board,from,s.castling,s.enPassant).filter(m=>m.to===to);if(!candidates.length)return {ok:false,error:'Bu hamle yasal değil.'};
  const m=candidates.find(x=>x.promo===promo)||candidates.find(x=>!x.promo)||candidates[0]; const capturedPiece=m.ep?s.board[engine.idx(engine.row(m.from),engine.col(m.to))]:s.board[m.to];const note=notationOf(engine,s,m);
  if(s.lastMoveAt!==null&&now-s.lastMoveAt<500)s.metrics[color].fastMoves++;s.lastMoveAt=now;
  s.castling=engine.updateCastling(s.castling,s.board,m);s.enPassant=engine.nextEnPassant(m,piece);s.board=engine.applyToBoard(s.board,m);if(capturedPiece)s.captured[color].push(capturedPiece.t);
  s.lastMove={from:m.from,to:m.to};s.turn=color==='w'?'b':'w';s.halfMoves=(piece.t==='p'||capturedPiece)?0:s.halfMoves+1;s.positionKeys.push(positionKeyOf(engine,s));s.moveLog.push(note);s.movesPlayed++;s.clocks[color]+=INCREMENT_MS;s.drawOfferBy=null;
  const replies=engine.allLegalMoves(s.board,s.turn,s.castling,s.enPassant),checked=engine.inCheck(s.board,s.turn);if(!replies.length)finish(s,checked?color:'draw',checked?'ŞAH MAT!':'Pat — yasal hamle kalmadı, oyun berabere.');else if(insufficientMaterial(engine,s))finish(s,'draw','Mat için yeterli taş kalmadı.');else if(s.halfMoves>=150)finish(s,'draw','75 hamle boyunca piyon sürülmedi ve taş alınmadı.');else if(s.positionKeys.filter(k=>k===s.positionKeys.at(-1)).length>=5)finish(s,'draw','Aynı konum beş kez tekrarlandı.');
  return {ok:true,move:{from:m.from,to:m.to,promo:m.promo||null,castle:m.castle||null,note}};
}
export function resign(engine,s,token,now=Date.now()){tickClocks(engine,s,now);if(s.status!=='active')return{ok:false,error:'Oyun bitti.'};const c=playerColor(s,token);if(!c)return{ok:false,error:'Bu oyunun oyuncusu değilsin.'};finish(s,c==='w'?'b':'w','Rakip terk etti.');return{ok:true};}
export function offerDraw(engine,s,token,now=Date.now()){tickClocks(engine,s,now);if(s.status!=='active')return{ok:false,error:'Oyun bitti.'};const c=playerColor(s,token);if(!c)return{ok:false,error:'Bu oyunun oyuncusu değilsin.'};if(s.turn!==c)return{ok:false,error:'Beraberlik yalnızca kendi sıranda teklif edilebilir.'};s.drawOfferBy=c;return{ok:true};}
export function respondDraw(engine,s,token,accept,now=Date.now()){tickClocks(engine,s,now);if(s.status!=='active')return{ok:false,error:'Oyun bitti.'};const c=playerColor(s,token);if(!c||s.drawOfferBy!==(c==='w'?'b':'w'))return{ok:false,error:'Bekleyen bir teklif yok.'};if(accept)finish(s,'draw','Beraberlik kabul edildi.');else s.drawOfferBy=null;return{ok:true};}
export function requestRematch(engine,s,token){if(s.status!=='finished')return{ok:false,error:'Oyun bitmedi.'};const c=playerColor(s,token);if(!c)return{ok:false,error:'Bu oyunun oyuncusu değilsin.'};if(s.rematchRequestedBy===c)return{ok:false,error:'Rematch zaten istendi.'};s.rematchRequestedBy=c;return{ok:true};}
export function claimDraw(engine,s,token,now=Date.now()){tickClocks(engine,s,now);if(s.status!=='active')return{ok:false,error:'Oyun bitti.'};const c=playerColor(s,token);if(!c)return{ok:false,error:'Bu oyunun oyuncusu değilsin.'};const key=s.positionKeys.at(-1), reps=key?s.positionKeys.filter(k=>k===key).length:0;if(s.halfMoves>=100||reps>=3){finish(s,'draw',s.halfMoves>=100?'50 hamle kuralı — beraberlik talep edildi.':'Aynı konum üç kez tekrarlandı — beraberlik talep edildi.');return{ok:true};}return{ok:false,error:'Beraberlik için koşullar oluşmadı (üç tekrar veya 50 hamle gerekli).'};}
export function publicState(engine,s,token,now=Date.now()){const myColor=playerColor(s,token);return{id:s.id,status:s.status,result:s.result,board:s.board,turn:s.turn,castling:s.castling,enPassant:s.enPassant,lastMove:s.lastMove,moveLog:s.moveLog,captured:s.captured,clocks:{...s.clocks},now,drawOfferBy:s.drawOfferBy,rematchRequestedBy:s.rematchRequestedBy,myColor,players:{w:'Beyaz',b:'Siyah'},movesPlayed:s.movesPlayed,halfMoves:s.halfMoves,inCheck:s.status==='active'&&engine.inCheck(s.board,s.turn)};}
