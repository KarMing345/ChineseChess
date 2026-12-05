// Node tests for the UI data layer: tutorial positions, i18n table, settings store
import { STEPS, goalMet } from '../src/ui/tutorial.js';
import { I18N_TABLE, t, setLang } from '../src/ui/i18n.js';
import { Settings, DEFAULTS } from '../src/ui/settings.js';
import { legalMoves, legalMovesFrom, makeMove, cloneBoard, findKing, isInCheck, RED, BLACK } from '../src/core/rules.js';
let pass = 0, fail = 0;
const ok = (c, msg) => { if (c) pass++; else { fail++; console.log('  ✗', msg); } };

// ---- tutorial: every position is legal and its goal is reachable in one move
for (const s of STEPS) {
  const b = s.board();
  ok(findKing(b, RED) && findKing(b, BLACK), `${s.id}: both kings present`);
  ok(!isInCheck(b, RED), `${s.id}: red not in check at start`);
  if (s.goal.on !== 'move') continue;
  let solvable = false;
  for (const m of legalMoves(b, RED)) {
    const piece = b[m.fy][m.fx].t, captured = b[m.ty][m.tx];
    const after = cloneBoard(b); makeMove(after, m);
    if (goalMet(s, { on: 'move', piece, captured, board: after })) { solvable = true; break; }
  }
  ok(solvable, `${s.id}: goal reachable in one move`);
}
const byId = Object.fromEntries(STEPS.map((s) => [s.id, s]));
{ // hobbled horse: the two upward jumps are blocked by the soldier in front
  const b = byId.horse.board(); const to = legalMovesFrom(b, 4, 3).map((m) => `${m.tx},${m.ty}`);
  ok(!to.includes('3,5') && !to.includes('5,5'), 'horse: upward jumps hobbled');
  ok(to.length >= 4, 'horse: other jumps available');
}
{ // elephant eye: (4,2) blocked by the advisor on (3,1); (0,2) open
  const b = byId.elephant.board(); const to = legalMovesFrom(b, 2, 0).map((m) => `${m.tx},${m.ty}`);
  ok(!to.includes('4,2') && to.includes('0,2'), 'elephant: eye blocked one way only');
}
{ // cannon: can capture the chariot over the screen, cannot "shoot" without one
  const b = byId.cannon.board(); const to = legalMovesFrom(b, 4, 2).map((m) => `${m.tx},${m.ty}`);
  ok(to.includes('4,8'), 'cannon: captures over the screen');
  ok(!to.includes('4,5'), 'cannon: cannot capture/land on its own screen');
}
{ // mate exists and a non-mating move is rejected
  const s = byId.mate; const b = s.board();
  const after = cloneBoard(b); makeMove(after, { fx: 8, fy: 1, tx: 8, ty: 9 });
  ok(goalMet(s, { on: 'move', piece: 'R', captured: null, board: after }), 'mate: R to the back rank mates');
  const after2 = cloneBoard(b); makeMove(after2, { fx: 8, fy: 1, tx: 8, ty: 2 });
  ok(!goalMet(s, { on: 'move', piece: 'R', captured: null, board: after2 }), 'mate: a quiet move is not mate');
}
ok(goalMet(byId.help, { on: 'action', act: 'hint' }) && !goalMet(byId.help, { on: 'action', act: 'view' }), 'help step: hint/undo only');
ok(STEPS.length === 10, '10 tutorial steps');

// ---- i18n: every entry has both languages, placeholders survive
for (const [k, v] of Object.entries(I18N_TABLE)) ok(Array.isArray(v) && v.length === 2 && v[0] && v[1], `i18n ${k} has zh + en`);
setLang('en'); ok(t('hud.level', { n: 3 }) === 'Level 3', 'en placeholder');
setLang('zh'); ok(t('hud.level', { n: 3 }) === '第 3 关', 'zh placeholder');
ok(t('no.such.key') === 'no.such.key', 'unknown key visible');

// ---- settings: defaults, validation, persistence, listeners, corrupt data
const mem = () => { const m = {}; return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, m }; };
const st = mem();
const s1 = new Settings(st);
ok(s1.get('lang') === DEFAULTS.lang && s1.get('master') === DEFAULTS.master, 'defaults');
let heard = null; s1.onChange((k, v) => { heard = [k, v]; });
ok(s1.set('master', 0.3) && heard[0] === 'master' && heard[1] === 0.3, 'set + listener');
ok(!s1.set('master', 'loud'), 'wrong type rejected');
s1.set('music', 7); ok(s1.get('music') === 1, 'volume clamped to 0..1');
s1.set('lang', 'en'); s1.set('voiceOn', false);
const s2 = new Settings(st);
ok(s2.get('lang') === 'en' && s2.get('voiceOn') === false && s2.get('master') === 0.3, 'persisted across reload');
let threw = false; try { s1.set('nope', 1); } catch { threw = true; } ok(threw, 'unknown setting throws');
const bad = mem(); bad.setItem('xq3d.settings', '{not json'); ok(new Settings(bad).get('lang') === 'zh', 'corrupt data → defaults');
s2.reset(); ok(new Settings(st).get('lang') === 'zh', 'reset');

console.log(`ui: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
