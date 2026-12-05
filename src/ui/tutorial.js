// ============================================================
// tutorial.js — interactive tutorial (U-04). Uncle Wang is the tutor.
// Each step loads a small position and waits for the player to DO the
// thing (select, move, capture, hobbled horse, elephant eye, cannon screen,
// check, checkmate, hint/undo, camera). Skippable at any time.
// The positions are pure data (tested in Node: tests/tutorial.test.js).
// ============================================================
import { RED, BLACK, isInCheck, gameStatus, createInitialBoard } from '../core/rules.js';
import { getLang } from './i18n.js';

/** build a board from [x, y, side, type] entries (ids from 200 up so they never clash) */
export function makeBoard(list) {
  const b = Array.from({ length: 10 }, () => Array(9).fill(null));
  list.forEach(([x, y, s, tp], i) => { b[y][x] = { id: 200 + i, s, t: tp }; });
  return b;
}

const K = (x, y, s) => [x, y, s, 'K'];

export const STEPS = [
  {
    id: 'select',
    title: ['选子', 'Select a piece'],
    text: ['点击任意一枚<b>红色</b>棋子把它选中。你执红，红方先走。', 'Click any <b>red</b> piece to select it. You play Red, and Red moves first.'],
    uncle: ['先点一个红色的。黑的是我的，别乱摸。', "Click a red one. The black ones are mine — hands off."],
    board: () => createInitialBoard(),
    goal: { on: 'select' },
  },
  {
    id: 'move',
    title: ['合法走法', 'Legal moves'],
    text: ['选中后，<b>圆点</b>就是这枚棋子能去的地方。点一个圆点走一步。', 'Once selected, the <b>dots</b> show where the piece may go. Click a dot to move.'],
    uncle: ['圆点就是能走的地方，又不是让你数芝麻。', "Dots mean you can go there. It's not a sesame-counting contest."],
    board: () => createInitialBoard(),
    goal: { on: 'move' },
  },
  {
    id: 'capture',
    title: ['吃子', 'Capturing'],
    text: ['走到对方棋子所在的点就是吃子。<b>准星</b>标记表示可以吃。用车吃掉黑马。', 'Moving onto an enemy piece captures it. A <b>crosshair</b> marks a capture. Take the black horse with your chariot.'],
    uncle: ['吃我的马？你敢！……好吧你敢。', 'Take my horse? You wouldn’t dare! …Fine, you would.'],
    board: () => makeBoard([K(4, 0, RED), K(3, 9, BLACK), [1, 3, RED, 'R'], [1, 7, BLACK, 'N']]),
    goal: { on: 'move', capture: true },
  },
  {
    id: 'horse',
    title: ['马走日，蹩马腿', 'Horse & the hobbled leg'],
    text: ['马先直走一步再斜走一步（"日"字）。如果紧挨着的那一点有子，那个方向就走不了——这叫<b>蹩马腿</b>。选中马看看哪些点没有了，然后走一步。', 'The horse goes one step straight then one diagonally. If the point right next to it is occupied, that direction is blocked — the <b>hobbled leg</b>. Select the horse, see which points vanished, then move it.'],
    uncle: ['马腿被别住了还想跳？做梦。', 'Leg’s blocked and you still want to jump? Dream on.'],
    board: () => makeBoard([K(3, 0, RED), K(5, 9, BLACK), [4, 3, RED, 'N'], [4, 4, RED, 'P']]),
    goal: { on: 'move', piece: 'N' },
  },
  {
    id: 'elephant',
    title: ['相飞田，塞象眼', 'Elephant & its eye'],
    text: ['相斜走两步（"田"字），不能过河。田字中心有子就走不了——<b>塞象眼</b>。这里右上方的象眼被堵住了，走一步相。', 'The elephant moves exactly two points diagonally and never crosses the river. If the middle point is occupied it is blocked — the <b>elephant eye</b>. Its upper-right eye is blocked here; move the elephant.'],
    uncle: ['象眼被塞，象就瞎了，跟我没戴眼镜一样。', 'Block the eye and the elephant is blind. Like me without my glasses.'],
    board: () => makeBoard([K(4, 0, RED), K(3, 9, BLACK), [2, 0, RED, 'B'], [3, 1, RED, 'A']]),
    goal: { on: 'move', piece: 'B' },
  },
  {
    id: 'cannon',
    title: ['炮打隔子', 'Cannon over a screen'],
    text: ['炮平时像车一样走，但<b>吃子必须隔着恰好一个棋子</b>（炮架）。隔着中间的兵，吃掉黑车。', 'A cannon moves like a chariot, but <b>captures only by jumping exactly one piece</b> (the screen). Jump the soldier and take the black chariot.'],
    uncle: ['炮要隔一个棋子才能吃人，你以为它是狙击枪啊？', 'A cannon needs a screen to capture. You think it’s a sniper rifle?'],
    board: () => makeBoard([K(3, 0, RED), K(5, 9, BLACK), [4, 2, RED, 'C'], [4, 5, RED, 'P'], [4, 8, BLACK, 'R']]),
    goal: { on: 'move', capture: true, piece: 'C' },
  },
  {
    id: 'check',
    title: ['将军', 'Check'],
    text: ['直接威胁对方的将，就是<b>将军</b>。被将军的一方必须马上应将。用车将军。', 'Attacking the enemy General is <b>check</b>. The side in check must respond at once. Give check with your chariot.'],
    uncle: ['将军就将军，喊那么大声干嘛？', 'Check is check. No need to shout.'],
    board: () => makeBoard([K(3, 0, RED), K(4, 9, BLACK), [0, 5, RED, 'R']]),
    goal: { on: 'move', check: true },
  },
  {
    id: 'mate',
    title: ['将死', 'Checkmate'],
    text: ['将军以后对方无路可走，就是<b>将死</b>，你赢了。一辆车封住第二横线，另一辆车去底线将死老王。', 'Check with no escape is <b>checkmate</b> — you win. One chariot already holds the second rank; bring the other to the back rank for mate.'],
    uncle: ['……这一步我没看见。不算！', '…I didn’t see that one. It doesn’t count!'],
    board: () => makeBoard([K(3, 0, RED), K(4, 9, BLACK), [0, 8, RED, 'R'], [8, 1, RED, 'R']]),
    goal: { on: 'move', mate: true },
  },
  {
    id: 'help',
    title: ['提示与悔棋', 'Hint & undo'],
    text: ['卡住了就按<b>提示</b>（H），走错了可以<b>悔棋</b>（U）。正式对局里提示 −30 分、悔棋 −20 分，第 5 关不能悔棋。现在按一次提示或悔棋。', 'Stuck? Press <b>Hint</b> (H). Regret a move? <b>Undo</b> (U). In real matches a hint costs 30 points and an undo 20; level 5 has no undo. Press Hint or Undo now.'],
    uncle: ['不会就问，不丢人。悔棋嘛……真正的高手落子无悔。', 'Asking is no shame. Undo, though… a true master never takes a move back.'],
    board: () => createInitialBoard(),
    goal: { on: 'action', acts: ['hint', 'undo'] },
  },
  {
    id: 'camera',
    title: ['镜头', 'Camera'],
    text: ['按住鼠标拖动旋转镜头，滚轮缩放；按<b>视角</b>（V）在玩家、俯视、电影三个视角之间切换。现在切换一次视角。', 'Drag to orbit, wheel to zoom; <b>Camera</b> (V) cycles player, top-down and cinematic views. Switch the view once.'],
    uncle: ['换个角度，看看我英俊的脸。', 'Try another angle. Admire my handsome face.'],
    board: () => createInitialBoard(),
    goal: { on: 'action', acts: ['view'] },
  },
];

