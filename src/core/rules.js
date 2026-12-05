// ============================================================
// rules.js — Pure Xiangqi (中国象棋) rules engine. No Three.js here,
// so it can run inside the AI Web Worker and in Node unit tests.
// Board: board[y][x], x = 0..8 (files), y = 0..9 (ranks).
// Red (r) sits at y = 0..4 (the player), Black (b) at y = 5..9.
// ============================================================

export const RED = 'r';
export const BLACK = 'b';
export const COLS = 9;
export const ROWS = 10;

// Material values used by the AI and the score system
export const VALUES = { K: 10000, R: 900, N: 400, C: 450, A: 200, B: 200, P: 100 };

// Traditional characters: red and black use different glyphs
export const NAMES = {
  r: { K: '帅', A: '仕', B: '相', N: '傌', R: '俥', C: '炮', P: '兵' },
  b: { K: '将', A: '士', B: '象', N: '馬', R: '車', C: '砲', P: '卒' },
};

export const TYPE_NAMES_EN = {
  K: 'General', A: 'Advisor', B: 'Elephant', N: 'Horse', R: 'Chariot', C: 'Cannon', P: 'Soldier',
};

const ORTH = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
// [dx, dy, legX, legY] — the horse is blocked if the "leg" square is occupied (蹩马腿)
const KNIGHT = [
  [1, 2, 0, 1], [-1, 2, 0, 1], [1, -2, 0, -1], [-1, -2, 0, -1],
  [2, 1, 1, 0], [2, -1, 1, 0], [-2, 1, -1, 0], [-2, -1, -1, 0],
];

export const opp = (s) => (s === RED ? BLACK : RED);
export const inBoard = (x, y) => x >= 0 && x < COLS && y >= 0 && y < ROWS;
export const inPalace = (x, y, s) => x >= 3 && x <= 5 && (s === RED ? y <= 2 : y >= 7);
// true when rank y is on side s's own half (before the river)
export const ownHalf = (y, s) => (s === RED ? y <= 4 : y >= 5);

export function createInitialBoard() {
  const b = Array.from({ length: ROWS }, () => Array(COLS).fill(null));
  let id = 0;
  const back = ['R', 'N', 'B', 'A', 'K', 'A', 'B', 'N', 'R'];
  for (let x = 0; x < 9; x++) {
    b[0][x] = { id: id++, t: back[x], s: RED };
    b[9][x] = { id: id++, t: back[x], s: BLACK };
  }
  for (const x of [1, 7]) {
    b[2][x] = { id: id++, t: 'C', s: RED };
    b[7][x] = { id: id++, t: 'C', s: BLACK };
  }
  for (const x of [0, 2, 4, 6, 8]) {
    b[3][x] = { id: id++, t: 'P', s: RED };
    b[6][x] = { id: id++, t: 'P', s: BLACK };
  }
  return b;
}

export const cloneBoard = (b) => b.map((row) => row.map((p) => (p ? { ...p } : null)));

function push(b, moves, fx, fy, tx, ty, side) {
  if (!inBoard(tx, ty)) return;
  const q = b[ty][tx];
  if (q && q.s === side) return;
  moves.push({ fx, fy, tx, ty });
}

/** All moves of one piece, ignoring whether they leave the own general in check. */
export function pieceMoves(b, x, y, moves = []) {
  const p = b[y][x];
  if (!p) return moves;
  const s = p.s;
  switch (p.t) {
    case 'K':
      for (const [dx, dy] of ORTH) if (inPalace(x + dx, y + dy, s)) push(b, moves, x, y, x + dx, y + dy, s);
      break;
    case 'A':
      for (const [dx, dy] of DIAG) if (inPalace(x + dx, y + dy, s)) push(b, moves, x, y, x + dx, y + dy, s);
      break;
    case 'B':
      for (const [dx, dy] of DIAG) {
        const tx = x + 2 * dx, ty = y + 2 * dy;
        if (!inBoard(tx, ty) || !ownHalf(ty, s)) continue; // elephants cannot cross the river
        if (b[y + dy][x + dx]) continue; // blocked "elephant eye" (塞象眼)
        push(b, moves, x, y, tx, ty, s);
      }
      break;
    case 'N':
      for (const [dx, dy, lx, ly] of KNIGHT) {
        const tx = x + dx, ty = y + dy;
        if (!inBoard(tx, ty)) continue;
        if (b[y + ly][x + lx]) continue; // hobbled horse (蹩马腿)
        push(b, moves, x, y, tx, ty, s);
      }
      break;
    case 'R':
      for (const [dx, dy] of ORTH) {
        let tx = x + dx, ty = y + dy;
        while (inBoard(tx, ty)) {
          const q = b[ty][tx];
          if (!q) moves.push({ fx: x, fy: y, tx, ty });
          else { if (q.s !== s) moves.push({ fx: x, fy: y, tx, ty }); break; }
          tx += dx; ty += dy;
        }
      }
      break;
    case 'C':
      for (const [dx, dy] of ORTH) {
        let tx = x + dx, ty = y + dy, jumped = false;
        while (inBoard(tx, ty)) {
          const q = b[ty][tx];
          if (!jumped) {
            if (!q) moves.push({ fx: x, fy: y, tx, ty });
            else jumped = true; // found the "screen" (炮架)
          } else if (q) {
            if (q.s !== s) moves.push({ fx: x, fy: y, tx, ty });
            break;
          }
          tx += dx; ty += dy;
        }
      }
      break;
    case 'P': {
      const fwd = s === RED ? 1 : -1;
      push(b, moves, x, y, x, y + fwd, s);
      if (!ownHalf(y, s)) { // crossed the river: may also move sideways
        push(b, moves, x, y, x - 1, y, s);
        push(b, moves, x, y, x + 1, y, s);
      }
      break;
    }
  }
  return moves;
}

