// ============================================================
// handControl.js — 自由手 FREE HAND MODE + slapping.
//  • F toggles free-hand mode: your hand follows the mouse on a
//    horizontal plane (wheel = height, Box3-clamped to the table area).
//  • Left button: grab whatever is under your hand — your own pieces
//    (drag & drop = a real move), loose pieces, the tea jar, Uncle Wang's
//    glasses or cap… release to drop, or swing and release to THROW
//    (hand velocity → projectile physics).
//  • Right button (any mode) or K: SLAP. Aim at Uncle Wang's face, the
//    board, the pigeon, his belly… The arm stretches like rubber if needed.
//  • 1–4: gestures (thumbs-up, point, fist-bang, wave).
// ============================================================
import * as THREE from 'three';
import { legalMovesFrom, RED, BLACK } from '../core/rules.js';
import { BOARD_TOP, PIECE_HH, cellToWorld } from '../world/board.js';
import { Ease } from './tween.js';
import { LINES } from '../ui/lines.js';

const HOLD = new THREE.Vector3(0, 0.22, 0);
const CANCEL = Symbol('cancelled');
/** Tween helpers that abort the whole async flow (throw CANCEL) when the tween was
 *  cancelled or the match was reset meanwhile — so no animation continues into a new match. */
function guarded(tweens, isAlive) {
  const check = (ok) => { if (!ok || !isAlive()) throw CANCEL; return true; };
  return { to: (...a) => tweens.to(...a).then(check), wait: (d) => tweens.wait(d).then(check) };
}
const AREA = new THREE.Box3(new THREE.Vector3(-9.5, -0.2, -11), new THREE.Vector3(9.5, 9, 9.5)); // where the hand may go (W10)

export class HandControl {
  constructor(game) {
    this.g = game;
    this.free = false;
    this.height = 1.6;
    this.plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.cursor = new THREE.Vector3(3.5, 1.6, 4);
    this.held = null;
    this.vel = new THREE.Vector3();
    this.prev = new THREE.Vector3();
    this.slapping = false;
    this.locked = 0; // seconds the hand is stunned after being slapped back
    this.gesture = null;
  }

  get arm() { return this.g.playerArm; }

  toggle(on = !this.free) {
    this.free = on;
    const c = this.g.rig.controls;
    c.mouseButtons.LEFT = on ? null : THREE.MOUSE.ROTATE;
    c.mouseButtons.MIDDLE = on ? THREE.MOUSE.ROTATE : THREE.MOUSE.DOLLY;
    c.enableZoom = !on;
    this.arm.allowStretch = on;
    this.arm.idle = !on;
    this.arm.setPose(on ? 'open' : 'relaxed');
    if (!on) this.drop(true);
    this.g.deselect();
    this.g.hud.setFreeHand(on);
    this.g.hud.toast(on ? '✋ 自由手 开' : '自由手 关', on ? 'FREE HAND · 左键抓/扔 · 右键拍 · 滚轮高低' : 'FREE HAND OFF', true, 1800);
    this.g.audio.select();
  }

  onWheel(dy) {
    if (!this.free) return;
    this.height = THREE.MathUtils.clamp(this.height - dy * 0.004, 0.5, 6);
  }

  /** Where the mouse points on the hand's horizontal plane, clamped to the AREA Box3. */
  _cursorPoint() {
    this.plane.constant = -(BOARD_TOP + this.height);
    this.g.raycaster.setFromCamera(this.g.pointer, this.g.camera);
    const p = new THREE.Vector3();
    if (!this.g.raycaster.ray.intersectPlane(this.plane, p)) return this.cursor;
    return AREA.clampPoint(p, p);
  }

