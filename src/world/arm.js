// ============================================================
// arm.js — a procedurally built human arm + hand driven by
// two-bone inverse kinematics (shoulder → elbow → wrist).
//  • Whole-body reach: when a target is far the body leans (torso pitch),
//    half-stands (rise), shifts forward and turns the torso (yaw) — like a
//    real person reaching across a table. Uncle Wang never stretches.
//  • Only the player's cartoon arm may stretch (allowStretch, "rubber arm").
//  • Elbow solver: pole vector with smoothing, the elbow is kept above the
//    table and outside the body (capsule), hand never goes through the board.
//  • Grip socket: a held object is bound to the REAL pinch point every frame.
//  • Five articulated fingers with poses: relaxed / pinch / open / fist / point …
// ============================================================
import * as THREE from 'three';
import { muscleLathe, buildHand } from './humanoid.js';

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _v4 = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _up = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _qTwist = new THREE.Quaternion();
const _tgt = new THREE.Vector3();
const _wt = new THREE.Vector3();
const _sp = new THREE.Vector3();
const _pole = new THREE.Vector3();
const _p = new THREE.Vector3();
const _qq = new THREE.Vector3();
const _c = new THREE.Vector3();
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const Z_AXIS = new THREE.Vector3(0, 0, 1);
const DOWN = new THREE.Vector3(0, -1, 0);

export const POSES = {
  relaxed: [0.25, 0.3, 0.35, 0.42, 0.5],
  pinch: [0.85, 0.72, 0.95, 1.05, 1.1],
  open: [0.0, 0.05, 0.05, 0.08, 0.1],
  fist: [1.0, 1.25, 1.3, 1.3, 1.3],
  point: [0.9, 0.0, 1.3, 1.35, 1.35],
  flick: [0.6, 0.0, 0.1, 0.15, 0.2],
  slap: [0.05, -0.05, -0.05, -0.05, -0.05],
  thumbs: [-0.2, 1.3, 1.35, 1.35, 1.35],
  claw: [0.5, 0.7, 0.7, 0.7, 0.7],
  cup: [0.55, 0.7, 0.75, 0.8, 0.85], // wrapped around a jar
};

/** distance from point p to segment ab; writes the closest point to out */
function closestOnSegment(p, a, b, out) {
  _v4.subVectors(b, a);
  const t = THREE.MathUtils.clamp(_v3.subVectors(p, a).dot(_v4) / Math.max(1e-6, _v4.lengthSq()), 0, 1);
  return out.copy(a).addScaledVector(_v4, t);
}

export class HumanArm {
  /**
   * opts: skinMat, sleeveMat, hip (Vector3), shoulderOffset (Vector3), facing (+1 toward +z / −1 toward −z),
   *       pole (Vector3 elbow hint), upperLen, foreLen, restPinch (Vector3),
   *       maxPitch, maxSlide, risePerSlide | riseMax (stand-up curve), yawMax,
   *       applyLean(theta, slide, rise, yaw), flattenFar (bool), minElbowY, minPinchY,
   *       bodyCapsule(outA, outB) → radius   (elbow must stay outside), sleeveFore (bool)
   */
  constructor(scene, opts) {
    this.o = opts;
    this.scene = scene;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.a = opts.upperLen;
    this.b = opts.foreLen;
    this.lean = 0;
    this.yaw = 0;
    this.target = opts.restPinch.clone();
    this.restPinch = opts.restPinch.clone();
    this.fingerDown = 0.4;
    this.poseName = 'relaxed';
    this.curls = POSES.relaxed.slice();
    this.wristTwist = 0;
    this.stretch = 1; // >1 when the rubber arm is stretched beyond human reach
    this.allowStretch = false;
    this.knock = new THREE.Vector3(); // extra offset from being hit (decays like a spring)
    this.knockVel = new THREE.Vector3();
    this.idle = true;
    this.idleW = 1; // blends the idle fidget in/out smoothly
    this.owner = null; // who controls this arm right now (animation state machine, A-06)
    this.shoulder = new THREE.Vector3();
    this.elbow = new THREE.Vector3();
    this.wrist = new THREE.Vector3();
    this.elbowAlpha = 0; // smoothed rotation of the elbow around the shoulder→wrist axis
    this._lastPole = new THREE.Vector3(1, 0, 0);
    this.pinchLocal = new THREE.Vector3(0.12, -0.42, 1.3);
    this.held = null; // { obj, offset, swing: Vector3 } bound to the grip socket
    this._lastPinch = new THREE.Vector3();
    this._pinchVel = new THREE.Vector3();
    this.reachError = 0; // distance between the requested pinch target and the real pinch (diagnostics)
    this._dummy = new THREE.Object3D();
    this._build();
    this.update(0, 0);
  }

