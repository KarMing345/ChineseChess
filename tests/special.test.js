// Special-case tests for the Xiangqi rules engine, notation and AI.
// Run: node tests/special.test.js   (exit code 1 on any failure)
import {
  createInitialBoard, legalMoves, legalMovesFrom, makeMove, undoMove, isInCheck, gameStatus, positionKey, perft, RED, BLACK,
} from '../src/core/rules.js';
import { moveToNotation } from '../src/core/notation.js';
import { searchBestMove, AI_LEVELS } from '../src/core/ai.js';

let pass = 0, fail = 0;
const ok = (cond, name, extra = '') => { if (cond) pass++; else { fail++; console.log('FAIL', name, extra); } };
const empty = () => Array.from({ length: 10 }, () => Array(9).fill(null));
let id = 100;
/** place(b, 'rK', x, y) — side+type */
const put = (b, st, x, y) => { b[y][x] = { id: id++, s: st[0], t: st[1] }; return b; };
const has = (moves, tx, ty) => moves.some((m) => m.tx === tx && m.ty === ty);

// ---- perft (must stay exactly these values)
{
  const b = createInitialBoard();
  ok(perft(b, RED, 1) === 44, 'perft1');
  ok(perft(b, RED, 2) === 1920, 'perft2');
  ok(perft(b, RED, 3) === 79666, 'perft3');
}
// ---- hobbled horse (蹩马腿)
{
  const b = empty(); put(b, 'rK', 4, 0); put(b, 'bK', 3, 9); put(b, 'rN', 4, 4);
  ok(legalMovesFrom(b, 4, 4).length === 8, 'horse free: 8 moves');
  put(b, 'rP', 4, 5); // blocks the two forward jumps
  const m = legalMovesFrom(b, 4, 4);
  ok(!has(m, 3, 6) && !has(m, 5, 6) && m.length === 6, 'horse leg blocked', JSON.stringify(m.length));
}
// ---- elephant eye (塞象眼) and river
{
  const b = empty(); put(b, 'rK', 4, 0); put(b, 'bK', 3, 9); put(b, 'rB', 2, 4);
  const m = legalMovesFrom(b, 2, 4);
  ok(!has(m, 0, 6) && !has(m, 4, 6), 'elephant cannot cross river');
  ok(has(m, 0, 2) && has(m, 4, 2), 'elephant moves back');
  put(b, 'bP', 3, 3);
  ok(!has(legalMovesFrom(b, 2, 4), 4, 2), 'elephant eye blocked');
}
// ---- cannon screen (炮架)
{
  const b = empty(); put(b, 'rK', 3, 0); put(b, 'bK', 5, 9); put(b, 'rC', 4, 2); put(b, 'bR', 4, 7);
  ok(!has(legalMovesFrom(b, 4, 2), 4, 7), 'cannon cannot capture without screen');
  put(b, 'bP', 4, 5);
  const m = legalMovesFrom(b, 4, 2);
  ok(has(m, 4, 7) && !has(m, 4, 5) && !has(m, 4, 6), 'cannon captures over exactly one screen');
}
// ---- flying general (将帅不能照面)
{
  const b = empty(); put(b, 'rK', 4, 0); put(b, 'bK', 4, 9); put(b, 'rR', 4, 4);
  ok(!has(legalMovesFrom(b, 4, 4), 0, 4), 'chariot pinned by facing generals');
  ok(isInCheck((() => { const c = empty(); put(c, 'rK', 4, 0); put(c, 'bK', 4, 9); return c; })(), RED), 'facing generals = check');
}
// ---- palace limits
{
  const b = empty(); put(b, 'rK', 3, 0); put(b, 'bK', 5, 9); put(b, 'rA', 4, 1);
  const k = legalMovesFrom(b, 3, 0);
  ok(!has(k, 2, 0), 'general stays in palace');
  const a = legalMovesFrom(b, 4, 1);
  ok(a.every((m) => m.tx >= 3 && m.tx <= 5 && m.ty <= 2), 'advisor stays in palace');
}
// ---- soldiers
{
  const b = empty(); put(b, 'rK', 3, 0); put(b, 'bK', 5, 9); put(b, 'rP', 4, 3); put(b, 'rP', 2, 6);
  ok(legalMovesFrom(b, 4, 3).length === 1, 'soldier before river: forward only');
  const m = legalMovesFrom(b, 2, 6);
  ok(m.length === 3 && !has(m, 2, 5), 'soldier after river: forward + sideways, never back');
}
// ---- self-check prevention
{
  const b = empty(); put(b, 'rK', 4, 0); put(b, 'bK', 3, 9); put(b, 'rR', 4, 3); put(b, 'bR', 4, 8);
  ok(legalMovesFrom(b, 4, 3).every((m) => m.tx === 4), 'pinned chariot only moves on the file');
}
// ---- checkmate & stalemate (困毙)
{
  // double chariot mate
  const b = empty(); put(b, 'rK', 3, 0); put(b, 'bK', 4, 9); put(b, 'rR', 0, 9); put(b, 'rR', 1, 8);
  const st = gameStatus(b, BLACK);
  ok(st.over && st.winner === RED && st.reason === 'checkmate', 'checkmate detected', JSON.stringify(st));
  // stalemate: black general boxed in but not in check
  // black general on 4,9: (4,8) covered by the rank-8 chariot, (3,9)/(5,9) by the file chariots, red pawn blocks the facing file
  const s = empty(); put(s, 'rK', 4, 0); put(s, 'rP', 4, 4); put(s, 'bK', 4, 9); put(s, 'rR', 0, 8); put(s, 'rR', 3, 2); put(s, 'rR', 5, 2);
  const ss = gameStatus(s, BLACK);
  ok(ss.over && ss.winner === RED && ss.reason === 'stalemate' && !isInCheck(s, BLACK), 'stalemate = loss', JSON.stringify(ss));
}
// ---- repetition key & undo restore
{
  const b = createInitialBoard();
  const k0 = positionKey(b, RED);
  const m = { fx: 1, fy: 0, tx: 2, ty: 2 };
  const c = makeMove(b, m); undoMove(b, m, c);
  ok(positionKey(b, RED) === k0, 'undo restores the exact position');
  const seq = [{ fx: 1, fy: 0, tx: 2, ty: 2 }, { fx: 1, fy: 9, tx: 2, ty: 7 }, { fx: 2, fy: 2, tx: 1, ty: 0 }, { fx: 2, fy: 7, tx: 1, ty: 9 }];
  for (const mv of seq) makeMove(b, mv);
  ok(positionKey(b, RED) === k0, 'shuffling horses repeats the start position');
}
// ---- notation
{
  const b = createInitialBoard();
  ok(moveToNotation(b, { fx: 7, fy: 2, tx: 4, ty: 2 }) === '炮二平五', 'notation 炮二平五');
  ok(moveToNotation(b, { fx: 7, fy: 0, tx: 6, ty: 2 }) === '傌二进三', 'notation 傌二进三');
  ok(moveToNotation(b, { fx: 1, fy: 9, tx: 2, ty: 7 }) === '馬2进3', 'notation 馬2进3');
  ok(moveToNotation(b, { fx: 0, fy: 0, tx: 0, ty: 1 }) === '俥九进一', 'notation 俥九进一');
  const t = empty(); put(t, 'rK', 4, 0); put(t, 'bK', 3, 9); put(t, 'rR', 0, 2); put(t, 'rR', 0, 5);
  ok(moveToNotation(t, { fx: 0, fy: 5, tx: 0, ty: 6 }) === '前俥进一', 'notation 前/后', moveToNotation(t, { fx: 0, fy: 5, tx: 0, ty: 6 }));
}
// ---- AI: never illegal, finds mate-in-1, escapes check
{
  const b = empty(); put(b, 'bK', 3, 9); put(b, 'rK', 4, 0); put(b, 'bR', 0, 1); put(b, 'bR', 8, 2);
  for (const lv of [1, 2, 3]) {
    const mv = searchBestMove(b, BLACK, AI_LEVELS[lv]);
    const legal = legalMoves(b, BLACK).some((m) => m.fx === mv.fx && m.fy === mv.fy && m.tx === mv.tx && m.ty === mv.ty);
    ok(legal, `AI L${lv} legal`);
    const c = makeMove(b, mv);
    const st = gameStatus(b, RED);
    undoMove(b, mv, c);
    ok(st.over && st.winner === BLACK, `AI L${lv} finds mate in 1`, JSON.stringify(mv));
  }
  // in check: must answer with a legal escape (the search runs on full legal moves)
  const c = empty(); put(c, 'bK', 4, 9); put(c, 'rK', 3, 0); put(c, 'rR', 4, 5); put(c, 'bA', 3, 9);
  ok(isInCheck(c, BLACK), 'setup: black in check');
  const mv = searchBestMove(c, BLACK, AI_LEVELS[3]);
  const cap = makeMove(c, mv);
  ok(!isInCheck(c, BLACK), 'AI escapes check');
  undoMove(c, mv, cap);
}
// ---- random self-play never produces an illegal position
{
  const b = createInitialBoard();
  let side = RED, plies = 0;
  while (plies < 80) {
    const ms = legalMoves(b, side);
    if (!ms.length) break;
    const mv = ms[Math.floor(Math.random() * ms.length)];
    makeMove(b, mv);
    ok(!isInCheck(b, side), 'random play: mover never left in check');
    side = side === RED ? BLACK : RED; plies++;
  }
}

console.log(`special tests: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
