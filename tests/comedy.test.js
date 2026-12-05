// Node tests for the comedy logic (dialogue priority / cooldown / queue, blame, anti-cheat, pokes)
import { DialogueManager, PRIORITY, BlameSystem, antiCheatReaction, PokeCounter } from '../src/systems/comedy.js';
let pass = 0, fail = 0;
const ok = (c, msg) => { if (c) pass++; else { fail++; console.log('  ✗', msg); } };
let T = 0; const said = [];
const dm = new DialogueManager((l) => said.push(l), () => T);
ok(dm.say('a', { pri: PRIORITY.react, dur: 2 }) === 'said', 'first line said');
T = 0.5; ok(dm.say('chat', { pri: PRIORITY.chatter }) === 'dropped', 'chatter never interrupts');
ok(dm.say('low', { pri: PRIORITY.chatter, queue: true }) === 'queued', 'lower priority can queue');
ok(dm.say('check!', { pri: PRIORITY.important }) === 'said', 'important interrupts react');
T = 1; ok(dm.say('meh', { pri: PRIORITY.react }) === 'dropped', 'react cannot interrupt important');
T = 4; dm.update(); ok(said[said.length - 1] === 'low', 'queued line plays when free');
T = 10; dm.say('x', { cat: 'poke', cooldown: 5, dur: 1 });
T = 12; ok(dm.say('y', { cat: 'poke', cooldown: 5 }) === 'dropped', 'category cooldown');
ok(dm.say('z', { cat: 'poke', pri: PRIORITY.critical }) === 'said', 'critical ignores cooldown');
T = 20; ok(dm.say('w', { cat: 'poke' }) === 'said', 'cooldown expires');
dm.clear(); T = 20.1; ok(dm.say('after clear', { pri: PRIORITY.chatter }) === 'said', 'clear resets');
// blame never repeats twice in a row and fits the situation
const bs = new BlameSystem(() => 0);
const a = bs.pick({ tod: 0.2, pigeon: false, teaUpright: true, glasses: true }), b = bs.pick({ tod: 0.2, pigeon: false, teaUpright: true, glasses: true });
ok(a.id !== b.id, 'no immediate repeat');
ok(a.id === 'sun', 'daytime blame can be the sun');
const night = new BlameSystem(() => 0).pick({ tod: 1, pigeon: false, teaUpright: true, glasses: true });
ok(night.id !== 'sun', 'no sun at night');
const teaLess = []; const bt = new BlameSystem(() => 0.3); for (let i = 0; i < 20; i++) teaLess.push(bt.pick({ tod: 0.2, pigeon: false, teaUpright: false, glasses: true }).id);
ok(teaLess.includes('tea'), 'spilled tea becomes an excuse');
// anti-cheat escalation
ok(antiCheatReaction(1).line[0].includes('放错地方') && antiCheatReaction(1).achievement === 'thief', '1st attempt');
ok(antiCheatReaction(2).line[0].includes('老花眼'), '2nd attempt');
ok(antiCheatReaction(3).line[0].includes('赌场'), '3rd attempt');
ok(antiCheatReaction(5).achievement === 'wanted', '5th → 公园通缉犯');
ok(!antiCheatReaction(9).sign && antiCheatReaction(10).sign && antiCheatReaction(14).sign, '10th → sign');
ok(antiCheatReaction(3).stare, 'he stares at your hand');
// pokes
const pc = new PokeCounter(6); const got = [];
for (let i = 0; i < 9; i++) got.push(pc.poke(i * 0.5));
ok(got[4] && got[4][0].includes('检查我身体'), '5 quick pokes → check-up line');
ok(got[7] && got[7][0].includes('茶位费'), '8 quick pokes → tea charge line');
const pc2 = new PokeCounter(6); for (let i = 0; i < 4; i++) pc2.poke(i * 3);
ok(pc2.poke(12.5) === null, 'slow pokes do not escalate');
console.log(`comedy: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
