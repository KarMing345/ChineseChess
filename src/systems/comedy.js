// ============================================================
// comedy.js — Phase 6 comedy systems that are pure logic (Node-tested):
//  • DialogueManager: priority, per-category cooldown and a short queue,
//    so important lines (check, mate, anti-cheat) are never drowned out
//    by chatter and the same joke is not repeated every second.
//  • BlameSystem: when things go badly Uncle blames something — never himself.
//  • AntiCheat: escalating reactions to stealing attempts (lines 1/2/3, achievement at 5, sign at 10).
//  • PokeCounter: repeated clicks on Uncle → escalating easter-egg lines.
// ============================================================

export const PRIORITY = { chatter: 0, react: 1, important: 2, critical: 3 };

export class DialogueManager {
  /** speak(line, dur) does the actual showing / voicing */
  constructor(speak, now = () => performance.now() / 1000) {
    this.speak = speak;
    this.now = now;
    this.until = 0; // current line is showing until this time
    this.curPri = -1;
    this.cool = {}; // category → time it may be used again
    this.queue = [];
  }

  /**
   * Request a line. Returns 'said' | 'queued' | 'dropped'.
   * opts: { pri, cat, cooldown (s), dur (s), queue (bool) }
   */
  say(line, { pri = PRIORITY.react, cat = null, cooldown = 0, dur = 2.6, queue = false } = {}) {
    const t = this.now();
    if (cat && this.cool[cat] > t && pri < PRIORITY.critical) return 'dropped';
    const busy = t < this.until;
    if (busy && pri < this.curPri) {
      if (queue && this.queue.length < 3) { this.queue.push({ line, pri, cat, cooldown, dur }); return 'queued'; }
      return 'dropped';
    }
    if (busy && pri === PRIORITY.chatter) return 'dropped'; // chatter never interrupts anything
    this._show(line, pri, cat, cooldown, dur, t);
    return 'said';
  }

  _show(line, pri, cat, cooldown, dur, t) {
    this.until = t + dur;
    this.curPri = pri;
    if (cat && cooldown) this.cool[cat] = t + cooldown;
    this.speak(line, dur);
  }

  /** call every frame: plays the next queued line when the current one has finished */
  update() {
    const t = this.now();
    if (t >= this.until) {
      this.curPri = -1;
      const next = this.queue.shift();
      if (next) this._show(next.line, next.pri, next.cat, next.cooldown, next.dur, t);
    }
  }

  clear() { this.queue.length = 0; this.until = 0; this.curPri = -1; this.cool = {}; }
}

// ---- blame: Uncle never makes mistakes; something else is always at fault
export const BLAME = [
  { id: 'sun', when: (c) => c.tod < 0.6, line: ['太阳太晃眼了，看不清！', 'The sun’s in my eyes!'] },
  { id: 'pigeon', when: (c) => c.pigeon, line: ['都怪这只鸽子，一直在我耳边咕咕咕！', 'It’s this pigeon — coo-cooing in my ear!'] },
  { id: 'tea', when: (c) => !c.teaUpright, line: ['茶都没了，我怎么思考？', 'No tea, no thinking. Simple as that.'] },
  { id: 'glasses', when: (c) => !c.glasses, line: ['眼镜被你弄掉了，这步不算！', 'You knocked my glasses off — that move doesn’t count!'] },
  { id: 'li', when: () => true, line: ['老李！你别在旁边喘气！', 'Li! Stop breathing so loudly over there!'] },
  { id: 'wind', when: () => true, line: ['风太大了，棋子自己滑过去的。', 'The wind blew my piece there. Honest.'] },
  { id: 'lantern', when: (c) => c.tod >= 0.6, line: ['这灯笼晃得我眼花！', 'These lanterns are making me dizzy!'] },
  { id: 'chair', when: () => true, line: ['这凳子不平，影响我发挥。', 'This stool is wobbly. It’s affecting my game.'] },
];

export class BlameSystem {
  constructor(rand = Math.random) { this.rand = rand; this.last = null; }
  /** pick an excuse that fits the situation and is not the one used last time */
  pick(ctx) {
    const ok = BLAME.filter((b) => b.when(ctx) && b.id !== this.last);
    const b = ok[Math.floor(this.rand() * ok.length)] || BLAME[4];
    this.last = b.id;
    return b;
  }
}

