import test from 'node:test';
import assert from 'node:assert/strict';
import * as engine from '../src/engine.js';
import * as M from '../src/match.js';

test('waiting match does not consume clock or forfeit', () => {
  const s = M.createMatch(engine, 'w-token', null, 1000);
  M.tickClocks(engine, s, 1000 + 10 * M.DISCONNECT_FORFEIT_MS);
  M.checkDisconnectForfeit(s, 1000 + 10 * M.DISCONNECT_FORFEIT_MS);
  assert.equal(s.status, 'waiting');
  assert.deepEqual(s.clocks, { w: M.CLOCK_MS, b: M.CLOCK_MS });
});

test('second player starts match and clocks begin at join time', () => {
  const s = M.createMatch(engine, 'w-token', null, 1000);
  s.players.b = 'b-token';
  M.startMatch(s, 5000);
  assert.equal(s.status, 'active');
  assert.equal(s.lastTickAt, 5000);
  M.tickClocks(engine, s, 6000);
  assert.equal(s.clocks.w, M.CLOCK_MS - 1000);
});

test('server rejects wrong turn, malformed square, and illegal move', () => {
  const s = M.createMatch(engine, 'w-token', 'b-token', 0);
  assert.equal(M.applyMove(engine, s, 'b-token', 'e7', 'e6', null, 1).ok, false);
  assert.equal(M.applyMove(engine, s, 'w-token', 'e2', 'e9', null, 2).ok, false);
  assert.equal(M.applyMove(engine, s, 'w-token', 'e2', 'e5', null, 3).ok, false);
  assert.equal(M.applyMove(engine, s, 'w-token', 'e2', 'e4', null, 4).ok, true);
});

test('promotion is selected explicitly and increment is authoritative', () => {
  const s = M.createMatch(engine, 'w-token', 'b-token', 0);
  s.board = Array(64).fill(null);
  s.board[60] = { t: 'k', c: 'w' }; s.board[4] = { t: 'k', c: 'b' };
  s.board[9] = { t: 'p', c: 'w' }; s.turn = 'w'; s.lastTickAt = 0;
  const before = s.clocks.w;
  const result = M.applyMove(engine, s, 'w-token', 'b7', 'b8', 'q', 10);
  assert.equal(result.ok, true);
  assert.equal(s.board[1].t, 'q');
  assert.equal(s.clocks.w, before - 10 + M.INCREMENT_MS);
});

test('threefold and fifty-move claims are server-side only', () => {
  const s = M.createMatch(engine, 'w-token', 'b-token', 0);
  assert.equal(M.claimDraw(engine, s, 'not-a-player', 0).ok, false);
  s.halfMoves = 100;
  assert.equal(M.claimDraw(engine, s, 'w-token', 1).ok, true);
  assert.equal(s.result.winner, 'draw');
});

test('public state does not expose player tokens or private telemetry', () => {
  const s = M.createMatch(engine, 'secret-w', 'secret-b', 0);
  const view = M.publicState(engine, s, 'secret-w', 0);
  assert.equal(JSON.stringify(view).includes('secret-w'), false);
  assert.equal(JSON.stringify(view).includes('fastMoves'), false);
  assert.equal(view.myColor, 'w');
});