  update(dt, time) {
    const arm = this.arm;
    if (this.locked > 0) this.locked -= dt;
    // hand velocity (for throwing)
    const pinch = arm.target;
    if (dt > 0) {
      const v = pinch.clone().sub(this.prev).divideScalar(dt);
      this.vel.lerp(v, Math.min(1, dt * 20));
      this.prev.copy(pinch);
    }
    if (this.held) this._updateHeld(dt, time);
    if (!this.free || this.slapping || this.gesture || arm.busy || this.dipping) return;
    if (this.locked > 0) return;
    this.cursor.copy(this._cursorPoint());
    arm.target.lerp(this.cursor, Math.min(1, dt * 16));
    arm.fingerDown += (0.65 - arm.fingerDown) * Math.min(1, dt * 6);
    // highlight the intersection under a dragged piece
    if (this.held && this.held.type === 'board') {
      const cell = this._nearCell(this.held.mesh.position);
      const legal = cell && this.held.moves.some((m) => m.tx === cell.x && m.ty === cell.y);
      this.g.board.setHover(legal ? cell : null);
    }
    if (arm.stretch > 2.5) this.g.achieve('rubber');
    if (arm.stretch > 1.8 && !this._stretchSnd) { this._stretchSnd = true; this.g.audio.stretch(); }
    if (arm.stretch < 1.3) this._stretchSnd = false;
  }

  _updateHeld(dt, time) {
    const h = this.held;
    if (h.type === 'beard' || h.type === 'cheek') { this.g.pullFace(h, this.arm.target); return; }
    if (h.type === 'pigeon') { this.g.pigeon.root.position.copy(this.arm.target).add(new THREE.Vector3(0, -0.75, 0)); return; }
    const m = this.held.mesh;
    if (m === this.g.uncle.fanProp && this.vel.length() > 5) this.g.fanUncle(dt, this.arm.target);
    m.position.copy(this.arm.target).sub(HOLD);
    if (this.held.type === 'board' || this.held.type === 'stolen' || this.held.type === 'steal') {
      // dangling swing from hand velocity
      m.rotation.x += (THREE.MathUtils.clamp(this.vel.z * 0.03, -0.6, 0.6) - m.rotation.x) * Math.min(1, dt * 10);
      m.rotation.z += (THREE.MathUtils.clamp(-this.vel.x * 0.03, -0.6, 0.6) - m.rotation.z) * Math.min(1, dt * 10);
    }
  }

  _nearCell(p) {
    const x = Math.round(p.x + 4), y = Math.round(4.5 - p.z);
    if (x < 0 || x > 8 || y < 0 || y > 9) return null;
    if (Math.hypot(p.x - (x - 4), p.z - (4.5 - y)) > 0.7) return null;
    return { x, y };
  }

