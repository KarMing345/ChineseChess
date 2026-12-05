// ============================================================
// physics.js — a small rigid-body system written for this game (W10 + W12).
//  • velocity + gravity integration (semi-implicit Euler, sub-stepped)
//  • angular velocity (tumbling / spinning pieces)
//  • collision with static Box3 colliders (table, board, trays, floor)
//  • body-vs-body collision using Box3.intersectsBox
//  • restitution, friction, "settling" onto a flat face, sleeping
// ============================================================
import * as THREE from 'three';

export const GRAVITY = -22; // board units / s² (1 unit ≈ one board cell)

const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _up = new THREE.Vector3();
const _axis = new THREE.Vector3();
const Y = new THREE.Vector3(0, 1, 0);
const NY = new THREE.Vector3(0, -1, 0);

export class Physics {
  constructor() {
    this.bodies = [];
    this.statics = []; // { box: Box3, name, restitution, friction }
    this.onImpact = null; // callback(body, speed) for sound effects
  }

  addStatic(box, name = 'static', restitution = 0.35, friction = 0.25) {
    const s = { box, name, restitution, friction };
    this.statics.push(s);
    return s;
  }

  /** Register a mesh as a dynamic body. radius/halfH describe a disc (piece-shaped). */
  add(mesh, { radius = 0.43, halfH = 0.13, vel = new THREE.Vector3(), angVel = new THREE.Vector3(), restitution = 0.38, bouncy = 1 } = {}) {
    this.remove(mesh);
    const body = {
      mesh, radius, halfH, restitution, bouncy,
      vel: vel.clone(), angVel: angVel.clone(),
      box: new THREE.Box3(), sleeping: false, calm: 0, grounded: false, lastImpact: 0,
    };
    this.bodies.push(body);
    mesh.userData.body = body;
    return body;
  }

  remove(mesh) {
    const i = this.bodies.findIndex((b) => b.mesh === mesh);
    if (i >= 0) this.bodies.splice(i, 1);
    if (mesh.userData) mesh.userData.body = null;
  }

  has(mesh) { return !!mesh.userData.body; }

  clear() {
    for (const b of this.bodies) b.mesh.userData.body = null;
    this.bodies.length = 0;
  }

  /** Projectile launch: initial velocity that lands on `target` after `T` seconds. */
  launchTo(mesh, target, T = 0.85, spin = 14, opts = {}) {
    const p = mesh.position;
    const vel = new THREE.Vector3(
      (target.x - p.x) / T,
      (target.y - p.y - 0.5 * GRAVITY * T * T) / T,
      (target.z - p.z) / T,
    );
    const angVel = new THREE.Vector3((Math.random() - 0.5) * spin, (Math.random() - 0.5) * spin, (Math.random() - 0.5) * spin);
    return this.add(mesh, { ...opts, vel, angVel });
  }

  /** Approximate half-extents of a tilted disc: vertical extent depends on the tilt. */
  extents(body, out) {
    _up.copy(Y).applyQuaternion(body.mesh.quaternion);
    const c = Math.min(1, Math.abs(_up.y));
    const s = Math.sqrt(Math.max(0, 1 - c * c));
    const ey = body.halfH * c + body.radius * s;
    const exz = body.radius + body.halfH * s * 0.5; // a disc on its edge still spans its full radius
    return out.set(Math.max(exz, 0.05), ey, Math.max(exz, 0.05));
  }

  updateBox(body) {
    const e = this.extents(body, _v);
    body.box.min.copy(body.mesh.position).sub(e);
    body.box.max.copy(body.mesh.position).add(e);
    return body.box;
  }

  wake(body) { body.sleeping = false; body.calm = 0; }

  /** Apply an explosion-like impulse (used by the table flip). */
  blast(center, strength, up = 1) {
    for (const b of this.bodies) {
      this.wake(b);
      _v.copy(b.mesh.position).sub(center);
      const d = Math.max(0.5, _v.length());
      _v.normalize().multiplyScalar(strength / d);
      _v.y += strength * 0.4 * up;
      b.vel.add(_v);
      b.angVel.add(new THREE.Vector3((Math.random() - 0.5) * 30, (Math.random() - 0.5) * 30, (Math.random() - 0.5) * 30));
    }
  }

  step(dt) {
    dt = Math.min(dt, 1 / 30);
    const sub = 4;
    const h = dt / sub;
    for (let i = 0; i < sub; i++) this._substep(h);
  }

