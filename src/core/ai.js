// ============================================================
// ai.js — "老王 Uncle Wang", an alpha-beta (negamax) Xiangqi AI.
// Difficulty rises with the level: deeper search, more thinking time,
// less random noise (so low levels make human-like blunders).
// ============================================================
import {
  pseudoMoves, legalMoves, makeMove, undoMove, isInCheck, opp, VALUES, cloneBoard, ownHalf, RED, positionKey,
} from './rules.js';

export const AI_LEVELS = [
  null,
  { name: '新手老王', en: 'Rookie Uncle', depth: 1, time: 300, noise: 260, qs: 0, moveLimit: 0, tod: 0.0 },
  { name: '公园老王', en: 'Park Uncle', depth: 2, time: 700, noise: 70, qs: 2, moveLimit: 0, tod: 0.25 },
  { name: '棋社老王', en: 'Club Uncle', depth: 3, time: 1200, noise: 18, qs: 4, moveLimit: 90, tod: 0.5 },
  { name: '大师老王', en: 'Master Uncle', depth: 4, time: 1800, noise: 4, qs: 6, moveLimit: 60, tod: 0.75 },
  { name: '棋圣老王', en: 'Grandmaster Uncle', depth: 6, time: 2800, noise: 0, qs: 8, moveLimit: 45, tod: 1.0 },
];
export const MAX_LEVEL = AI_LEVELS.length - 1;

export const MATE = 100000;
const INF = 1e9;
const MAX_PLY = 24; // hard cap for check extensions

function pieceScore(p, x, y) {
  let v = VALUES[p.t];
  const center = 4 - Math.abs(x - 4);
  const adv = p.s === RED ? y : 9 - y; // ranks advanced from own back rank
  switch (p.t) {
    case 'P':
      if (!ownHalf(y, p.s)) {
        v += 70 + center * 10;
        if (adv <= 8) v += (adv - 5) * 12; // advanced, but a pawn on the last rank is weak
        else v -= 30;
      }
      break;
    case 'N':
      v += center * 6 + Math.min(adv, 6) * 6;
      if (x === 0 || x === 8) v -= 35;
      break;
    case 'C':
      if (x === 4) v += 20; // central cannon (当头炮)
      v += center * 3;
      break;
    case 'R':
      v += Math.min(adv, 6) * 5 + center * 2;
      break;
    case 'K':
      if (x !== 4) v -= 10;
      break;
  }
  return v;
}

/** Static evaluation from Red's point of view. */
export function evaluate(b) {
  let s = 0;
  for (let y = 0; y < 10; y++)
    for (let x = 0; x < 9; x++) {
      const p = b[y][x];
      if (!p) continue;
      const v = pieceScore(p, x, y);
      s += p.s === RED ? v : -v;
    }
  return s;
}

function orderMoves(b, moves) {
  for (const m of moves) {
    const victim = b[m.ty][m.tx];
    const attacker = b[m.fy][m.fx];
    m.o = victim ? VALUES[victim.t] * 10 - VALUES[attacker.t] / 10 : 0;
  }
  moves.sort((a, c) => c.o - a.o);
  return moves;
}

let nodes = 0, deadline = 0, aborted = false;
function timeUp() {
  if ((++nodes & 1023) === 0 && Date.now() > deadline) aborted = true;
  return aborted;
}

function qsearch(b, side, alpha, beta, depth, ply) {
  if (timeUp()) return 0;
  // In check there is no "standing pat": every legal evasion must be searched,
  // and having none is checkmate (fixes B-03).
  if (isInCheck(b, side)) {
    const ev = orderMoves(b, legalMoves(b, side));
    if (ev.length === 0) return -MATE + ply;
    if (depth <= -4 || ply >= MAX_PLY) return evaluate(b) * (side === RED ? 1 : -1);
    for (const m of ev) {
      const c = makeMove(b, m);
      const sc = -qsearch(b, opp(side), -beta, -alpha, depth - 1, ply + 1);
      undoMove(b, m, c);
      if (aborted) return 0;
      if (sc >= beta) return beta;
      if (sc > alpha) alpha = sc;
    }
    return alpha;
  }
  const stand = evaluate(b) * (side === RED ? 1 : -1);
  if (depth <= 0) return stand;
  if (stand >= beta) return beta;
  if (stand > alpha) alpha = stand;
  const caps = orderMoves(b, pseudoMoves(b, side).filter((m) => b[m.ty][m.tx]));
  for (const m of caps) {
    const c = makeMove(b, m);
    if (isInCheck(b, side)) { undoMove(b, m, c); continue; }
    const sc = -qsearch(b, opp(side), -beta, -alpha, depth - 1, ply + 1);
    undoMove(b, m, c);
    if (aborted) return 0;
    if (sc >= beta) return beta;
    if (sc > alpha) alpha = sc;
  }
  return alpha;
}