  // ------------------------------------------------------------------ grabbing
  async onDown() {
    const g = this.g;
    const gen = g.gen;
    if (!this.free || this.held || this.slapping || this.locked > 0 || this.arm.busy) return;
    const p = this.arm.target.clone();
    const W = new THREE.Vector3();
    const flat = (a) => Math.hypot(a.x - p.x, a.z - p.z);
    let best = null, bestD = Infinity;
    const consider = (d, lim, cand) => { if (d < lim && d < bestD) { bestD = d; best = cand; } };
    // things worn on heads (glasses, caps, hats) and Uncle's fan
    for (const w of g.wearables()) {
      if (w.obj.parent === g.scene || !w.obj.visible) continue;
      consider(p.distanceTo(w.obj.getWorldPosition(W)), 1.5, { type: 'wear', mesh: w.obj, w });
    }
    if (g.uncle.fanOn) consider(p.distanceTo(g.uncle.fanProp.localToWorld(W.set(0, 2.2, 0.6))), 1.9, { type: 'fan', mesh: g.uncle.fanProp });
    // beard & cheeks (only when the hand is right there)
    consider(p.distanceTo(g.uncle.chinWorld(W)), 1.2, { type: 'beard' });
    for (const side of [-1, 1]) consider(p.distanceTo(g.uncle.head.localToWorld(g.uncle.H.surf(side * 0.72, -0.2, 0.7).multiplyScalar(1.08))), 0.9, { type: 'cheek', side });
    // the pigeon
    if (g.pigeon.onBoard) consider(flat(g.pigeon.root.position), 1.3, { type: 'pigeon' });
    // pieces on the board
    for (let y = 0; y < 10; y++) for (let x = 0; x < 9; x++) {
      const pc = g.b[y][x];
      if (!pc) continue;
      const mesh = g.pieces.get(pc.id);
      if (mesh.userData.held) continue; // already in someone's hand (e.g. Uncle mid-move)
      consider(flat(mesh.position), 0.75, { type: 'board', mesh, piece: pc, cell: { x, y } });
    }
    // loose physics objects
    for (const b of g.physics.bodies) {
      if (p.y - b.mesh.position.y > this.height + 3) continue;
      consider(flat(b.mesh.position), b.radius + 0.55, { type: 'body', mesh: b.mesh, body: b });
    }
    if (!best) {
      const belly = (g.uncle.bellyAnchor || g.uncle.belly).getWorldPosition(W);
      if (p.distanceTo(belly) < 3) { this.arm.setPose('claw'); g.tickle(); setTimeout(() => this.arm.setPose('open'), 400); return; }
      this.arm.setPose('pinch'); this.pinchingAir = true; return;
    }

    switch (best.type) {
      case 'wear': case 'fan':
        g.scene.attach(best.mesh);
        best.opts = g.propPhysics(best.mesh);
        best.type = 'body';
        this.arm.setPose('pinch');
        this.held = best;
        g.onPropTaken(best.mesh);
        g.audio.pickup();
        return;
      case 'beard': case 'cheek':
        this.arm.setPose('pinch');
        this.held = best;
        best.start = this.arm.target.clone();
        g.audio.ouch();
        g.say(best.type === 'beard' ? LINES.beardPull : LINES.cheekPinch, 'angry', 2);
        return;
      case 'pigeon':
        this.arm.setPose('claw');
        this.held = best;
        g.pigeon.state = 'held';
        g.audio.coo(); g.audio.flap();
        g.fx.feathers(g.pigeon.root.position.clone().add(new THREE.Vector3(0, 0.7, 0)), 6);
        g.achieve('pigeonHold');
        return;
      case 'board':
        if (best.piece.s === BLACK) return this._stealAttempt(best);
        if (g.state !== 'playing' || g.phase !== 'player') {
          g.say(LINES.notYourTurn, 'angry', 2);
          this.arm.knockVel.add(new THREE.Vector3(2, 2, 4));
          return;
        }
        break;
    }
    await this._dipAndPinch(best.mesh.position.clone());
    if (gen !== g.gen) return; // the match was reset during the reach
    if (best.type === 'board') {
      if (g.state !== 'playing' || g.phase !== 'player') return;
      g.deselect();
      best.moves = legalMovesFrom(g.b, best.cell.x, best.cell.y);
      g.board.showMoves(best.moves, g.b);
      g.board.setSelected(best.cell);
      best.mesh.userData.held = true;
    } else {
      best.opts = g.propPhysics(best.mesh, best.body);
      g.physics.remove(best.mesh);
    }
    this.held = best;
    g.audio.pickup();
    if (best.mesh === g.chicken.mesh) { g.squeezeChicken(); }
  }

  async _dipAndPinch(objPos) {
    const arm = this.arm;
    this.dipping = true;
    arm.setPose('open');
    const s = arm.target.clone();
    const down = objPos.clone().add(HOLD);
    const ok = await this.g.tweens.to(0.1, (k) => { arm.target.lerpVectors(s, down, k); arm.fingerDown = 0.65 + 0.2 * k; }, Ease.out);
    if (ok) { arm.setPose('pinch'); await this.g.tweens.wait(0.05); }
    this.dipping = false;
  }

  async _stealAttempt(best) {
    const g = this.g;
    const gen = g.gen;
    const blind = !g.uncle.glassesOn;
    if (blind && best.piece.t === 'K') { g.say(LINES.kingSteal, 'shock', 2); return; }
    await this._dipAndPinch(best.mesh.position.clone());
    if (gen !== g.gen) return;
    best.mesh.userData.held = true;
    this.held = best;
    if (blind && g.state === 'playing' && g.phase === 'player') {
      // he can't see a thing… but Old Li can
      best.type = 'steal';
      g.audio.pickup();
      if (!(await g.tweens.wait(1.3)) || gen !== g.gen) return;
      if (this.held === best && Math.random() < 0.45) {
        g.sayLi(LINES.liSnitch, 'point');
        g.uncle.setMood('shock', 2);
        g.uncle.anger = Math.min(100, g.uncle.anger + 20);
        if (!(await g.tweens.wait(0.8)) || gen !== g.gen) return;
        g.say(LINES.blindHuh, 'angry', 2.2);
      }
      return;
    }
    best.type = 'stolen';
    g.say(LINES.stealPiece, 'angry', 2.2);
    g.uncle.anger = Math.min(100, g.uncle.anger + 18);
    if (!(await g.tweens.wait(0.45)) || gen !== g.gen) return;
    if (this.held === best) g.uncleRetaliate(true);
  }