// ---- anti-cheat (stealing is visual only; the board never changes — see B-08)
export const ANTI_CHEAT = {
  1: ['年轻人，你的手是不是放错地方了？', 'Young one, is your hand perhaps in the wrong place?'],
  2: ['你当我老花眼啊？', 'You think I’m that long-sighted?'],
  3: ['这里是公园，不是赌场！', 'This is a park, not a casino!'],
  4: ['还来？我数着呢，第四次了。', 'Again? I’m counting. That’s four.'],
  5: ['好，你已经是公园通缉犯了。', 'Right. You are now the park’s Most Wanted.'],
  later: ['我盯着你呢。', 'I’m watching you.'],
  10: ['（掏出一块牌子）自己看！', '(pulls out a sign) Read it!'],
};
export function antiCheatReaction(n) {
  return {
    line: ANTI_CHEAT[n] || ANTI_CHEAT.later,
    achievement: n === 1 ? 'thief' : n === 5 ? 'wanted' : null,
    sign: n >= 10,
    stare: true, // he stops fanning and stares at your hand
  };
}

// ---- repeated clicks on Uncle
export const POKES = {
  3: ['干嘛？', 'What?'],
  5: ['你到底是来下棋，还是来检查我身体的？', 'Are you here to play chess, or to give me a check-up?'],
  8: ['再碰一下，我就收你茶位费。', 'Touch me once more and I’m charging you for the tea.'],
  12: ['（深呼吸）……我不跟小孩子计较。', '(deep breath)… I don’t argue with children.'],
};
export class PokeCounter {
  constructor(window = 6) { this.window = window; this.times = []; }
  /** register a poke at time t; returns the easter-egg line for this count, if any */
  poke(t) {
    this.times = this.times.filter((x) => t - x < this.window);
    this.times.push(t);
    return POKES[this.times.length] || null;
  }
}

// ---- extra comedy lines
export const COMEDY = {
  teaCrisis: [
    ['我的车可以给你吃，我的茶不可以动！', 'You can take my chariot. You can NOT touch my tea!'],
    ['这可是我泡了三个小时的龙井！', 'That’s Longjing I brewed for three hours!'],
  ],
  mentalAttack: [
    ['你这步棋，我孙子三岁就会了。', 'My grandson made that move when he was three.'],
    ['想好了吗？想好了再想想。', 'Sure about that? Think again.'],
    ['我先去买个菜，回来你还没走完吧？', 'I’ll pop out for groceries. You’ll still be thinking, right?'],
    ['这一步……很有勇气。', 'That move… very brave.'],
  ],
  l1Confident: [['第一关？我闭着眼都能赢。', 'Level one? I could win with my eyes closed.'], ['让你一个车都行。', 'I could spot you a chariot.']],
  l1Blunder: [['咦？我刚才走的是什么？', 'Huh? What did I just play?'], ['手滑，手滑！', 'Slip of the hand!']],
  l3Glasses: [['（推了推眼镜）有点东西。', '(adjusts glasses) Not bad.'], ['（捋胡子）嗯……', '(strokes beard) Hmm…']],
  l4Serious: [['……', '…'], ['认真了。', 'Now I’m serious.'], ['啪！', 'SLAM!']],
  l5Entrance: [
    ['年轻人，恭喜你解除了我的封印。', 'Young one, congratulations — you have broken my seal.'],
    ['接下来，是我四十年的功力。', 'What comes next is forty years of skill.'],
  ],
  referee: [['判决：菜就多练。', 'Verdict: practise more.']],
  pigeonCoo: [['咕？', 'Coo?'], ['咕咕咕！', 'Coo coo coo!']],
  flipBeats: [
    ['……', '…'],
    ['（站了起来）', '(stands up)'],
    ['（把茶杯挪到安全的地方）', '(moves the tea to safety)'],
    ['（卷起袖子……没有袖子）', '(rolls up his sleeves… he has no sleeves)'],
    ['（双手抓住桌边）', '(grips the table edge)'],
    ['这棋，没法下了！', 'This game is OVER!'],
  ],
};
