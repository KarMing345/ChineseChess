// ============================================================
// humanoid.js — procedural "sculpting" helpers for realistic people:
//  • buildHead(): a high-resolution sphere sculpted by displacement
//    (jaw, chin, cheekbones, brow ridge, eye sockets), a real nose,
//    ears, eyeballs with iris texture + blinking eyelids, lips with a
//    (missing-)tooth row, and HAIR STRANDS: instanced eyebrows, beard,
//    moustache and side/back hair — hundreds of individual strands.
//  • muscleLathe(): tapered, bulging limb segments (biceps, forearm).
//  • buildHand(): palm + 3-jointed fingers with knuckles and nails.
// ============================================================
import * as THREE from 'three';
import { eyeTexture, skinNormal } from './textures.js';

const UP = new THREE.Vector3(0, 1, 0);

function rng(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const gauss = (d2, s) => Math.exp(-d2 / (2 * s * s));
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** The sculpt: maps a point on the unit sphere to the head surface (unit scale). */
export function sculpt(u, out = new THREE.Vector3(), { jaw = 1, cheeks = 1, chin = 1 } = {}) {
  let { x, y, z } = u;
  y *= 1.1;
  x *= 0.88;
  const front = smooth(0.1, 0.8, z);
  // jaw taper and chin
  const low = smooth(-0.15, -0.95, y);
  x *= 1 - 0.22 * low * jaw;
  z *= 1 - 0.08 * low;
  z += 0.1 * chin * gauss(x * x + (y + 0.82) * (y + 0.82), 0.18) * front;
  // cheekbones and jowls
  for (const sx of [-1, 1]) {
    const d = (x - sx * 0.52) ** 2 + (y + 0.12) ** 2;
    const b = 0.07 * cheeks * gauss(d, 0.16) * front;
    x += sx * b; z += b;
    const dj = (x - sx * 0.55) ** 2 + (y + 0.55) ** 2;
    x += sx * 0.04 * cheeks * gauss(dj, 0.15);
  }
  // brow ridge
  z += 0.07 * gauss((y - 0.36) ** 2, 0.07) * front * (1 - smooth(0.55, 0.8, Math.abs(x)));
  // eye sockets
  for (const sx of [-1, 1]) z -= 0.11 * gauss((x - sx * 0.34) ** 2 + (y - 0.22) ** 2, 0.1) * front;
  // flatten temples, round the back of the skull
  x *= 1 - 0.06 * gauss((y - 0.3) ** 2, 0.2);
  z -= 0.05 * smooth(0, -1, z);
  return out.set(x, y, z);
}

function strandGeo() {
  const g = new THREE.ConeGeometry(1, 1, 5, 1, true);
  g.translate(0, 0.5, 0);
  return g;
}

/** Instanced hair strands. sampler(i, r) → {p, dir, len, rad} in head-local space. */
export function strands(count, sampler, color, seed = 1) {
  const r = rng(seed);
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0.05 });
  const mesh = new THREE.InstancedMesh(strandGeo(), mat, count);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3();
  const base = new THREE.Color(color);
  for (let i = 0; i < count; i++) {
    const { p, dir, len, rad } = sampler(i, r);
    q.setFromUnitVectors(UP, dir.normalize());
    mesh.setMatrixAt(i, m4.compose(p, q, s.set(rad, len, rad)));
    mesh.setColorAt(i, base.clone().offsetHSL(0, 0, (r() - 0.5) * 0.12));
  }
  mesh.castShadow = false; // thousands of thin strands: not worth a shadow pass
  return mesh;
}

/**
 * Build a sculpted head. Head-local space: face looks down +z, origin at the head centre.
 * opts: R, skin (material), lip, iris, bald, hairColor, beard (bool), browColor, browBushy, seed, wrinkles, missingTooth
 */
