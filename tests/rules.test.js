import { createInitialBoard, perft, RED, legalMoves, makeMove, gameStatus, opp } from '../src/core/rules.js';
import { searchBestMove, AI_LEVELS } from '../src/core/ai.js';
import { moveToNotation } from '../src/core/notation.js';
const b = createInitialBoard();
console.log('perft1', perft(b, RED, 1), 'expect 44');
console.log('perft2', perft(b, RED, 2), 'expect 1920');
console.log('perft3', perft(b, RED, 3), 'expect 79666');
console.log('notation 炮二平五?', moveToNotation(b, { fx: 7, fy: 2, tx: 4, ty: 2 }));
console.log('notation 马8进7?', moveToNotation(b, { fx: 7, fy: 9, tx: 6, ty: 7 }));
// AI vs AI games
for (const [lr, lb] of [[1, 2], [3, 2], [4, 1]]) {
  const g = createInitialBoard(); let side = RED; let ply = 0; let res;
  const t0 = Date.now(); let maxMs = 0;
  while (ply < 200) {
    const st = gameStatus(g, side);
    if (st.over) { res = st; break; }
    const cfg = { ...AI_LEVELS[side === RED ? lr : lb] };
    const m = searchBestMove(g, side, cfg);
    maxMs = Math.max(maxMs, m.ms);
    makeMove(g, m); side = opp(side); ply++;
  }
  console.log(`L${lr} red vs L${lb} black:`, res ? `${res.winner} wins by ${res.reason}` : 'no result', 'plies', ply, 'maxMs', maxMs, 'total', Date.now() - t0);
}
