// ============================================================
// props.js — extra life in the park:
//  • 鸽子 a pigeon that flies in, struts across the board, pecks,
//    and — if nobody shoos it — leaves a "gift" on the board.
//  • 老李 Old Li, the bystander who can't stop commenting (观棋不语？不存在的).
// ============================================================
import * as THREE from 'three';
import { fabricTexture, weaveNormal, skinNormal, normalTexture } from './textures.js';
import { buildHead, buildHand, muscleLathe } from './humanoid.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { TABLE } from './environment.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

function poopTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#f4f1e6';
  for (let i = 0; i < 9; i++) {
    ctx.beginPath();
    ctx.ellipse(32 + (Math.random() - 0.5) * 30, 32 + (Math.random() - 0.5) * 30, 4 + Math.random() * 8, 4 + Math.random() * 6, Math.random() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#6b6b50';
  ctx.beginPath(); ctx.ellipse(32, 32, 6, 4, 0.4, 0, Math.PI * 2); ctx.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Pigeon {
  constructor(scene) {
    this.scene = scene;
    this.root = new THREE.Group();
    this.root.visible = false;
    scene.add(this.root);
    const featherN = featherNormal();
    const grey = new THREE.MeshStandardMaterial({ color: 0x8d93a1, roughness: 0.75, normalMap: featherN, normalScale: new THREE.Vector2(0.6, 0.6) });
    const dark = new THREE.MeshStandardMaterial({ color: 0x4c5260, roughness: 0.75, normalMap: featherN });
    const neckMat = new THREE.MeshPhysicalMaterial({ color: 0x4f7d63, roughness: 0.35, iridescence: 1, iridescenceIOR: 1.6, iridescenceThicknessRange: [200, 700], normalMap: featherN }); // shimmering neck
    const pink = new THREE.MeshStandardMaterial({ color: 0xd9707a, roughness: 0.55 });
    const orange = new THREE.MeshPhysicalMaterial({ color: 0xff8c1a, roughness: 0.15, clearcoat: 1 });
    const add = (parent, geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.userData.kind = 'pigeon'; parent.add(m); return m; };
    const lathe = (pts, seg = 40) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);
    this.body = new THREE.Group();
    this.root.add(this.body);
    // plump teardrop body lying along z (chest forward)
    const torso = add(this.body, lathe([[0, -0.75], [0.18, -0.65], [0.34, -0.35], [0.44, 0.0], [0.45, 0.2], [0.38, 0.45], [0.2, 0.62], [0, 0.66]]), grey, 0, 0.62, 0);
    torso.rotation.x = Math.PI / 2 + 0.25;
    torso.scale.set(0.95, 1, 0.9);
    const neck = add(this.body, new THREE.SphereGeometry(0.28, 32, 24), neckMat, 0, 0.92, 0.32);
    neck.scale.set(0.95, 1.15, 0.9);
    this.headG = new THREE.Group();
    this.headG.position.set(0, 1.18, 0.45);
    this.body.add(this.headG);
    add(this.headG, new THREE.SphereGeometry(0.19, 32, 24), dark, 0, 0, 0).scale.set(0.95, 1, 1.1);
    const beak = add(this.headG, new THREE.ConeGeometry(0.045, 0.2, 16), new THREE.MeshStandardMaterial({ color: 0x2b2b2b, roughness: 0.4 }), 0, -0.03, 0.25);
    beak.rotation.x = Math.PI / 2;
    add(this.headG, new THREE.SphereGeometry(0.05, 16, 10), new THREE.MeshStandardMaterial({ color: 0xf0ece4 }), 0, 0.02, 0.17).scale.set(1.2, 0.6, 0.8); // cere
    for (const sx of [-1, 1]) {
      add(this.headG, new THREE.SphereGeometry(0.05, 16, 12), orange, sx * 0.12, 0.05, 0.1);
      add(this.headG, new THREE.SphereGeometry(0.026, 12, 8), new THREE.MeshStandardMaterial({ color: 0x050505 }), sx * 0.15, 0.055, 0.12);
    }
    // fanned tail feathers
    for (let i = -3; i <= 3; i++) {
      const f = add(this.body, new THREE.SphereGeometry(0.1, 16, 8), i % 2 ? grey : dark, i * 0.05, 0.5, -0.72);
      f.scale.set(0.9, 0.2, 3.2);
      f.rotation.set(-0.2, i * 0.12, 0);
    }
    // wings: folded along the body; the pivot rotates around the body axis to flap
    this.wings = [-1, 1].map((sx) => {
      const pivot = new THREE.Group();
      pivot.position.set(sx * 0.3, 0.82, 0.12);
      const w = new THREE.Group();
      w.position.set(sx * 0.06, -0.12, -0.25);
      for (let k = 0; k < 4; k++) { // overlapping feather layers, with the dark wing bars
        const f = add(w, new THREE.SphereGeometry(0.3, 24, 12), k === 2 ? dark : grey, 0, -k * 0.015, -k * 0.16);
        f.scale.set(0.22, 0.75 - k * 0.08, 1.4 - k * 0.1);
      }
      pivot.add(w);
      this.body.add(pivot);
      pivot.userData.sx = sx;
      return pivot;
    });
    for (const sx of [-1, 1]) {
      add(this.body, new THREE.CylinderGeometry(0.03, 0.035, 0.32, 10), pink, sx * 0.12, 0.17, 0.05);
      for (let t = -1; t <= 1; t++) { const toe = add(this.body, new THREE.CapsuleGeometry(0.018, 0.14, 4, 8), pink, sx * 0.12 + t * 0.05, 0.02, 0.12); toe.rotation.set(Math.PI / 2, t * 0.4, 0); }
    }
    this.state = 'away';
    this.timer = 35 + Math.random() * 20;
    this.t = 0;
    this.poops = [];
    this.poopTex = poopTexture();
    this.box = new THREE.Box3();
    this.onEvent = null; // callback(name)
  }

  _bezier(p0, p1, p2, k, out) {
    const a = (1 - k) * (1 - k), b = 2 * (1 - k) * k, c = k * k;
    return out.set(a * p0.x + b * p1.x + c * p2.x, a * p0.y + b * p1.y + c * p2.y, a * p0.z + b * p1.z + c * p2.z);
  }

  reset() {
    this.state = 'away';
    this.root.visible = false;
    this.timer = 35 + Math.random() * 25;
    for (const p of this.poops) this.scene.remove(p);
    this.poops.length = 0;
  }

  get onBoard() { return this.state === 'walk' || this.state === 'land'; }
  get present() { return this.state !== 'away'; }

  /** Startled by a slap or a thrown object. */
  scare() {
    if (this.state !== 'walk' && this.state !== 'in' && this.state !== 'land') return false;
    this._flyOut(1.6);
    return true;
  }

  _flyOut(speed = 1) {
    this.state = 'out';
    this.t = 0;
    this.dur = 2.2 / speed;
    this.p0 = this.root.position.clone();
    this.p2 = V((Math.random() - 0.5) * 40, 25, -35);
    this.p1 = this.p0.clone().lerp(this.p2, 0.3).add(V(0, 8, 0));
  }

  update(dt, time, active, cellHeight) {
    const p = this.root.position;
    this.t += dt;
    const flap = Math.sin(time * 38);
    switch (this.state) {
      case 'away':
        if (!active) return;
        this.timer -= dt;
        if (this.timer <= 0) {
          this.state = 'in'; this.t = 0; this.dur = 2.4;
          this.root.visible = true;
          this.p0 = V(25 * (Math.random() < 0.5 ? -1 : 1), 18, -20 + Math.random() * 30);
          this.p2 = V(Math.round((Math.random() - 0.5) * 6), 0, Math.round((Math.random() - 0.5) * 6) + 0.5);
          this.p1 = this.p0.clone().lerp(this.p2, 0.6).add(V(0, 6, 0));
          this.onEvent && this.onEvent('arrive');
        }
        return;
      case 'in': {
        const k = Math.min(1, this.t / this.dur);
        this._bezier(this.p0, this.p1, this.p2, 1 - Math.pow(1 - k, 2), p);
        this.wings.forEach((w) => (w.rotation.z = w.userData.sx * (0.2 + (flap * 0.5 + 0.5) * 1.3)));
        this.root.lookAt(this.p2.x, p.y, this.p2.z);
        if (k >= 1) { this.state = 'walk'; this.t = 0; this.stay = 14 + Math.random() * 4; this.goal = p.clone(); this.onEvent && this.onEvent('land'); }
        break;
      }
      case 'walk': {
        for (const w of this.wings) w.rotation.z *= 0.8; // fold
        if (p.distanceTo(this.goal) < 0.1) {
          if (Math.random() < 0.02) this.goal = V(THREE.MathUtils.clamp(p.x + (Math.random() - 0.5) * 3, -4, 4), 0, THREE.MathUtils.clamp(p.z + (Math.random() - 0.5) * 3, -4.5, 4.5));
          this.headG.rotation.x = Math.max(0, Math.sin(time * 9)) * 0.9; // pecking
        } else {
          const d = this.goal.clone().sub(p).setY(0);
          const step = Math.min(d.length(), dt * 1.4);
          p.addScaledVector(d.normalize(), step);
          this.root.lookAt(this.goal.x, p.y, this.goal.z);
          this.headG.position.z = 0.45 + Math.sin(time * 16) * 0.1; // the famous head bob
          this.headG.rotation.x = 0;
        }
        p.y = cellHeight(p) + Math.abs(Math.sin(time * 16)) * 0.04;
        if (this.t > this.stay) {
          this.dropPoop(p);
          this._flyOut();
        }
        break;
      }
      case 'held':
        this.wings.forEach((w) => (w.rotation.z = w.userData.sx * (0.2 + (flap * 0.5 + 0.5) * 1.5)));
        this.headG.rotation.x = Math.sin(time * 20) * 0.4;
        break;
      case 'out': {
        const k = Math.min(1, this.t / this.dur);
        this._bezier(this.p0, this.p1, this.p2, k * k, p);
        this.wings.forEach((w) => (w.rotation.z = w.userData.sx * (0.2 + (flap * 0.5 + 0.5) * 1.3)));
        this.root.lookAt(this.p2.x, p.y, this.p2.z);
        if (k >= 1) { this.state = 'away'; this.root.visible = false; this.timer = 60 + Math.random() * 40; }
        break;
      }
    }
    this.box.setFromCenterAndSize(p.clone().add(V(0, 0.6, 0)), V(1.4, 1.6, 1.6));
  }

  dropPoop(at) {
    const m = new THREE.Mesh(new THREE.CircleGeometry(0.35, 16), new THREE.MeshBasicMaterial({ map: this.poopTex, transparent: true, depthWrite: false }));
    m.rotation.x = -Math.PI / 2;
    m.rotation.z = Math.random() * 6;
    m.position.set(at.x, Math.max(0.006, at.y + 0.004), at.z - 0.3);
    this.scene.add(m);
    this.poops.push(m);
    this.onEvent && this.onEvent('poop');
  }
}

// ---------------------------------------------------------------- 老李 the bystander
export class Bystander {
  constructor(scene) {
    this.root = new THREE.Group();
    this.setSeat(false);
    scene.add(this.root);
    const skin = new THREE.MeshStandardMaterial({ color: 0xd39b74, roughness: 0.5, normalMap: skinNormal(false), normalScale: new THREE.Vector2(0.3, 0.3) });
    const suit = new THREE.MeshStandardMaterial({ map: fabricTexture('#3e5c76', 12), normalMap: weaveNormal(12, [5, 5]), roughness: 0.85 });
    const pants = new THREE.MeshStandardMaterial({ map: fabricTexture('#2b2b30', 13), normalMap: weaveNormal(13), roughness: 0.9 });
    const hatMat = new THREE.MeshStandardMaterial({ map: fabricTexture('#cdbd93', 14), normalMap: weaveNormal(14, [8, 8]), roughness: 0.9 });
    const black = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.4 });
    const add = (parent, mesh, x = 0, y = 0, z = 0) => { mesh.position.set(x, y, z); mesh.castShadow = true; mesh.receiveShadow = true; mesh.userData.kind = 'bystander'; parent.add(mesh); return mesh; };
    const lathe = (pts, seg = 48) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);
    // legs + shoes
    for (const sx of [-1, 1]) {
      add(this.root, new THREE.Mesh(lathe([[0, 0.6], [0.6, 0.6], [0.62, 3], [0.66, 7], [0.72, 11], [0, 11]], 32), pants), sx * 0.8, 0, 0);
      add(this.root, new THREE.Mesh(new RoundedBoxGeometry(1.1, 0.7, 2.2, 4, 0.3), black), sx * 0.8, 0.35, 0.4);
    }
    this.torso = new THREE.Group();
    this.torso.position.y = 11;
    this.root.add(this.torso);
    const body = add(this.torso, new THREE.Mesh(lathe([[0, -0.3], [1.8, -0.3], [1.9, 1], [1.85, 3], [1.95, 4.8], [1.7, 5.6], [0.8, 6.1], [0, 6.15]], 64), suit));
    body.scale.z = 0.7;
    // Zhongshan suit details: 4 pockets with flaps, 5 buttons, turn-down collar
    for (const [x, y] of [[-0.9, 4.3], [0.9, 4.3], [-0.95, 1.4], [0.95, 1.4]]) {
      const big = y < 3;
      add(this.torso, new THREE.Mesh(new RoundedBoxGeometry(big ? 1.1 : 0.8, big ? 1.1 : 0.8, 0.1, 2, 0.04), suit), x, y, 1.32);
      add(this.torso, new THREE.Mesh(new RoundedBoxGeometry(big ? 1.15 : 0.85, 0.3, 0.14, 2, 0.05), suit), x, y + (big ? 0.55 : 0.4), 1.36);
      add(this.torso, new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), black), x, y + (big ? 0.5 : 0.35), 1.44);
    }
    for (let i = 0; i < 5; i++) add(this.torso, new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.05, 16), black), 0, 1.0 + i * 1.05, 1.34).rotation.x = Math.PI / 2;
    const collar = add(this.torso, new THREE.Mesh(new THREE.TorusGeometry(0.78, 0.2, 12, 40), suit), 0, 6.0, 0);
    collar.rotation.x = Math.PI / 2;
    add(this.torso, new THREE.Mesh(lathe([[0.66, 0], [0.6, 0.8], [0, 0.8]], 32), skin), 0, 6.0, 0);
    // head
    const H = buildHead({ R: 1.15, skin, seed: 17, bald: true, beard: false, hairColor: 0x6d6a66, browColor: 0x1c1712, browBushy: 1.1, iris: '#22150b', lip: 0x9a5a50, shape: { jaw: 1.25, cheeks: 0.6, chin: 1.2 } });
    this.H = H;
    this.head = H.head;
    this.head.position.set(0, 7.5, 0.15);
    this.torso.add(this.head);
    this.head.traverse((m) => { if (m.isMesh) m.userData.kind = 'bystander'; });
    // bucket hat (渔夫帽)
    this.hatG = new THREE.Group(); // detachable bucket hat
    this.hatG.position.set(0, 0.45, -0.05);
    this.hatG.rotation.x = -0.1;
    this.head.add(this.hatG);
    add(this.hatG, new THREE.Mesh(lathe([[0, 1.0], [0.95, 1.0], [1.05, 0.7], [1.2, 0.25], [1.95, 0.05], [2.0, -0.02], [1.2, 0.12], [0, 0.12]], 64), hatMat));
    add(this.hatG, new THREE.Mesh(new THREE.TorusGeometry(1.17, 0.06, 8, 48), new THREE.MeshStandardMaterial({ color: 0x4a3a20 })), 0, 0.33, 0).rotation.x = Math.PI / 2;
    this.hatG.traverse((m) => { if (m.isMesh) m.userData.kind = 'hat'; });
    this.hatHome = { pos: this.hatG.position.clone(), quat: this.hatG.quaternion.clone() };
    // arms with hands, clasped behind the back by default
    this.arms = [-1, 1].map((sx) => {
      const sh = new THREE.Group();
      sh.position.set(sx * 1.9, 5.5, 0);
      this.torso.add(sh);
      const u = add(sh, new THREE.Mesh(muscleLathe(0.52, 0.45, 0.06, 0.4, 28, 0.08), suit), 0, -1.7, 0);
      u.scale.y = 3.4; u.rotation.x = Math.PI;
      add(sh, new THREE.Mesh(new THREE.SphereGeometry(0.58, 24, 16), suit));
      const el = new THREE.Group();
      el.position.y = -3.4;
      sh.add(el);
      add(el, new THREE.Mesh(new THREE.SphereGeometry(0.46, 20, 14), suit));
      const f = add(el, new THREE.Mesh(muscleLathe(0.45, 0.4, 0.04, 0.3, 28, 0.1), suit), 0, -1.5, 0);
      f.scale.y = 3; f.rotation.x = Math.PI;
      const hd = buildHand(skin, null);
      hd.hand.scale.setScalar(1.05);
      hd.hand.position.y = -3.05;
      hd.hand.rotation.x = Math.PI / 2;
      for (const fi of hd.fingers) { fi.joints[0].rotation.x = 0.5; fi.joints[1].rotation.x = 0.6; }
      el.add(hd.hand);
      hd.hand.traverse((m) => { if (m.isMesh) m.userData.kind = 'bystander'; });
      return { sh, el, sx };
    });
    this.mood = 'watch';
    this.moodT = 0;
    this.lookTarget = new THREE.Vector3();
    this.parts = [];
    this.root.traverse((m) => { if (m.isMesh && !m.isInstancedMesh) this.parts.push(m); });
  }

  setSeat(opposite) {
    const direction = opposite ? -1 : 1;
    this.root.position.set(-9.2 * direction, TABLE.floorY, -11.5 * direction);
    this.root.rotation.y = 0.55 + (opposite ? Math.PI : 0);
  }

  headWorld(out = new THREE.Vector3()) { return this.head.getWorldPosition(out); }
  setMood(m, dur = 2.5) { this.mood = m; this.moodT = dur; }

  update(dt, time) {
    if (this.moodT > 0) { this.moodT -= dt; if (this.moodT <= 0) this.mood = 'watch'; }
    let lean = 0.35, bounce = 0, mouth = 0.2;
    let shX = 0.5, shZ = 0.12, elX = -0.5;
    switch (this.mood) {
      case 'clap': { const c = Math.sin(time * 18); shX = -1.1; elX = -0.9; shZ = 0.35 + c * 0.25; mouth = 1; bounce = Math.abs(Math.sin(time * 9)) * 0.2; break; }
      case 'laugh': bounce = Math.abs(Math.sin(time * 14)) * 0.4; lean = 0.1; mouth = 1.5 + Math.sin(time * 20) * 0.3; shX = 0.3; break;
      case 'point': lean = 0.6; mouth = 0.8; break;
      case 'shock': lean = -0.15; mouth = 1.6; shX = -0.6; shZ = 0.6; elX = -2.2; break;
    }
    this.torso.rotation.x += (lean - this.torso.rotation.x) * Math.min(1, dt * 4);
    this.torso.position.y = 11 + bounce;
    this.H.jaw.position.y += (-mouth * 0.1 - this.H.jaw.position.y) * Math.min(1, dt * 10);
    const blink = (time % 3.7) < 0.12;
    for (const l of this.H.lids) l.rotation.x = blink ? 0.55 : -0.45;
    this.arms.forEach(({ sh, el, sx }, i) => {
      let x = shX, z = shZ * -sx, e = elX;
      if (this.mood === 'point' && i === 0) { x = -1.4; z = 0.2; e = 0; }
      sh.rotation.x += (x - sh.rotation.x) * Math.min(1, dt * 10);
      sh.rotation.z += (z - sh.rotation.z) * Math.min(1, dt * 10);
      el.rotation.x += (e - el.rotation.x) * Math.min(1, dt * 10);
    });
    this.root.rotation.z = Math.sin(time * 0.8) * 0.015;
    const hw = this.headWorld(new THREE.Vector3());
    const yaw = Math.atan2(this.lookTarget.x - hw.x, this.lookTarget.z - hw.z) - this.root.rotation.y;
    this.head.rotation.y += (THREE.MathUtils.clamp(yaw, -0.8, 0.8) - this.head.rotation.y) * Math.min(1, dt * 3);
  }
}

let _featherN = null;
/** Overlapping scallop feather pattern as a normal map. */
function featherNormal() {
  if (_featherN) return _featherN;
  const N = 128;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#808080'; ctx.fillRect(0, 0, N, N);
  for (let y = 0; y < N + 16; y += 12) for (let x = (y / 12) % 2 ? 0 : 8; x < N + 16; x += 16) {
    const g = ctx.createRadialGradient(x, y, 1, x, y, 10);
    g.addColorStop(0, '#fff'); g.addColorStop(1, '#333');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, 9, 0, Math.PI); ctx.fill();
  }
  _featherN = normalTexture(c, 2.5, [4, 4]);
  return _featherN;
}