  onUp() {
    if (this.pinchingAir) { this.pinchingAir = false; this.arm.setPose('open'); }
    if (!this.free || !this.held) return;
    this.release();
  }

  release() {
    const g = this.g, h = this.held;
    if (!h) return;
    this.held = null;
    this.arm.setPose('open');
    g.board.setHover(null);
    switch (h.type) {
      case 'beard': g.beardSnap(); return;
      case 'cheek': g.cheekRelease(); return;
      case 'pigeon': g.pigeon.state = 'walk'; g.pigeon.scare(); g.pigeon._flyOut(1.5); g.audio.flap(); return;
      case 'steal': g.finishSteal(h); return;
      case 'stolen': this._returnPiece(h, 0.3); return;
    }
    if (h.type === 'board') {
      h.mesh.userData.held = false;
      g.board.clearMoves();
      g.board.setSelected(null);
      const cell = this._nearCell(h.mesh.position);
      const mv = cell && h.moves.find((m) => m.tx === cell.x && m.ty === cell.y);
      if (mv && g.state === 'playing' && g.phase === 'player') {
        g.playerMove(mv, { manual: true });
        g.achieve('handMove');
      } else if (cell && cell.x === h.cell.x && cell.y === h.cell.y) {
        this._returnPiece(h, 0.12);
        g.audio.clack(0.8);
      } else {
        g.fx.text('犯规!', h.mesh.position.clone().add(new THREE.Vector3(0, 1, 0)), { color: '#ff5a4a', stroke: '#fff' });
        g.audio.error();
        g.say(LINES.illegalDrag, 'laugh', 2.2);
        this._returnPiece(h, 0.35);
      }
      return;
    }
    // a loose object: put it on someone's head, give the fan back, or THROW it
    if (g.tryWear(h.mesh) || g.tryReturnFan(h.mesh)) return;
    const v = this.vel.clone().multiplyScalar(1.15);
    v.y += 1.5;
    const speed = v.length();
    if (speed > 9) g.audio.whip();
    const spin = Math.min(30, speed * 2);
    g.physics.add(h.mesh, { ...h.opts, vel: v, angVel: new THREE.Vector3((Math.random() - 0.5) * spin, (Math.random() - 0.5) * spin, (Math.random() - 0.5) * spin) });
    h.mesh.userData.thrownAt = g.elapsed;
    h.mesh.userData.hitDone = false;
    if (h.mesh === g.uncle.tea) g.checkTeaServed(speed);
  }

  _returnPiece(h, dur) {
    const g = this.g;
    const from = h.mesh.position.clone();
    const to = g.pieces.restPosition(h.cell.x, h.cell.y);
    const peak = Math.max(from.y, to.y) + 1.2;
    const gen = g.gen;
    g.tweens.to(dur, (k) => {
      h.mesh.position.lerpVectors(from, to, k);
      h.mesh.position.y = THREE.MathUtils.lerp(from.y, to.y, k) + Math.sin(k * Math.PI) * (peak - Math.max(from.y, to.y));
      h.mesh.rotation.x *= 0.8; h.mesh.rotation.z *= 0.8;
    }, Ease.inOut).then(() => {
      if (gen !== g.gen) return;
      h.mesh.position.copy(to);
      h.mesh.rotation.set(0, 0, 0);
      h.mesh.userData.held = false;
      g.audio.clack(0.7);
    });
  }

