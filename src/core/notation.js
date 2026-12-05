// Traditional Chinese move notation, e.g. 炮二平五, 马8进7, 前车进三
import { NAMES, RED } from './rules.js';

const CN = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];

export function moveToNotation(b, m) {
  const p = b[m.fy][m.fx];
  if (!p) return '?';
  const red = p.s === RED;
  // Red counts files 九..一 from its left; Black counts 1..9 from its own right
  const file = (x) => (red ? CN[8 - x] : String(x + 1));
  const num = (n) => (red ? CN[n - 1] : String(n));
  const name = NAMES[p.s][p.t];

  // Two identical pieces on one file → 前 / 后 (front / back)
  const same = [];
  for (let y = 0; y < 10; y++) {
    const q = b[y][m.fx];
    if (q && q.s === p.s && q.t === p.t) same.push(y);
  }
  let head;
  if (same.length > 1) {
    same.sort((a, c) => (red ? c - a : a - c)); // front-most first
    const i = same.indexOf(m.fy);
    const labels = same.length === 2 ? ['前', '后'] : ['前', '中', '后', '四', '五'];
    head = labels[i] + name;
  } else head = name + file(m.fx);

  const fwd = red ? m.ty - m.fy : m.fy - m.ty;
  if (fwd === 0) return head + '平' + file(m.tx);
  const act = fwd > 0 ? '进' : '退';
  const diagonalMover = p.t === 'N' || p.t === 'B' || p.t === 'A';
  return head + act + (diagonalMover ? file(m.tx) : num(Math.abs(fwd)));
}