export function buildHead(opts) {
  const { R = 1.25, seed = 1 } = opts;
  const head = new THREE.Group();
  const r = rng(seed);

  // --- skull & face (displaced high-res sphere)
  const g = new THREE.SphereGeometry(1, 64, 48);
  const p = g.attributes.position;
  const v = new THREE.Vector3(), o = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    sculpt(v, o, opts.shape || {});
    p.setXYZ(i, o.x * R, o.y * R, o.z * R);
  }
  g.computeVertexNormals();
  const faceMat = opts.skin.clone();
  faceMat.normalMap = skinNormal(opts.wrinkles !== false);
  faceMat.normalScale = new THREE.Vector2(0.6, 0.6);
  const skull = new THREE.Mesh(g, faceMat);
  skull.castShadow = skull.receiveShadow = true;
  head.add(skull);
  const surf = (x, y, z) => sculpt(new THREE.Vector3(x, y, z).normalize(), new THREE.Vector3(), opts.shape || {}).multiplyScalar(R);

  // --- nose: bridge + bulb + nostril wings
  const nose = new THREE.Group();
  const noseBase = surf(0, 0.02, 1);
  nose.position.copy(noseBase);
  const bridge = new THREE.Mesh(new THREE.CapsuleGeometry(0.075 * R, 0.28 * R, 8, 16), opts.skin);
  bridge.position.set(0, 0.08 * R, 0.02 * R);
  bridge.rotation.x = -0.35;
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.13 * R, 32, 24), opts.skin);
  bulb.position.set(0, -0.1 * R, 0.1 * R);
  bulb.scale.set(1, 0.85, 0.95);
  nose.add(bridge, bulb);
  const nostrilMat = new THREE.MeshStandardMaterial({ color: 0x3a1a12, roughness: 0.8 });
  for (const sx of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.SphereGeometry(0.075 * R, 20, 16), opts.skin);
    wing.position.set(sx * 0.1 * R, -0.15 * R, 0.04 * R);
    const hole = new THREE.Mesh(new THREE.SphereGeometry(0.03 * R, 12, 8), nostrilMat);
    hole.position.set(sx * 0.055 * R, -0.2 * R, 0.1 * R);
    hole.scale.set(1.3, 0.6, 1);
    nose.add(wing, hole);
  }
  nose.traverse((m) => { if (m.isMesh) m.castShadow = true; });
  head.add(nose);

  // --- ears
  for (const sx of [-1, 1]) {
    const ear = new THREE.Group();
    const pos = surf(sx, 0.05, -0.08);
    ear.position.copy(pos).multiplyScalar(0.97);
    ear.rotation.y = sx * 0.35;
    const lobe = new THREE.Mesh(new THREE.SphereGeometry(0.28 * R, 24, 18), opts.skin);
    lobe.scale.set(0.25, 1, 0.7);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.22 * R, 0.045 * R, 10, 32, Math.PI * 1.5), opts.skin);
    rim.rotation.set(0, sx * Math.PI / 2, Math.PI * 0.35);
    rim.position.x = sx * 0.04 * R;
    rim.scale.set(1, 1.25, 1);
    const hole = new THREE.Mesh(new THREE.SphereGeometry(0.07 * R, 12, 8), nostrilMat);
    hole.position.set(sx * 0.05 * R, 0, 0.02 * R);
    hole.scale.set(0.4, 1, 1);
    ear.add(lobe, rim, hole);
    ear.traverse((m) => { if (m.isMesh) m.castShadow = true; });
    head.add(ear);
  }

  // --- eyes: textured eyeballs + upper/lower lids that blink
  const eyeMat = new THREE.MeshPhysicalMaterial({ map: eyeTexture(opts.iris || '#3b2414'), roughness: 0.15, clearcoat: 1, clearcoatRoughness: 0.05 });
  const eyes = [], lids = [];
  for (const sx of [-1, 1]) {
    const c = surf(sx * 0.34, 0.22, 0.92).multiplyScalar(0.93);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.14 * R, 32, 24), eyeMat);
    eye.position.copy(c);
    head.add(eye);
    eyes.push(eye);
    const lidGeo = new THREE.SphereGeometry(0.152 * R, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2);
    const upper = new THREE.Mesh(lidGeo, opts.skin);
    upper.position.copy(c);
    upper.castShadow = true;
    const lower = new THREE.Mesh(lidGeo, opts.skin);
    lower.position.copy(c);
    lower.rotation.x = Math.PI + 0.9; // lower lid mostly tucked
    head.add(upper, lower);
    lids.push(upper);
    // bags under the eyes (an old man's badge of honour)
    const bag = new THREE.Mesh(new THREE.TorusGeometry(0.12 * R, 0.035 * R, 8, 24, Math.PI), opts.skin);
    bag.position.copy(c).add(new THREE.Vector3(0, -0.1 * R, 0.02 * R));
    bag.rotation.z = Math.PI;
    head.add(bag);
  }

  // --- mouth: lips, dark interior, teeth (one missing)
  const mouth = new THREE.Group();
  mouth.position.copy(surf(0, -0.42, 1)).multiplyScalar(0.985);
  const lipMat = new THREE.MeshStandardMaterial({ color: opts.lip || 0xa0524a, roughness: 0.45 });
  const inner = new THREE.Mesh(new THREE.SphereGeometry(0.2 * R, 24, 16), new THREE.MeshStandardMaterial({ color: 0x2a0806, roughness: 0.9 }));
  inner.scale.set(1.2, 0.35, 0.4);
  inner.position.z = -0.03 * R;
  const upperLip = new THREE.Mesh(new THREE.TorusGeometry(0.19 * R, 0.045 * R, 12, 32, Math.PI), lipMat);
  upperLip.scale.set(1.15, 0.35, 0.7);
  const lowerLip = new THREE.Mesh(new THREE.TorusGeometry(0.18 * R, 0.05 * R, 12, 32, Math.PI), lipMat);
  lowerLip.rotation.z = Math.PI;
  lowerLip.scale.set(1.1, 0.35, 0.7);
  const teeth = new THREE.Group();
  const toothMat = new THREE.MeshStandardMaterial({ color: 0xf0ead8, roughness: 0.3 });
  for (let i = -3; i <= 3; i++) {
    if (opts.missingTooth && i === 1) continue;
    const t = new THREE.Mesh(new THREE.BoxGeometry(0.045 * R, 0.06 * R, 0.03 * R), toothMat);
    t.position.set(i * 0.05 * R, 0.015 * R, -0.01 * R + -Math.abs(i) * 0.008 * R);
    teeth.add(t);
  }
  const jaw = new THREE.Group(); // lower lip moves with the jaw when talking / laughing
  jaw.add(lowerLip);
  mouth.add(inner, upperLip, teeth, jaw);
  head.add(mouth);

  // --- eyebrows (strands)
  const browL = [], browAnchor = [];
  for (const sx of [-1, 1]) {
    const grp = new THREE.Group();
    const c = surf(sx * 0.36, 0.42, 0.9);
    grp.position.copy(c);
    const bushy = opts.browBushy || 1;
    const brow = strands(Math.round(70 * bushy), (i, rr) => {
      const t = rr();
      return {
        p: new THREE.Vector3((t - 0.5) * 0.42 * R, Math.sin(t * Math.PI) * 0.05 * R + (rr() - 0.5) * 0.04 * R, (rr() - 0.5) * 0.03 * R),
        dir: new THREE.Vector3(sx * (0.7 + rr() * 0.4) * (t > 0.5 === sx > 0 ? 1 : 0.6), 0.25 + rr() * 0.5 * bushy, 0.4 + rr() * 0.3),
        len: (0.1 + rr() * 0.14 * bushy) * R,
        rad: 0.012 * R,
      };
    }, opts.browColor || 0x2a1d14, seed + sx * 7);
    grp.add(brow);
    head.add(grp);
    browL.push(grp);
    browAnchor.push(c.clone());
  }

  // --- moustache + beard
  let beard = null;
  if (opts.beard) {
    beard = new THREE.Group();
    const bc = opts.hairColor || 0xe9e7e2;
    const must = strands(180, (i, rr) => {
      const t = rr() * 2 - 1;
      const base = surf(t * 0.32, -0.32 + Math.abs(t) * 0.03, 1).multiplyScalar(1.0);
      return { p: base, dir: new THREE.Vector3(t * 0.9 + (rr() - 0.5) * 0.3, -0.75 - rr() * 0.4, 0.35), len: (0.18 + rr() * 0.2) * R, rad: 0.014 * R };
    }, bc, seed + 31);
    const chinBeard = strands(480, (i, rr) => {
      const a = (rr() - 0.5) * 2.0, y = -0.5 - rr() * 0.45;
      const base = surf(Math.sin(a) * 0.8, y, Math.cos(a)).multiplyScalar(0.99);
      const center = 1 - Math.abs(a) / 1.0;
      return {
        p: base,
        dir: new THREE.Vector3(Math.sin(a) * 0.4 + (rr() - 0.5) * 0.25, -1, 0.25 + center * 0.2 + (rr() - 0.5) * 0.2),
        len: (0.2 + center * 0.75 * rr() + 0.15) * R,
        rad: 0.016 * R,
      };
    }, bc, seed + 41);
    beard.add(must, chinBeard);
    head.add(beard);
  }

  // --- hair: a horseshoe of short hair around the sides and back (bald on top), or full
  if (opts.hair !== false) {
    const hc = opts.hairColor || 0xd9d6cf;
    const hair = strands(opts.bald ? 600 : 1100, (i, rr) => {
      let d;
      for (let k = 0; k < 20; k++) {
        d = new THREE.Vector3(rr() * 2 - 1, rr() * 2 - 1, rr() * 2 - 1).normalize();
        const okBald = !opts.bald || (d.y < 0.5 && d.y > -0.3 && d.z < 0.35);
        const okFull = opts.bald || (d.y > -0.2 && d.z < 0.55 - Math.max(0, d.y) * 0.1 && !(d.z > 0.35 && d.y < 0.55));
        const notEar = Math.abs(d.x) < 0.85 || d.y > 0.25 || d.z < -0.25;
        if (okBald && okFull && notEar) break;
      }
      const base = sculpt(d, new THREE.Vector3(), opts.shape || {}).multiplyScalar(R * 0.99);
      const n = base.clone().normalize();
      return { p: base, dir: n.addScaledVector(UP, -0.6).add(new THREE.Vector3(0, 0, -0.3)), len: (opts.bald ? 0.14 : 0.2) * R * (0.7 + rr() * 0.6), rad: 0.018 * R };
    }, hc, seed + 53);
    head.add(hair);
  }

  return { head, skull, faceMat, nose, eyes, lids, mouth, jaw, brows: browL, browAnchor, beard, surf };
}