  /** Let go of anything held (e.g. when slapped back or toggling the mode off). */
  drop(silent = false) {
    if (!this.held) return;
    if (['beard', 'cheek', 'pigeon'].includes(this.held.type)) { this.release(); return; }
    if (this.held.type === 'board' || this.held.type === 'stolen' || this.held.type === 'steal') {
      const h = this.held;
      this.held = null;
      h.mesh.userData.held = false;
      this.g.board.clearMoves(); this.g.board.setSelected(null);
      this._returnPiece(h, 0.3);
    } else this.release();
    if (!silent) this.g.audio.pickup();
  }

  // ------------------------------------------------------------------ slapping
  /** Right click: slap whatever is under the cursor. */
  async slap(hit) {
    const g = this.g, arm = this.arm;
    if (this.slapping || this.locked > 0 || arm.busy) return;
    if (this.held) this.drop(true);
    this.slapping = true;
    const gen = g.gen;
    const wasIdle = arm.idle;
    arm.idle = false;
    arm.allowStretch = true;
    let kind = hit ? hit.kind : 'air';
    if (kind === 'uncle') kind = 'head'; // any slap at Uncle Wang goes for the face
    let target;
    if (kind === 'head') target = g.uncle.headWorld(new THREE.Vector3()).add(new THREE.Vector3(1.0, -0.25, 0.6));
    else if (hit && hit.point) target = hit.point.clone().add(new THREE.Vector3(0, kind === 'board' || kind === 'piece' || kind === 'target' ? 0.35 : 0, 0));
    else target = this._cursorPoint().clone();
    if (kind === 'piece' || kind === 'target') kind = 'board';
    const tableHit = kind === 'board' || kind === 'tea';
    // 1) wind up: raise the hand back and to the right, palm sideways
    arm.setPose('slap');
    const start = arm.target.clone();
    const wind = tableHit
      ? target.clone().add(new THREE.Vector3(0.4, 3.2, 1.2))
      : target.clone().add(new THREE.Vector3(2.4, 1.0, 1.4));
    const tw = guarded(g.tweens, () => gen === g.gen);
    try {
      await tw.to(0.13, (k) => {
        arm.target.lerpVectors(start, wind, k);
        arm.wristTwist = tableHit ? 0 : -Math.PI / 2 * k;
        arm.fingerDown = tableHit ? 0.55 : 0.6 - 0.45 * k;
      }, Ease.out);
      g.audio.whip();
      // 2) the swing — impact at the target
      const through = tableHit ? target.clone() : target.clone().add(new THREE.Vector3(-1.8, -0.2, 0));
      let hitDone = false;
      await tw.to(tableHit ? 0.08 : 0.1, (k) => {
        arm.target.lerpVectors(wind, through, k);
        if (!hitDone && k >= (tableHit ? 0.98 : 0.5)) { hitDone = true; this._impact(kind, target, hit); }
      }, Ease.in);
      if (!hitDone) this._impact(kind, target, hit);
      await tw.wait(0.18);
      // 3) recover
      arm.wristTwist = 0;
      arm.setPose(this.free ? 'open' : 'relaxed');
      arm.allowStretch = this.free;
      if (!this.free) {
        const s2 = arm.target.clone();
        await tw.to(0.4, (k) => arm.target.lerpVectors(s2, arm.restPinch, k), Ease.inOut);
        arm.idle = wasIdle || true;
      }
    } catch (e) {
      if (e !== CANCEL) throw e;
      arm.wristTwist = 0; // reset() already restored the arm for the new match
      arm.allowStretch = this.free;
    }
    this.slapping = false;
  }

  _impact(kind, point, hit) {
    const g = this.g;
    const st = this.arm.stretch;
    if (st > 1.8) g.audio.stretch();
    if (st > 2.5) g.achieve('rubber');
    switch (kind) {
      case 'head': g.slapUncleFace(point, 1 + Math.min(0.6, (st - 1) * 0.3)); break;
      case 'belly': g.tickle(true); g.fx.text('噗!', point, { color: '#ffd1dc' }); g.audio.boing(); break;
      case 'pigeon': g.shooPigeon(point, 'slap'); break;
      case 'chicken': g.squeezeChicken(); g.slamTable(point, 0.6, true); break;
      case 'bystander':
        g.audio.slap(0.7); g.fx.text('啪!', point);
        g.sayLi(LINES.liSlapped, 'shock');
        break;
      case 'board':
      case 'tea':
        g.slamTable(point, 1.25, true);
        break;
      default:
        g.audio.whip();
        g.fx.text('呼~', point, { color: '#ffffff', stroke: '#3a6ea5', size: 1 });
    }
  }