const L = (pair) => pair[getLang() === 'en' ? 1 : 0];

/** does `ev` satisfy the step's goal? ev: { on, move, piece, captured, board (after), act } */
export function goalMet(step, ev) {
  const g = step.goal;
  if (g.on !== ev.on) return false;
  if (g.on === 'action') return g.acts.includes(ev.act);
  if (g.on === 'select') return true;
  if (g.capture && !ev.captured) return false;
  if (g.piece && ev.piece !== g.piece) return false;
  if (g.check && !isInCheck(ev.board, BLACK)) return false;
  if (g.mate) { const st = gameStatus(ev.board, BLACK); if (!(st.over && st.winner === RED)) return false; }
  return true;
}

export class Tutorial {
  constructor(game) {
    this.g = game;
    this.i = -1;
    this.active = false;
    this.el = {
      root: document.getElementById('tutorial'), step: document.getElementById('tut-step'), title: document.getElementById('tut-title'),
      text: document.getElementById('tut-text'), uncle: document.getElementById('tut-uncle'), skip: document.getElementById('tut-skip'), next: document.getElementById('tut-next'),
    };
    this.el.skip.addEventListener('click', () => this.finish(true));
    this.el.next.addEventListener('click', () => { if (this.waitingNext) this.go(this.i + 1); });
  }

  start() { this.active = true; this.g.startTutorialMode(); this.go(0); }

  go(i) {
    if (i >= STEPS.length) { this.finish(false); return; }
    this.i = i;
    this.done = false;
    this.waitingNext = false;
    const s = STEPS[i];
    this.g.loadPosition(s.board());
    this.render();
    this.g.say([[s.uncle[0], s.uncle[1]]], 'smug', 4);
  }

  render() {
    const s = STEPS[this.i];
    const r = this.el;
    r.root.classList.remove('hidden', 'done');
    r.step.textContent = `${this.i + 1} / ${STEPS.length}`;
    r.title.textContent = L(s.title);
    r.text.innerHTML = L(s.text);
    r.uncle.textContent = (getLang() === 'en' ? 'Uncle: ' : '老王：') + L(s.uncle);
    r.skip.textContent = getLang() === 'en' ? 'Skip tutorial' : '跳过教学';
    r.next.textContent = this.waitingNext ? (this.i === STEPS.length - 1 ? (getLang() === 'en' ? 'Finish' : '完成') : (getLang() === 'en' ? 'Next ▸' : '下一步 ▸')) : (getLang() === 'en' ? 'Waiting for you…' : '等你操作…');
    r.next.disabled = !this.waitingNext;
  }

  /** the game reports what the player did */
  report(ev) {
    if (!this.active || this.waitingNext) return;
    const s = STEPS[this.i];
    if (!goalMet(s, ev)) {
      if (ev.on === 'move' && s.goal.on === 'move') { // a legal but different move: let them try again
        this.g.hud.toast(getLang() === 'en' ? 'Not quite — try again' : '差一点，再试一次', '', true, 1300);
        setTimeout(() => { if (this.active && STEPS[this.i] === s) this.g.loadPosition(s.board()); }, 900);
      }
      return;
    }
    this.waitingNext = true;
    this.el.root.classList.add('done');
    this.g.audio.select();
    this.render();
    this.el.next.focus();
  }

  finish(skipped) {
    this.active = false;
    this.el.root.classList.add('hidden');
    this.g.endTutorialMode(!skipped);
  }
}

export const TUTORIAL_STEPS = STEPS.length;
