// ============================================================
// cameraRig.js — orbit camera (W9): mouse orbit/zoom via OrbitControls,
// keyboard orbit (Q/E rotate, Z/X zoom), view presets (V),
// an optional follow mode that tracks the hand action (C),
// and screen shake for slams and checks.
// ============================================================
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export const HOME_TARGET = new THREE.Vector3(0, 2.0, -3.0);

export class CameraRig {
  constructor(camera, dom, tweens) {
    this.camera = camera;
    this.tweens = tweens;
    this.controls = new OrbitControls(camera, dom);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 8;
    this.controls.maxDistance = 38;
    this.controls.maxPolarAngle = Math.PI * 0.47;
    this.controls.enablePan = false;
    this.controls.mouseButtons.RIGHT = null; // right button is for slapping!
    this.controls.target.copy(HOME_TARGET);
    this.presets = [
      { name: '玩家视角 Player', pos: new THREE.Vector3(0, 12.5, 14.5) },
      { name: '俯视 Top-down', pos: new THREE.Vector3(0, 21, 0.6) },
      { name: '侧面 Cinematic', pos: new THREE.Vector3(15, 7.5, 6) },
    ];
    this.presetIndex = 0;
    this.seat = 1;
    this.homeTarget = HOME_TARGET.clone();
    camera.position.copy(this.presets[0].pos);
    this.follow = true;
    this.focus = null;
    this.shakeAmt = 0;
    this.shakeOffset = new THREE.Vector3();
    this.keys = new Set();
    this.busy = false;
  }

  shake(amount) { this.shakeAmt = Math.min(1.2, this.shakeAmt + amount * (this.shakeScale ?? 1)); } // Settings: camera shake / reduced motion

  setFocus(p) { this.focus = p ? p.clone() : null; }

  nextPreset() {
    this.presetIndex = (this.presetIndex + 1) % this.presets.length;
    this.goToPlayerPreset();
    return this.presets[this.presetIndex].name;
  }

  setSeat(black) {
    this.seat = black ? -1 : 1;
    this.homeTarget.copy(HOME_TARGET).multiply(new THREE.Vector3(this.seat, 1, this.seat));
  }

  goToPlayerPreset(immediate = false) {
    const { pos } = this.presets[this.presetIndex];
    const seatPosition = new THREE.Vector3(pos.x * this.seat, pos.y, pos.z * this.seat);
    if (!immediate) return this.goTo(seatPosition);
    this.busy = false;
    this.shakeAmt = 0;
    this.shakeOffset.set(0, 0, 0);
    this.camera.position.copy(seatPosition);
    this.controls.target.copy(this.homeTarget);
    this.controls.update();
  }

  goTo(pos, target = this.homeTarget, dur = 0.9) {
    const p0 = this.camera.position.clone(), t0 = this.controls.target.clone();
    this.busy = true;
    return this.tweens.to(dur, (k) => {
      this.camera.position.lerpVectors(p0, pos, k);
      this.controls.target.lerpVectors(t0, target, k);
    }).then(() => { this.busy = false; });
  }

  update(dt) {
    // remove last frame's shake before the controls update
    this.camera.position.sub(this.shakeOffset);
    // keyboard orbit / zoom
    const rot = (this.keys.has('KeyE') ? 1 : 0) - (this.keys.has('KeyQ') ? 1 : 0);
    const zoom = (this.keys.has('KeyX') ? 1 : 0) - (this.keys.has('KeyZ') ? 1 : 0);
    if (rot || zoom) {
      const off = this.camera.position.clone().sub(this.controls.target);
      if (rot) off.applyAxisAngle(new THREE.Vector3(0, 1, 0), rot * dt * 1.4);
      if (zoom) off.multiplyScalar(1 + zoom * dt * 1.2);
      const len = THREE.MathUtils.clamp(off.length(), this.controls.minDistance, this.controls.maxDistance);
      off.setLength(len);
      this.camera.position.copy(this.controls.target).add(off);
    }
    // follow: drift the orbit target toward the action, then back home
    if (this.follow && !this.busy) {
      const goal = this.focus ? this.homeTarget.clone().lerp(this.focus, 0.35) : this.homeTarget;
      this.controls.target.lerp(goal, Math.min(1, dt * 2.5));
    }
    this.controls.update();
    // apply new shake
    if (this.shakeAmt > 0.001) {
      const s = this.shakeAmt;
      this.shakeOffset.set((Math.random() - 0.5) * s, (Math.random() - 0.5) * s, (Math.random() - 0.5) * s);
      this.shakeAmt *= Math.max(0, 1 - dt * 7);
    } else this.shakeOffset.set(0, 0, 0);
    this.camera.position.add(this.shakeOffset);
  }
}
