// ============================================================
// game.js — game states (W14), turn flow, player input (W9/W11),
// move choreography with the IK arms, scoring and saving.
// ============================================================
import * as THREE from 'three';
import {
  cloneBoard, createInitialBoard, legalMovesFrom, makeMove, undoMove, gameStatus, isInCheck, findKing,
  positionKey, opp, VALUES, NAMES, TYPE_NAMES_EN, RED, BLACK,
} from './core/rules.js';
import { AI_LEVELS, MAX_LEVEL } from './core/ai.js';
import { AIClient } from './core/aiClient.js';
import { ScoreBook } from './core/scoring.js';
import { MatchClock } from './core/clock.js';
import { moveToNotation } from './core/notation.js';
import { worldToCell, BOARD_TOP, PIECE_HH } from './world/board.js';
import { TABLE } from './world/environment.js';
import { Ease } from './systems/tween.js';
import { LINES, pick } from './ui/lines.js';
import { fmt } from './ui/hud.js';
import { HandControl } from './systems/handControl.js';
import { ACHIEVEMENTS } from './ui/achievements.js';
import { Settings } from './ui/settings.js';
import { t, setLang, getLang, applyI18n, pickLang } from './ui/i18n.js';
import { icon } from './ui/icons.js';
import { confirmDialog, dialogOpen } from './ui/dialog.js';
import { Tutorial } from './ui/tutorial.js';
import { LanLobby } from './ui/lan.js';
import { DialogueManager, PRIORITY, BlameSystem, antiCheatReaction, PokeCounter, COMEDY } from './systems/comedy.js';

const SAVE = { best: 'xq3d.best', unlocked: 'xq3d.unlocked', wins: 'xq3d.wins', ach: 'xq3d.ach', bestBy: 'xq3d.bestByLevel', cleared: 'xq3d.cleared', match: 'xq3d.match', losses: 'xq3d.lossStreak' };
const HOLD = new THREE.Vector3(0, 0.22, 0); // pinch point sits just above a held piece
const ABOVE = new THREE.Vector3(0, 1.4, 0); // approach / retreat height above a piece
const SAFE_Y = BOARD_TOP + PIECE_HH * 2 + 0.95; // carried pieces stay above this (centre)
const _tmpV = new THREE.Vector3();
const _UPV = new THREE.Vector3(0, 1, 0);
const _t1 = new THREE.Vector3();
const _t2 = new THREE.Vector3();
const _hoverGoal = new THREE.Vector3();

function load(key, def) {
  try { const v = localStorage.getItem(key); return v == null ? def : JSON.parse(v); } catch { return def; }
}
function save(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* private mode */ } }

export class Game {
  constructor(ctx) {
    Object.assign(this, ctx); // scene, camera, renderer, rig, tweens, physics, audio, hud, env, board, pieces, uncle, playerArm
    this.state = 'menu'; // menu | playing | paused | over
    this.phase = 'player'; // player | busy | ai
    this.gen = 0;
    this.level = 1;
    this.best = load(SAVE.best, 0);
    this.unlocked = load(SAVE.unlocked, 1);
    this.wins = load(SAVE.wins, 0);
    this.selectedLevel = Math.min(this.unlocked, MAX_LEVEL);
    this.raycaster = new THREE.Raycaster();
    this.raycaster.layers.enable(1); // the invisible board pick-plane lives on layer 1
    this.pointer = new THREE.Vector2(-9, -9);
    this.pointerInside = false;
    this.cursor = { x: 4, y: 2 };
    this.handGoal = null;
    this.rev = 0; // board revision: bumped by every logical change (move, undo, reset)
    this.hintPending = false;
    this.flipped = false;
    this.scoreBook = new ScoreBook();
    this.clock = new MatchClock(0);
    this._uiLockUntil = 0;
    this.ach = load(SAVE.ach, {});
    this.elapsed = 0;
    this.timeScale = 1;
    this.slowT = 0;
    this.hand = new HandControl(this);
    this.pigeon.onEvent = (e) => this._pigeonEvent(e);

    this.physics.onImpact = (b, speed) => {
      this.audio.impact(speed);
      if (b.mesh === this.chicken.mesh && speed > 3 && this.elapsed - (this._lastSqueak || 0) > 0.4) { this._lastSqueak = this.elapsed; this.audio.squeak(0.45); this.chicken.squeeze(); }
    };
    this.ai = new AIClient(() => new Worker(new URL('./core/aiWorker.js', import.meta.url), { type: 'module' }));
    this.bestBy = load(SAVE.bestBy, {});
    this.cleared = load(SAVE.cleared, {});
    this.animSpeed = 1;
    this.reducedMotion = false;
    this.tutorialMode = false;
    this.settings = this.settings || new Settings();
    this._applySettings();
    this.tutorial = new Tutorial(this);
    this.lan = new LanLobby(this);
    this.lanSide = null;
    // Phase 6 comedy systems
    this.dialogue = new DialogueManager((line, dur) => this._speakNow(line, dur), () => this.elapsed);
    this.blame = new BlameSystem();
    this.pokes = new PokeCounter(6);
    this._linePri = new Map([
      [LINES.think, PRIORITY.chatter], [LINES.idle, PRIORITY.chatter], [COMEDY.mentalAttack, PRIORITY.chatter], [COMEDY.l1Blunder, PRIORITY.chatter], [COMEDY.l3Glasses, PRIORITY.chatter],
      [LINES.uncleCheck, PRIORITY.important], [LINES.playerCheck, PRIORITY.important], [LINES.playerBigCapture, PRIORITY.important],
      [COMEDY.teaCrisis, PRIORITY.critical], [LINES.uncleLoses, PRIORITY.critical], [LINES.uncleWins, PRIORITY.critical], [LINES.timeout, PRIORITY.critical], [LINES.flip, PRIORITY.critical], [COMEDY.l5Entrance, PRIORITY.critical],
    ]);
    this._lineCat = new Map([[LINES.think, 'think'], [LINES.idle, 'idle'], [COMEDY.mentalAttack, 'attack'], [LINES.poke, 'poke'], [COMEDY.l1Blunder, 'blunder'], [COMEDY.l3Glasses, 'glasses']]);
    const origSlap = this.hand.slap.bind(this.hand);
    this.hand.slap = (...a) => { this.mischief++; return origSlap(...a); }; // for 观棋不语
    this.physics.onImpact = (b, speed) => {
      this.audio.impact(speed);
      if (b.mesh === this.chicken.mesh && speed > 3 && this.elapsed - (this._lastSqueak || 0) > 0.4) { this._lastSqueak = this.elapsed; this.audio.squeak(0.45); this.chicken.squeeze(); }
      const u = b.mesh.userData; // 物理学大师: a thrown thing bounces three times
      if (u.thrownAt != null && this.elapsed - u.thrownAt < 6 && speed > 2) { u.bounces = (u.bounces || 0) + 1; if (u.bounces >= 3) this.achieve('physics'); }
    };
    document.getElementById('btn-skip').addEventListener('click', () => this.skipComedy());
    this._bindUI();
    this._bindInput();
    this.resetBoard();
    this._renderMenu();
    this.hud.setBest(this.best);
    this.hud.show('start');
  }

  // ------------------------------------------------------------------ settings (U-01)
  _applySettings() {
    const S = this.settings;
    const apply = (k, v) => {
      const a = this.audio;
      switch (k) {
        case 'master': a.volumes.master = v; a.applyVolumes(); break;
        case 'music': a.volumes.music = v; a.applyVolumes(); break;
        case 'sfx': a.volumes.sfx = v; a.applyVolumes(); break;
        case 'voice': a.volumes.voice = v; break;
        case 'voiceOn': a.setVoice(v); this.hud.setToggle('voice', v); break; // turning it off stops speech at once (U-07)
        case 'cameraFollow': this.rig.follow = v; break;
        case 'cameraShake': case 'reducedMotion':
          this.reducedMotion = S.get('reducedMotion');
          this.rig.shakeScale = S.get('cameraShake') && !this.reducedMotion ? 1 : 0;
          document.body.classList.toggle('reduce-motion', this.reducedMotion);
          break;
        case 'animSpeed': this.animSpeed = v; break;
        case 'lang': setLang(v); this.hud.relabel(); this._renderMenu(); if (this.tutorial && this.tutorial.active) this.tutorial.render(); break;
        case 'quality': if (this.post && this.post.quality !== v) this.post.toggle(); break;
        case 'readability': this.board.setReadable(v); document.body.classList.toggle('readable', v); break;
      }
    };
    S.onChange(apply);
    S.applyAll();
  }

  _fillSettingsForm() {
    const f = document.getElementById('settings-form');
    for (const el of f.elements) {
      if (!el.name) continue;
      const v = this.settings.get(el.name);
      if (el.type === 'checkbox') el.checked = v; else el.value = String(v);
    }
  }

  openSettings() { this._fillSettingsForm(); this._settingsFrom = this.hud.current; this.hud.show('settings'); }

  // ------------------------------------------------------------------ AI requests
  /** A token describing "this match, this exact position". Results for any other token are stale. */
  _token() { return { gen: this.gen, rev: this.rev }; }
  _valid(t) { return t.gen === this.gen && t.rev === this.rev; }

  t(k, v) { return t(k, v); }

  /** Score lives in the ScoreBook; this.score mirrors it for the HUD. */
  get score() { return this.scoreBook.live; }
  set score(v) { /* derived value — ignore writes */ }

  // ------------------------------------------------------------------ setup / states
  resetBoard() {
    this.gen++;
    this.rev++;
    this.lanState = null;
    this.lanPlayback = false;
    this.lanDisconnected = false;
    this.rig.setFocus(null);
    this.ai.cancelAll(); // stale AI / hint results can never reach the new match (B-06)
    this.hintPending = false;
    this.hintToken = null;
    this.hand.drop(true);
    this.tweens.clear();
    this.rig.busy = false; // a cleared camera tween must not leave the rig locked
    this.physics.clear();
    this.pieces.removeAll(this.physics);
    this.board.resetTrays();
    this.board.clearMoves();
    this.board.setSelected(null); this.board.setCheck(null); this.board.setLastMove(null); this.board.setHint(null); this.board.setCursor(null);
    this.uncle.resetPose();
    this.env.tableGroup.position.set(0, 0, 0); this.env.tableGroup.rotation.set(0, 0, 0);
    this.board.group.position.set(0, 0, 0); this.board.group.rotation.set(0, 0, 0);
    for (const arm of [this.playerArm, this.blackPlayerArm, this.uncle.arm]) {
      arm.target.copy(arm.restPinch); arm.idle = true; arm.setPose('relaxed'); arm.fingerDown = 0.4; arm.wristTwist = 0;
      arm.busy = false; arm.knock.set(0, 0, 0); arm.knockVel.set(0, 0, 0);
    }
    this.uncle.arm.allowStretch = false; // A-03: Uncle reaches by leaning / standing / turning
    this.playerArm.allowStretch = false;
    this.playerArm.release(); this.blackPlayerArm.release(); this.uncle.arm.release();
    this.fx.clear();
    this.pigeon.reset();
    this.hand.reset();
    this.rageCount = 0;
    this.teaUpright = true;
    this.propOffT = { glasses: 0, cap: 0, fan: 0, liHat: 0 };
    this.stealAttempts = 0;
    this.mischief = 0;
    this.blackChariotsTaken = 0;
    this.performing = null;
    if (this.dialogue) this.dialogue.clear();
    if (this._sign) this._sign.visible = false;
    if (this.audio.setMusicMode) this.audio.setMusicMode('normal');
    this.fanT = 0;
    this.chicken.reset(this.physics);
    this.li.head.add(this.li.hatG);
    this.li.hatG.position.copy(this.li.hatHome.pos); this.li.hatG.quaternion.copy(this.li.hatHome.quat); this.li.hatG.scale.setScalar(1);
    this.uncle.head.scale.setScalar(1);
    if (this.uncle.beard) this.uncle.beard.scale.setScalar(1);
    this.retaliating = false;
    this.timeScale = 1; this.slowT = 0;
    this.b = createInitialBoard();
    this.pieces.syncToBoard(this.b, this.physics);
    if (!this.lanSide) {
      this.physics.add(this.uncle.tea, { radius: 0.5, halfH: 0.75, restitution: 0.2, bouncy: 0.3 });
      this.uncle.tea.userData.body.sleeping = true;
    }
    this.history = [];
    this.positions = [positionKey(this.b, RED)];
    this.plyNoCapture = 0;
    this.scoreBook.reset();
    this.clock.reset(0);
    this.nagged = 0;
    this.finalBoard = null;
    this.selected = null;
    this.flipped = false;
    this.hud.clearCaptured();
    this.hud.setMoves([]);
    this.hud.setScore(0);
  }

  newGame(level, opts = {}) {
    if (this.tutorialMode && !opts.tutorial) this._leaveTutorial();
    if (!opts.resume) this._clearSavedMatch();
    this.level = THREE.MathUtils.clamp(level, 1, MAX_LEVEL);
    this.resetBoard();
    const cfg = AI_LEVELS[this.level];
    this.clock.reset(cfg.moveLimit);
    this.env.setLighting(this.level, 1.2); // per-level lighting preset (Phase 4)
    this.hud.setLevel(this.level, cfg, this.level !== MAX_LEVEL);
    this.hud.setCheck(null);
    this.hud.setSituation(0);
    this.hud.setBest(this.best);
    this.hud.setTurn(RED);
    this.hud.setClock(null, cfg.moveLimit);
    this.hud.setTime(0);
    this.hud.hideScreens();
    this.hud.showHud(true);
    this.state = 'playing';
    this.phase = 'player';
    this.rig.presetIndex = 0;
    this.rig.goToPlayerPreset(!!this.lanSide);
    if (!opts.silent && this.level !== MAX_LEVEL) this.say(this.level === 1 ? COMEDY.l1Confident : LINES.greet, 'smug');
    this.hud.setAnger(0);
    if (!opts.silent) this.hud.toast(t('toast.level', { n: this.level }), t(`lv${this.level}.name`), false, 1800);
    this.audio.gong();
    if (this.level === MAX_LEVEL && !opts.silent && !opts.tutorial) this.l5Entrance();
  }

