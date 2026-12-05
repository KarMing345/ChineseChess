// Phase 2 regression tests for scoring (B-01), timing (B-09/B-10) and tween cancellation (B-11).
import { ScoreBook, SCORE_RULES } from '../src/core/scoring.js';
import { MatchClock } from '../src/core/clock.js';
import { Tweens } from '../src/systems/tween.js';

let pass = 0, fail = 0;
const ok = (c, n, x = '') => { if (c) pass++; else { fail++; console.log('FAIL', n, x); } };

// ---------------- B-01: hints / undos are charged exactly once
{
  const s = new ScoreBook();
  s.recordCapture('r', 'R'); // +90
  s.useHint(); // −30
  ok(s.live === 60, 'live score after a capture and a hint', s.live);
  const f = s.final('win', 2, 100);
  ok(f.hintPenalty === 30 && f.total === 90 - 30 + 1000 + 250, 'final counts the hint once', JSON.stringify(f));
  // the old bug: final = live − hints*30 again
  ok(f.total !== 60 - 30 + 1000 + 250, 'no double deduction');
}
{
  const s = new ScoreBook();
  s.recordCapture('r', 'C'); // +45
  s.recordCapture('b', 'R'); // −45
  s.useUndo(); s.revertCapture('b', 'R'); s.revertCapture('r', 'C'); // undo both plies
  ok(s.live === 0 && s.undos === 1, 'undo reverses the two captures and charges one undo', `${s.live} ${s.undos}`);
  const f = s.final('lose', 3, 50);
  ok(f.undoPenalty === 20 && f.total === 0 && f.winBonus === 0 && f.timeBonus === 0, 'loss: no bonuses, penalty listed once', JSON.stringify(f));
}
{
  // a hint taken AFTER a capture must survive an undo (old code restored a stale score snapshot)
  const s = new ScoreBook();
  s.recordCapture('r', 'R'); s.useHint(); s.useUndo(); s.revertCapture('r', 'R');
  ok(s.live === 0 && s.hintPenalty === 30 && s.undoPenalty === 20, 'hint penalty is not erased by undo', JSON.stringify(s));
  ok(s.final('win', 1, 0).total === 500 + 300 - 50, 'final with hint+undo');
}
ok(SCORE_RULES.hint === 30 && SCORE_RULES.undo === 20, 'documented penalty values');

// ---------------- B-09: real time, not frame time
{
  const c = new MatchClock(60);
  for (let i = 0; i < 10; i++) c.tick(0.2, true, true); // 5 FPS for 2 s
  ok(Math.abs(c.move - 2) < 1e-9, 'low FPS still counts full real time', c.move);
  c.tick(0.5, false, true); // paused
  ok(Math.abs(c.total - 2) < 1e-9, 'paused time is not counted', c.total);
  c.tick(30, true, true); // laptop slept 30 s: capped
  ok(Math.abs(c.move - 3) < 1e-9, 'huge gaps capped at 1 s', c.move);
  c.tick(1, true, false); // AI's turn
  ok(Math.abs(c.move - 3) < 1e-9 && Math.abs(c.total - 4) < 1e-9, 'AI turn counts match time but not the move clock');
}
// ---------------- B-10: undo cannot refresh the move clock
{
  const c = new MatchClock(45);
  c.tick(1, true, true); c.tick(1, true, true);
  // (undo does NOT call startPlayerTurn)
  ok(c.move === 2 && c.remaining === 43, 'undo keeps the used time');
  c.startPlayerTurn();
  ok(c.move === 0 && !c.expired, 'only a new turn resets the move clock');
  for (let i = 0; i < 46; i++) c.tick(1, true, true);
  ok(c.expired && c.remaining === 0, 'expires after the limit');
  const u = new MatchClock(0);
  u.tick(999, true, true);
  ok(!u.expired && u.remaining === Infinity, 'unlimited levels never expire');
}

// ---------------- B-11: cancelled tweens settle their promises
{
  const t = new Tweens();
  let settled = null;
  const p = t.to(1, () => {}).then((done) => { settled = done; });
  const w = t.wait(5).then((done) => done);
  t.update(0.5);
  t.clear();
  await p;
  ok(settled === false, 'cleared tween resolves with false (not left pending)');
  ok((await w) === false, 'cleared wait resolves with false');
  let done2 = null;
  t.to(0.1, () => {}).then((d) => { done2 = d; });
  t.update(0.2);
  await Promise.resolve(); await Promise.resolve();
  ok(done2 === true, 'completed tween resolves with true');
  ok(t.list.length === 0, 'no tweens left after completion');
}

console.log(`logic tests: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
