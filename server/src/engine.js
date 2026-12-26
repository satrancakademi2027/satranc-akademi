// Chess engine core — extracted from web/index.html (MIT). Pure logic, no DOM.
// Used by the authoritative online Worker so client and server share identical rules.
// ---------- Sabitler ----------
const PIECES = {
  p:{name:'Piyon', sym:'♙', symB:'♟', val:1, letter:'P',
     desc:'Satrançtaki en küçük ama en cesur taş! Hep <b>ileri</b> gider, asla geri dönmez.',
     moves:'Düz ileri 1 kare. Oyuna ilk kez çıkarken <b>2 kare</b> de gidebilir. Taş almak için <b>çapraz</b> ileri gider (düz gidemez!). Karşı tarafın en sonuna ulaşırsa <b>vezir, kale, fil veya ata</b> dönüşür — buna terfi denir!',
     tip:'Piyonlar şahın önünde bir duvar gibidir. Ortadaki piyonları ilerletmek hem alan açar hem vezirine yol verir.'},
  n:{name:'At', sym:'♘', symB:'♞', val:3, letter:'A',
     desc:'Diğer taşların <b>üzerinden atlayabilen tek taş!</b> Önündeki taşlar onu hiç durduramaz.',
     moves:'<b>L harfi</b> çizer: 2 kare düz, 1 kare yana (ya da 1 düz, 2 yana). Yani hep “2+1” hareket eder. Çapraz ya da düz gidemez.',
     tip:'Atlar özellikle tahtanın ortasında çok güçlüdür. Kenardaki at neredeyse oyundan çıkmış sayılır — ortada tut!'},
  b:{name:'Fil', sym:'♗', symB:'♝', val:3, letter:'F',
     desc:'Kuşbakışı çaprazların efendisi. Uzun mesafe koşucusu gibi çalışır.',
     moves:'<b>Çapraz</b> istediği kadar kare gider; önüne bir taş çıkarsa onun üzerinden atlayamaz. Düz (yatay/dikey) hiç gidemez. Her fil sadece doğduğu renkteki karelerde dolaşır.',
     tip:'İki filin birlikteyken gücü ikiye katlanır. Birini erken kaybetme!'},
  r:{name:'Kale', sym:'♖', symB:'♜', val:5, letter:'K',
     desc:'Kule gibi dimdik, dümdüz ve çok güçlü. Oyunun sonunda yıldızı parlar.',
     moves:'<b>Yatay veya dikey</b> istediği kadar kare gider. Çapraz gidemez. Başlangıçta köşelerde durur.',
     tip:'Kaleleri ortadaki açık hatlara (dosyalara) yerleştir. Şahını korumak için “rok” hamlesiyle kaleyi de merkeze getirmiş olursun.'},
  q:{name:'Vezir', sym:'♕', symB:'♛', val:9, letter:'V',
     desc:'Tahtanın en güçlü taşı! Kale + Filin güçlerinin birleşimi. Onu koru!',
     moves:'<b>Her yöne</b> istediği kadar kare: düz, yatay ve çapraz. Tek yapamadığı hareket atın L hareketidir.',
     tip:'Veziri çok erken çıkarma — rakip taşların onu kovalayarak tempo kazanmasına izin verme. Ortaya çıkmadan önce piyonları ve atları geliştir.'},
  k:{name:'Şah', sym:'♔', symB:'♚', val:100, letter:'Ş',
     desc:'En önemli taş! O giderse oyun biter. O yüzden onu her şeyden çok korursun.',
     moves:'<b>Her yöne sadece 1 kare</b> gider. Tehlikeli kareye giremez. Bir de özel hamlesi var: <b>Rok</b> — kale ile birlikte hareket edip şahı köşeye saklar.',
     tip:'Oyunun başında şahı rok ile köşeye sakla. Rakip şahı tehdit ederse bu “<b>şah</b>” demektir; hemen kaç, engelle ya da saldıranı al!'}
};
const VALUES = {p:1,n:3,b:3,r:5,q:9,k:100};
const FILES='abcdefgh';

