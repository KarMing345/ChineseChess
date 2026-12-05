// AI regression tests (Phase 2: B-02, B-03, B-04 and search-time limits).
import { legalMoves, makeMove, undoMove, positionKey, gameStatus, isInCheck, RED, BLACK, createInitialBoard, opp } from '../src/core/rules.js';
import { searchBestMove, AI_LEVELS } from '../src/core/ai.js';

let pass = 0, fail = 0;
const ok = (c, n, x = '') => { if (c) pass++; else { fail++; console.log('FAIL', n, x); } };
const empty = () => Array.from({ length: 10 }, () => Array(9).fill(null));
let id = 500;
const put = (b, st, x, y) => { b[y][x] = { id: id++, s: st[0], t: st[1] }; };
const same = (a, b) => a.fx === b.fx && a.fy === b.fy && a.tx === b.tx && a.ty === b.ty;

// B-02: every level finds a mate in one (including level 1 with heavy noise), 20 tries each
{
  const b = empty(); put(b, 'bK', 3, 9); put(b, 'rK', 4, 0); put(b, 'bR', 0, 1); put(b, 'bR', 8, 2);
  for (const lv of [1, 2, 3, 4, 5]) {
    let mates = 0;
    const tries = lv === 1 ? 20 : 3;
    for (let i = 0; i < tries; i++) {
      const mv = searchBestMove(b, BLACK, AI_LEVELS[lv]);
      const c = makeMove(b, mv); const st = gameStatus(b, RED); undoMove(b, mv, c);
      if (st.over && st.winner === BLACK) mates++;
    }
    ok(mates === tries, `L${lv} always plays mate in 1`, `${mates}/${tries}`);
  }
}

// B-03: a move that walks into a forced mate must not be chosen at depth-limited levels.
// Black can grab a soldier with its chariot, but that leaves the back rank open to a chariot mate.
{
  const b = empty();
  put(b, 'bK', 4, 9); put(b, 'bA', 3, 9); put(b, 'bA', 5, 9); put(b, 'bR', 4, 7);
  put(b, 'rK', 3, 0); put(b, 'rR', 0, 1); put(b, 'rP', 8, 7);
  for (const lv of [2, 3]) {
    const mv = searchBestMove(b, BLACK, { ...AI_LEVELS[lv], noise: 0 });
    const c = makeMove(b, mv);
    // after Black's move, can Red mate in one?
    let redMates = false;
    for (const r of legalMoves(b, RED)) {
      const rc = makeMove(b, r); const st = gameStatus(b, BLACK); undoMove(b, r, rc);
      if (st.over && st.winner === RED) { redMates = true; break; }
    }
    undoMove(b, mv, c);
    ok(!redMates, `L${lv} avoids allowing a mate in one`, JSON.stringify(mv));
  }
}

// B-04: repetition awareness — if every other move repeats a position for the 3rd time (= draw),
// a winning AI must choose the one non-repeating move.
{
  const b = empty();
  put(b, 'bK', 3, 9); put(b, 'rK', 4, 1); put(b, 'rA', 3, 0); put(b, 'rA', 5, 0); put(b, 'rB', 2, 0); put(b, 'rB', 6, 0);
  put(b, 'bR', 0, 5); put(b, 'bR', 8, 5); put(b, 'bN', 1, 7);
  const moves = legalMoves(b, BLACK);
  const mateIn1 = moves.some((m) => { const c = makeMove(b, m); const st = gameStatus(b, RED); undoMove(b, m, c); return st.over; });
  ok(!mateIn1, 'setup: repetition position has no mate in one');
  const keep = moves.find((m) => m.fx === 1 && m.fy === 7); // one horse move stays fresh
  const hist = [];
  for (const m of moves) {
    if (same(m, keep)) continue;
    const c = makeMove(b, m); const k = positionKey(b, RED); undoMove(b, m, c);
    hist.push(k, k);
  }
  const mv = searchBestMove(b, BLACK, { ...AI_LEVELS[2], noise: 0 }, hist);
  ok(mv.fx === 1 && mv.fy === 7, 'winning AI avoids a third repetition', JSON.stringify(mv));
}

// In check at the root: the AI answers with a legal evasion at every level
{
  const c = empty(); put(c, 'bK', 4, 9); put(c, 'rK', 3, 0); put(c, 'rR', 4, 5); put(c, 'bA', 3, 9); put(c, 'bR', 0, 6);
  for (const lv of [1, 2, 3, 4, 5]) {
    const mv = searchBestMove(c, BLACK, AI_LEVELS[lv]);
    const cap = makeMove(c, mv);
    ok(!isInCheck(c, BLACK), `L${lv} escapes check`);
    undoMove(c, mv, cap);
  }
}

// Search time stays within the level budget (+ generous margin) from the opening
{
  const b = createInitialBoard();
  for (const lv of [3, 4, 5]) {
    const t = Date.now();
    const mv = searchBestMove(b, RED, AI_LEVELS[lv]);
    const ms = Date.now() - t;
    ok(mv && ms < AI_LEVELS[lv].time * 2 + 500, `L${lv} search time ${ms}ms within budget ${AI_LEVELS[lv].time}ms`);
  }
}

// Self-play sanity: 60 plies at mixed levels, every AI move legal
{
  const b = createInitialBoard();
  let side = RED;
  for (let i = 0; i < 60; i++) {
    if (gameStatus(b, side).over) break;
    const lv = side === RED ? 2 : 1;
    const mv = searchBestMove(b, side, AI_LEVELS[lv]);
    ok(legalMoves(b, side).some((m) => same(m, mv)), 'self-play move legal');
    makeMove(b, mv); side = opp(side);
  }
}

// Mate beats repetition: a mating move is chosen even if that position was seen twice before
{
  const b = empty(); put(b, 'bK', 3, 9); put(b, 'rK', 4, 0); put(b, 'bR', 0, 1); put(b, 'bR', 8, 2);
  const hist = [];
  for (const m of legalMoves(b, BLACK)) { const c = makeMove(b, m); const k = positionKey(b, RED); undoMove(b, m, c); hist.push(k, k); }
  const mv = searchBestMove(b, BLACK, { ...AI_LEVELS[2], noise: 0 }, hist);
  const c = makeMove(b, mv); const st = gameStatus(b, RED); undoMove(b, mv, c);
  ok(st.over && st.winner === BLACK, 'mate is preferred over a repetition draw');
}

console.log(`ai tests: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