function negamax(b, side, depth, alpha, beta, ply, qs) {
  if (timeUp()) return 0;
  if (depth <= 0) {
    // Check extension: a side in check at the horizon gets one more full ply,
    // so mates are never mistaken for a material score (fixes B-02).
    if (ply < MAX_PLY && isInCheck(b, side)) depth = 1;
    else return qs > 0 ? qsearch(b, side, alpha, beta, qs, ply) : evaluate(b) * (side === RED ? 1 : -1);
  }
  const moves = orderMoves(b, legalMoves(b, side));
  if (moves.length === 0) return -MATE + ply; // checkmated or stalemated: both lose
  for (const m of moves) {
    const c = makeMove(b, m);
    const sc = -negamax(b, opp(side), depth - 1, -beta, -alpha, ply + 1, qs);
    undoMove(b, m, c);
    if (aborted) return 0;
    if (sc >= beta) return beta;
    if (sc > alpha) alpha = sc;
  }
  return alpha;
}

/**
 * Iterative deepening search. Returns {fx,fy,tx,ty,score} or null.
 * cfg: {depth, time, noise, qs}
 */
export function searchBestMove(board, side, cfg, historyKeys = []) {
  const b = cloneBoard(board);
  // repetition awareness (B-04): count positions already seen in this game
  const seen = new Map();
  for (const k of historyKeys) seen.set(k, (seen.get(k) || 0) + 1);
  nodes = 0; aborted = false;
  const start = Date.now();
  deadline = start + cfg.time;
  const root = orderMoves(b, legalMoves(b, side));
  if (root.length === 0) return null;
  let best = { ...root[0], score: 0 };
  for (let depth = 1; depth <= cfg.depth; depth++) {
    const fullWindow = cfg.noise > 0; // exact scores per move so noise is meaningful
    let alpha = -INF, bestThis = null, bestScore = -INF;
    const scored = [];
    for (const m of root) {
      const c = makeMove(b, m);
      const key = seen.size ? positionKey(b, opp(side)) : null;
      // a third occurrence is a draw under this game's rules → score it as 0
      // (checkmate is judged before repetition, exactly like Game.checkEnd)
      const repeats = key && (seen.get(key) || 0) >= 2 && legalMoves(b, opp(side)).length > 0;
      let sc = repeats ? 0 : -negamax(b, opp(side), depth - 1, -INF, fullWindow ? INF : -alpha, 1, cfg.qs);
      undoMove(b, m, c);
      if (aborted) break;
      m.raw = sc;
      if (sc < MATE - 200) sc += (Math.random() - 0.5) * 2 * cfg.noise; // never blur a forced mate
      scored.push(m);
      if (sc > bestScore) { bestScore = sc; bestThis = m; }
      if (sc > alpha) alpha = sc;
    }
    if (aborted && depth > 1) break;
    if (bestThis) {
      best = { fx: bestThis.fx, fy: bestThis.fy, tx: bestThis.tx, ty: bestThis.ty, score: bestThis.raw, depth };
      root.splice(root.indexOf(bestThis), 1);
      root.unshift(bestThis); // principal move first next iteration
    }
    if (aborted) break;
    if (bestThis && bestThis.raw > MATE - 200) break; // found a mate
    if (Date.now() - start > cfg.time * 0.45) break; // next depth would not finish
  }
  best.nodes = nodes;
  best.ms = Date.now() - start;
  return best;
}