// ---------- Tahta durumu ----------
let board, turn, castling, enPassant, selected, legalCache, historySnapshots, moveLog, captured, gameOver, lastMove, botTimer;
let gameMode='learning', pendingPromotion=null, halfMoves=0, positionKeys=[];
let boardRotated=false;
let audioCtx=null, soundOn=true;
let puzzleSolved={}, programDone={}, currentPuzzle=0, puzzleStarsEarned=0, puzzleMistakes=0, puzzleSolvedNow=false;

function initialBoard(){
  const back=['r','n','b','q','k','b','n','r'];
  const b=new Array(64).fill(null);
  for(let i=0;i<8;i++){
    b[i]={t:back[i],c:'b'}; b[8+i]={t:'p',c:'b'};
    b[48+i]={t:'p',c:'w'}; b[56+i]={t:back[i],c:'w'};
  }
  return b;
}
function idx(r,c){return r*8+c}
function row(i){return Math.floor(i/8)} function col(i){return i%8}
function inside(r,c){return r>=0&&r<8&&c>=0&&c<8}
function sqName(i){return FILES[col(i)]+(8-row(i))}
function cloneBoard(b){return b.map(p=>p?{...p}:null)}

function isAttacked(bd, target, by){
  const tr=row(target), tc=col(target);
  // piyon
  const pr = by==='w' ? tr+1 : tr-1;
  for(const dc of [-1,1]){ if(inside(pr,tc+dc)){ const p=bd[idx(pr,tc+dc)]; if(p&&p.t==='p'&&p.c===by) return true; } }
  // at
  for(const [dr,dc] of [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]]){
    if(inside(tr+dr,tc+dc)){ const p=bd[idx(tr+dr,tc+dc)]; if(p&&p.t==='n'&&p.c===by) return true; } }
  // şah
  for(let dr=-1;dr<=1;dr++) for(let dc=-1;dc<=1;dc++){ if(!dr&&!dc) continue;
    if(inside(tr+dr,tc+dc)){ const p=bd[idx(tr+dr,tc+dc)]; if(p&&p.t==='k'&&p.c===by) return true; } }
  // kayanlar
  const slide=(dirs,types)=>{ for(const [dr,dc] of dirs){ let r=tr+dr,c=tc+dc;
    while(inside(r,c)){ const p=bd[idx(r,c)]; if(p){ if(p.c===by&&types.includes(p.t)) return true; break; } r+=dr;c+=dc; } } return false; };
  if(slide([[-1,0],[1,0],[0,-1],[0,1]],['r','q'])) return true;
  if(slide([[-1,-1],[-1,1],[1,-1],[1,1]],['b','q'])) return true;
  return false;
}
function findKing(bd,color){ for(let i=0;i<64;i++){ const p=bd[i]; if(p&&p.t==='k'&&p.c===color) return i; } return -1; }
function inCheck(bd,color){ const k=findKing(bd,color); return k>=0 && isAttacked(bd,k,color==='w'?'b':'w'); }