export function pseudoMoves(b, side) {
  const moves = [];
  for (let y = 0; y < ROWS; y++)
    for (let x = 0; x < COLS; x++) {
      const p = b[y][x];
      if (p && p.s === side) pieceMoves(b, x, y, moves);
    }
  return moves;
}

export function findKing(b, s) {
  const y0 = s === RED ? 0 : 7;
  for (let y = y0; y < y0 + 3; y++)
    for (let x = 3; x <= 5; x++) {
      const p = b[y][x];
      if (p && p.t === 'K' && p.s === s) return { x, y };
    }
  return null;
}

/** Is side s's general attacked? Includes the "flying general" rule (将帅不能照面). */
export function isInCheck(b, s) {
  const k = findKing(b, s);
  if (!k) return true;
  const o = opp(s);
  const { x, y } = k;
  // Lines: chariots, facing general, cannons
  for (const [dx, dy] of ORTH) {
    let tx = x + dx, ty = y + dy, screen = false;
    while (inBoard(tx, ty)) {
      const q = b[ty][tx];
      if (q) {
        if (!screen) {
          if (q.s === o && (q.t === 'R' || (q.t === 'K' && dx === 0))) return true;
          screen = true;
        } else {
          if (q.s === o && q.t === 'C') return true;
          break;
        }
      }
      tx += dx; ty += dy;
    }
  }
  // Horses: look from the king backwards to each possible horse square
  for (const [dx, dy, lx, ly] of KNIGHT) {
    const nx = x - dx, ny = y - dy;
    if (!inBoard(nx, ny)) continue;
    const q = b[ny][nx];
    if (q && q.s === o && q.t === 'N' && !b[ny + ly][nx + lx]) return true;
  }
  // Soldiers
  const fwd = o === RED ? 1 : -1;
  if (inBoard(x, y - fwd)) {
    const q = b[y - fwd][x];
    if (q && q.s === o && q.t === 'P') return true;
  }
  for (const sx of [x - 1, x + 1]) {
    if (!inBoard(sx, y)) continue;
    const q = b[y][sx];
    if (q && q.s === o && q.t === 'P' && !ownHalf(y, o)) return true;
  }
  return false;
}

export function makeMove(b, m) {
  const cap = b[m.ty][m.tx];
  b[m.ty][m.tx] = b[m.fy][m.fx];
  b[m.fy][m.fx] = null;
  return cap;
}

export function undoMove(b, m, cap) {
  b[m.fy][m.fx] = b[m.ty][m.tx];
  b[m.ty][m.tx] = cap || null;
}

/** Move is legal if it does not leave the mover's own general in check. */
export function isLegal(b, m, side) {
  const cap = makeMove(b, m);
  const ok = !isInCheck(b, side);
  undoMove(b, m, cap);
  return ok;
}

export function legalMoves(b, side) {
  return pseudoMoves(b, side).filter((m) => isLegal(b, m, side));
}

export function legalMovesFrom(b, x, y) {
  const p = b[y][x];
  if (!p) return [];
  return pieceMoves(b, x, y, []).filter((m) => isLegal(b, m, p.s));
}

/**
 * Status for the side to move. In Xiangqi, having no legal move is a LOSS
 * whether or not you are in check (困毙 = stalemate also loses).
 */
export function gameStatus(b, sideToMove) {
  const moves = legalMoves(b, sideToMove);
  const check = isInCheck(b, sideToMove);
  if (moves.length === 0) return { over: true, winner: opp(sideToMove), reason: check ? 'checkmate' : 'stalemate', check };
  return { over: false, check };
}

/** Compact string of a position — used for threefold repetition. */
export function positionKey(b, sideToMove) {
  let s = sideToMove;
  for (let y = 0; y < ROWS; y++)
    for (let x = 0; x < COLS; x++) {
      const p = b[y][x];
      s += p ? (p.s === RED ? p.t : p.t.toLowerCase()) : '.';
    }
  return s;
}

export function perft(b, side, depth) {
  if (depth === 0) return 1;
  let n = 0;
  for (const m of legalMoves(b, side)) {
    const c = makeMove(b, m);
    n += perft(b, opp(side), depth - 1);
    undoMove(b, m, c);
  }
  return n;
}
