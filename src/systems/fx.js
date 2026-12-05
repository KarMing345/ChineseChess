// ============================================================
// fx.js — comic-book effects layer:
//  • 3D pop-up text sprites ("啪！", "咚！", "BONK")
//  • dust puffs, feathers, sweat drops, tea steam, anger steam
//  • dizzy stars orbiting a head
//  • ambient falling leaves
// Every particle has its own velocity + gravity/drag (W12 again).
// ============================================================
import * as THREE from 'three';
import { CJK_FONT } from '../world/textures.js';

function softDot(color = '255,255,255') {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, `rgba(${color},1)`);
  g.addColorStop(0.5, `rgba(${color},0.45)`);
  g.addColorStop(1, `rgba(${color},0)`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function starTex() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d');
  ctx.translate(32, 32);
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 12 : 28, a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fillStyle = '#ffe14a';
  ctx.fill();
  ctx.lineWidth = 4; ctx.strokeStyle = '#a86a00'; ctx.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function leafTex() {
  const c = document.createElement('canvas');
  c.width = 32; c.height = 48;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#d99a2b';
  ctx.beginPath(); ctx.ellipse(16, 24, 11, 21, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#8a5a12'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(16, 4); ctx.lineTo(16, 46); ctx.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class FX {
  constructor(scene, camera) {
    this.scene = scene;
    this.camera = camera;
    this.parts = [];
    this.texts = [];
    this.dot = softDot();
    this.sweatTex = softDot('120,200,255');
    this.star = starTex();
    this.leafTexture = leafTex();
    this.stars = null;
    this._leaves();
  }

  // ---------------- pop-up comic text ----------------
  text(str, pos, { color = '#ffe14a', stroke = '#8e0f15', size = 1.6, life = 0.9, rise = 1.5 } = {}) {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 128;
    const ctx = c.getContext('2d');
    ctx.font = `900 86px ${CJK_FONT}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 16; ctx.strokeStyle = '#000'; ctx.strokeText(str, 128, 68);
    ctx.lineWidth = 8; ctx.strokeStyle = stroke; ctx.strokeText(str, 128, 68);
    ctx.fillStyle = color; ctx.fillText(str, 128, 68);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
    s.renderOrder = 999;
    s.position.copy(pos);
    s.userData = { t: 0, life, size, rise, rot: (Math.random() - 0.5) * 0.5 };
    s.material.rotation = s.userData.rot;
    this.scene.add(s);
    this.texts.push(s);
  }

  // ---------------- particles ----------------
  _particle(tex, pos, vel, { size = 0.5, life = 1, gravity = 0, drag = 1.5, grow = 1.5, color = 0xffffff, opacity = 0.8, spin = 0 } = {}) {
    const m = new THREE.SpriteMaterial({ map: tex, color, transparent: true, opacity, depthWrite: false });
    const s = new THREE.Sprite(m);
    s.position.copy(pos);
    s.scale.setScalar(size);
    s.userData = { vel: vel.clone(), life, t: 0, size, gravity, drag, grow, opacity, spin };
    this.scene.add(s);
    this.parts.push(s);
    return s;
  }

  dust(pos, n = 10, power = 1, color = 0xd9c7a5) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = new THREE.Vector3(Math.cos(a), 0.3 + Math.random() * 0.5, Math.sin(a)).multiplyScalar((1.5 + Math.random() * 2.5) * power);
      this._particle(this.dot, pos.clone().add(new THREE.Vector3(0, 0.1, 0)), v, { size: 0.5 + Math.random() * 0.5, life: 0.6 + Math.random() * 0.5, drag: 3, grow: 2.2, color, opacity: 0.7 });
    }
  }

  feathers(pos, n = 14) {
    for (let i = 0; i < n; i++) {
      const v = new THREE.Vector3((Math.random() - 0.5) * 6, 2 + Math.random() * 4, (Math.random() - 0.5) * 6);
      this._particle(this.dot, pos, v, { size: 0.35, life: 2.2, gravity: -2.5, drag: 2.2, grow: 0, color: 0xdddddd, opacity: 1 });
    }
  }

  sweat(pos) {
    const v = new THREE.Vector3((Math.random() - 0.5) * 1.5, 1.5, 0.5);
    this._particle(this.sweatTex, pos, v, { size: 0.35, life: 0.8, gravity: -14, drag: 0.5, grow: 0, color: 0xaee4ff, opacity: 1 });
  }

  steam(pos, angry = false) {
    const v = new THREE.Vector3((Math.random() - 0.5) * 0.4, 1.2 + Math.random() * 0.8, (Math.random() - 0.5) * 0.4);
    if (angry) v.multiplyScalar(2.5);
    this._particle(this.dot, pos, v, { size: angry ? 0.8 : 0.4, life: angry ? 1.0 : 1.8, drag: 0.6, grow: 2.5, color: angry ? 0xffffff : 0xf0f0f0, opacity: angry ? 0.85 : 0.35 });
  }

  splash(pos, color = 0x9a9a2a, n = 18) { // spilled tea
    for (let i = 0; i < n; i++) {
      const v = new THREE.Vector3((Math.random() - 0.5) * 5, 2 + Math.random() * 4, (Math.random() - 0.5) * 5);
      this._particle(this.dot, pos, v, { size: 0.25, life: 0.9, gravity: -20, drag: 0.4, grow: 0, color, opacity: 0.9 });
    }
  }

  /** Dizzy stars orbiting a target object for `dur` seconds. */
  dizzy(target, dur = 2.5, radius = 1.4, height = 1.6) {
    if (!this.stars) {
      this.stars = new THREE.Group();
      for (let i = 0; i < 5; i++) {
        const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.star, transparent: true, depthWrite: false }));
        s.scale.setScalar(0.6);
        this.stars.add(s);
      }
      this.scene.add(this.stars);
    }
    this.starsTarget = target;
    this.starsT = dur;
    this.starsR = radius;
    this.starsH = height;
  }

  // ---------------- ambient leaves ----------------
  _leaves() {
    this.leaves = [];
    const geo = new THREE.PlaneGeometry(0.5, 0.75);
    for (let i = 0; i < 26; i++) {
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: this.leafTexture, transparent: true, alphaTest: 0.3, side: THREE.DoubleSide, color: new THREE.Color().setHSL(0.08 + Math.random() * 0.08, 0.7, 0.55) }));
      this._resetLeaf(m, true);
      this.scene.add(m);
      this.leaves.push(m);
    }
  }

  _resetLeaf(m, anywhere) {
    m.position.set((Math.random() - 0.5) * 50, anywhere ? Math.random() * 25 - 5 : 20 + Math.random() * 6, (Math.random() - 0.5) * 40);
    m.userData = { vy: -(0.8 + Math.random() * 0.8), ph: Math.random() * 10, sw: 0.6 + Math.random(), landed: 0 };
  }

  update(dt, time) {
    for (let i = this.texts.length - 1; i >= 0; i--) {
      const s = this.texts[i], u = s.userData;
      u.t += dt;
      const k = u.t / u.life;
      const pop = k < 0.15 ? THREE.MathUtils.lerp(0.3, 1.25, k / 0.15) : k < 0.3 ? THREE.MathUtils.lerp(1.25, 1, (k - 0.15) / 0.15) : 1;
      s.scale.set(u.size * 2 * pop, u.size * pop, 1);
      s.position.y += u.rise * dt * (1 - k);
      s.material.opacity = k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1;
      if (k >= 1) { this.scene.remove(s); s.material.map.dispose(); s.material.dispose(); this.texts.splice(i, 1); }
    }
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const s = this.parts[i], u = s.userData;
      u.t += dt;
      u.vel.y += u.gravity * dt;
      u.vel.multiplyScalar(Math.max(0, 1 - u.drag * dt));
      s.position.addScaledVector(u.vel, dt);
      const k = u.t / u.life;
      s.scale.setScalar(u.size * (1 + u.grow * k));
      s.material.opacity = u.opacity * (1 - k);
      if (k >= 1) { this.scene.remove(s); s.material.dispose(); this.parts.splice(i, 1); }
    }
    if (this.stars) {
      this.stars.visible = this.starsT > 0;
      if (this.starsT > 0) {
        this.starsT -= dt;
        const c = this.starsTarget.getWorldPosition(new THREE.Vector3());
        this.stars.children.forEach((s, i) => {
          const a = time * 5 + (i / 5) * Math.PI * 2;
          s.position.set(c.x + Math.cos(a) * this.starsR, c.y + this.starsH + Math.sin(a * 2) * 0.15, c.z + Math.sin(a) * this.starsR * 0.6);
        });
      }
    }
    for (const m of this.leaves) {
      const u = m.userData;
      if (u.landed > 0) { u.landed -= dt; if (u.landed <= 0) this._resetLeaf(m, false); continue; }
      m.position.y += u.vy * dt;
      m.position.x += Math.sin(time * u.sw + u.ph) * dt * 1.2;
      m.position.z += Math.cos(time * u.sw * 0.7 + u.ph) * dt * 0.6;
      m.rotation.set(Math.sin(time * 2 + u.ph) * 1.2, time * u.sw, Math.cos(time * 1.7 + u.ph) * 0.8);
      const onTable = Math.abs(m.position.x) < 7.6 && Math.abs(m.position.z) < 7 && m.position.y < 0.05;
      if (onTable || m.position.y < -13.4) { m.rotation.set(-Math.PI / 2, 0, u.ph); u.landed = 6 + Math.random() * 6; }
    }
  }

  clear() {
    for (const s of [...this.parts, ...this.texts]) this.scene.remove(s);
    this.parts.length = 0; this.texts.length = 0;
    if (this.stars) this.starsT = 0;
  }
}