  // ------------------------------------------------------------------ gestures
  async doGesture(n) {
    const g = this.g, arm = this.arm;
    if (this.gesture || this.slapping || arm.busy || this.locked > 0) return;
    this.gesture = n;
    arm.idle = false;
    const start = arm.target.clone();
    const gen = g.gen;
    const tw = guarded(g.tweens, () => gen === g.gen);
    try {
      const face = g.uncle.headWorld(new THREE.Vector3());
      if (n === 1) { // 👍 thumbs up → Uncle is flattered
        arm.setPose('thumbs');
        const p = new THREE.Vector3(2.2, 4.2, 3.5);
        await tw.to(0.3, (k) => { arm.target.lerpVectors(start, p, k); arm.fingerDown = 0.4 * (1 - k); arm.wristTwist = (Math.PI / 2) * k; });
        g.uncle.anger = Math.max(0, g.uncle.anger - 25);
        g.say(LINES.thumbs, 'smug', 2.2);
        await tw.to(0.8, (k) => { arm.target.y = p.y + Math.sin(k * Math.PI * 4) * 0.25; });
      } else if (n === 2) { // 👉 pointing at him
        arm.setPose('point');
        const p = face.clone().lerp(new THREE.Vector3(2.5, 3.5, 5), 0.6);
        await tw.to(0.3, (k) => { arm.target.lerpVectors(start, p, k); arm.fingerDown = 0.15; });
        g.uncle.anger = Math.min(100, g.uncle.anger + 8);
        g.say(LINES.pointAt, 'angry', 2);
        await tw.to(0.9, (k) => { arm.target.x = p.x + Math.sin(k * Math.PI * 6) * 0.3; });
      } else if (n === 3) { // ✊ bang the table
        arm.setPose('fist');
        const base = this.free ? this.cursor.clone() : new THREE.Vector3(2.5, 0.4, 3);
        base.y = BOARD_TOP + 0.45;
        const up = base.clone().add(new THREE.Vector3(0, 3, 0.5));
        await tw.to(0.18, (k) => arm.target.lerpVectors(start, up, k), Ease.out);
        for (let i = 0; i < 2; i++) {
          await tw.to(0.07, (k) => arm.target.lerpVectors(up, base, k), Ease.in);
          g.slamTable(base, 1.0, false);
          await tw.to(0.12, (k) => arm.target.lerpVectors(base, up, k), Ease.out);
        }
      } else if (n === 4) { // 👋 wave
        arm.setPose('open');
        const p = new THREE.Vector3(3, 4, 4);
        await tw.to(0.3, (k) => { arm.target.lerpVectors(start, p, k); arm.fingerDown = 0.4 * (1 - k) - 0.3 * k; });
        g.say(LINES.wave, 'smug', 2);
        await tw.to(1.0, (k) => { arm.wristTwist = Math.sin(k * Math.PI * 6) * 0.5; arm.target.x = p.x + Math.sin(k * Math.PI * 6) * 0.4; });
      }
      arm.wristTwist = 0;
      arm.setPose(this.free ? 'open' : 'relaxed');
      if (!this.free) {
        const s2 = arm.target.clone();
        await tw.to(0.35, (k) => arm.target.lerpVectors(s2, arm.restPinch, k));
        arm.idle = true;
      }
    } catch (e) {
      if (e !== CANCEL) throw e;
      arm.wristTwist = 0;
    }
    this.gesture = null;
  }

  reset() {
    this.held = null;
    this.slapping = false;
    this.gesture = null;
    this.dipping = false;
    this.locked = 0;
    if (this.free) { this.arm.idle = false; this.arm.allowStretch = true; this.arm.setPose('open'); }
  }
}

export { HOLD, cellToWorld, RED, PIECE_HH };