function pseudoMoves(bd, from, cast, ep){
  const p=bd[from]; if(!p) return [];
  const r=row(from), c=col(from), moves=[];
  const add=(to,extra)=>moves.push({from,to,...(extra||{})});
  if(p.t==='p'){
    const dir = p.c==='w' ? -1 : 1;
    const startRow = p.c==='w' ? 6 : 1;
    const promoRow = p.c==='w' ? 0 : 7;
    if(inside(r+dir,c) && !bd[idx(r+dir,c)]){
      add(idx(r+dir,c), r+dir===promoRow?{promo:'q'}:{});
      if(r===startRow && !bd[idx(r+2*dir,c)]) add(idx(r+2*dir,c));
    }
    for(const dc of [-1,1]){
      if(!inside(r+dir,c+dc)) continue;
      const to=idx(r+dir,c+dc), t=bd[to];
      if(t && t.c!==p.c) add(to, r+dir===promoRow?{promo:'q'}:{});
      else if(to===ep) add(to,{ep:true});
    }
  } else if(p.t==='n'){
    for(const [dr,dc] of [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]]){
      if(!inside(r+dr,c+dc)) continue; const to=idx(r+dr,c+dc), t=bd[to];
      if(!t||t.c!==p.c) add(to);
    }
  } else if(p.t==='k'){
    for(let dr=-1;dr<=1;dr++) for(let dc=-1;dc<=1;dc++){ if(!dr&&!dc) continue;
      if(!inside(r+dr,c+dc)) continue; const to=idx(r+dr,c+dc), t=bd[to];
      if(!t||t.c!==p.c) add(to);
    }
    // Rok
    const home = p.c==='w' ? 60 : 4;
    if(from===home && !inCheck(bd,p.c)){
      const enemy = p.c==='w'?'b':'w';
      const tryRook=(kingSide)=>{
        const rights = kingSide ? cast[p.c+'K'] : cast[p.c+'Q'];
        if(!rights) return;
        const rookFrom = kingSide ? home+3 : home-4;
        const rookTo = kingSide ? home+1 : home-1;
        const kingTo = kingSide ? home+2 : home-2;
        const rp=bd[rookFrom]; if(!rp||rp.t!=='r'||rp.c!==p.c) return;
        const squares = kingSide ? [home+1,home+2] : [home-1,home-2,home-3];
        if(squares.some(s=>bd[s])) return;
        const pass = kingSide ? [home+1,home+2] : [home-1,home-2];
        if(pass.some(s=>isAttacked(bd,s,enemy))) return;
        add(kingTo,{castle:kingSide?'K':'Q',rookFrom,rookTo});
      };
      tryRook(true); tryRook(false);
    }
  } else {
    let dirs=[];
    if(p.t==='b') dirs=[[-1,-1],[-1,1],[1,-1],[1,1]];
    if(p.t==='r') dirs=[[-1,0],[1,0],[0,-1],[0,1]];
    if(p.t==='q') dirs=[[-1,-1],[-1,1],[1,-1],[1,1],[-1,0],[1,0],[0,-1],[0,1]];
    for(const [dr,dc] of dirs){ let rr=r+dr, cc=c+dc;
      while(inside(rr,cc)){ const to=idx(rr,cc), t=bd[to];
        if(!t) add(to); else { if(t.c!==p.c) add(to); break; }
        rr+=dr; cc+=dc; } }
  }
  return moves;
}

function applyToBoard(bd, m){
  const b=cloneBoard(bd), piece=b[m.from];
  b[m.from]=null;
  if(m.ep){ const capSq = idx(row(m.from), col(m.to)); b[capSq]=null; }
  b[m.to] = m.promo ? {t:m.promo,c:piece.c} : piece;
  if(m.castle){ b[m.rookTo]=b[m.rookFrom]; b[m.rookFrom]=null; }
  return b;
}

function legalMovesFor(bd, from, cast, ep){
  const p=bd[from]; if(!p) return [];
  return pseudoMoves(bd,from,cast,ep).filter(m=>{
    if(bd[m.to] && bd[m.to].t==='k') return false;
    const nb=applyToBoard(bd,m);
    return !inCheck(nb,p.c);
  });
}
function allLegalMoves(bd,color,cast,ep){
  let out=[];
  for(let i=0;i<64;i++){ const p=bd[i]; if(p&&p.c===color) out=out.concat(legalMovesFor(bd,i,cast,ep)); }
  return out;
}
function updateCastling(cast, bdBefore, m){
  const c={...cast}, piece=bdBefore[m.from];
  if(piece.t==='k'){ c[piece.c+'K']=false; c[piece.c+'Q']=false; }
  const rookHome={56:'wQ',63:'wK',0:'bQ',7:'bK'};
  if(rookHome[m.from]) c[rookHome[m.from]]=false;
  if(rookHome[m.to]) c[rookHome[m.to]]=false;
  return c;
}
function nextEnPassant(m, piece){
  if(piece.t==='p' && Math.abs(row(m.to)-row(m.from))===2) return idx((row(m.to)+row(m.from))/2, col(m.from));
  return null;
}
// --- helpers shared with the online server (added for the authoritative Worker) ---
function sqIndexOf(name){
  if(typeof name!=='string' || name.length!==2) return -1;
  const c=FILES.indexOf(name[0]); const r=8-parseInt(name[1],10);
  return inside(r,c) ? idx(r,c) : -1;
}
export { PIECES, VALUES, FILES, initialBoard, idx, row, col, inside, sqName, sqIndexOf, cloneBoard, isAttacked, findKing, inCheck, pseudoMoves, applyToBoard, legalMovesFor, allLegalMoves, updateCastling, nextEnPassant };