  pause() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.hud.show('pause');
  }

  resume() {
    if (this.state !== 'paused') return;
    this.state = 'playing';
    this.hud.hideScreens();
  }

  toMenu() {
    this.state = 'menu';
    const wasLan = !!this.lanSide;
    if (wasLan) this.setLanSeat(null);
    this.hud.setLan(null);
    this.resetBoard();
    if (wasLan) {
      this.cursor = { x: 4, y: 2 };
      this.rig.presetIndex = 0;
      this.rig.goToPlayerPreset(true);
    }
    this.env.setLighting('menu', 0.8); // the menu always restores its own lighting (B-13)
    this.hud.showHud(false);
    this.hud.setCheck(null);
    this._renderMenu();
    this.hud.show('start');
  }

  beginLan(side, code) {
    if (this.hand.free) this.hand.toggle(false);
    this.setLanSeat(side);
    this.newGame(1, { resume: true, silent: true });
    this.cursor = { x: 4, y: side === RED ? 2 : 7 };
    this.hud.setLan({ side, code });
  }

  setLanSeat(side) {
    this.lanSide = side;
    const black = side === BLACK;
    this.rig.setSeat(black);
    this.pieces.setFacingBlack(black);
    this.li.setSeat(black);
    this.li.setMood('watch', 0);
    this.li.lookTarget.set(0, BOARD_TOP, 0);
    this.uncle.setVisible(!side);
    this.blackPlayerArm.group.visible = !!side;
  }

  setLanConnection(connected) {
    if (connected) {
      if (this.lanDisconnected) this.hud.setStatus('');
    } else {
      this.deselect();
      this.phase = 'busy';
      this.hud.setStatus(t('lan.connection'));
    }
    this.lanDisconnected = !connected;
  }

  syncLan(state) {
    this.setLanConnection(true);
    this.lanState = state;
    this.hud.setTime(state.seconds);
    if (this.lanPlayback) return;
    if (this.history.length < state.moves.length) this.playLanMoves();
    else this.finishLanSync(state);
  }

  async playLanMoves() {
    const gen = this.gen;
    this.lanPlayback = true;
    this.phase = 'busy';
    this.deselect();
    try {
      while (this.history.length < this.lanState.moves.length) {
        const { side, move } = this.lanState.moves[this.history.length];
        this.hud.setTurn(side, true);
        await this.executeMove(move, side, { lan: true });
        if (gen !== this.gen) return;
      }
    } finally {
      if (gen === this.gen) this.lanPlayback = false;
    }
    this.finishLanSync(this.lanState);
  }

  finishLanSync(state) {
    this.hud.setTurn(state.turn);
    this.board.setCheck(state.check ? findKing(this.b, state.check) : null);
    if (this.hud.checkWho !== state.check && state.check) this.audio.gong();
    this.hud.setCheck(state.check);
    this.updateSituation();
    this.phase = !this.lanDisconnected && state.status === 'playing' && state.turn === this.lanSide ? 'player' : 'busy';
    if (state.result) {
      this.state = 'over';
      this.deselect();
      const { winner, reason } = state.result;
      document.getElementById('lan-result-title').textContent = winner ? t('lan.winner', { side: t(`lan.side.${winner}`) }) : t('lan.draw');
      document.getElementById('lan-result-reason').textContent = t(reason === 'resign' ? 'lan.resign' : `reason.${reason}`);
      document.getElementById('lan-result-detail').textContent = t('lan.resultDetail', { code: state.code, n: state.revision });
      this.hud.show('lan-result');
    }
  }

  // ------------------------------------------------------------------ menu, level cards, achievements
  _renderMenu() {
    const saved = load(SAVE.match, null);
    const cont = document.getElementById('btn-continue');
    cont.classList.toggle('hidden', !saved);
    if (saved) document.getElementById('continue-info').textContent = t('menu.continueInfo', { lv: saved.level, moves: Math.ceil(saved.moves.length / 2) + 1 });
    document.getElementById('play-info').textContent = `${t('hud.level', { n: this.selectedLevel })} · ${t(`lv${this.selectedLevel}.name`)}`;
    const got = Object.keys(this.ach).filter((k) => ACHIEVEMENTS[k]).length;
    document.getElementById('menu-stats').textContent = t('menu.stats', { best: this.best, wins: this.wins, ach: `${got}/${Object.keys(ACHIEVEMENTS).length}` });
    this._renderLevelCards();
    this._renderAchievements();
  }

  _renderLevelCards() {
    const wrap = document.getElementById('level-cards');
    wrap.innerHTML = '';
    for (let i = 1; i <= MAX_LEVEL; i++) {
      const cfg = AI_LEVELS[i];
      const locked = i > this.unlocked;
      const card = document.createElement('article');
      card.className = 'lc' + (locked ? ' locked' : '') + (i === this.selectedLevel ? ' sel' : '');
      const stars = '<span class="stars" aria-label="' + t('level.difficulty') + ' ' + i + '/5">' + '★'.repeat(i) + '<span class="o">' + '★'.repeat(5 - i) + '</span></span>';
      card.innerHTML = `<span class="num" aria-hidden="true">${'一二三四五'[i - 1]}</span>
        <h3>${t(`lv${i}.name`)}</h3>${stars}
        <p class="look">${t(`lv${i}.look`)}</p>
        <dl>
          <dt>${t('level.best')}</dt><dd>${this.bestBy[i] || 0}</dd>
          <dt>${t('level.status')}</dt><dd>${this.cleared[i] ? '✓ ' + t('level.done') : t('level.notDone')}</dd>
          <dt>${t('level.limit')}</dt><dd>${cfg.moveLimit ? cfg.moveLimit + ' s' : t('level.noLimit')}</dd>
          <dt>${t('level.undo')}</dt><dd>${i === MAX_LEVEL ? t('level.undoNo') : t('level.undoYes')}</dd>
        </dl>
        ${locked ? `<p class="lock-note">${icon('lock')}<span>${t('level.unlock', { n: i - 1 })}</span></p>` : ''}
        <button class="btn ${locked ? '' : 'primary'}" ${locked ? 'disabled' : ''} data-lv="${i}">${locked ? t('level.locked') : t('level.play')}</button>`;
      card.querySelector('button').addEventListener('click', () => this._startLevel(i));
      wrap.appendChild(card);
    }
  }

  async _startLevel(i) {
    if (load(SAVE.match, null)) { // starting over would replace the saved match: ask first
      const ok = await confirmDialog({ title: t('dlg.newGame.t'), body: t('dlg.newGame.b'), ok: t('dlg.newGame.ok') });
      if (!ok) return;
    }
    this.audio.init(); this.audio.select();
    this.selectedLevel = i;
    this.newGame(i);
  }

  _renderAchievements() {
    const grid = document.getElementById('ach-grid');
    grid.innerHTML = '';
    let got = 0;
    const en = getLang() === 'en';
    for (const [id, a] of Object.entries(ACHIEVEMENTS)) {
      const has = !!this.ach[id];
      if (has) got++;
      const hidden = a[4] === 'hidden' && !has;
      const d = document.createElement('div');
      d.className = 'ach' + (has ? ' got' : '');
      d.innerHTML = `${icon(has ? 'trophy' : 'lock')}<div><b>${hidden ? t('ach.hidden') : en ? a[1] : a[0]}</b><span>${hidden ? '？？？' : en ? (a[3] || a[2]) : a[2]}</span></div>`;
      grid.appendChild(d);
    }
    document.getElementById('ach-count').textContent = t('ach.count', { n: got, t: Object.keys(ACHIEVEMENTS).length });
  }

  _renderLevelSelect() { this._renderMenu(); } // back-compat

  // ------------------------------------------------------------------ saved match ("Continue")
  _saveMatch() {
    if (this.tutorialMode || this.state !== 'playing') return;
    save(SAVE.match, { level: this.level, moves: this.history.map((h) => h.m) });
  }
  _clearSavedMatch() { try { localStorage.removeItem(SAVE.match); } catch { /* ignore */ } }

  /** Resume the saved match: replay its moves instantly (no animation), then continue. */
  continueMatch() {
    const saved = load(SAVE.match, null);
    if (!saved) return;
    this.newGame(saved.level, { resume: true, silent: true });
    try {
      for (const m of saved.moves) {
        const side = this.b[m.fy][m.fx] && this.b[m.fy][m.fx].s;
        if (!side || !legalMovesFrom(this.b, m.fx, m.fy).some((x) => x.tx === m.tx && x.ty === m.ty)) throw new Error('illegal saved move');
        const notation = moveToNotation(this.b, m);
        const captured = this.b[m.ty][m.tx];
        const entry = { m, captured, notation, side, plyNoCapture: this.plyNoCapture };
        makeMove(this.b, m);
        if (captured) { entry.scoreDelta = this.scoreBook.recordCapture(side, captured.t); this.hud.addCaptured(captured, side === RED); }
        this.history.push(entry);
        this.plyNoCapture = captured ? 0 : this.plyNoCapture + 1;
        this.positions.push(positionKey(this.b, opp(side)));
      }
    } catch (e) {
      console.warn('[save] could not restore the match:', e.message);
      this._clearSavedMatch();
      this.newGame(saved.level);
      return;
    }
    this.rev++;
    this.pieces.removeAll(this.physics);
    this.pieces.syncToBoard(this.b, this.physics);
    for (const h of this.history) if (h.captured) { const cm = this.pieces.get(h.captured.id) || this.pieces.create(h.captured); this.physics.launchTo(cm, this.board.traySlot(h.side), 0.05, 1); }
    this.hud.setMoves(this.history);
    this.hud.setScore(this.score);
    const last = this.history[this.history.length - 1];
    this.board.setLastMove(last ? last.m : null);
    this._afterPositionChange();
    this.hud.toast(t('menu.continue'), t('menu.continueInfo', { lv: this.level, moves: Math.ceil(this.history.length / 2) + 1 }), true, 1600);
    if (this.history.length % 2 === 1) this.startAiTurn(); // the save was taken while Uncle was to move
  }

  /** check banner + situation bar + board check marker, after any change of position */
  _afterPositionChange() {
    const redIn = isInCheck(this.b, RED), blackIn = isInCheck(this.b, BLACK);
    this.board.setCheck(redIn ? findKing(this.b, RED) : blackIn ? findKing(this.b, BLACK) : null);
    this.hud.setCheck(redIn ? 'r' : blackIn ? 'b' : null);
    this.updateSituation();
  }

  updateSituation() {
    let diff = 0;
    for (const row of this.b) for (const p of row) if (p && p.t !== 'K') diff += (p.s === RED ? 1 : -1) * VALUES[p.t];
    this.hud.setSituation(diff);
  }

  // ------------------------------------------------------------------ tutorial (U-04)
  startTutorialMode() {
    this.tutorialMode = true;
    this.newGame(1, { tutorial: true, silent: true, resume: true });
    this.clock.reset(0);
    this.hud.setClock(null, 0);
  }

  /** replace the position (tutorial steps); keeps the match running, no AI reply */
  loadPosition(board) {
    this.gen++; this.rev++;
    this.ai.cancelAll();
    this.tweens.clear();
    this.rig.busy = false;
    this.hand.drop(true);
    this.deselect();
    this.physics.clear();
    this.pieces.removeAll(this.physics);
    this.board.resetTrays(); this.board.setHint(null); this.board.setLastMove(null);
    for (const arm of [this.playerArm, this.uncle.arm]) { arm.release(); arm.busy = false; arm.idle = true; arm.target.copy(arm.restPinch); arm.setPose('relaxed'); }
    this.physics.add(this.uncle.tea, { radius: 0.5, halfH: 0.75, restitution: 0.2, bouncy: 0.3 });
    this.uncle.tea.userData.body.sleeping = true;
    this.chicken.reset(this.physics);
    this.b = board;
    this.pieces.syncToBoard(this.b, this.physics);
    this.history = []; this.positions = [positionKey(this.b, RED)]; this.plyNoCapture = 0;
    this.hud.clearCaptured(); this.hud.setMoves([]);
    this.state = 'playing'; this.phase = 'player';
    this._afterPositionChange();
  }

  _leaveTutorial() {
    this.tutorialMode = false;
    if (this.tutorial.active) { this.tutorial.active = false; document.getElementById('tutorial').classList.add('hidden'); }
  }

  endTutorialMode(completed) {
    this._leaveTutorial();
    if (completed) { this.achieve('student'); this.hud.toast(getLang() === 'en' ? 'Tutorial complete!' : '教学完成！', '', false, 1600); }
    this.toMenu();
  }

  // ------------------------------------------------------------------ UI binding
  _bindUI() {
    // B-14: state-changing buttons are locked for a moment so double clicks can't run twice
    const on = (id, fn) => document.getElementById(id).addEventListener('click', () => {
      const now = performance.now();
      if (now < this._uiLockUntil) return;
      this._uiLockUntil = now + 450;
      this.audio.init(); this.audio.select(); fn();
    });
    applyI18n(document);
    on('btn-continue', () => this.continueMatch());
    on('btn-play', () => this._startLevel(this.selectedLevel));
    on('btn-levels', () => this.hud.show('levels'));
    on('btn-tutorial', () => { this.hud.hideScreens(); this.tutorial.start(); });
    on('btn-help', () => { this._helpFrom = 'start'; this.hud.show('help'); });
    on('btn-help2', () => { this._helpFrom = 'pause'; this.hud.show('help'); });
    on('btn-achievements', () => { this._renderAchievements(); this.hud.show('achievements'); });
    on('btn-settings', () => this.openSettings());
    on('btn-settings2', () => this.openSettings());
    on('btn-about', () => this.hud.show('about'));
    on('btn-resume', () => this.resume());
    on('btn-restart', () => this.confirmRestart());
    on('btn-menu', () => this.confirmMenu());
    on('btn-flip-pause', () => this.confirmFlip());
    on('btn-menu2', () => this.toMenu());
    on('btn-retry', () => this.newGame(this.level));
    on('btn-next', () => this.newGame(this.level + 1));
    on('btn-flip', () => {
      if (this.flipped || this.state !== 'over') return;
      const gen = this.gen;
      this.hud.hideScreens(); this.flipTable('player');
      this.tweens.wait(3.5).then(() => { if (gen === this.gen && this.state === 'over') this.hud.show('over'); });
    });
    on('btn-reset', async () => {
      const ok = await confirmDialog({ title: t('dlg.reset.t'), body: t('dlg.reset.b'), ok: t('dlg.reset.ok'), danger: true });
      if (!ok) return;
      for (const k of Object.values(SAVE)) { try { localStorage.removeItem(k); } catch { /* ignore */ } }
      this.best = 0; this.unlocked = 1; this.wins = 0; this.ach = {}; this.bestBy = {}; this.cleared = {}; this.selectedLevel = 1;
      this.hud.setBest(0);
      this._renderMenu();
      this.hud.toast(t('set.resetDone'), '', true, 1500);
    });
    // settings form: every control writes through the Settings store (saved + applied at once)
    const form = document.getElementById('settings-form');
    const onInput = (e) => {
      const el = e.target;
      if (!el.name) return;
      const def = this.settings.get(el.name);
      const v = el.type === 'checkbox' ? el.checked : typeof def === 'number' ? parseFloat(el.value) : el.value;
      this.settings.set(el.name, v);
    };
    form.addEventListener('input', onInput);
    form.addEventListener('change', onInput);
    document.querySelectorAll('.screen .back').forEach((b) => b.addEventListener('click', () => this._back()));
    document.querySelectorAll('#hud .hb, #hud .ib[data-act]').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation();
      this.audio.init();
      this.action(b.dataset.act);
    }));
  }

  /** Back / Esc from a sub-screen goes to where the player came from */
  _back() {
    this.audio.select();
    const cur = this.hud.current;
    if (cur === 'lan') return this.lan.leave();
    if (cur === 'settings' && this._settingsFrom === 'pause') return this.hud.show('pause');
    if (cur === 'settings' && this.state === 'playing') return this.hud.hideScreens();
    if (cur === 'help' && this._helpFrom === 'pause') return this.hud.show('pause');
    this.hud.show(this.state === 'paused' ? 'pause' : this.state === 'menu' ? 'start' : null);
  }

  async confirmRestart() {
    if (this.history.length && !(await confirmDialog({ title: t('dlg.restart.t'), body: t('dlg.restart.b'), ok: t('dlg.restart.ok') }))) return;
    this.newGame(this.level);
  }
  async confirmMenu() {
    if (this.history.length && this.state !== 'over' && !(await confirmDialog({ title: t('dlg.menu.t'), body: t('dlg.menu.b'), ok: t('dlg.menu.ok') }))) return;
    this._saveMatch(); // safe even mid-turn: the move list is the source of truth
    this.toMenu();
  }
  async confirmFlip() {
    if (this.state !== 'playing' && this.state !== 'paused') return;
    const ok = await confirmDialog({ title: t('dlg.flip.t'), body: t('dlg.flip.b'), ok: t('dlg.flip.ok'), danger: true });
    if (!ok) return;
    if (this.state === 'paused') this.resume();
    if (this.state === 'playing') { this.flipTable('player'); this.endGame('lose', 'flip'); }
  }

  action(act) {
    if (this.lanSide && act === 'pause') {
      if (this.state === 'playing') this.lan.leave();
      return;
    }
    if (this.lanSide && ['undo', 'hint', 'free', 'slapface', 'flip'].includes(act)) return;
    switch (act) {
      case 'undo': this.undo(); break;
      case 'hint': this.hint(); break;
      case 'view': { this.rig.nextPreset(); this.hud.toast(t('toast.view', { v: t('cam.' + this.rig.presetIndex) }), '', true); if (this.tutorial.active) this.tutorial.report({ on: 'action', act: 'view' }); break; }
      case 'settings': if (this.state === 'playing' && !this.lanSide) this.pause(); this.openSettings(); break;
      case 'follow': this.settings.set('cameraFollow', !this.rig.follow); this.hud.toast(t('toast.follow', { v: t(this.rig.follow ? 'on' : 'off') }), '', true); break;
      case 'music': this.hud.setToggle('music', this.audio.toggleMusic()); break;
      case 'voice': this.settings.set('voiceOn', !this.audio.voiceOn); break;
      case 'pause': this.state === 'paused' ? this.resume() : this.pause(); break;
      case 'free': this.hand.toggle(); break;
      case 'slapface': if (this.state === 'playing' || this.state === 'over') this.hand.slap({ kind: 'head' }); break;
      case 'flip':
        if (this.state === 'playing' && this.phase === 'player' && !this.tutorialMode) this.confirmFlip(); // U-03: asks first
        break;
    }
  }

  // ------------------------------------------------------------------ input
  _bindInput() {
    const dom = this.renderer.domElement;
    let down = null;
    // B-12: the pointer position is taken from EVERY pointer event (a touch tap has no prior move event)
    const setPointer = (e) => {
      const r = dom.getBoundingClientRect();
      this.pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    };
    dom.addEventListener('pointermove', (e) => {
      setPointer(e);
      this._pointerMoved = true;
      this.pointerInside = e.pointerType !== 'touch'; // no hover highlight for fingers
      this.board.setCursor(null);
    });
    dom.addEventListener('pointerleave', () => { this.pointerInside = false; });
    dom.addEventListener('contextmenu', (e) => e.preventDefault());
    dom.addEventListener('wheel', (e) => this.hand.onWheel(e.deltaY), { passive: true });
    dom.addEventListener('pointerdown', (e) => {
      this.audio.init();
      setPointer(e);
      if (this.state !== 'playing' && this.state !== 'over') return;
      if (e.button === 2) {
        if (this.lanSide) return;
        if (this.hand.held && this.hand.held.mesh === this.chicken.mesh) { this.squeezeChicken(); return; }
        this.hand.slap(this._pick()); return;
      }
      if (e.button === 0 && this.hand.free) { this.hand.onDown(); return; }
      down = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId };
    });
    dom.addEventListener('pointerup', (e) => {
      if (e.button === 0 && this.hand.free) { this.hand.onUp(); return; }
      if (!down || down.id !== e.pointerId) return;
      // a click/tap moves < 8 px; anything more was a camera drag and must not touch a piece
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      const slop = e.pointerType === 'touch' ? 12 : 8;
      down = null;
      setPointer(e);
      if (moved < slop) this.onClick();
    });
    dom.addEventListener('pointercancel', () => { down = null; });
    addEventListener('keydown', (e) => {
      this.audio.init();
      this.rig.keys.add(e.code);
      if (e.repeat) return;
      const k = e.code;
      if (dialogOpen()) return;
      if (k === 'Escape' && this.hud.current === 'lan-result') { this.lan.leave(); return; }
      if (k === 'Escape' && this.hud.current && !['pause', 'start', 'over'].includes(this.hud.current)) { this._back(); return; }
      if (k === 'Escape' && this.tutorial.active) { this.tutorial.finish(true); return; }
      if (k === 'Escape' && (this.performing || this.slowT > 0)) { this.skipComedy(); return; }
      if (this.state === 'menu') { if (k === 'Enter' && document.activeElement === document.body) this._startLevel(this.selectedLevel); return; }
      if (k === 'Escape' || k === 'KeyP') { this.action('pause'); return; }
      if (k === 'KeyM') { this.action('music'); return; }
      if (this.state === 'paused') return; // while paused only pause/resume and music respond
      if (k === 'KeyR' && this.state !== 'menu' && !this.tutorialMode && !this.lanSide) { this.confirmRestart(); return; }
      if (k === 'KeyV') { this.action('view'); return; }
      if (k === 'KeyC') { this.action('follow'); return; }
      if (k === 'KeyF' && this.state !== 'menu') { this.action('free'); return; }
      if (k === 'KeyK') { this.action('slapface'); return; }
      if (['Digit1', 'Digit2', 'Digit3', 'Digit4'].includes(k) && this.state !== 'menu' && !this.lanSide) { this.hand.doGesture(+k.slice(5)); return; }
      if (this.state !== 'playing' || this.hud.current) return;
      if (k === 'KeyU') this.action('undo');
      else if (k === 'KeyH') this.action('hint');
      else if (k === 'KeyT') this.action('flip');
      else if (k.startsWith('Arrow')) {
        e.preventDefault();
        const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[k];
        const step = this.lanSide === BLACK ? -1 : 1;
        this.cursor.x = THREE.MathUtils.clamp(this.cursor.x + d[0] * step, 0, 8);
        this.cursor.y = THREE.MathUtils.clamp(this.cursor.y + d[1] * step, 0, 9);
        this.board.setCursor(this.cursor);
        this.audio.hover();
      } else if (k === 'Enter' || k === 'Space') {
        e.preventDefault();
        if (!this.board.cursor.visible) { this.board.setCursor(this.cursor); return; }
        this.handleCell({ ...this.cursor });
      }
    });
    addEventListener('keyup', (e) => this.rig.keys.delete(e.code));
    addEventListener('blur', () => { this.rig.keys.clear(); if (!this.lanSide) this.pause(); });
    // switching browser tabs pauses the match too, so the clock never runs unseen
    document.addEventListener('visibilitychange', () => { if (document.hidden) { this.rig.keys.clear(); if (!this.lanSide) this.pause(); } });
  }

  /** Raycaster picking (W11): pieces, move markers, the board plane, Uncle Wang, the tea jar. */
  _pick() {
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const targets = this._pickTargets || (this._pickTargets = []);
    targets.length = 0; // reused array: no per-call spreads / allocations (R-03)
    for (const m of this.board.dotPool) if (m.visible) targets.push(m);
    this._pushPieces(targets);
    targets.push(this.board.pickPlane);
    if (!this.lanSide) {
      for (const m of this.uncle.parts) targets.push(m);
      for (const m of this.uncle.tea.children) targets.push(m);
      if (this.pigeon.root.visible) targets.push(this.pigeon.root);
      for (const m of this.li.parts) targets.push(m);
      targets.push(this.chicken.mesh);
    }
    const hits = this.raycaster.intersectObjects(targets, true, (this._hits || (this._hits = [])));
    const res = this._classify(hits);
    hits.length = 0;
    return res;
  }

  _pushPieces(out) {
    for (let y = 0; y < 10; y++) for (let x = 0; x < 9; x++) {
      const p = this.b[y][x];
      if (p) { const m = this.pieces.get(p.id); if (m) out.push(m); }
    }
  }

  /** hover only needs the board, its markers and the pieces (much cheaper than _pick) */
  _hoverPick() {
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const targets = this._hoverTargets || (this._hoverTargets = []);
    targets.length = 0;
    for (const m of this.board.dotPool) if (m.visible) targets.push(m);
    this._pushPieces(targets);
    targets.push(this.board.pickPlane);
    const hits = this.raycaster.intersectObjects(targets, true, (this._hHits || (this._hHits = [])));
    const res = this._classify(hits);
    hits.length = 0;
    return res;
  }

  _classify(hits) {
    for (const h of hits) {
      let o = h.object;
      const root = o.userData.root || o;
      const kind = root.userData.kind || o.userData.kind;
      if (kind === 'target') return { kind, cell: { x: root.userData.x, y: root.userData.y }, point: h.point };
      if (kind === 'piece' && root.userData.cell) return { kind, cell: { ...root.userData.cell }, point: h.point };
      if (kind === 'board') {
        const cell = worldToCell(h.point);
        return { kind, cell, point: h.point };
      }
      if (kind === 'uncle' || kind === 'glasses' || kind === 'cap' || kind === 'belly') {
        if (this.uncle.isHeadPart(o)) return { kind: 'head', point: h.point };
        if (kind === 'belly' || kind === 'uncle') return { kind: kind === 'belly' ? 'belly' : 'uncle', point: h.point };
        continue;
      }
      if (kind === 'tea' || kind === 'pigeon' || kind === 'bystander' || kind === 'chicken' || kind === 'hat') return { kind: kind === 'hat' ? 'bystander' : kind, point: h.point };
    }
    return null;
  }

  onClick() {
    if (this.state !== 'playing') return;
    const hit = this._pick();
    if (!hit) return;
    if (this.lanSide) { if (hit.cell) this.handleCell(hit.cell); return; }
    if (hit.kind === 'uncle' || hit.kind === 'head') { this.mischief++; const egg = this.pokes.poke(this.elapsed); if (egg) this.say([egg], 'angry', 3, null, { pri: PRIORITY.important }); else this.say(LINES.poke, 'angry'); this.audio.boing(); this.uncle.setMood('shake', 0.8); this.uncle.anger = Math.min(100, this.uncle.anger + 4); return; }
    if (hit.kind === 'belly') { this.tickle(); return; }
    if (hit.kind === 'pigeon') { this.shooPigeon(hit.point, 'click'); return; }
    if (hit.kind === 'bystander') { this.sayLi(LINES.liPoke, 'shock'); return; }
    if (hit.kind === 'chicken') { this.squeezeChicken(); return; }
    if (hit.kind === 'tea') { this.say(LINES.tea, 'angry'); this.audio.sip(); return; }
    if (hit.cell) this.handleCell(hit.cell);
  }

  handleCell(cell) {
    if (this.state !== 'playing' || this.phase !== 'player') return;
    const p = this.b[cell.y][cell.x];
    if (this.selected) {
      const mv = this.selectedMoves.find((m) => m.tx === cell.x && m.ty === cell.y);
      if (mv) { if (this.lanSide) this.lan.move(mv); else this.playerMove(mv); return; }
    }
    if (p && p.s === (this.lanSide || RED)) { this.select(cell); return; }
    if (this.lanSide) { this.deselect(); return; }
    if (p && p.s === BLACK) { this.audio.error(); this.say(LINES.touchBlack, 'smug', 2); }
    this.deselect();
  }

  select(cell) {
    this.deselect();
    const p = this.b[cell.y][cell.x];
    this.selected = cell;
    this.selectedMoves = legalMovesFrom(this.b, cell.x, cell.y);
    const mesh = this.pieces.get(p.id);
    mesh.userData.selected = true;
    this.board.setSelected(cell);
    this.board.showMoves(this.selectedMoves, this.b);
    this.audio.select();
    if (!this.selectedMoves.length) this.hud.toast(t('hud.noMoves'), '', true);
    this.hud.setStatus(t('hud.selected', { p: NAMES[p.s][p.t], n: this.selectedMoves.length }));
    this.uncle.lookTarget.copy(mesh.position);
    if (this.tutorial.active) this.tutorial.report({ on: 'select' });
  }

  deselect() {
    if (this.selected) {
      const p = this.b[this.selected.y][this.selected.x];
      if (p) this.pieces.get(p.id).userData.selected = false;
    }
    this.selected = null;
    this.selectedMoves = [];
    if (this.hud.setStatus) this.hud.setStatus('');
    this.board.setSelected(null);
    this.board.clearMoves();
  }

  // ------------------------------------------------------------------ turn flow
  async playerMove(m, opts = {}) {
    this.deselect();
    this.board.setHint(null);
    this.phase = 'busy';
    const gen = this.gen;
    const piece = this.b[m.fy][m.fx].t, captured = this.b[m.ty][m.tx];
    await this.executeMove(m, RED, opts);
    if (gen !== this.gen || this.state !== 'playing') return;
    if (this.tutorialMode) { // tutorial: no reply from Uncle, the coach checks the goal
      this.phase = 'player';
      this.hud.setTurn(RED);
      this.tutorial.report({ on: 'move', piece, captured, board: this.b });
      return;
    }
    if (this.checkEnd(BLACK)) return;
    this._saveMatch();
    this.startAiTurn();
  }

  startAiTurn() {
    this.phase = 'ai';
    this.hud.setTurn(BLACK, true);
    this.uncle.setMood('think', 30);
    const arm = this.uncle.arm;
    arm.idle = false;
    arm.setPose('relaxed');
    // hand to chin: stroking the beard while thinking
    const start = arm.target.clone();
    const gen = this.gen;
    if (!arm.busy) this.tweens.to(0.6, (k) => { if (!arm.busy) { arm.target.lerpVectors(start, this.uncle.chinWorld(), k); arm.fingerDown = 0.4 - 0.3 * k; } });
    const blind = !this.uncle.glassesOn;
    if (blind) this.say(LINES.glassesGone, 'think', 2.5);
    else if (this.level === 3 && Math.random() < 0.5) this.say(COMEDY.l3Glasses, 'think', 2.2);
    else if (Math.random() < 0.45) this.say(LINES.think, 'think', 2.2);
    this.aiStart = performance.now();
    this.thinkT = 0;
    const token = this._token();
    // without his glasses he plays much worse (noise boost) — the rules engine still only returns legal moves
    this.ai.request({ board: this.b, side: BLACK, level: this.level, noiseBoost: blind ? 220 : 0, historyKeys: this.positions })
      .then((res) => {
        if (!this._valid(token) || this.phase !== 'ai' || res.cancelled) return; // stale: restart / menu happened (B-06)
        if (res.fallback) console.warn('[AI] fallback move used:', res.reason);
        this._aiMoveReady(res.move);
      });
  }

  async _aiMoveReady(move) {
    const gen = this.gen;
    if (!move) { if (!this.checkEnd(BLACK)) this.endGame('win', 'stalemate'); return; }
    // keep a natural minimum "thinking" time
    const minThink = 0.9 + Math.random() * 0.6;
    if (this.thinkT < minThink) await this.tweens.wait(minThink - this.thinkT);
    if (gen !== this.gen || this.state === 'over') return;
    this.phase = 'busy';
    this.uncle.setMood('idle');
    this.hud.setTurn(BLACK, false);
    await this.executeMove(move, BLACK);
    if (gen !== this.gen || this.state !== 'playing') return;
    if (this.checkEnd(RED)) return;
    this.phase = 'player';
    this._saveMatch(); // "Continue" resumes from here
    if (this.level === 1 && Math.random() < 0.12) this.say(COMEDY.l1Blunder, 'shock', 2);
    this.clock.startPlayerTurn(); // the ONLY place the move clock restarts (B-10)
    this.nagged = 0;
    this.hud.setTurn(RED);
  }

  recordMove(m, side, score = true) {
    const notation = moveToNotation(this.b, m);
    const mover = this.b[m.fy][m.fx];
    const captured = this.b[m.ty][m.tx];
    const entry = { m, captured, notation, side, plyNoCapture: this.plyNoCapture };
    makeMove(this.b, m);
    this.rev++; // any AI / hint request for the previous position is now stale
    if (captured && score) entry.scoreDelta = this.scoreBook.recordCapture(side, captured.t);
    this.history.push(entry);
    if (score && this.history.length >= 100 && !this.tutorialMode) this.achieve('grandson');
    this.plyNoCapture = captured ? 0 : this.plyNoCapture + 1;
    this.positions.push(positionKey(this.b, opp(side)));
    this.hud.setMoves(this.history);
    if (captured) this.pieces.get(captured.id).userData.cell = null;
    return { mover, captured, entry };
  }

  async executeMove(m, side, opts = {}) {
    const gen = this.gen;
    const { mover, captured, entry } = this.recordMove(m, side, !opts.lan);
    const moverMesh = this.pieces.get(mover.id);
    const capMesh = captured ? this.pieces.get(captured.id) : null;

    const arm = side === RED ? this.playerArm : opts.lan ? this.blackPlayerArm : this.uncle.arm;
    this.rig.setFocus(moverMesh.position);
    if (opts.manual) {
      // dropped by the free hand: the piece lands, the victim is knocked into the tray
      const to = this.pieces.restPosition(m.tx, m.ty);
      const from = moverMesh.position.clone();
      await this.tweens.to(0.1, (k) => moverMesh.position.lerpVectors(from, to, k), Ease.in);
      if (gen !== this.gen) return;
      moverMesh.position.copy(to); moverMesh.rotation.set(0, 0, 0); moverMesh.userData.held = false;
      if (capMesh) {
        capMesh.userData.held = false;
        this.physics.launchTo(capMesh, this.board.traySlot(side), 0.65, 20);
        this.audio.whoosh();
        this.fx.text('吃!', to.clone().add(new THREE.Vector3(0, 1, 0)), { color: '#ff3b30', stroke: '#fff' });
        this.audio.slam(0.8);
        this.pieces.slamImpulse(to, 0.9, this.b, mover.id);
        this.rig.shake(0.15);
      } else this.audio.clack(1.2);
      this.fx.dust(to, 6, 0.6);
    } else await this.animateMove(arm, moverMesh, m, capMesh, side, gen);
    if (gen !== this.gen) return;
    this.rig.setFocus(null);
    moverMesh.userData.cell = { x: m.tx, y: m.ty };

    if (opts.lan) {
      if (captured) this.hud.addCaptured(captured, side === RED);
      this.board.setLastMove(m);
      this._afterPositionChange();
      if (this.hud.checkWho) this.audio.gong();
      return;
    }

    if (captured) {
      const name = NAMES[captured.s][captured.t];
      const v = Math.round(entry.scoreDelta);
      if (side === RED) {
        this.hud.addCaptured(captured, true);
        const big = captured.t === 'R';
        this.say(big ? LINES.playerBigCapture : LINES.playerCapture, big ? 'shock' : 'sad', 2.5, { p: name, pe: TYPE_NAMES_EN[captured.t] });
        this.uncle.anger = Math.min(100, this.uncle.anger + (big ? 20 : 8));
        if (captured.t === 'R' && ++this.blackChariotsTaken >= 2) this.achieve('chariots'); // 年轻人不讲武德
        if (Math.random() < 0.45) { // it was never his fault
          const b = this.blame.pick({ tod: this.env.tod, pigeon: this.pigeon.onBoard, teaUpright: this.teaUpright, glasses: this.uncle.glassesOn });
          this.say([b.line], 'angry', 2.6, null, { pri: PRIORITY.react, queue: true, cat: 'blame', cooldown: 8 });
        }
        if (Math.random() < 0.6) this.sayLi(LINES.liPlayerCapture, 'clap');
        this.hud.toast(`+${v}`, getLang() === 'en' ? `Captured ${TYPE_NAMES_EN[captured.t]}` : `吃${name}`, true, 900);
      } else {
        this.hud.addCaptured(captured, false);
        if (this.level === 4) this.say(COMEDY.l4Serious, 'angry', 2); // L4: no laughing, just slams
        else this.say(LINES.uncleCapture, 'laugh', 2.5, { p: name, pe: TYPE_NAMES_EN[captured.t] });
        this.uncle.anger = Math.max(0, this.uncle.anger - 10);
        if (Math.random() < 0.4) this.sayLi(LINES.liUncleCapture, 'point');
      }
      this.hud.setScore(this.score);
    }
    this.board.setLastMove(m);
    if (!captured && side === RED && Math.random() < 0.22) this.sayLi(LINES.liMove, 'point');
    const other = opp(side);
    this._afterPositionChange(); // persistent check banner + board marker + situation bar
    if (isInCheck(this.b, other)) {
      this.audio.gong();
      this.rig.shake(0.35);
      this.hud.toast(t('toast.check'), '', false, 1300);
      if (side === BLACK) this.say(LINES.uncleCheck, 'laugh', 2.2);
      else if (!captured) this.say(LINES.playerCheck, 'shock', 2.2);
    }
  }

  /**
   * The full human-like pick-and-place choreography (11 steps), driven by tweens.
   * Pieces are bound to the arm's REAL grip socket (A-02): the tweens only move the
   * hand target, the piece hangs from wherever the hand actually is. Carried pieces
   * travel above SAFE_Y so they never pass through other pieces, and are snapped
   * exactly onto the intersection when released.
   *  1 Reaching → 2 approach above → 3 Grabbing (descend + pinch, wait until the hand is there)
   *  4 Lifting (straight up) → 5 Moving (arc above the pieces) → 6 above the target
   *  7 Placing (straight down / slam) → 8 settle → 9 Releasing (exact snap) → 10 recoil → 11 Retracting
   */
  async animateMove(arm, mesh, m, capMesh, side, gen) {
    const tw = this.tweens;
    const alive = () => gen === this.gen;
    const from = this.pieces.restPosition(m.fx, m.fy);
    const to = this.pieces.restPosition(m.tx, m.ty);
    const isUncle = arm === this.uncle.arm;
    const anim = this.uncle.anim;
    const lookTarget = this.lanSide ? this.li.lookTarget : this.uncle.lookTarget;
    // Uncle Wang slams harder at higher levels and when capturing (he is very proud of captures)
    const power = isUncle ? 0.55 + this.level * 0.12 + (capMesh ? 0.45 : 0) : capMesh ? 0.75 : 0.3;
    const moveArm = (p, dur, ease = Ease.inOut, fd) => {
      const s = arm.target.clone(), sfd = arm.fingerDown;
      return tw.to(dur, (k) => {
        arm.target.lerpVectors(s, p, k);
        if (fd !== undefined) arm.fingerDown = sfd + (fd - sfd) * k;
      }, ease);
    };
    // wait until the real hand has arrived (body lean is smoothed), max `max` seconds
    const settle = async (max = 0.45) => {
      for (let t = 0; t < max && arm.reachError > 0.04; t += 0.03) if (!(await tw.wait(0.03))) return false;
      return alive();
    };
    const state = (s) => { if (isUncle) anim.setAction(arm.owner, s); };
    while (arm.busy && alive()) await tw.wait(0.1); // e.g. Uncle is busy slapping you back
    if (!alive()) return;
    arm.owner = 'move';
    arm.idle = false;
    if (!isUncle) arm.allowStretch = true; // the player's arm is the cartoon rubber arm
    arm.setPose('open');

    const pickUp = async (p) => { // steps 1–3 for a piece standing at p
      state('Reaching');
      lookTarget.copy(p);
      arm.setPose('open');
      await moveArm(_tmpV.copy(p).add(ABOVE), 0.42, Ease.inOut, 0.85);
      if (!alive()) return false;
      state('Grabbing');
      await moveArm(_tmpV.copy(p).add(HOLD), 0.15, Ease.out);
      if (!(await settle())) return false;
      arm.setPose('pinch');
      if (!(await tw.wait(0.08))) return false;
      return alive();
    };

    if (capMesh) {
      // capture first: pick the victim up and flick it into the tray (projectile physics)
      const cp = capMesh.position.clone();
      if (!(await pickUp(cp))) return;
      arm.attach(capMesh, HOLD);
      this.audio.pickup();
      state('Lifting');
      await moveArm(cp.clone().add(HOLD).setY(SAFE_Y + HOLD.y + 0.3), 0.16, Ease.out);
      if (!alive()) return;
      arm.release();
      const slot = this.board.traySlot(side);
      this.physics.launchTo(capMesh, slot, 0.7, 16);
      this.audio.whoosh();
      state('Releasing');
      arm.setPose('flick');
      const flickDir = slot.clone().sub(cp).setY(0).normalize().multiplyScalar(0.9);
      await moveArm(arm.target.clone().add(flickDir).add(new THREE.Vector3(0, 0.4, 0)), 0.14, Ease.out);
      if (!alive()) return;
    }

    // the moving piece
    if (!(await pickUp(from))) return;
    mesh.userData.selected = false;
    mesh.userData.lift = 0;
    arm.attach(mesh, HOLD);
    this.audio.pickup();

    // 4) lift straight up so it clears its neighbours
    state('Lifting');
    const p0 = from.clone().add(HOLD).setY(SAFE_Y + HOLD.y);
    await moveArm(p0, 0.14, Ease.out);
    if (!alive()) return;

    // 5–6) carry it along a raised arc (quadratic Bézier, always above SAFE_Y). Uncle winds up for the slam.
    state('Moving');
    const p2 = to.clone().add(HOLD).setY(SAFE_Y + HOLD.y + 0.2 + power * 1.0);
    const p1 = p0.clone().lerp(p2, 0.5);
    p1.y = Math.max(p0.y, p2.y) + 0.8 + power * 0.8;
    const dist = p0.distanceTo(p2);
    lookTarget.copy(to);
    await tw.to(0.36 + dist * 0.035, (k) => {
      const a = (1 - k) * (1 - k), b = 2 * (1 - k) * k, c = k * k;
      arm.target.set(a * p0.x + b * p1.x + c * p2.x, a * p0.y + b * p1.y + c * p2.y, a * p0.z + b * p1.z + c * p2.z);
    }, Ease.inOut);
    if (!alive()) return;
    if (!(await settle(0.3))) return; // the hand must really be above the target before it comes down

    // 7) the descent — straight down, fast and hard if it's a slam
    state('Placing');
    const land = to.clone().add(HOLD);
    await moveArm(land, power > 0.7 ? 0.085 : 0.16, Ease.in);
    if (!alive()) return;
    // 8) settle: the real pinch point reaches the intersection
    if (!(await settle(0.25))) return;
    // 9) release and snap EXACTLY onto the intersection
    state('Releasing');
    arm.release();
    mesh.position.copy(to);
    mesh.rotation.set(0, 0, 0);
    mesh.userData.held = false;
    this.fx.dust(to, power > 0.7 ? 10 : 4, power);
    // 10) the impact
    if (power > 0.7) {
      this.fx.text(isUncle ? '啪!' : '嗒', to.clone().add(new THREE.Vector3(0, 1.2, 0)), { size: 0.9 + power * 0.5 });
      this.audio.slam(Math.min(1.6, power));
      this.pieces.slamImpulse(to, power, this.b, mesh.userData.pieceId);
      this.rig.shake(0.12 * power);
      const tea = this.uncle.tea.userData.body;
      if (tea && tea.mesh.parent === this.scene && !this.uncle.arm.held) { // the tea jar jumps (unless he is holding it)
        this.physics.wake(tea);
        tea.vel.y += 1.5 + power * 2.2;
        tea.vel.x += (Math.random() - 0.5) * 0.6; tea.vel.z += (Math.random() - 0.5) * 0.6;
        tea.angVel.set((Math.random() - 0.5) * power * 2, 0, (Math.random() - 0.5) * power * 2);
      }
      for (const b of this.physics.bodies) if (b.mesh !== this.uncle.tea && Math.random() < 0.5) { this.physics.wake(b); b.vel.y += power * 1.5; }
      if (isUncle) arm.setPose('fist');
    } else this.audio.clack(1);
    await tw.wait(power > 0.7 ? 0.2 : 0.06);
    if (!alive()) return;

    // 11) retract (lift off first so fingers do not drag over the pieces)
    state('Retracting');
    arm.setPose('open');
    await moveArm(to.clone().add(ABOVE), 0.12, Ease.out);
    if (!alive()) return;
    await moveArm(arm.restPinch.clone(), 0.45, Ease.inOut, 0.4);
    if (!alive()) return;
    arm.setPose('relaxed');
    if (!isUncle) arm.allowStretch = !!this.hand.free;
    arm.idle = !(arm === this.playerArm && this.hand.free);
    arm.busy = false;
    if (!this.lanSide) this._keepTeaOnTable();
  }

  _keepTeaOnTable() {
    const t = this.uncle.tea;
    if (Math.abs(t.position.x) > TABLE.halfX - 0.5 || Math.abs(t.position.z) > TABLE.halfZ - 0.5 || t.position.y < TABLE.topY) {
      t.position.copy(this.uncle.teaHome); t.quaternion.identity();
      if (t.userData.body) { t.userData.body.vel.set(0, 0, 0); t.userData.body.angVel.set(0, 0, 0); }
    }
  }

  /** After a move: does the side to move have any legal move? repetition / 60-move draw? */
  checkEnd(sideToMove) {
    const st = gameStatus(this.b, sideToMove);
    if (st.over) {
      this.endGame(st.winner === RED ? 'win' : 'lose', st.reason);
      return true;
    }
    const key = this.positions[this.positions.length - 1];
    const reps = this.positions.filter((p) => p === key).length;
    if (reps >= 3) { this.endGame('draw', 'repetition'); return true; }
    if (this.plyNoCapture >= 120) { this.endGame('draw', 'nocapture'); return true; }
    return false;
  }

  endGame(result, reason) {
    if (this.state === 'over') return;
    this.state = 'over';
    this.phase = 'busy';
    this.deselect();
    const gen = this.gen;
    const cfg = AI_LEVELS[this.level];
    this.ai.cancelAll();
    this.hintPending = false;
    this.hand.drop(true);
    // The official record of the match is frozen HERE, before any table-flip theatrics (B-07).
    this.finalBoard = cloneBoard(this.b);
    const sc = this.scoreBook.final(result, this.level, this.clock.total); // penalties counted once (B-01)
    this.finalScore = sc;
    this.matchResult = { result, reason, level: this.level, moves: this.history.map((h) => h.notation), seconds: this.clock.total, score: sc };
    if (result === 'win' && !this.tutorialMode) {
      if (this.scoreBook.undos === 0) this.achieve('noUndo'); // 落子无悔
      if (this.level === MAX_LEVEL && this.scoreBook.undos === 0 && this.scoreBook.hints === 0) this.achieve('nightmare');
      if (this.mischief === 0) this.achieve('silent'); // 观棋不语
    }
    if (result === 'win') {
      this.wins++;
      save(SAVE.wins, this.wins);
      if (this.level >= this.unlocked && this.level < MAX_LEVEL) {
        this.unlocked = this.level + 1;
        save(SAVE.unlocked, this.unlocked);
      }
      this.selectedLevel = Math.min(this.level + 1, MAX_LEVEL);
      this.achieve('win');
      if (this.level === MAX_LEVEL) this.achieve('master');
    }
    const newBest = sc.total > this.best;
    if (newBest) { this.best = sc.total; save(SAVE.best, this.best); }
    if (sc.total > (this.bestBy[this.level] || 0)) { this.bestBy[this.level] = sc.total; save(SAVE.bestBy, this.bestBy); }
    if (result === 'win') { this.cleared[this.level] = true; save(SAVE.cleared, this.cleared); }
    this._clearSavedMatch();
    this.hud.setCheck(null);
    this.hud.setScore(sc.total);
    this.hud.setBest(this.best);

    const card = document.querySelector('#screen-over .result-card');
    card.classList.remove('win', 'lose', 'draw'); card.classList.add(result);
    document.getElementById('over-title').textContent = t('over.' + result);
    document.getElementById('over-sub').textContent = t(`over.${result}Sub`);
    const cert = document.getElementById('over-cert');
    cert.classList.toggle('hidden', result !== 'win');
    if (result === 'win') cert.innerHTML = `<h3>${t('over.cert')}</h3><p>${t('over.certBody', { lv: this.level, name: t(`lv${this.level}.name`) })}</p><div class="stamp" aria-hidden="true">老王<br>之印</div>`;
    const lines = [
      `<b>${t('reason.' + reason)}</b>`,
      t('over.line', { lv: this.level, name: t(`lv${this.level}.name`), t: fmt(this.clock.total), m: Math.ceil(this.history.length / 2) }),
      t('over.captures', { c: sc.capture, l: sc.lost }),
    ];
    if (sc.hintPenalty || sc.undoPenalty) lines.push(t('over.pen', { h: sc.hintPenalty, u: sc.undoPenalty }));
    if (result === 'win') lines.push(t('over.bonus', { w: sc.winBonus, tb: sc.timeBonus }));
    lines.push(`<b>${t('over.score', { s: sc.total, b: this.best })}</b> ${newBest ? `<span class="new">${t('over.newBest')}</span>` : ''}`);
    document.getElementById('over-detail').innerHTML = lines.join('<br>');
    document.getElementById('btn-next').style.display = result === 'win' && this.level < MAX_LEVEL ? '' : 'none';
    document.getElementById('btn-flip').style.display = result === 'lose' && reason !== 'flip' && reason !== 'rage' ? '' : 'none';
    // loss streak (for the 菜就多练 achievement in Phase 6)
    this.lossStreak = result === 'lose' ? load(SAVE.losses, 0) + 1 : 0;
    save(SAVE.losses, this.lossStreak);
    if (result === 'win') { let all = true; for (let i = 1; i <= MAX_LEVEL; i++) all = all && !!this.cleared[i]; if (all) this.achieve('parkGod'); }
    if (this.lossStreak >= 3) { // the referee (Old Li) delivers the verdict
      this.achieve('practice');
      this.tweens.wait(1.2).then(() => { if (gen === this.gen) { this.sayLi(COMEDY.referee, 'point', 3); this.hud.toast(pickLang(COMEDY.referee[0]), '', true, 2600); } });
    }

    let delay = 2.2;
    if (result === 'win') {
      this.audio.win();
      this.hud.toast(t('over.win'), t('over.winSub'), false, 2200);
      this.say(LINES.uncleLoses, 'angry', 2.5);
      // Uncle Wang can't take it… the full (skippable) table-flip performance
      this.flipPerformance(gen);
      delay = this.reducedMotion ? 3 : 9.5;
    } else if (result === 'lose') {
      if (reason !== 'flip') this.audio.lose();
      this.hud.toast(reason === 'timeout' ? t('reason.timeout') : t('over.lose'), t('over.loseSub'), false, 2000);
      if (reason === 'timeout') this.say(LINES.timeout, 'laugh', 3);
      else if (reason !== 'flip' && reason !== 'rage') this.say(LINES.uncleWins, 'laugh', 3);
      this.tweens.wait(3).then(() => { if (gen === this.gen && this.state === 'over') this.uncle.setMood('victory', 30); }); // Victory: fan held high
      delay = reason === 'flip' || reason === 'rage' ? 3.6 : 2.4;
    } else {
      this.audio.gong();
      this.hud.toast(t('over.draw'), t('reason.' + reason), false, 2000);
      this.say(LINES.draw, 'smug', 3);
    }
    this.tweens.wait(delay).then(() => { if (gen === this.gen && this.state === 'over') this.hud.show('over'); });
  }

  /** 掀桌 — every piece becomes a physics body and is launched off the table. */
  flipTable(who) {
    if (this.flipped) return;
    this.flipped = true;
    this.hand.drop(true);
    this.achieve('flip');
    this.sayLi(LINES.liFlip, 'shock');
    this.slowmo(0.35, 0.9);
    this.deselect();
    this.board.setCheck(null); this.board.setLastMove(null); this.board.setHint(null);
    const fromUncle = who === 'uncle';
    if (!fromUncle) this.say(LINES.playerFlip, 'shock', 3);
    this.uncle.setMood(fromUncle ? 'angry' : 'shock', 4);
    const push = fromUncle ? 1 : -1; // pieces fly away from whoever flips
    // B-07: only the VISUAL pieces fly. The logical board (this.b), the move list and the
    // frozen match record (this.finalBoard / this.matchResult) are never touched.
    this.visualDetached = true;
    for (const mesh of this.pieces.boardMeshes(this.b)) {
      mesh.userData.cell = null; mesh.userData.selected = false;
      this.physics.add(mesh, {
        vel: new THREE.Vector3((Math.random() - 0.5) * 9 + mesh.position.x * 0.8, 9 + Math.random() * 9, push * (4 + Math.random() * 7)),
        angVel: new THREE.Vector3((Math.random() - 0.5) * 30, (Math.random() - 0.5) * 20, (Math.random() - 0.5) * 30),
      });
    }
    this.physics.blast(new THREE.Vector3(0, -1, -push * 6), 6, 1);
    // the table and board jolt up and tilt
    const tg = this.env.tableGroup, bg = this.board.group;
    this.tweens.to(0.25, (k) => {
      const s = Math.sin(k * Math.PI);
      tg.position.y = bg.position.y = s * 0.8;
      tg.rotation.x = bg.rotation.x = s * 0.12 * push;
    }, Ease.out);
    // the flipper's arm sweeps up from under the table edge
    const arm = fromUncle ? this.uncle.arm : this.playerArm;
    arm.idle = false;
    arm.release(); // drop anything that was bound to the grip
    if (fromUncle) { this.uncle.anim.release(this.uncle.anim.owner); arm.owner = 'flip'; this.uncle.anim.setAction('flip', 'TableFlip'); } else arm.busy = true;
    arm.setPose('open');
    const edge = fromUncle ? new THREE.Vector3(-2, -1, -6.5) : new THREE.Vector3(2.5, -1, 6.5);
    const start = arm.target.clone();
    const gen = this.gen;
    this.tweens.to(0.15, (k) => arm.target.lerpVectors(start, edge, k)).then((done) => {
      if (!done || gen !== this.gen) return false;
      const s2 = arm.target.clone();
      return this.tweens.to(0.25, (k) => arm.target.lerpVectors(s2, edge.clone().add(new THREE.Vector3(0, 5, push * 3)), k), Ease.out);
    }).then((done) => { if (done && gen === this.gen) arm.setPose('fist'); });
    this.audio.crash();
    this.rig.shake(0.9);
    this.hud.toast('掀桌！', '(╯°□°)╯︵ ┻━┻', false, 2200);
  }

  undo() {
    if (this.state !== 'playing' || this.phase !== 'player') return;
    if (this.level === MAX_LEVEL && !this.tutorialMode) { this.say(LINES.undoBanned, 'angry'); this.audio.error(); this.hud.setStatus(t('hud.undoDisabled'), 2000); return; }
    if (this.tutorialMode) { this.tutorial.report({ on: 'action', act: 'undo' }); if (this.history.length < 1) { this.audio.whoosh(); return; } }
    if (this.history.length < (this.tutorialMode ? 1 : 2)) { this.audio.error(); return; }
    this.deselect();
    this.hand.drop(true);
    for (let i = 0; i < (this.tutorialMode ? 1 : 2); i++) {
      const e = this.history.pop();
      undoMove(this.b, e.m, e.captured);
      this.positions.pop();
      this.plyNoCapture = e.plyNoCapture;
      if (e.captured) this.scoreBook.revertCapture(e.side, e.captured.t); // reverses exactly what that move scored
      if (e.captured) {
        const cm = this.pieces.get(e.captured.id);
        this.physics.remove(cm);
        this.hud.removeCaptured(e.captured);
        this.board.trays[e.side].count = Math.max(0, this.board.trays[e.side].count - 1);
      }
    }
    this.rev++; // a pending hint for the undone position is now stale (B-06)
    this.hintPending = false;
    this.pieces.syncToBoard(this.b, this.physics);
    this.scoreBook.useUndo(); // charged once, here; never again at the end (B-01)
    this.hud.setScore(this.score);
    this.hud.setMoves(this.history);
    const last = this.history[this.history.length - 1];
    this.board.setLastMove(last ? last.m : null);
    this._afterPositionChange();
    this.board.setHint(null);
    this.audio.whoosh();
    this._saveMatch();
    this.say(LINES.undo, 'shake', 2.5);
    // NOTE: the move clock is deliberately NOT reset — undo must not buy extra time (B-10)
  }

  hint() {
    if (this.state !== 'playing' || this.phase !== 'player') return;
    if (this.tutorialMode) this.tutorial.report({ on: 'action', act: 'hint' });
    if (this.hintPending) { this.hud.toast(t('toast.hintWait'), '', true, 900); return; } // no double requests
    this.hintPending = true;
    const token = this._token();
    this.hintToken = token;
    this.hud.toast(t('toast.hintWait'), '', true, 900);
    this.ai.request({ board: this.b, side: RED, level: Math.min(3, MAX_LEVEL), historyKeys: this.positions }).then((res) => {
      if (this.hintToken === token) this.hintPending = false; // this request is finished either way
      if (!this._valid(token)) return; // the position changed (move / undo / restart): drop it, nothing charged
      if (!res.move || this.state !== 'playing' || this.phase !== 'player') return;
      if (!this.tutorialMode) this.scoreBook.useHint(); // charged once, only when a hint is actually shown (free in the tutorial)
      this.hud.setScore(this.score);
      this.board.setHint(res.move);
      this.hud.toast(moveToNotation(this.b, res.move), this.tutorialMode ? t('hud.hint') : `${t('hud.hint')} −30`, true, 2200);
      this.say(LINES.hint, 'smug', 2.2);
    });
  }

  /**
   * Uncle speaks through the DialogueManager: priority, per-category cooldown and a queue,
   * so important lines are never drowned out and jokes are not spammed (Phase 6).
   */
  say(list, mood, dur = 3, vars, opts = {}) {
    const line = pick(list, vars || {});
    line.mood = mood;
    const pri = opts.pri ?? this._linePri.get(list) ?? PRIORITY.react;
    const cat = opts.cat ?? this._lineCat.get(list) ?? null;
    const cooldown = opts.cooldown ?? (cat ? (pri === PRIORITY.chatter ? 12 : 3) : 0);
    return this.dialogue.say(line, { pri, cat, cooldown, dur, queue: opts.queue ?? pri >= PRIORITY.important });
  }

  _speakNow(line, dur) {
    this.hud.say(line, dur);
    if (line.mood) this.uncle.setMood(line.mood, dur);
    this.audio.speak(getLang() === 'en' ? line.en : line.zh, { lang: getLang() === 'en' ? 'en-US' : 'zh-CN' });
  }

  // ------------------------------------------------------------------ per-frame
  update(dt, time) {
    const playing = this.state === 'playing';
    const pa = this.lanSide === BLACK ? this.blackPlayerArm : this.playerArm;
    if (playing && !this.lanSide) {
      // the clock itself is advanced in tickReal() with REAL time (B-09)
      this.hud.setTime(this.clock.total);
      const limit = this.clock.moveLimit;
      if (this.phase === 'player') {
        if (limit) {
          this.hud.setClock(this.clock.remaining, limit);
          if (this.clock.expired) { this.endGame('lose', 'timeout'); return; }
        }
        if (this.clock.move > 22 * (this.nagged + 1)) { this.nagged++; this.say(this.nagged % 2 ? COMEDY.mentalAttack : LINES.idle, 'smug', 3); }
        // L2 personality: Uncle sips his tea while you think
        if (this.level === 2 && !this.tutorialMode && this.clock.move > 8 && this.elapsed - (this._lastSip || 0) > 25) { this._lastSip = this.elapsed; this.uncleDrink(); }
      } else if (limit) this.hud.setClock(null, limit);
      if (this.phase === 'ai') {
        this.thinkT += dt;
        // stroke the beard while thinking
        const arm = this.uncle.arm;
        if (!arm.idle && !arm.busy && this.thinkT > 0.6) arm.target.copy(this.uncle.chinWorld()).add(new THREE.Vector3(Math.sin(time * 3) * 0.15, -0.3 + Math.sin(time * 6) * 0.2, 0.2));
      }
    }

    // hover: highlight + the player's hand follows the mouse over the board
    if (playing && this.phase === 'player' && this.pointerInside && !this.hand.free) {
      // R-03 / Phase 7: hover uses a light pick (board, pieces, markers only) and only runs when the
      // pointer or camera moved, or at most 20× per second — not a full scene raycast every frame
      this._hoverT = (this._hoverT || 0) + dt;
      const camMoved = !this._lastCam || this._lastCam.distanceToSquared(this.camera.position) > 1e-6;
      if (this._pointerMoved || camMoved || this._hoverT > 0.05) {
        this._hoverT = 0; this._pointerMoved = false;
        (this._lastCam || (this._lastCam = new THREE.Vector3())).copy(this.camera.position);
        this._hoverHit = this._hoverPick();
      }
      const hit = this._hoverHit;
      const cell = hit && hit.cell;
      const ownSide = this.lanSide || RED;
      this.board.setHover(cell && this.b[cell.y][cell.x]?.s === ownSide ? cell : null);
      this.handGoal = hit && hit.point && this.board.bounds.containsPoint(hit.point)
        ? _hoverGoal.copy(hit.point).setY(BOARD_TOP + PIECE_HH + 1.3).lerp(pa.restPinch, 0.35)
        : null;
      this.renderer.domElement.style.cursor = hit && (hit.kind === 'target' || (hit.kind === 'piece' && this.b[hit.cell.y][hit.cell.x]?.s === ownSide)) ? 'pointer' : 'default';
    } else if (!this.hand.free) {
      this.board.setHover(null);
      this.handGoal = null;
    }
    this.dialogue.update();
    if (this.uncle.mood === 'stare') this.uncle.lookTarget.copy(this.playerArm.hand.position); // anti-cheat glare
    document.getElementById('btn-skip').classList.toggle('hidden', !(this.performing || (this.timeScale < 1 && this.slowT > 0)));
    if (!this.lanSide) this._updateComedy(dt, time);
    if (pa.idle && !this.hand.free && !this.hand.slapping && !this.hand.gesture && this.phase !== 'busy' && !this.flipped) {
      const goal = this.handGoal || pa.restPinch;
      pa.target.lerp(goal, Math.min(1, dt * 3.5));
      pa.fingerDown += ((this.handGoal ? 0.7 : 0.4) - pa.fingerDown) * Math.min(1, dt * 4);
    }
    // keep the uncle's eyes on the player's hand when idle
    if (this.phase === 'player' && !this.selected) this.uncle.lookTarget.lerp(pa.hand.position, Math.min(1, dt * 2));
  }
  // ================================================================== comedy systems
  /**
   * The 14-beat table-flip performance (skippable with the Skip button / Esc).
   * 1 freeze · 2 silence · 3 glare at the board · 4 slowly stands up · 5 glares at you
   * 6 moves his tea to safety · 7 "rolls up his sleeves" (he has none) · 8 grips the table
   * 9 deep breath (belly) · 10 the line · 11 FLIP · 12 slow motion · 13 pieces rain down
   * 14 he sits down, fan lowered (Defeat).
   */
  async flipPerformance(gen) {
    const u = this.uncle, arm = u.arm, tw = this.tweens;
    const alive = () => gen === this.gen && this.performing;
    this.performing = { gen, skipped: false };
    const beat = async (sec) => { await tw.wait(this.reducedMotion ? sec * 0.3 : sec); return alive(); };
    const cap = (i) => { const b = COMEDY.flipBeats[i]; this.hud.say({ zh: b[0], en: b[1] }, 1.6); };
    try {
      u.setMood('shock', 3); if (!(await beat(0.9))) return;                         // 1
      cap(0); if (!(await beat(0.8))) return;                                         // 2
      u.lookTarget.set(0, 0, 0); u.setMood('stare', 2); if (!(await beat(0.6))) return; // 3
      cap(1); arm.owner = 'flip'; arm.idle = false;
      const s0 = arm.target.clone();
      await tw.to(0.8, (k) => arm.target.lerpVectors(s0, u.chinWorld().add(new THREE.Vector3(0, 0, 2)), k)); if (!alive()) return; // 4
      u.lookTarget.copy(this.playerArm.hand.position); if (!(await beat(0.6))) return; // 5
      cap(2);                                                                          // 6
      const tea = u.tea, tp = tea.position.clone(), safe = tp.clone().add(new THREE.Vector3(-2.5, 0, -1.5));
      if (tea.userData.body) this.physics.remove(tea);
      await tw.to(0.6, (k) => { tea.position.lerpVectors(tp, safe, k); tea.position.y = tp.y + Math.sin(k * Math.PI) * 1.2; }); if (!alive()) return;
      cap(3); if (!(await beat(1.0))) return;                                         // 7
      cap(4); const s1 = arm.target.clone();                                           // 8
      await tw.to(0.45, (k) => arm.target.lerpVectors(s1, new THREE.Vector3(-2, 0.3, -6.6), k)); if (!alive()) return;
      u.pokeBelly(1.5); this.audio.whoosh(); if (!(await beat(0.7))) return;          // 9
      this.say(LINES.flip, 'angry', 2.2, null, { pri: PRIORITY.critical }); if (!(await beat(0.9))) return; // 10
    } finally {
      if (gen === this.gen) this._flipNow(gen);                                        // 11–14 (also what Skip jumps to)
    }
  }

  _flipNow(gen) {
    if (!this.performing || this.performing.done) return;
    this.performing.done = true;
    const u = this.uncle;
    if (!u.tea.userData.body || !this.physics.bodies.includes(u.tea.userData.body)) { // put the tea back into physics where it is
      this.physics.add(u.tea, { radius: 0.5, halfH: 0.75, restitution: 0.2, bouncy: 0.3 });
    }
    this.flipTable('uncle'); // 11 + 12 slow motion + 13 pieces rain (physics)
    this.tweens.wait(this.reducedMotion ? 1 : 3).then(() => { // 14
      if (gen !== this.gen) return;
      this.performing = null;
      u.setMood('sad', 30);
    });
  }

  /** Skip button / Esc: end slow motion and jump to the end of a performance */
  skipComedy() {
    this.timeScale = 1; this.slowT = 0;
    if (this.performing && !this.performing.done) { this.performing.skipped = true; const g = this.performing.gen; this.performing.done = false; this.tweens.clear(); this._flipNow(g); if (this.state === 'over') this.tweens.wait(1.5).then(() => { if (g === this.gen && this.state === 'over') this.hud.show('over'); }); }
    if (this._introSkip) this._introSkip();
  }

  /** 「禁止偷棋」 — after ten stealing attempts Uncle holds up a sign */
  _showSign() {
    if (!this._sign) {
      const c = document.createElement('canvas'); c.width = 512; c.height = 256;
      const x = c.getContext('2d');
      x.fillStyle = '#f4efe4'; x.fillRect(0, 0, 512, 256);
      x.strokeStyle = '#9e292b'; x.lineWidth = 14; x.strokeRect(10, 10, 492, 236);
      x.fillStyle = '#9e292b'; x.font = 'bold 120px KaiTi, STKaiti, serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillText('禁止偷棋', 256, 120);
      x.font = '28px sans-serif'; x.fillStyle = '#252723'; x.fillText('NO PIECE STEALING', 256, 212);
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
      const board = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 1.7), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8, side: THREE.DoubleSide }));
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 2.6, 8), new THREE.MeshStandardMaterial({ color: 0x6b4a2a }));
      stick.position.y = -1.8;
      this._sign = new THREE.Group(); this._sign.add(board, stick);
      this._sign.position.set(-2.2, 9.6, 1.6);
      this.uncle.torso.add(this._sign);
    }
    const sg = this._sign; sg.visible = true;
    const gen = this.gen;
    this.tweens.to(0.35, (k) => sg.scale.setScalar(Math.max(0.01, k)), Ease.outBack)
      .then(() => this.tweens.wait(3.2))
      .then(() => gen === this.gen && this.tweens.to(0.3, (k) => sg.scale.setScalar(Math.max(0.01, 1 - k))))
      .then(() => { if (gen === this.gen) sg.visible = false; });
  }

  /** Level 5 entrance: straightens up, adjusts glasses, puts the tea down, stares. Skippable. */
  async l5Entrance() {
    const gen = this.gen, u = this.uncle, arm = u.arm, tw = this.tweens;
    this.phase = 'busy';
    if (this.audio.setMusicMode) this.audio.setMusicMode('l5');
    let skipped = false;
    this._introSkip = () => { skipped = true; };
    this.performing = { gen, intro: true, done: false };
    const step = async (sec) => { await tw.wait(this.reducedMotion ? sec * 0.3 : sec); return gen === this.gen && !skipped; };
    try {
      u.setMood('smug', 2); this.hud.say({ zh: '（整理了一下背心）', en: '(straightens his singlet)' }, 1.4); u.pokeBelly(0.6);
      if (!(await step(1.2))) return;
      arm.owner = 'intro'; arm.idle = false;
      const s0 = arm.target.clone();
      await tw.to(1.0, (k) => arm.target.lerpVectors(s0, u.head.localToWorld(new THREE.Vector3(0.45, 0.25, 1.5)), k)); // slowly adjusts his glasses
      if (gen !== this.gen || skipped) return;
      this.hud.say({ zh: '（慢慢推了推眼镜）', en: '(slowly adjusts his glasses)' }, 1.4);
      if (!(await step(0.9))) return;
      await tw.to(0.6, (k) => arm.target.lerpVectors(arm.target.clone(), arm.restPinch, k));
      if (gen !== this.gen || skipped) return;
      this.hud.say({ zh: '（把茶杯轻轻放下）', en: '(puts the tea down, gently)' }, 1.4); this.audio.clack(0.4);
      if (!(await step(1.0))) return;
      u.setMood('stare', 3); this.hud.say({ zh: '（盯着你）', en: '(stares at you)' }, 1.2);
      if (!(await step(1.3))) return;
      this.say([COMEDY.l5Entrance[0]], 'smug', 3, null, { pri: PRIORITY.critical });
      if (!(await step(3.0))) return;
      this.say([COMEDY.l5Entrance[1]], 'stare', 3, null, { pri: PRIORITY.critical });
      if (!(await step(2.4))) return;
    } finally {
      this._introSkip = null;
      if (gen === this.gen) {
        if (skipped) this.say([COMEDY.l5Entrance[1]], 'stare', 2.5, null, { pri: PRIORITY.critical });
        this.performing = null;
        arm.busy = false; arm.idle = true; arm.target.copy(arm.restPinch);
        if (this.state === 'playing') { this.phase = 'player'; this.clock.startPlayerTurn(); this.hud.setTurn(RED); }
      }
    }
  }

  achieve(id) {
    if (this.ach[id] || !ACHIEVEMENTS[id]) return;
    this.ach[id] = Date.now();
    save(SAVE.ach, this.ach);
    this.hud.achievement(ACHIEVEMENTS[id]);
    this.audio.ding();
  }

  /** Slow motion: scale game time for `dur` real seconds. */
  slowmo(scale, dur) { if (this.reducedMotion) return; this.timeScale = scale; this.slowT = dur; }

  /** Called every frame with the REAL, unclamped frame time (not slowed by slow-motion). */
  tickReal(dt) {
    if (this.slowT > 0) { this.slowT -= dt; if (this.slowT <= 0) this.timeScale = 1; }
    this.clock.tick(dt, this.state === 'playing', this.phase === 'player');
  }

  sayLi(list, mood, dur = 2.6) {
    const line = pick(list);
    this.hud.sayLi(line, dur);
    if (mood) this.li.setMood(mood, dur);
    this.audio.speak(line.zh, { pitch: 1.35, rate: 1.25, interrupt: false });
  }

  /** 啪！ The face slap. */
  slapUncleFace(point, power = 1) {
    const u = this.uncle;
    const wasAngry = u.anger;
    u.slapFace(1, power);
    this.audio.slap(power);
    this.fx.text('啪!!', point.clone().add(new THREE.Vector3(0.5, 0.8, 0.5)), { size: 2.2, color: '#ffe14a', stroke: '#d4232c' });
    this.fx.dizzy(u.head, 2.2, 1.6, 1.7);
    this.rig.shake(0.45);
    this.slowmo(0.22, 0.35);
    this.hud.flash('white');
    this.achieve('firstSlap');
    // glasses / cap fly off (physics bodies)
    const vel = () => new THREE.Vector3(-5 - Math.random() * 4, 4 + Math.random() * 3, 2 + Math.random() * 3);
    if (u.glassesOn && Math.random() < 0.8) {
      u.detach(u.glasses, this.scene);
      this.physics.add(u.glasses, { radius: 0.8, halfH: 0.12, vel: vel(), angVel: new THREE.Vector3(5, 20, 8), restitution: 0.3 });
      this.audio.glassClink();
      this.propOffT.glasses = 0;
      this.achieve('glasses');
    }
    if (u.capOn && (power > 1.15 || Math.random() < 0.3)) {
      u.detach(u.cap, this.scene);
      this.physics.add(u.cap, { radius: 1.1, halfH: 0.4, vel: vel().add(new THREE.Vector3(1, 3, -2)), angVel: new THREE.Vector3(0, 15, 6), restitution: 0.2 });
      this.propOffT.cap = 0;
      this.achieve('bald');
      setTimeout(() => this.say(LINES.capGone, 'shock', 2), 900);
    }
    if (u.anger >= 100 && wasAngry < 100) { this.say(LINES.slappedAngry, 'angry', 2.5); this.tweens.wait(0.6).then(() => this.uncleRetaliate()); }
    else this.say(u.anger > 60 ? LINES.slappedAngry : LINES.slapped, 'shock', 2.5);
    this.sayLi(LINES.liSlap, 'laugh');
  }

  /** Slap / punch on the table: pieces hop, loose bodies jump, the tea rattles. */
  slamTable(point, power, palm) {
    this.audio.slam(power);
    this.fx.text(palm ? '啪!' : '咚!', point.clone().add(new THREE.Vector3(0, 1.3, 0)), { size: 1.3 });
    this.fx.dust(point, 12, power);
    this.pieces.slamImpulse(point, power * 1.2, this.b);
    this.rig.shake(0.25 * power);
    for (const b of this.physics.bodies) {
      const d = Math.hypot(b.mesh.position.x - point.x, b.mesh.position.z - point.z);
      if (d > 6) continue;
      this.physics.wake(b);
      b.vel.y += power * (6 - d) * 0.9;
      b.vel.x += (b.mesh.position.x - point.x) * 0.6;
      b.vel.z += (b.mesh.position.z - point.z) * 0.6;
      b.angVel.add(new THREE.Vector3((Math.random() - 0.5) * 8, 0, (Math.random() - 0.5) * 8));
    }
    if (this.pigeon.onBoard && this.pigeon.root.position.distanceTo(point) < 4) this.shooPigeon(this.pigeon.root.position, 'slap');
    this.uncle.anger = Math.min(100, this.uncle.anger + 3);
    if (Math.random() < 0.3) this.uncle.setMood('shock', 1);
  }

  tickle(strong = false) {
    this.uncle.pokeBelly(strong ? 2 : 1);
    this.uncle.anger = Math.max(0, this.uncle.anger - 5);
    this.say(LINES.tickle, 'laugh', 2);
    this.audio.boing();
    this.achieve('tickle');
  }

  shooPigeon(point, how) {
    if (!this.pigeon.scare()) return;
    this.fx.feathers(this.pigeon.root.position.clone().add(new THREE.Vector3(0, 0.7, 0)));
    this.fx.text('咕!!', this.pigeon.root.position.clone().add(new THREE.Vector3(0, 1.6, 0)), { color: '#ffffff', stroke: '#555' });
    this.audio.coo(); this.audio.flap();
    this.say(LINES.pigeonShoo, 'laugh', 2);
    this.achieve('pigeon');
  }

  _pigeonEvent(e) {
    if (e === 'arrive') { this.audio.flap(); this.audio.coo(); this.say(LINES.pigeonArrive, 'shock', 2.2); }
    if (e === 'land') { this.audio.coo(); this.sayLi(LINES.liPigeon, 'point'); }
    if (e === 'poop') { this.audio.splat(); this.say(LINES.pigeonPoop, 'shock', 2.5); this.uncle.anger = Math.min(100, this.uncle.anger + 10); this.achieve('poop'); }
  }

  /** Uncle Wang swings his (rubber) arm and slaps your hand away. */
  async uncleRetaliate(forSteal = false) {
    const arm = this.uncle.arm, pa = this.playerArm;
    if (this.retaliating || this.flipped) return;
    this.retaliating = true;
    const rage = !forSteal && this.uncle.anger >= 85; // a full-anger outburst counts towards the 3-strike table flip
    const gen = this.gen;
    while (arm.busy) {
      const ok = await this.tweens.wait(0.1);
      if (!ok || gen !== this.gen) return; // match was reset while waiting
    }
    arm.owner = 'slap';
    this.uncle.anim.setAction('slap', 'Slapping');
    arm.idle = false;
    if (!forSteal) this.say(LINES.retaliate, 'angry', 2.2);
    const start = arm.target.clone();
    const hand = pa.hand.position.clone();
    const wind = hand.clone().add(new THREE.Vector3(-3, 3, -2));
    arm.setPose('slap');
    await this.tweens.to(0.18, (k) => { arm.target.lerpVectors(start, wind, k); arm.wristTwist = (Math.PI / 2) * k; arm.fingerDown = 0.3; }, Ease.out);
    if (gen !== this.gen) return;
    this.audio.whip();
    const end = pa.hand.position.clone().add(new THREE.Vector3(1.5, 0, 0.5));
    await this.tweens.to(0.09, (k) => arm.target.lerpVectors(wind, end, k), Ease.in);
    if (gen !== this.gen) return;
    // no rubber arm for Uncle (A-03): if your hand is out of his reach, he only swats the air
    if (arm.pinchWorld(_tmpV).distanceTo(pa.hand.position) > 3.2) {
      this.audio.whoosh();
      this.say([['跑得倒挺快！', 'Quick little hands, eh!'], ['下次别让我逮着！', 'Next time I\'ll catch you!']], 'angry', 2);
      arm.wristTwist = 0; arm.setPose('relaxed');
      const s3 = arm.target.clone();
      await this.tweens.to(0.45, (k) => arm.target.lerpVectors(s3, arm.restPinch, k));
      if (gen !== this.gen) return;
      arm.busy = false; arm.idle = this.phase !== 'ai'; this.retaliating = false;
      return;
    }
    // impact on the player's hand
    pa.knockVel.add(new THREE.Vector3(14, 8, 10));
    this.hand.drop(true);
    this.hand.locked = 0.9;
    this.audio.slap(1.3);
    this.fx.text('啪!!', pa.hand.position.clone().add(new THREE.Vector3(0, 1.5, 0)), { size: 2, color: '#ff5a4a', stroke: '#fff' });
    this.hud.flash('red');
    this.rig.shake(0.7);
    this.slowmo(0.3, 0.3);
    pa.o.skinMat.emissive.setRGB(0.6, 0, 0);
    this.tweens.to(1.2, (k) => pa.o.skinMat.emissive.setRGB(0.6 * (1 - k), 0, 0));
    this.achieve('payback');
    this.sayLi(LINES.liSlap, 'laugh');
    await this.tweens.wait(0.25);
    if (gen !== this.gen) return;
    this.say(LINES.uncleWins.concat([['这叫礼尚往来。', 'That\'s called reciprocity.']]), 'laugh', 2.2);
    arm.wristTwist = 0;
    arm.setPose('relaxed');
    const s2 = arm.target.clone();
    await this.tweens.to(0.45, (k) => arm.target.lerpVectors(s2, arm.restPinch, k));
    if (gen !== this.gen) return;
    arm.busy = false;
    arm.idle = this.phase !== 'ai';
    this.retaliating = false;
    if (rage) {
      this.uncle.anger = 55;
      this.rageCount++;
      this.achieve('rage');
      if (this.rageCount >= 3 && this.state === 'playing') {
        this.say(LINES.rageFlip, 'angry', 3);
        this.flipTable('uncle');
        this.endGame('lose', 'rage');
      } else this.hud.toast(`老王暴怒 ${this.rageCount}/3`, 'RAGE — 3 次就掀桌！', true, 1800);
    }
  }

  /**
   * Uncle Wang takes a sip of tea (Drinking state): reach → wrap the hand round the jar →
   * lift to the mouth → tilt → put it back exactly where it was. The jar is bound to the grip socket.
   */
  async uncleDrink() {
    const arm = this.uncle.arm, u = this.uncle, tea = u.tea;
    const body = tea.userData.body;
    if (arm.busy || this.flipped || !this.teaUpright || !body || !body.sleeping) return false;
    if (tea.position.distanceTo(u.teaHome) > 1.5 || (this.hand.held && this.hand.held.mesh === tea)) return false;
    const gen = this.gen;
    arm.owner = 'drink'; arm.idle = false;
    u.anim.setAction('drink', 'Drinking');
    const alive = () => gen === this.gen;
    const home = tea.position.clone();
    const grip = home.clone().add(new THREE.Vector3(0.45, 0.15, -0.25)); // hand on the side of the jar facing him
    arm.setPose('open');
    const s0 = arm.target.clone(), fd0 = arm.fingerDown;
    await this.tweens.to(0.55, (k) => { arm.target.lerpVectors(s0, grip, k); arm.fingerDown = fd0 + (0.15 - fd0) * k; }, Ease.inOut);
    if (!alive()) return false;
    for (let t = 0; t < 0.4 && arm.reachError > 0.05; t += 0.05) if (!(await this.tweens.wait(0.05))) return false;
    if (!alive() || (this.hand.held && this.hand.held.mesh === tea)) { arm.busy = false; arm.idle = true; return false; }
    arm.setPose('cup');
    this.physics.remove(tea);
    const off = arm.pinchWorld(new THREE.Vector3()).sub(tea.position);
    const rot = new THREE.Euler(0, 0, 0);
    arm.attach(tea, off, rot);
    const mouth = () => u.head.localToWorld(new THREE.Vector3(0, -0.75, 1.55)).add(off).add(new THREE.Vector3(0, -0.35, 0));
    const g1 = arm.target.clone();
    await this.tweens.to(0.6, (k) => arm.target.lerpVectors(g1, mouth(), k), Ease.inOut);
    if (!alive()) return false;
    // sip: tilt the jar towards his mouth
    u.setMood('smug', 1.6);
    await this.tweens.to(0.35, (k) => { rot.x = -0.75 * k; arm.target.copy(mouth()); });
    if (!alive()) return false;
    this.audio.sip();
    await this.tweens.to(0.7, () => arm.target.copy(mouth()));
    if (!alive()) return false;
    await this.tweens.to(0.3, (k) => { rot.x = -0.75 * (1 - k); arm.target.copy(mouth()); });
    if (!alive()) return false;
    const g2 = arm.target.clone(), back = home.clone().add(off);
    await this.tweens.to(0.6, (k) => { arm.target.lerpVectors(g2, back, k); arm.target.y += Math.sin(k * Math.PI) * 0.6; }, Ease.inOut);
    if (!alive()) return false;
    for (let t = 0; t < 0.3 && arm.reachError > 0.04; t += 0.05) if (!(await this.tweens.wait(0.05))) return false;
    arm.release();
    tea.position.copy(home); tea.rotation.set(0, 0, 0);
    this.physics.add(tea, { radius: 0.5, halfH: 0.75, restitution: 0.2, bouncy: 0.3 });
    tea.userData.body.sleeping = true;
    this.audio.clack(0.5);
    arm.setPose('relaxed');
    const s2 = arm.target.clone();
    await this.tweens.to(0.45, (k) => arm.target.lerpVectors(s2, arm.restPinch, k));
    if (!alive()) return false;
    arm.busy = false;
    arm.idle = this.phase !== 'ai';
    return true;
  }

  /** Tea released by the free hand: if it ends up upright in front of Uncle, he calms down. */
  checkTeaServed(speed) {
    const t = this.uncle.tea;
    const gen = this.gen;
    this.tweens.wait(1.3).then(() => {
      if (gen !== this.gen) return;
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(t.quaternion);
      if (speed < 6 && up.y > 0.9 && t.position.z < -4.2 && t.position.z > -7 && Math.abs(t.position.x) < 6 && t.position.y > -0.5) {
        this.uncle.anger = Math.max(0, this.uncle.anger - 60);
        this.say(LINES.teaServed, 'smug', 3);
        this.audio.sip();
        this.achieve('tea');
        this.teaUpright = true;
      }
    });
  }

  _updateComedy(dt, time) {
    this.elapsed += dt;
    const u = this.uncle;
    this.hud.setAnger(u.anger);
    // anger steam & sweat
    if (u.anger > 60 && Math.random() < dt * 14) this.fx.steam(u.headWorld(new THREE.Vector3()).add(new THREE.Vector3((Math.random() - 0.5) * 1.5, 1.4, 0)), true);
    if (this.phase === 'ai' && this.level >= 3 && Math.random() < dt * 2) this.fx.sweat(u.headWorld(new THREE.Vector3()).add(new THREE.Vector3(0.9, 0.8, 0.8)));
    // tea steam (only while upright on the table)
    const tea = u.tea;
    const up = _t1.copy(_UPV).applyQuaternion(tea.quaternion); // no per-frame allocation (R-03)
    if (up.y > 0.9 && Math.random() < dt * 5) this.fx.steam(tea.position.clone().add(new THREE.Vector3(0, 0.95, 0)));
    // tea knocked over?
    if (this.teaUpright && up.y < 0.4 && this.hand.held?.mesh !== tea) {
      this.teaUpright = false;
      this.fx.splash(tea.position.clone().add(new THREE.Vector3(0, 0.3, 0)));
      this.audio.splat();
      this.say(Math.random() < 0.6 ? COMEDY.teaCrisis : LINES.teaKnocked, 'angry', 3.2, null, { pri: PRIORITY.critical });
      u.anger = Math.min(100, u.anger + 25);
      this.achieve('teaSpill');
    } else if (!this.teaUpright && up.y > 0.95) this.teaUpright = true;
    // thrown objects hitting Uncle's head (Box3 vs Box3) or the pigeon
    const headBox = u.headBox();
    for (const b of this.physics.bodies) {
      const m = b.mesh;
      if (m.userData.thrownAt == null || m.userData.hitDone || this.elapsed - m.userData.thrownAt > 3) continue;
      this.physics.updateBox(b);
      if (b.box.intersectsBox(headBox) && b.vel.length() > 3) {
        m.userData.hitDone = true;
        u.bonk(1.2);
        u.anger = Math.min(100, u.anger + 20);
        b.vel.set(-b.vel.x * 0.3, 4, -b.vel.z * 0.4);
        this.audio.bonk();
        this.fx.text('BONK!', m.position.clone().add(new THREE.Vector3(0, 1, 0)), { color: '#7cf', stroke: '#036' });
        this.fx.dizzy(u.head, 1.6, 1.6, 1.7);
        this.say(m === this.chicken.mesh ? LINES.chickenHit : LINES.bonked, 'angry', 2.2);
        if (m === this.chicken.mesh) this.squeezeChicken();
        this.sayLi(LINES.liSlap, 'laugh');
        this.achieve('bonk');
        if (u.anger >= 100) this.tweens.wait(0.5).then(() => this.uncleRetaliate());
      } else if (this.pigeon.onBoard && b.box.intersectsBox(this.pigeon.box)) {
        m.userData.hitDone = true;
        this.shooPigeon(this.pigeon.root.position, 'throw');
      }
    }
    // Uncle fetches his glasses / cap / fan back (or pulls out spares); Li's hat finds its way home
    const props = [
      ['glasses', u.glasses, () => u.glassesOn, () => { u.reattach(u.glasses); this._afterGlasses(); }],
      ['cap', u.cap, () => u.capOn, () => u.reattach(u.cap)],
      ['fan', u.fanProp, () => u.fanOn, () => u.reattach(u.fanProp)],
      ['liHat', this.li.hatG, () => this.li.hatG.parent === this.li.head, () => this._liHatHome()],
    ];
    for (const [name, g, isOn, restore] of props) {
      if (isOn()) { this.propOffT[name] = 0; continue; }
      if (this.hand.held && this.hand.held.mesh === g) { this.propOffT[name] = 0; continue; }
      this.propOffT[name] += dt;
      const arm = u.arm;
      const body = g.userData.body;
      const loose = g.parent === this.scene;
      const onTable = Math.abs(g.position.x) < 7.4 && Math.abs(g.position.z) < 6.8 && g.position.y > -0.6;
      if (name !== 'liHat' && loose && this.propOffT[name] > 2.5 && body && body.sleeping && onTable && !arm.busy && this.phase !== 'ai' && !this.retaliating) {
        this._fetchProp(g, name);
      } else if (this.propOffT[name] > (loose ? 7.5 : 6) && !arm.busy) {
        if (!loose && name !== 'liHat') this.say(LINES.giveBack, 'angry', 2);
        this.physics.remove(g);
        restore();
        this.fx.dust((name === 'liHat' ? this.li.headWorld(new THREE.Vector3()) : u.headWorld(new THREE.Vector3())).add(new THREE.Vector3(0, 0.6, 1)), 8, 0.4, 0xffffff);
        if (name === 'glasses' && loose) this.say([LINES.glassesBack[1]], 'smug', 2.2);
        this.propOffT[name] = 0;
      }
    }
    if (u.beard) u.beard.rotation.z *= Math.max(0, 1 - dt * 4);
    if (this.li) this.li.lookTarget.copy(this.hand.held && this.hand.held.mesh ? this.hand.held.mesh.position : u.headWorld(new THREE.Vector3()));
  }

  async _fetchProp(g, name) {
    const arm = this.uncle.arm;
    const gen = this.gen;
    arm.owner = 'fetch'; arm.idle = false;
    this.uncle.anim.setAction('fetch', 'Fetching');
    const s = arm.target.clone();
    const at = g.position.clone().add(new THREE.Vector3(0, 0.25, 0));
    arm.setPose('open');
    await this.tweens.to(0.5, (k) => { arm.target.lerpVectors(s, at, k); arm.fingerDown = 0.85; });
    if (gen !== this.gen) return;
    if (this.hand.held && this.hand.held.mesh === g) { arm.busy = false; arm.idle = true; return; }
    for (let t = 0; t < 0.4 && arm.reachError > 0.06; t += 0.05) if (!(await this.tweens.wait(0.05))) return;
    if (gen !== this.gen) return;
    arm.setPose('pinch');
    this.physics.remove(g);
    arm.attach(g, new THREE.Vector3(0, 0.25, 0)); // carried in the real grip, not lerped beside the hand
    const face = name === 'fan'
      ? this.uncle.fanHome.parent.getWorldPosition(new THREE.Vector3())
      : this.uncle.headWorld(new THREE.Vector3()).add(new THREE.Vector3(0, 0.3, 1.4));
    await this.tweens.to(0.55, (k) => arm.target.lerpVectors(at, face, k));
    arm.release();
    if (gen !== this.gen) return;
    this.uncle.reattach(g);
    if (name === 'glasses') { this.audio.glassClink(); this.say([LINES.glassesBack[0]], 'smug', 2); this._afterGlasses(); }
    arm.setPose('relaxed');
    const s2 = arm.target.clone();
    await this.tweens.to(0.4, (k) => arm.target.lerpVectors(s2, arm.restPinch, k));
    if (gen !== this.gen) return;
    arm.busy = false;
    arm.idle = true;
  }

  // ================================================================== free-hand freedom
  wearables() {
    return [
      { obj: this.uncle.glasses, slot: 'eyes', owner: 'uncle' },
      { obj: this.uncle.cap, slot: 'top', owner: 'uncle' },
      { obj: this.li.hatG, slot: 'top', owner: 'li' },
    ];
  }

  heads() {
    const u = this.uncle, li = this.li;
    const le = li.H.eyes[0].position;
    return {
      uncle: { head: u.head, eyes: u.glassesHome, top: u.capHome },
      li: { head: li.head, eyes: { pos: new THREE.Vector3(0, le.y, le.z + 0.3) }, top: li.hatHome },
      pigeon: { head: this.pigeon.headG, eyes: { pos: new THREE.Vector3(0, 0.06, 0.16), scale: 0.3 }, top: { pos: new THREE.Vector3(0, 0.2, -0.02), scale: 0.22 }, hidden: !this.pigeon.root.visible },
      chicken: { head: this.chicken.headG, eyes: { pos: new THREE.Vector3(0, 0.08, 0.2), scale: 0.32 }, top: { pos: new THREE.Vector3(0, 0.3, 0), scale: 0.25 } },
    };
  }

  propPhysics(mesh, body) {
    if (body) return { radius: body.radius, halfH: body.halfH, restitution: body.restitution, bouncy: body.bouncy };
    if (mesh === this.uncle.glasses) return { radius: 0.8, halfH: 0.12, restitution: 0.3 };
    if (mesh === this.uncle.cap) return { radius: 1.1, halfH: 0.4, restitution: 0.2 };
    if (mesh === this.li.hatG) return { radius: 1.6, halfH: 0.45, restitution: 0.2 };
    if (mesh === this.uncle.fanProp) return { radius: 1.2, halfH: 0.15, restitution: 0.2 };
    if (mesh === this.chicken.mesh) return { radius: 0.75, halfH: 0.55, restitution: 0.6, bouncy: 1.2 };
    return { radius: 0.43, halfH: 0.13 };
  }

  /** Something was snatched off a head / out of Uncle's hand. */
  onPropTaken(mesh) {
    const u = this.uncle;
    mesh.scale.setScalar(1);
    const from = mesh.userData.wornBy;
    mesh.userData.wornBy = null;
    if (mesh === u.glasses) {
      this.audio.glassClink();
      if (!from || from === 'uncle') { this.say(LINES.propTaken, 'shock', 2.2); u.anger = Math.min(100, u.anger + 15); }
    } else if (mesh === u.cap) {
      if (!from || from === 'uncle') { this.say(LINES.capTaken, 'shock', 2.2); u.anger = Math.min(100, u.anger + 10); }
    } else if (mesh === u.fanProp) {
      this.say(LINES.fanTaken, 'angry', 2.2); u.anger = Math.min(100, u.anger + 10);
    } else if (mesh === this.li.hatG && (!from || from === 'li')) {
      this.sayLi(LINES.liHatGone, 'shock');
    }
  }

  /** Released near a head? Put it on! */
  tryWear(mesh) {
    const w = this.wearables().find((o) => o.obj === mesh);
    if (!w) return false;
    let best = null, bd = Infinity;
    for (const [name, H] of Object.entries(this.heads())) {
      if (H.hidden) continue;
      const d = mesh.position.distanceTo(H.head.getWorldPosition(new THREE.Vector3()));
      const lim = name === 'pigeon' || name === 'chicken' ? 1.6 : 2.6;
      if (d < lim && d < bd) { bd = d; best = name; }
    }
    if (!best) return false;
    this.wear(w, best);
    return true;
  }

  wear(w, name, quiet = false) {
    const H = this.heads()[name];
    const spec = H[w.slot];
    this.physics.remove(w.obj);
    H.head.add(w.obj);
    w.obj.position.copy(spec.pos);
    w.obj.quaternion.copy(spec.quat || new THREE.Quaternion());
    w.obj.scale.setScalar(spec.scale || 1);
    // hats can be stacked (lol)
    const stacked = this.wearables().filter((o) => o.obj !== w.obj && o.slot === w.slot && o.obj.parent === H.head).length;
    w.obj.position.y += stacked * 0.42 * (spec.scale || 1);
    w.obj.userData.wornBy = name;
    if (quiet) return;
    this.audio.pop();
    this.fx.text('咔!', w.obj.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 1, 0)), { size: 0.9, color: '#ffffff', stroke: '#3a6ea5' });
    if (name === w.owner) {
      if (w.obj === this.uncle.glasses) { this.say([LINES.glassesBack[0]], 'smug', 2); this._afterGlasses(); }
      else if (name === 'uncle') this.say(LINES.fanReturned, 'smug', 2);
      return;
    }
    this.achieve('fashion');
    if (name === 'uncle') this.say(LINES.wearUncle, 'smug', 2.5);
    if (name === 'li') { this.sayLi(LINES.wearLi, 'laugh'); if (w.owner === 'uncle') setTimeout(() => this.say(LINES.giveBack, 'angry', 2), 1200); }
    if (name === 'pigeon' || name === 'chicken') { this.say(LINES.wearPigeon, 'laugh', 2.5); this.sayLi(LINES.liSlap, 'laugh'); if (name === 'pigeon') this.audio.coo(); else this.squeezeChicken(); }
  }

  _liHatHome() { this.wear({ obj: this.li.hatG, slot: 'top', owner: 'li' }, 'li', true); }

  tryReturnFan(mesh) {
    const u = this.uncle;
    if (mesh !== u.fanProp) return false;
    if (mesh.position.distanceTo(u.fanHome.parent.getWorldPosition(new THREE.Vector3())) > 2.4) return false;
    this.physics.remove(mesh);
    u.reattach(mesh);
    u.anger = Math.max(0, u.anger - 10);
    this.say(LINES.fanReturned, 'smug', 2);
    this.audio.pop();
    return true;
  }

  /** Beard pull / cheek pinch: Uncle's face follows your hand. */
  pullFace(h, handPos) {
    const u = this.uncle;
    if (h.type === 'beard') {
      const d = handPos.clone().sub(u.chinWorld(new THREE.Vector3()));
      const len = d.length();
      u.beard.scale.y = 1 + Math.min(2.2, len * 0.5);
      u.beard.rotation.x = THREE.MathUtils.clamp(d.z * 0.12, -0.5, 0.5);
      u.hs.pitch = Math.min(0.5, len * 0.1); u.hs.vp = 0;
      u.anger = Math.min(100, u.anger + 0.12);
      if (len > 5.5) { this.hand.held = null; this.hand.arm.setPose('open'); this.beardSnap(true); }
    } else {
      const c = u.head.localToWorld(u.H.surf(h.side * 0.72, -0.2, 0.7).multiplyScalar(1.05));
      const d = handPos.clone().sub(c);
      u.hs.yaw = THREE.MathUtils.clamp(d.x * 0.1, -0.6, 0.6); u.hs.vy = 0;
      u.hs.roll = THREE.MathUtils.clamp(-d.y * 0.06, -0.3, 0.3); u.hs.vr = 0;
      u.head.scale.set(1 + Math.min(0.28, Math.abs(d.x) * 0.07), 1 - Math.min(0.1, Math.abs(d.x) * 0.02), 1);
      u.anger = Math.min(100, u.anger + 0.06);
    }
  }

  beardSnap(ripped = false) {
    const b = this.uncle.beard;
    const s0 = b.scale.y;
    this.tweens.to(0.6, (k) => { b.scale.y = 1 + (s0 - 1) * Math.cos(k * Math.PI * 3) * (1 - k); b.rotation.x *= 0.9; });
    this.audio.pop(); this.audio.ouch();
    this.fx.text(ripped ? '嘶——!' : '啵!', this.uncle.chinWorld(new THREE.Vector3()).add(new THREE.Vector3(0, 0.5, 1)), { size: 1 });
    if (ripped) this.fx.feathers(this.uncle.chinWorld(new THREE.Vector3()), 10);
    this.uncle.anger = Math.min(100, this.uncle.anger + 12);
    this.uncle.setMood('angry', 1.5);
    this.achieve('beard');
    this.sayLi(LINES.liSlap, 'laugh');
  }

  cheekRelease() {
    const h = this.uncle.head;
    const sx = h.scale.x;
    this.tweens.to(0.5, (k) => { h.scale.x = 1 + (sx - 1) * Math.cos(k * Math.PI * 3) * (1 - k); h.scale.y = 1; });
    this.audio.pop();
    this.fx.text('啵!', this.uncle.headWorld(new THREE.Vector3()).add(new THREE.Vector3(1, 0, 1)), { size: 0.9 });
    this.uncle.anger = Math.min(100, this.uncle.anger + 6);
  }

  /** Waving his own fan at him cools him down. */
  fanUncle(dt, handPos) {
    const u = this.uncle;
    if (handPos.distanceTo(u.headWorld(new THREE.Vector3())) > 5) return;
    this.fanT += dt;
    u.anger = Math.max(0, u.anger - dt * 14);
    if (u.beard) u.beard.rotation.z = Math.sin(this.elapsed * 25) * 0.25;
    if (this.fanT > 1.0 && !this._fanSaid) { this._fanSaid = true; this.say(LINES.fanned, 'smug', 2.5); this.achieve('fan'); setTimeout(() => { this._fanSaid = false; this.fanT = 0; }, 6000); }
  }

  squeezeChicken() {
    this.chicken.squeeze();
    this.audio.squeak();
    this.fx.text('嘎——!', this.chicken.mesh.position.clone().add(new THREE.Vector3(0, 1.3, 0)), { color: '#ffe14a', stroke: '#e0281e', size: 1.2 });
    this.achieve('chicken');
    if (Math.random() < 0.4) this.uncle.setMood('shock', 1);
  }

  /** Released a piece you were stealing while Uncle can't see. */
  /**
   * Released a piece you were "stealing" while Uncle couldn't see.
   * B-08: stealing is pure theatre on the VISUAL piece — the logical board,
   * the turn, the score and the AI never change, and the piece always flies
   * back to its exact intersection. (The full anti-cheat show comes in Phase 6.)
   */
  finishSteal(h) {
    const { mesh } = h;
    mesh.userData.held = false;
    this.stealAttempts = (this.stealAttempts || 0) + 1;
    this.mischief++;
    // Uncle Wang Anti-Cheat System: stops fanning, stares at your hand, escalates
    const r = antiCheatReaction(this.stealAttempts);
    if (r.achievement) this.achieve(r.achievement);
    this.uncle.setMood('stare', 2.8);
    this.say([r.line], 'stare', 2.8, null, { pri: PRIORITY.important });
    this.uncle.anger = Math.min(100, this.uncle.anger + 6);
    if (r.sign) this._showSign();
    this.fx.text('嘘…', mesh.position.clone().add(new THREE.Vector3(0, 1, 0)), { color: '#cfe8ff', stroke: '#234', size: 0.9 });
    this.hand._returnPiece(h, 0.45);
  }

  /** Hook for when the glasses go back on (the anti-cheat reactions are added in Phase 6). */
  _afterGlasses() {}

}
