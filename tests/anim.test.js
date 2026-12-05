// Unit tests for Uncle Wang's animation state machine (A-06)
import { AnimStateMachine, ANIM_STATES } from '../src/systems/animState.js';
let pass = 0, fail = 0;
const ok = (c, msg) => { if (c) pass++; else { fail++; console.log('  ✗', msg); } };

const REQUIRED = ['Idle', 'Fanning', 'Thinking', 'Reaching', 'Grabbing', 'Lifting', 'Moving', 'Placing', 'Releasing', 'Retracting', 'Laughing', 'Angry', 'Shocked', 'Drinking', 'TableFlip', 'Victory', 'Defeat'];
for (const s of REQUIRED) ok(ANIM_STATES.includes(s), `state ${s} exists`);

const a = new AnimStateMachine();
ok(a.state === 'Fanning', 'starts fanning');
a.setMood('think'); ok(a.state === 'Thinking', 'mood think → Thinking');
// ownership
ok(a.acquire('move'), 'move acquires the arm');
ok(!a.acquire('slap'), 'slap cannot steal the arm');
ok(!a.setAction('slap', 'Slapping'), 'non-owner cannot set an action');
ok(a.setAction('move', 'Reaching') && a.state === 'Reaching', 'action overrides mood');
for (const s of ['Grabbing', 'Lifting', 'Moving', 'Placing']) ok(a.setAction('move', s), `forward to ${s}`);
ok(!a.setAction('move', 'Lifting'), 'Placing → Lifting refused (never backwards)');
ok(a.state === 'Placing', 'still Placing');
ok(a.setAction('move', 'Releasing') && a.setAction('move', 'Retracting'), 'Releasing → Retracting');
ok(a.setAction('move', 'Reaching'), 'a new pick may restart at Reaching');
let threw = false; try { a.setAction('move', 'Dancing'); } catch { threw = true; }
ok(threw, 'unknown state throws');
ok(!a.release('slap'), 'non-owner cannot release');
ok(a.release('move') && a.state === 'Thinking' && a.owner === null, 'release returns to the mood state');
// moods
const moods = { idle: 'Fanning', laugh: 'Laughing', angry: 'Angry', shock: 'Shocked', sad: 'Defeat', victory: 'Victory' };
for (const [m, s] of Object.entries(moods)) { a.setMood(m); ok(a.state === s, `mood ${m} → ${s}`); }
// fan behaviour
a.setMood('idle'); const idle = a.fanParams();
a.setMood('think'); const think = a.fanParams();
a.setMood('angry'); const angry = a.fanParams();
a.setMood('shock'); const shock = a.fanParams();
a.setMood('sad'); const sad = a.fanParams();
ok(think.w > idle.w && angry.w > think.w, 'fan speed idle < thinking < angry');
ok(shock.w === 0 && shock.amp === null, 'shock decelerates to a stop and holds the angle');
ok(sad.amp < idle.amp && sad.w < idle.w, 'defeat lowers the fan (small, slow)');
ok(a.leftArmMode(0) === 'down', 'defeat: fan arm down');
ok(a.leftArmMode(0.6) === 'brace', 'defeat + far reach: brace wins (fan stays above the table)');
a.setMood('idle');
ok(a.leftArmMode(0.1) === 'fan', 'normal fanning when not leaning');
ok(a.leftArmMode(0.6) === 'brace', 'safe pose while the right arm reaches far');
a.acquire('flip'); a.setAction('flip', 'TableFlip');
ok(a.leftArmMode(0.9) === 'up', 'table flip: both arms up');
a.reset(); ok(a.state === 'Fanning' && a.owner === null, 'reset');

console.log(`anim: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