/** A limb segment along Y in [-0.5, 0.5] (scaled to bone length) with a muscle bulge. */
export function muscleLathe(rStart, rEnd, bulge = 0.15, bulgeAt = 0.35, seg = 28, ripples = 0) {
  const pts = [];
  const N = 18;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    let rr = rStart + (rEnd - rStart) * t;
    rr *= 1 + bulge * Math.exp(-((t - bulgeAt) ** 2) / 0.03);
    if (ripples) rr *= 1 + ripples * Math.sin(t * Math.PI * 7) * 0.5 * (1 - Math.abs(t - 0.5));
    pts.push(new THREE.Vector2(rr, t - 0.5));
  }
  return new THREE.LatheGeometry(pts, seg);
}

/** A detailed hand: fingers along +z, back +y, thumb on +x (right hand). */
export function buildHand(skin, nailMat) {
  const hand = new THREE.Group();
  const palm = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 28), skin);
  palm.scale.set(0.5, 0.19, 0.58);
  palm.position.set(0, 0, 0.55);
  const heel = new THREE.Mesh(new THREE.SphereGeometry(0.3, 24, 16), skin); // thenar pad
  heel.position.set(0.25, -0.08, 0.35);
  heel.scale.set(1, 0.6, 1.3);
  const wrist = new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 0.3, 8, 20), skin);
  wrist.rotation.x = Math.PI / 2;
  wrist.scale.set(1.2, 0.75, 1);
  wrist.position.z = 0.05;
  hand.add(palm, heel, wrist);
  const fx = [0.33, 0.11, -0.11, -0.31];
  const lens = [[0.4, 0.26, 0.2], [0.45, 0.29, 0.22], [0.42, 0.27, 0.21], [0.33, 0.21, 0.18]];
  const rad = [0.1, 0.105, 0.1, 0.086];
  const fingers = [];
  const seg = (radius, len) => {
    const g = new THREE.CapsuleGeometry(radius, len, 6, 14);
    g.rotateX(Math.PI / 2);
    g.translate(0, 0, len / 2);
    const m = new THREE.Mesh(g, skin);
    m.castShadow = true;
    return m;
  };
  for (let i = 0; i < 4; i++) {
    const base = new THREE.Group();
    base.position.set(fx[i], 0, 1.02 - Math.abs(i - 1.2) * 0.04);
    base.rotation.y = -(i - 1.5) * 0.05;
    const knuckle = new THREE.Mesh(new THREE.SphereGeometry(rad[i] * 1.25, 16, 12), skin);
    knuckle.position.y = 0.02;
    base.add(knuckle);
    let parent = base;
    const joints = [base];
    for (let k = 0; k < 3; k++) {
      const r0 = rad[i] * (1 - k * 0.1);
      const s = seg(r0, lens[i][k]);
      parent.add(s);
      if (k < 2) {
        const j = new THREE.Group();
        j.position.z = lens[i][k];
        const jb = new THREE.Mesh(new THREE.SphereGeometry(r0 * 1.06, 14, 10), skin); // knuckle crease bump
        j.add(jb);
        parent.add(j);
        joints.push(j);
        parent = j;
      } else {
        const nail = new THREE.Mesh(new THREE.SphereGeometry(r0 * 0.8, 16, 8), nailMat || skin);
        nail.scale.set(1, 0.3, 1.25);
        nail.position.set(0, r0 * 0.72, lens[i][k] * 0.75);
        parent.add(nail);
      }
    }
    hand.add(base);
    fingers.push({ joints, baseYaw: base.rotation.y });
  }
  // thumb: 3 joints, starting at the base of the palm
  const tb = new THREE.Group();
  tb.position.set(0.42, -0.08, 0.32);
  const t1 = seg(0.13, 0.32), tj = new THREE.Group(), t2 = seg(0.12, 0.26), tj2 = new THREE.Group(), t3 = seg(0.11, 0.2);
  tj.position.z = 0.32; tj2.position.z = 0.26;
  const tnail = new THREE.Mesh(new THREE.SphereGeometry(0.09, 16, 8), nailMat || skin);
  tnail.scale.set(1, 0.3, 1.25); tnail.position.set(0, 0.08, 0.15);
  t3.add(tnail);
  tj2.add(t3); tj.add(t2, tj2); tb.add(t1, tj);
  hand.add(tb);
  hand.traverse((m) => { if (m.isMesh) m.castShadow = true; });
  return { hand, fingers, thumb: { base: tb, joints: [tb, tj, tj2] } };
}