  _substep(h) {
    const bodies = this.bodies;
    for (const b of bodies) {
      if (b.sleeping) continue;
      // gravity + air drag
      b.vel.y += GRAVITY * h;
      b.vel.multiplyScalar(1 - 0.05 * h);
      b.mesh.position.addScaledVector(b.vel, h);
      // integrate rotation from angular velocity
      const w = b.angVel.length();
      if (w > 1e-4) {
        _axis.copy(b.angVel).divideScalar(w);
        _q.setFromAxisAngle(_axis, w * h);
        b.mesh.quaternion.premultiply(_q).normalize();
      }
      b.grounded = false;
      this._collideStatics(b, h);
    }
    // body vs body (Box3 broad-phase + simple impulse)
    for (let i = 0; i < bodies.length; i++) {
      const a = bodies[i];
      this.updateBox(a);
      for (let j = i + 1; j < bodies.length; j++) {
        const c = bodies[j];
        if (a.sleeping && c.sleeping) continue;
        this.updateBox(c);
        if (!a.box.intersectsBox(c.box)) continue;
        this._resolvePair(a, c);
      }
    }
    // settle & sleep
    for (const b of bodies) {
      if (b.sleeping) continue;
      if (b.grounded) {
        // rolling friction + topple onto the nearest flat face (face up OR face down!)
        b.angVel.multiplyScalar(1 - Math.min(1, 6 * h));
        _up.copy(Y).applyQuaternion(b.mesh.quaternion);
        const target = _up.y >= 0 ? Y : NY;
        _q.setFromUnitVectors(_up, target);
        const k = Math.min(1, 9 * h);
        _q.slerp(new THREE.Quaternion(), 1 - k);
        b.mesh.quaternion.premultiply(_q).normalize();
        const speed = b.vel.length() + b.angVel.length() * 0.2;
        if (speed < 0.25 && Math.abs(_up.y) > 0.995) b.calm += h; else b.calm = 0;
        if (b.calm > 0.35) { b.sleeping = true; b.vel.set(0, 0, 0); b.angVel.set(0, 0, 0); }
      }
    }
  }

  _collideStatics(b, h) {
    this.updateBox(b);
    for (const s of this.statics) {
      if (!b.box.intersectsBox(s.box)) continue;
      const bb = b.box, sb = s.box;
      const ox = Math.min(bb.max.x - sb.min.x, sb.max.x - bb.min.x);
      const oy = Math.min(bb.max.y - sb.min.y, sb.max.y - bb.min.y);
      const oz = Math.min(bb.max.z - sb.min.z, sb.max.z - bb.min.z);
      const p = b.mesh.position;
      const cx = (sb.min.x + sb.max.x) / 2, cy = (sb.min.y + sb.max.y) / 2, cz = (sb.min.z + sb.max.z) / 2;
      let axis, sign;
      // prefer resolving upward when the body is above the surface and moving down
      if (oy <= ox && oy <= oz) { axis = 'y'; sign = p.y >= cy ? 1 : -1; }
      else if (ox <= oz) { axis = 'x'; sign = p.x >= cx ? 1 : -1; }
      else { axis = 'z'; sign = p.z >= cz ? 1 : -1; }
      const o = axis === 'x' ? ox : axis === 'y' ? oy : oz;
      p[axis] += sign * o;
      const vn = b.vel[axis] * sign;
      if (vn < 0) {
        const impact = -vn;
        b.vel[axis] = sign * impact * b.restitution * s.restitution * 2.2;
        if (Math.abs(b.vel[axis]) < 0.6) b.vel[axis] = 0;
        // friction on tangential components
        const f = 1 - Math.min(1, s.friction * (axis === 'y' ? 1 : 0.5));
        for (const t of ['x', 'y', 'z']) if (t !== axis) b.vel[t] *= f;
        // a hard knock makes a disc tumble
        if (impact > 3) {
          b.angVel.x += (Math.random() - 0.5) * impact * 0.9 * b.bouncy;
          b.angVel.z += (Math.random() - 0.5) * impact * 0.9 * b.bouncy;
        }
        if (impact > 1.5 && this.onImpact && performance.now() - b.lastImpact > 70) {
          b.lastImpact = performance.now();
          this.onImpact(b, impact);
        }
      }
      if (axis === 'y' && sign > 0) b.grounded = true;
      this.updateBox(b);
    }
  }

  _resolvePair(a, c) {
    const pa = a.mesh.position, pc = c.mesh.position;
    const n = _v.subVectors(pa, pc);
    let d = n.length();
    if (d < 1e-4) { n.set(Math.random() - 0.5, 0.1, Math.random() - 0.5); d = n.length(); }
    n.divideScalar(d);
    // overlap along the separating direction, estimated from the two Box3s
    const ea = this.extents(a, new THREE.Vector3());
    const ec = this.extents(c, new THREE.Vector3());
    const reach = Math.abs(n.x) * (ea.x + ec.x) + Math.abs(n.y) * (ea.y + ec.y) + Math.abs(n.z) * (ea.z + ec.z);
    const pen = reach - d;
    if (pen <= 0) return;
    const wa = a.sleeping ? 0 : 1, wc = c.sleeping ? 0 : 1;
    const tot = wa + wc || 1;
    pa.addScaledVector(n, (pen * wa) / tot);
    pc.addScaledVector(n, (-pen * wc) / tot);
    const rel = (a.vel.x - c.vel.x) * n.x + (a.vel.y - c.vel.y) * n.y + (a.vel.z - c.vel.z) * n.z;
    if (rel < 0) {
      const j = (-(1 + 0.35) * rel) / 2;
      a.vel.addScaledVector(n, j);
      c.vel.addScaledVector(n, -j);
      if (-rel > 2) { this.wake(a); this.wake(c); }
      if (-rel > 2.5 && this.onImpact && performance.now() - a.lastImpact > 70) {
        a.lastImpact = performance.now();
        this.onImpact(a, -rel * 0.7);
      }
    }
    if (n.y > 0.6) a.grounded = true;
    if (n.y < -0.6) c.grounded = true;
  }
}