  /** compatibility with the older boolean flag — `busy` is now arm ownership */
  get busy() { return this.owner !== null; }
  set busy(v) { this.owner = v ? (this.owner || 'game') : null; }

  _build() {
    const { skinMat, sleeveMat } = this.o;
    const T = this.o.thick || 1;
    const R0 = 0.46 * T, R1 = 0.36 * T, R2 = 0.27 * T;
    const upperMat = sleeveMat || skinMat;
    const foreMat = this.o.sleeveFore ? sleeveMat : skinMat;
    const sl = !!this.o.sleeveFore;
    this.upper = new THREE.Mesh(muscleLathe(R0 * (sleeveMat ? 1.15 : 1), R1 * (sl ? 1.25 : 1), sl ? 0.05 : 0.16, 0.42, 32, sl ? 0.08 : 0), upperMat);
    this.fore = new THREE.Mesh(muscleLathe(R1 * (sl ? 1.25 : 1.02), R2 * (sl ? 1.35 : 1), sl ? 0.04 : 0.18, 0.22, 32, sl ? 0.1 : 0), foreMat);
    this.shoulderBall = new THREE.Mesh(new THREE.SphereGeometry(R0 * (sleeveMat ? 1.2 : 1.05), 32, 24), upperMat);
    this.elbowBall = new THREE.Mesh(new THREE.SphereGeometry(R1 * (this.o.sleeveFore ? 1.25 : 1.02), 28, 20), this.o.sleeveFore ? sleeveMat : upperMat);
    this.wristBall = new THREE.Mesh(new THREE.SphereGeometry(R2 * 1.02, 24, 16), skinMat);
    this.elbowR = R1 * 1.1;
    for (const m of [this.upper, this.fore, this.shoulderBall, this.elbowBall, this.wristBall]) {
      m.castShadow = true;
      m.userData.kind = this.o.kind || 'arm';
      this.group.add(m);
    }
    if (this.o.sleeveFore) { // knitted cuff
      this.cuff = new THREE.Mesh(new THREE.TorusGeometry(R2 * 1.3, 0.1, 12, 32), sleeveMat);
      this.group.add(this.cuff);
    }

    // ---- the hand: fingers along +z, back of the hand +y, thumb on +x (right hand)
    const H = buildHand(skinMat, this.o.nailMat);
    this.hand = H.hand;
    this.group.add(this.hand);
    this.fingers = H.fingers;
    this.thumb = H.thumb;
    this.hand.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.userData.kind = this.o.kind || 'arm'; } });
    const hs = this.o.handScale || 1;
    this.hand.scale.setScalar(hs);
    // the grip socket: the real pinch point between thumb and index finger
    this.gripSocket = new THREE.Object3D();
    this.gripSocket.position.copy(this.pinchLocal);
    this.hand.add(this.gripSocket);
    this.pinchLocal.multiplyScalar(hs);
  }

  setPose(name) { this.poseName = name; }

  /** forward lean is λ (0..1) — returns rise for that lean */
  _rise(lambda) {
    const o = this.o;
    if (o.riseMax) return o.riseMax * Math.pow(Math.min(1, lambda / 0.55), 0.8); // stands up early, then bends over
    return o.maxSlide * lambda * (o.risePerSlide || 0);
  }

  /** Shoulder position for lean λ (0..1) and torso yaw ψ: torso pitches, rises, slides and turns. */
  shoulderAt(lambda, out, yaw = 0) {
    const { hip, shoulderOffset: O, facing, maxPitch, maxSlide } = this.o;
    const th = maxPitch * lambda, s = maxSlide * lambda;
    const lx = O.x, ly = O.y * Math.cos(th), lz = facing * (O.y * Math.sin(th) + O.z);
    const c = Math.cos(yaw), sn = Math.sin(yaw);
    return out.set(hip.x + lx * c + lz * sn, hip.y + this._rise(lambda) + ly, hip.z + facing * s - lx * sn + lz * c);
  }

  _yawFor(target, lambda) {
    const ym = this.o.yawMax || 0;
    if (!ym) return 0;
    const { hip, facing } = this.o;
    const ang = Math.atan2((target.x - hip.x) * facing, (target.z - hip.z) * facing);
    return THREE.MathUtils.clamp(ang, -ym, ym) * Math.min(1, lambda * 1.5) * facing;
  }

  _fdFor(lambda) {
    if (!this.o.flattenFar || lambda <= 0.6) return this.fingerDown;
    return this.fingerDown - THREE.MathUtils.clamp((lambda - 0.6) / 0.4, 0, 1) * 0.45 * Math.min(1, this.fingerDown / 0.85);
  }

  _orientHand(target, fingerDown, outQuat) {
    // horizontal reach direction from the resting shoulder
    this.shoulderAt(0, _v1);
    _dir.subVectors(target, _v1); _dir.y = 0;
    if (_dir.lengthSq() < 1e-4) _dir.set(0, 0, this.o.facing);
    _dir.normalize();
    const fd = THREE.MathUtils.clamp(fingerDown, 0, 0.88);
    const fingerDir = _v2.copy(_dir).multiplyScalar(1 - fd).addScaledVector(DOWN, fd).normalize();
    _up.copy(Y_AXIS).multiplyScalar(1 - fd).addScaledVector(_dir, fd).normalize();
    this._dummy.position.set(0, 0, 0);
    this._dummy.up.copy(_up);
    this._dummy.lookAt(fingerDir);
    outQuat.copy(this._dummy.quaternion);
    if (this.wristTwist) outQuat.multiply(_qTwist.setFromAxisAngle(Z_AXIS, this.wristTwist));
    return outQuat;
  }

  /** World position of the pinch point (between thumb and index) — where a held piece hangs from. */
  pinchWorld(out = new THREE.Vector3()) {
    return out.copy(this.pinchLocal).applyQuaternion(this.hand.quaternion).add(this.hand.position);
  }

  /** Bind an object to the grip socket; it follows the REAL hand every frame (A-02). */
  attach(obj, offset, rot = null) {
    this.held = { obj, offset: offset.clone(), swing: new THREE.Vector2(), rot }; // rot: Euler to hold instead of swinging
    obj.userData.held = true;
  }

  /** Unbind the held object (the caller places it exactly). */
  release() {
    const h = this.held;
    this.held = null;
    if (h) h.obj.userData.held = false;
    return h ? h.obj : null;
  }

  update(dt, time) {
    const o = this.o;
    const goal = POSES[this.poseName] || POSES.relaxed;
    const k = dt ? Math.min(1, dt * 14) : 1;
    for (let i = 0; i < 5; i++) this.curls[i] += (goal[i] - this.curls[i]) * k;

    const target = _tgt.copy(this.target);
    this.idleW += ((this.idle ? 1 : 0) - this.idleW) * (dt ? Math.min(1, dt * 3) : 1);
    if (this.idleW > 0.001) { // breathing / fidgeting
      target.x += Math.sin(time * 0.9) * 0.12 * this.idleW;
      target.y += Math.sin(time * 1.7) * 0.06 * this.idleW;
      target.z += Math.cos(time * 0.7) * 0.1 * this.idleW;
    }
    // knock-back spring (when this hand gets slapped)
    if (dt) {
      this.knockVel.addScaledVector(this.knock, -90 * dt).multiplyScalar(Math.max(0, 1 - 9 * dt));
      this.knock.addScaledVector(this.knockVel, dt);
    }
    target.add(this.knock);
    if (o.minPinchY !== undefined && target.y < o.minPinchY) target.y = o.minPinchY; // never through the board

    // choose how far to lean (and turn) so the wrist is reachable without stretching
    const reach = (this.a + this.b) * (o.reachFactor || 0.97);
    let need = 1;
    for (let l = 0; l <= 1.0001; l += 0.05) {
      this._orientHand(target, this._fdFor(l), _q);
      _wt.copy(this.pinchLocal).applyQuaternion(_q).negate().add(target);
      if (this.shoulderAt(l, _sp, this._yawFor(target, l)).distanceTo(_wt) <= reach) { need = l; break; }
    }
    // lunge quickly, settle back slowly (natural)
    const rate = need > this.lean ? 7 : 3.5;
    this.lean += (need - this.lean) * (dt ? Math.min(1, dt * rate) : 1);
    const yawGoal = this._yawFor(target, need);
    this.yaw += (yawGoal - this.yaw) * (dt ? Math.min(1, dt * 5) : 1);
    if (o.applyLean) o.applyLean(o.maxPitch * this.lean, o.maxSlide * this.lean, this._rise(this.lean), this.yaw);
    this.shoulderAt(this.lean, this.shoulder, this.yaw);

    const q = this._orientHand(target, this._fdFor(this.lean), _q);
    const wristTarget = _wt.copy(this.pinchLocal).applyQuaternion(q).negate().add(target);
    this._solveIK(this.shoulder, wristTarget, dt);
    this._placeBone(this.upper, this.shoulder, this.elbow);
    this._placeBone(this.fore, this.elbow, this.wrist);
    this.shoulderBall.position.copy(this.shoulder);
    this.elbowBall.position.copy(this.elbow);
    this.wristBall.position.copy(this.wrist);
    if (this.cuff) {
      this.cuff.position.lerpVectors(this.elbow, this.wrist, 0.93);
      this.cuff.quaternion.setFromUnitVectors(Z_AXIS, _dir.subVectors(this.wrist, this.elbow).normalize());
    }
    // if the wrist fell short (unreachable), the hand keeps its orientation at the real wrist
    this.hand.position.copy(this.wrist);
    this.hand.quaternion.copy(q);

    // fingers
    const c = this.curls;
    for (let i = 0; i < 4; i++) {
      const j = this.fingers[i].joints;
      j[0].rotation.x = c[i + 1] * 0.9;
      j[1].rotation.x = c[i + 1] * 1.15;
      j[2].rotation.x = c[i + 1] * 0.75;
    }
    const tj = this.thumb.joints;
    tj[0].rotation.set(c[0] * 0.5, 0.75 - c[0] * 0.7, -0.4);
    tj[1].rotation.x = c[0] * 0.55;
    tj[2].rotation.x = c[0] * 0.5;

    // grip socket binding
    const pinch = this.pinchWorld(_p);
    this.reachError = pinch.distanceTo(target);
    if (dt) this._pinchVel.subVectors(pinch, this._lastPinch).divideScalar(dt);
    this._lastPinch.copy(pinch);
    if (this.held) {
      const h = this.held;
      h.obj.position.copy(pinch).sub(h.offset);
      // the piece swings a little with the hand's horizontal velocity (damped)
      const kk = dt ? Math.min(1, dt * 10) : 1;
      h.swing.x += (THREE.MathUtils.clamp(this._pinchVel.z * 0.035, -0.35, 0.35) - h.swing.x) * kk;
      h.swing.y += (THREE.MathUtils.clamp(-this._pinchVel.x * 0.035, -0.35, 0.35) - h.swing.y) * kk;
      if (h.rot) h.obj.rotation.copy(h.rot);
      else h.obj.rotation.set(h.swing.x, h.obj.rotation.y, h.swing.y);
    }
  }

  _solveIK(S, T, dt) {
    let a = this.a, b = this.b;
    const d = _dir.subVectors(T, S);
    let dist = d.length();
    // cartoon rubber arm: stretch the bones instead of falling short (player only)
    const want = this.allowStretch ? Math.min(4, dist / ((a + b) * 0.995)) : 1;
    this.stretch += (Math.max(1, want) - this.stretch) * (dt ? Math.min(1, dt * 30) : 1);
    if (!this.allowStretch && this.stretch < 1.0005) this.stretch = 1;
    a *= this.stretch; b *= this.stretch;
    dist = THREE.MathUtils.clamp(dist, Math.abs(a - b) + 0.01, a + b - 0.001);
    d.normalize();
    const along = (a * a - b * b + dist * dist) / (2 * dist);
    const h = Math.sqrt(Math.max(0, a * a - along * along));
    // pole: project the hint onto the plane ⟂ d; fall back to the last good pole when degenerate
    _pole.copy(this.o.pole).addScaledVector(d, -this.o.pole.dot(d));
    if (_pole.lengthSq() < 1e-4) _pole.copy(this._lastPole).addScaledVector(d, -this._lastPole.dot(d));
    if (_pole.lengthSq() < 1e-6) _pole.set(1, 0, 0).addScaledVector(d, -d.x);
    _pole.normalize();
    this._lastPole.copy(_pole);
    _qq.crossVectors(d, _pole); // second basis vector of the elbow circle
    _c.copy(S).addScaledVector(d, along); // circle centre
    // pick the elbow angle α closest to the pole hint that keeps the elbow above the table
    // and outside the body capsule (A-03 / IK body avoidance)
    let best = 0;
    if (this.o.minElbowY !== undefined || this.o.bodyCapsule) {
      let bestScore = Infinity;
      const capA = _v1, capB = _v2;
      const capR = this.o.bodyCapsule ? this.o.bodyCapsule(capA, capB) : 0;
      for (let i = -12; i <= 12; i++) {
        const al = i * 0.13;
        _sp.copy(_c).addScaledVector(_pole, h * Math.cos(al)).addScaledVector(_qq, h * Math.sin(al));
        let pen = 0;
        if (this.o.minElbowY !== undefined) pen += Math.max(0, this.o.minElbowY - (_sp.y - this.elbowR)) * 10;
        if (capR) {
          const dd = closestOnSegment(_sp, capA, capB, _v3).distanceTo(_sp) - capR - this.elbowR;
          pen += Math.max(0, -dd) * 10;
        }
        const score = pen + Math.abs(al - this.elbowAlpha) * 0.05 + Math.abs(al) * 0.25;
        if (score < bestScore) { bestScore = score; best = al; }
      }
    }
    this.elbowAlpha += (best - this.elbowAlpha) * (dt ? Math.min(1, dt * 10) : 1);
    const al = this.elbowAlpha;
    this.elbow.copy(_c).addScaledVector(_pole, h * Math.cos(al)).addScaledVector(_qq, h * Math.sin(al));
    this.wrist.copy(S).addScaledVector(d, dist);
  }

  _placeBone(mesh, from, to) {
    const dir = _v2.subVectors(to, from);
    const len = dir.length();
    mesh.position.copy(from).addScaledVector(dir, 0.5);
    const thin = 1 / Math.sqrt(this.stretch); // stretched rubber gets thinner
    mesh.scale.set(thin, len, thin);
    mesh.quaternion.setFromUnitVectors(Y_AXIS, dir.divideScalar(len || 1));
  }
}
