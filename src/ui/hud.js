// ============================================================
// hud.js — HTML HUD + screen manager (W13 / W14).
// Layout: top bar (level, turn, AI state, timer, score, pause) · left drawer
// (captures, situation, Uncle's composure, marker legend) · right drawer
// (move list) · bottom bar (Undo, Hint, Camera, Settings + extras).
// One language at a time (i18n), SVG icons, ARIA live regions.
// ============================================================
import { NAMES } from '../core/rules.js';
import { t, pickLang, getLang } from './i18n.js';

const $ = (id) => document.getElementById(id);
const SCREENS = ['start', 'lan', 'levels', 'achievements', 'settings', 'about', 'help', 'pause', 'over', 'lan-result'];

export class Hud {
  constructor() {
    this.el = {
      hud: $('hud'), turnText: $('hud-turn-text'), chip: document.querySelector('#hud-turn .chip'), ai: $('hud-ai'),
      level: $('hud-level'), levelTitle: $('hud-level-title'), levelName: $('hud-level-name'), time: $('hud-time'), clock: $('hud-clock'), clockWrap: $('hud-clock-wrap'),
      score: $('hud-score'), best: $('hud-best'), capsR: $('caps-r'), capsB: $('caps-b'), moves: $('movelist'),
      toast: $('toast'), bubble: $('bubble'), music: $('btn-music'), voice: $('btn-voice'), undo: $('btn-undo'),
      check: $('check-banner'), checkText: $('check-text'), status: $('hud-status'), sitFill: $('sit-fill'), sitText: $('sit-text'),
      li: $('bubble-li'), anger: $('anger'), angerFill: $('anger-fill'), angerLabel: $('anger-label'),
      flash: $('flash'), ach: $('ach-pop'), free: $('btn-free'), freehint: $('freehint'),
    };
    this.screens = SCREENS.reduce((o, k) => ((o[k] = $('screen-' + k)), o), {});
    this.current = null;
    this._toastT = null;
    this.bubbleT = 0;
    this.liT = 0;
    this._achQ = [];
    this._statusT = null;
    // drawers (small screens): the panels slide in instead of being hidden (U-06)
    for (const [btn, side] of [['btn-drawer-left', 'side-left'], ['btn-drawer-right', 'side-right']]) {
      const b = $(btn), s = $(side);
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        const open = !s.classList.contains('open');
        document.querySelectorAll('.side.open').forEach((o) => o.classList.remove('open'));
        document.querySelectorAll('.drawers .ib').forEach((o) => o.setAttribute('aria-expanded', 'false'));
        s.classList.toggle('open', open);
        b.setAttribute('aria-expanded', String(open));
      });
    }
  }

  show(name) {
    this.current = name;
    for (const [k, el] of Object.entries(this.screens)) el.classList.toggle('hidden', k !== name);
    if (name) { // move keyboard focus into the screen (Nielsen #3 user control, accessibility)
      const scr = this.screens[name];
      const f = scr && scr.querySelector('.mi:not(:disabled), .btn.primary, button:not(:disabled), select, input');
      if (f) setTimeout(() => f.focus({ preventScroll: true }), 30);
    }
  }
  hideScreens() { this.show(null); }
  showHud(v) { this.el.hud.classList.toggle('hidden', !v); }

  setTurn(side, thinking = false) {
    this.side = side; this.thinking = thinking;
    this.el.chip.className = 'chip ' + (side === 'r' ? 'red' : 'black');
    if (this.lan) {
      this.el.turnText.textContent = t(`lan.side.${side}`);
      this.el.ai.textContent = t(thinking ? 'lan.moving' : side === this.lan.side ? 'hud.yourMove' : 'lan.theirMove');
      return;
    }
    this.el.turnText.textContent = side === 'r' ? t('hud.you') : t('hud.uncle');
    this.el.ai.textContent = side === 'r' ? t('hud.yourMove') : thinking ? t('hud.thinking') : t('hud.moving');
  }
  setLevel(n, cfg, undoAllowed = true) {
    this.lv = n;
    this.el.level.textContent = n;
    this.el.levelTitle.textContent = t('hud.level', { n });
    this.el.levelName.textContent = t(`lv${n}.name`);
    if (this.el.undo) this.el.undo.disabled = !undoAllowed;
  }
  setLan(lan) {
    this.lan = lan;
    this.el.hud.classList.toggle('lan', !!lan);
    const button = this.el.hud.querySelector('[data-act="pause"]');
    button.dataset.i18nLabel = lan ? 'lan.leave' : 'hud.pause';
    button.title = t(button.dataset.i18nLabel);
    button.setAttribute('aria-label', button.title);
    for (const [element, lanKey, soloKey] of [
      [this.el.capsR, 'lan.captured.r', 'hud.capturedYou'],
      [this.el.capsB, 'lan.captured.b', 'hud.capturedUncle'],
    ]) {
      const title = element.previousElementSibling;
      title.dataset.i18n = lan ? lanKey : soloKey;
      title.textContent = t(title.dataset.i18n);
    }
    if (!lan) return;
    this.el.level.textContent = '2P';
    this.el.levelTitle.textContent = t('lan.room', { code: lan.code });
    this.el.levelName.textContent = t('lan.you', { side: t(`lan.side.${lan.side}`) });
  }
  setScore(s) { this.el.score.textContent = Math.round(s); }
  setBest(s) { this.el.best.textContent = Math.round(s); }
  setTime(sec) { const s = fmt(sec); if (this._time !== s) { this._time = s; this.el.time.textContent = s; } }
  setClock(remain, limit) {
    if (!limit) { this.el.clockWrap.style.display = 'none'; return; }
    this.el.clockWrap.style.display = '';
    const s = remain == null ? '—' : Math.ceil(remain) + 's';
    if (this._clock !== s) { this._clock = s; this.el.clock.textContent = s; }
    this.el.clock.classList.toggle('warn', remain != null && remain < 10);
  }

  /** persistent check warning — stays until the check is resolved (U-02). who: null | 'r' (you are in check) | 'b' */
  setCheck(who) {
    this.checkWho = who;
    this.el.check.classList.toggle('hidden', !who);
    if (who) this.el.checkText.textContent = this.lan
      ? t('lan.check', { side: t(`lan.side.${who}`) })
      : t(who === 'r' ? 'hud.check' : 'hud.checkUncle');
  }

  /** short status line (selection info etc.) */
  setStatus(text, ms = 0) {
    this.el.status.textContent = text || '';
    clearTimeout(this._statusT);
    if (ms) this._statusT = setTimeout(() => { this.el.status.textContent = ''; }, ms);
  }

  /** material balance from the player's point of view (positive = you are ahead) */
  setSituation(diff) {
    const w = 50 + Math.max(-45, Math.min(45, diff / 40));
    this.el.sitFill.style.width = w + '%';
    const n = Math.round(Math.abs(diff) / 10);
    this.el.sitText.textContent = n < 3 ? t('sit.even') : diff > 0 ? t('sit.ahead', { n }) : t('sit.behind', { n });
  }

  addCaptured(piece, byRed) {
    const d = document.createElement('div');
    d.className = 'cap ' + piece.s;
    d.textContent = NAMES[piece.s][piece.t];
    d.dataset.id = piece.id;
    (byRed ? this.el.capsR : this.el.capsB).appendChild(d);
  }
  removeCaptured(piece) {
    const d = document.querySelector(`.cap[data-id="${piece.id}"]`);
    if (d) d.remove();
  }
  clearCaptured() { this.el.capsR.innerHTML = ''; this.el.capsB.innerHTML = ''; }

  setMoves(history) {
    const ol = this.el.moves;
    ol.innerHTML = '';
    for (let i = 0; i < history.length; i += 2) {
      const li = document.createElement('li');
      const r = history[i], b = history[i + 1];
      li.innerHTML = `<span class="r">${r.notation}</span>${b ? '<span class="b">' + b.notation + '</span>' : ''}`;
      ol.appendChild(li);
    }
    ol.parentElement.scrollTop = ol.parentElement.scrollHeight;
  }

  /** toast(text, sub) — when the second argument is an i18n pair, only the current language is shown */
  toast(text, sub = '', small = false, ms = 1400) {
    const tt = this.el.toast;
    tt.innerHTML = '';
    tt.append(document.createTextNode(pickLang(text)));
    const s = pickLang(sub);
    if (s) { const e = document.createElement('small'); e.textContent = s; tt.append(e); }
    tt.classList.toggle('small', small);
    tt.classList.add('show');
    clearTimeout(this._toastT);
    this._toastT = setTimeout(() => tt.classList.remove('show'), ms);
  }

  /** Uncle's speech bubble: the chosen language, plus the other one as a small subtitle in English mode */
  say(line, dur = 3) {
    const en = getLang() === 'en';
    this.el.bubble.querySelector('.zh').textContent = en ? line.en : line.zh;
    this.el.bubble.querySelector('.en').textContent = en ? line.zh : '';
    this.el.bubble.classList.add('show');
    this.bubbleT = dur;
  }

  updateBubble(dt, screenPos) {
    if (this.bubbleT > 0) {
      this.bubbleT -= dt;
      if (this.bubbleT <= 0) this.el.bubble.classList.remove('show');
    }
    if (screenPos) {
      this.el.bubble.style.left = Math.max(170, Math.min(innerWidth - 170, screenPos.x)) + 'px';
      this.el.bubble.style.top = Math.max(150, screenPos.y) + 'px';
    }
  }

  setFreeHand(on) {
    this.el.free.classList.toggle('on', on);
    this.el.free.setAttribute('aria-pressed', String(on));
    this.el.hud.classList.toggle('free', on);
    document.body.classList.toggle('free', on);
    this.el.freehint.textContent = getLang() === 'en'
      ? 'Free hand: hold left to grab · fling to throw · right click slaps · wheel = height · 1–4 gestures · F to exit'
      : '自由手：按住左键抓 · 甩出去就是扔 · 右键拍 · 滚轮调高低 · 1–4 手势 · F 退出';
  }

  /** Uncle's composure (Mental Stability) = 100 − anger */
  setAnger(a) {
    if (Math.abs((this._anger ?? -1) - a) < 0.5 && this._lang === getLang()) return;
    this._anger = a; this._lang = getLang();
    const c = Math.max(0, 100 - a);
    this.el.angerFill.style.width = c.toFixed(0) + '%';
    const lv = c >= 85 ? 0 : c >= 60 ? 1 : c >= 35 ? 2 : c >= 10 ? 3 : 4;
    const zh = ['稳如泰山', '有点不爽', '开始冒烟', '濒临崩溃', '心态爆炸'][lv];
    const en = ['Rock steady', 'Slightly annoyed', 'Fuming', 'On the edge', 'Total meltdown'][lv];
    this.el.angerLabel.textContent = `${Math.round(c)}% · ${getLang() === 'en' ? en : zh}`;
    this.el.anger.classList.toggle('low', lv >= 2 && lv < 4);
    this.el.anger.classList.toggle('hot', lv >= 4);
  }

  flash(color = 'red') {
    if (document.body.classList.contains('reduce-motion')) return;
    const f = this.el.flash;
    f.className = color + ' on';
    requestAnimationFrame(() => requestAnimationFrame(() => f.classList.remove('on')));
  }

  achievement([zh, en, desc, descEn]) {
    this._achQ.push([zh, en, desc, descEn]);
    if (this._achQ.length === 1) this._nextAch();
  }

  _nextAch() {
    const a = this._achQ[0];
    if (!a) return;
    const enL = getLang() === 'en';
    this.el.ach.querySelector('b').textContent = enL ? a[1] : a[0];
    this.el.ach.querySelector('span').textContent = enL ? (a[3] || a[2]) : a[2];
    this.el.ach.classList.add('show');
    setTimeout(() => {
      this.el.ach.classList.remove('show');
      setTimeout(() => { this._achQ.shift(); this._nextAch(); }, 500);
    }, 2600);
  }

  sayLi(line, dur = 2.6) {
    const en = getLang() === 'en';
    this.el.li.querySelector('.who').textContent = en ? 'Old Li (watching)' : '老李（围观）';
    this.el.li.querySelector('.zh').textContent = en ? line.en : line.zh;
    this.el.li.querySelector('.en').textContent = '';
    this.el.li.classList.add('show');
    this.liT = dur;
  }

  updateLiBubble(dt, pos) {
    if (this.liT > 0) { this.liT -= dt; if (this.liT <= 0) this.el.li.classList.remove('show'); }
    if (pos) { this.el.li.style.left = Math.max(130, Math.min(innerWidth - 130, pos.x)) + 'px'; this.el.li.style.top = Math.max(150, pos.y) + 'px'; }
  }

  setToggle(name, on) {
    const b = this.el[name];
    b.classList.toggle('off', !on);
    b.setAttribute('aria-pressed', String(on));
  }

  /** re-render language-dependent dynamic text */
  relabel() {
    if (this.lan) this.setLan(this.lan);
    else if (this.lv) this.setLevel(this.lv, null, !(this.el.undo && this.el.undo.disabled));
    if (this.side) this.setTurn(this.side, this.thinking);
    if (this.checkWho) this.setCheck(this.checkWho);
    this._anger = -1;
  }
}

export function fmt(sec) {
  sec = Math.max(0, Math.floor(sec));
  return String(Math.floor(sec / 60)).padStart(2, '0') + ':' + String(sec % 60).padStart(2, '0');
}
