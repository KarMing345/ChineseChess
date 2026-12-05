// ============================================================
// flora.js — the garden around the chess table, built procedurally
// at high detail (no low-poly blobs):
//  • branching broadleaf trees: merged tapered branch cylinders + thousands
//    of instanced alpha-tested leaf cards that sway in a GPU wind shader
//  • bamboo grove, grass beds, chrysanthemums
//  • a sculpted 太湖石 scholar's rock (noise-displaced, pitted)
//  • a whitewashed wall with dark tile coping and a 月洞门 moon gate
//  • a pavilion (亭) with lacquered columns and a curved, upturned roof
// ============================================================
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { barkSet, leafClusterTexture, grassTexture, roofTileSet, noiseCanvas, normalTexture, woodSet } from './textures.js';
import { TABLE } from './environment.js';

const FLOOR = TABLE.floorY;
const UP = new THREE.Vector3(0, 1, 0);

function rng(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function cylinderBetween(a, b, rA, rB, seg = 10) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const g = new THREE.CylinderGeometry(rB, rA, len, seg, 2, true);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, dir.normalize()));
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return g;
}

/** Shared wind uniform; foliage materials read it in their vertex shader. */
export const WIND = { value: 0 };
function addWind(material, strength = 0.18) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWind = WIND;
    shader.vertexShader = 'uniform float uWind;\n' + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
      #else
        vec3 ip = vec3(0.0);
      #endif
      float sway = sin(uWind * 1.6 + ip.x * 0.35 + ip.z * 0.21 + position.y * 0.8);
      transformed.x += sway * ${strength.toFixed(3)} * (position.y + 0.6);
      transformed.z += cos(uWind * 1.3 + ip.x * 0.17) * ${(strength * 0.6).toFixed(3)} * (position.y + 0.6);`);
  };
  return material;
}

export class Flora {
  constructor(scene, physics) {
    this.scene = scene;
    const before = new Set(scene.children);
    this.bark = barkSet();
    this.barkMat = new THREE.MeshStandardMaterial({ ...this.bark, roughness: 0.95 });
    this.leafMats = [0.26, 0.3, 0.22].map((h, i) => addWind(new THREE.MeshStandardMaterial({
      map: leafClusterTexture(h, 4 + i), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.7,
    })));
    this._trees();
    this._wall(physics);
    this._bamboo();
    this._beds();
    this._rock();
    this._pavilion();
    this._static = new Set(scene.children.filter((o) => !before.has(o)));
    this.freeze();
  }

  // ---------------------------------------------------------------- trees
  _treeGeometry(seed) {
    const r = rng(seed);
    const geos = [];
    const tips = [];
    const branch = (start, dir, len, rad, depth) => {
      let p = start.clone();
      const d = dir.clone();
      const segs = depth > 2 ? 3 : 2;
      for (let i = 0; i < segs; i++) {
        d.add(new THREE.Vector3((r() - 0.5) * 0.35, 0.06, (r() - 0.5) * 0.35)).normalize();
        const end = p.clone().addScaledVector(d, len / segs);
        const r0 = rad * (1 - (i / segs) * 0.45), r1 = rad * (1 - ((i + 1) / segs) * 0.45);
        geos.push(cylinderBetween(p, end, r0, r1, depth > 2 ? 9 : 5));
        p = end;
      }
      if (depth === 0) { tips.push(p); return; }
      const n = depth > 2 ? 3 : 2;
      for (let k = 0; k < n; k++) {
        const ang = 0.45 + r() * 0.5;
        const axis = new THREE.Vector3(r() - 0.5, 0, r() - 0.5).normalize();
        const nd = d.clone().applyAxisAngle(axis, ang).applyAxisAngle(UP, (k / n) * Math.PI * 2 + r());
        branch(p, nd, len * (0.62 + r() * 0.15), rad * 0.58, depth - 1);
      }
      if (depth <= 2) tips.push(p);
    };
    // flared root collar
    geos.push(cylinderBetween(new THREE.Vector3(0, -0.2, 0), new THREE.Vector3(0, 1.2, 0), 1.6, 1.0, 14));
    branch(new THREE.Vector3(0, 1.1, 0), UP.clone(), 7.5 + r() * 2, 1.0, 4);
    return { geo: mergeGeometries(geos), tips };
  }

  _trees() {
    const variants = [11, 23, 37, 51].map((s) => this._treeGeometry(s));
    const spots = [];
    for (let i = 0; i < 16; i++) {
      const ang = (i / 16) * Math.PI * 2 + 0.2;
      const rad = 30 + (i % 3) * 7;
      if (Math.sin(ang) < -0.75) continue; // keep the view over the wall open behind Uncle Wang
      spots.push([Math.cos(ang) * rad, Math.sin(ang) * rad]);
    }
    spots.push([19, -19], [-38, -6]);
    const leafGeo = new THREE.PlaneGeometry(2.6, 2.6);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), pos = new THREE.Vector3();
    const r = rng(99);
    spots.forEach(([x, z], i) => {
      const v = variants[i % variants.length];
      const s = 0.9 + r() * 0.35;
      const trunk = new THREE.Mesh(v.geo, this.barkMat);
      trunk.position.set(x, FLOOR, z);
      trunk.scale.setScalar(s);
      trunk.rotation.y = r() * 6;
      trunk.castShadow = false;
      trunk.receiveShadow = false;
      this.scene.add(trunk);
      trunk.updateMatrixWorld();
      const per = 7;
      const leaves = new THREE.InstancedMesh(leafGeo, this.leafMats[i % 3], v.tips.length * per);
      let n = 0;
      for (const tip of v.tips) {
        const wt = tip.clone().applyMatrix4(trunk.matrixWorld);
        for (let k = 0; k < per; k++) {
          pos.set(wt.x + (r() - 0.5) * 3.2 * s, wt.y + (r() - 0.3) * 2.4 * s, wt.z + (r() - 0.5) * 3.2 * s);
          q.setFromEuler(new THREE.Euler(r() * Math.PI, r() * Math.PI, r() * Math.PI));
          sc.setScalar((0.8 + r() * 0.7) * s);
          leaves.setMatrixAt(n++, m4.compose(pos, q, sc));
          const c = new THREE.Color().setHSL(0.25 + r() * 0.06, 0.4, 0.55 + r() * 0.35);
          leaves.setColorAt(n - 1, c);
        }
      }
      leaves.count = n;
      leaves.castShadow = false;
      leaves.receiveShadow = false;
      this.scene.add(leaves);
    });
  }

  // ---------------------------------------------------------------- 粉墙黛瓦 wall with a moon gate
  _wall(physics) {
    const plaster = noiseCanvas(256, { scale: 6, octaves: 5, seed: 21, contrast: 0.5 });
    const pc = document.createElement('canvas');
    pc.width = pc.height = 256;
    const px = pc.getContext('2d');
    px.fillStyle = '#ece8df'; px.fillRect(0, 0, 256, 256);
    px.globalAlpha = 0.25; px.globalCompositeOperation = 'multiply'; px.drawImage(plaster, 0, 0);
    // weathering stains running down
    px.globalAlpha = 0.12; px.fillStyle = '#6b6152';
    for (let i = 0; i < 12; i++) px.fillRect(Math.random() * 256, 0, 3 + Math.random() * 8, 60 + Math.random() * 120);
    const map = new THREE.CanvasTexture(pc);
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(0.08, 0.08);
    const nrm = normalTexture(plaster, 2);
    nrm.wrapS = nrm.wrapT = THREE.RepeatWrapping;
    nrm.repeat.set(0.08, 0.08);
    const wallMat = new THREE.MeshStandardMaterial({ map, normalMap: nrm, roughness: 0.95 });
    const W = 90, H = 12, gateX = -15, gateR = 4.6;
    const shape = new THREE.Shape();
    shape.moveTo(-W / 2, 0); shape.lineTo(W / 2, 0); shape.lineTo(W / 2, H); shape.lineTo(-W / 2, H); shape.lineTo(-W / 2, 0);
    const hole = new THREE.Path();
    hole.absarc(gateX, gateR + 0.2, gateR, 0, Math.PI * 2, true);
    shape.holes.push(hole);
    // lattice windows (漏窗)
    for (const wx of [6, 20]) {
      const h = new THREE.Path();
      h.moveTo(wx - 1.8, 4.5); h.lineTo(wx - 1.8, 8.1); h.lineTo(wx + 1.8, 8.1); h.lineTo(wx + 1.8, 4.5); h.lineTo(wx - 1.8, 4.5);
      shape.holes.push(h);
    }
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 1.4, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.08, bevelSegments: 2, curveSegments: 64 });
    const wall = new THREE.Mesh(geo, wallMat);
    wall.position.set(0, FLOOR, -32);
    wall.receiveShadow = true;
    this.scene.add(wall);
    // gate rim of grey brick
    const rim = new THREE.Mesh(new THREE.TorusGeometry(gateR + 0.15, 0.28, 12, 96), new THREE.MeshStandardMaterial({ color: 0x6e6e6a, roughness: 0.8 }));
    rim.position.set(gateX, FLOOR + gateR + 0.2, -31.2);
    this.scene.add(rim);
    // lattice inside windows
    const latMat = new THREE.MeshStandardMaterial({ color: 0x5f5f5a, roughness: 0.85 });
    const bars = [];
    for (const wx of [6, 20]) for (let k = -3; k <= 3; k++) for (const rz of [0.785, -0.785]) {
      const b = new THREE.BoxGeometry(0.12, 5, 0.3);
      b.rotateZ(rz);
      b.translate(wx + k * 0.5, FLOOR + 6.3, -31.3);
      bars.push(b);
    }
    this.scene.add(new THREE.Mesh(mergeGeometries(bars), latMat)); // one draw call instead of 28
    // dark tile coping (黛瓦): cap beam + instanced half-round tiles
    const tile = roofTileSet('#3d4246');
    const cap = new THREE.Mesh(new THREE.BoxGeometry(W + 1.5, 0.5, 2.6), new THREE.MeshStandardMaterial({ color: 0x34383b, roughness: 0.7 }));
    cap.position.set(0, FLOOR + H + 0.2, -31.3);
    cap.castShadow = false;
    this.scene.add(cap);
    const tg = new THREE.CylinderGeometry(0.32, 0.32, 1.6, 12, 1, true, 0, Math.PI);
    tg.rotateX(Math.PI / 2); tg.rotateZ(Math.PI / 2);
    const tiles = new THREE.InstancedMesh(tg, new THREE.MeshStandardMaterial({ ...tile, roughness: 0.45, metalness: 0.1, side: THREE.DoubleSide }), 2 * 140);
    const m4 = new THREE.Matrix4();
    let n = 0;
    for (const side of [-1, 1]) for (let i = 0; i < 140; i++) {
      m4.makeRotationX(side * 0.5).setPosition(-W / 2 + i * 0.66, FLOOR + H + 0.6, -31.3 + side * 0.7);
      tiles.setMatrixAt(n++, m4);
    }
    tiles.castShadow = false;
    this.scene.add(tiles);
    const ridge = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, W + 1.5, 16), cap.material);
    ridge.rotation.z = Math.PI / 2;
    ridge.position.set(0, FLOOR + H + 0.95, -31.3);
    this.scene.add(ridge);
  }

  // ---------------------------------------------------------------- bamboo seen through the moon gate
  _bamboo() {
    const N = 64;
    const c = document.createElement('canvas');
    c.width = 32; c.height = 256;
    const ctx = c.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 32, 0);
    g.addColorStop(0, '#5f8a3a'); g.addColorStop(0.5, '#8ab35a'); g.addColorStop(1, '#4f7a30');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 32, 256);
    for (let y = 0; y < 256; y += 64) { ctx.fillStyle = '#c9d48a'; ctx.fillRect(0, y, 32, 4); ctx.fillStyle = '#3e5f22'; ctx.fillRect(0, y + 4, 32, 2); }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(1, 6);
    const stemGeo = new THREE.CylinderGeometry(0.22, 0.26, 26, 12, 1);
    stemGeo.translate(0, 13, 0);
    const stems = new THREE.InstancedMesh(stemGeo, addWind(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5 }), 0.05), N);
    const leafMat = addWind(new THREE.MeshStandardMaterial({ map: leafClusterTexture(0.24, 31), alphaTest: 0.45, side: THREE.DoubleSide }), 0.25);
    const leaves = new THREE.InstancedMesh(new THREE.PlaneGeometry(2.4, 2.4), leafMat, N * 8);
    const r = rng(5);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3();
    let L = 0;
    for (let i = 0; i < N; i++) {
      const x = -26 + r() * 24, z = -36 - r() * 8, h = 0.7 + r() * 0.45;
      q.setFromEuler(new THREE.Euler((r() - 0.5) * 0.12, 0, (r() - 0.5) * 0.12));
      stems.setMatrixAt(i, m4.compose(v.set(x, FLOOR, z), q, s.set(1, h, 1)));
      for (let k = 0; k < 8; k++) {
        const y = FLOOR + 26 * h * (0.45 + r() * 0.55);
        q.setFromEuler(new THREE.Euler(r() * 3, r() * 3, r() * 3));
        leaves.setMatrixAt(L++, m4.compose(v.set(x + (r() - 0.5) * 2.5, y, z + (r() - 0.5) * 2.5), q, s.setScalar(0.8 + r() * 0.6)));
      }
    }
    stems.castShadow = leaves.castShadow = false;
    this.scene.add(stems, leaves);
  }

  // ---------------------------------------------------------------- grass beds + chrysanthemums
  _beds() {
    const soil = new THREE.MeshStandardMaterial({ color: 0x4a3b2a, roughness: 1 });
    const kerb = new THREE.MeshStandardMaterial({ color: 0x8d8a83, roughness: 0.9 });
    const grassMat = addWind(new THREE.MeshStandardMaterial({ map: grassTexture(), alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.9 }), 0.12);
    const card = new THREE.PlaneGeometry(1.4, 1.4);
    card.translate(0, 0.7, 0);
    const cross = mergeGeometries([card, card.clone().rotateY(Math.PI / 2)]);
    const beds = [[22, -27, 28, 6], [-31, 8, 6, 26], [31, 8, 6, 26]];
    const r = rng(7);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3();
    const flowerGeo = new THREE.SphereGeometry(0.32, 10, 8);
    const petals = new THREE.InstancedMesh(flowerGeo, new THREE.MeshStandardMaterial({ roughness: 0.6 }), 400);
    let F = 0;
    for (const [cx, cz, w, d] of beds) {
      const bed = new THREE.Mesh(new THREE.BoxGeometry(w, 0.5, d), soil);
      bed.position.set(cx, FLOOR + 0.2, cz);
      bed.receiveShadow = true;
      this.scene.add(bed);
      const border = new THREE.Mesh(new THREE.BoxGeometry(w + 0.6, 0.7, d + 0.6), kerb);
      border.position.set(cx, FLOOR + 0.1, cz);
      this.scene.add(border);
      const count = Math.floor(w * d * 1.4);
      const grass = new THREE.InstancedMesh(cross, grassMat, count);
      for (let i = 0; i < count; i++) {
        q.setFromAxisAngle(UP, r() * 6.28);
        grass.setMatrixAt(i, m4.compose(v.set(cx + (r() - 0.5) * w, FLOOR + 0.45, cz + (r() - 0.5) * d), q, s.setScalar(0.7 + r() * 0.8)));
      }
      grass.receiveShadow = false;
      this.scene.add(grass);
      for (let i = 0; i < 100 && F < 400; i++) {
        petals.setMatrixAt(F, m4.compose(v.set(cx + (r() - 0.5) * w * 0.9, FLOOR + 1.2 + r() * 0.6, cz + (r() - 0.5) * d * 0.9), q.identity(), s.set(1, 0.6, 1)));
        petals.setColorAt(F++, new THREE.Color().setHSL([0.12, 0.08, 0.95, 0.14][i % 4], 0.85, 0.6));
      }
    }
    petals.count = F;
    petals.castShadow = false;
    this.scene.add(petals);
  }

  // ---------------------------------------------------------------- 太湖石 scholar's rock
  _rock() {
    let g = new THREE.IcosahedronGeometry(3, 14);
    g.deleteAttribute('normal'); g.deleteAttribute('uv');
    g = mergeVertices(g); // shared vertices → smooth shading instead of facets
    const p = g.attributes.position;
    const v = new THREE.Vector3();
    const n3 = (x, y, z) => Math.sin(x * 1.7 + Math.sin(y * 2.3)) * Math.cos(z * 1.9 + Math.sin(x * 1.3)) + 0.5 * Math.sin(x * 4.1 + y * 3.7 + z * 2.9);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const dir = v.clone().normalize();
      let d = 1 + 0.28 * n3(v.x, v.y, v.z) + 0.08 * n3(v.x * 3, v.y * 3, v.z * 3);
      const hole = n3(v.x * 1.3 + 7, v.y * 1.3, v.z * 1.3);
      if (hole > 0.9) d -= (hole - 0.9) * 1.4; // carved pits and holes, the hallmark of a Taihu stone
      v.copy(dir).multiplyScalar(3 * d);
      v.y *= 1.9; v.x *= 0.8;
      p.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
    const uv = [];
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); uv.push(Math.atan2(v.z, v.x) / (Math.PI * 2) * 4, v.y / 6); }
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    const rockNoise = noiseCanvas(256, { scale: 12, octaves: 4, seed: 66, contrast: 1.2 });
    const mat = new THREE.MeshStandardMaterial({ color: 0x9a9890, roughness: 0.9, normalMap: normalTexture(rockNoise, 3) });
    const rock = new THREE.Mesh(g, mat);
    rock.position.set(26, FLOOR + 5, -14);
    rock.rotation.y = 0.6;
    rock.receiveShadow = true;
    this.scene.add(rock);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 5, 1.2, 48), new THREE.MeshStandardMaterial({ color: 0x7a776f, roughness: 0.9 }));
    base.position.set(26, FLOOR + 0.6, -14);
    base.receiveShadow = true;
    this.scene.add(base);
  }

  // ---------------------------------------------------------------- 亭 pavilion
  _pavilion() {
    const P = new THREE.Group();
    P.position.set(-23, FLOOR, -21);
    P.rotation.y = 0.5;
    this.scene.add(P);
    const red = new THREE.MeshPhysicalMaterial({ color: 0x9e1f18, roughness: 0.35, clearcoat: 0.8, clearcoatRoughness: 0.25 });
    const stone = new THREE.MeshStandardMaterial({ color: 0x9c988e, roughness: 0.85 });
    const plat = new THREE.Mesh(new THREE.BoxGeometry(14, 1.2, 14), stone);
    plat.position.y = 0.6;
    plat.receiveShadow = true;
    P.add(plat);
    const colProfile = [[0, 0], [0.95, 0], [0.95, 0.5], [0.75, 0.7], [0.55, 0.9], [0.55, 14], [0.7, 14.2], [0.7, 14.6], [0, 14.6]].map(([x, y]) => new THREE.Vector2(x, y));
    const colGeo = new THREE.LatheGeometry(colProfile, 32);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const c = new THREE.Mesh(colGeo, red);
      c.position.set(sx * 5.5, 1.2, sz * 5.5);
      P.add(c);
    }
    // painted beams (彩画): canvas bands of blue/green/gold
    const bc = document.createElement('canvas');
    bc.width = 512; bc.height = 64;
    const bx = bc.getContext('2d');
    const cols = ['#1f4f7a', '#2f7a5a', '#1f4f7a'];
    cols.forEach((c, i) => { bx.fillStyle = c; bx.fillRect(i * 171, 0, 171, 64); });
    bx.strokeStyle = '#e2b74a'; bx.lineWidth = 4;
    for (let i = 0; i < 6; i++) { bx.beginPath(); bx.ellipse(40 + i * 86, 32, 26, 18, 0, 0, Math.PI * 2); bx.stroke(); }
    bx.fillStyle = '#e2b74a'; bx.fillRect(0, 0, 512, 5); bx.fillRect(0, 59, 512, 5);
    const beamTex = new THREE.CanvasTexture(bc);
    beamTex.colorSpace = THREE.SRGBColorSpace;
    const beamMat = new THREE.MeshStandardMaterial({ map: beamTex, roughness: 0.5 });
    for (let k = 0; k < 4; k++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(12.6, 1.1, 0.8), beamMat);
      const a = (k * Math.PI) / 2;
      b.position.set(Math.sin(a) * 5.5, 15.2, Math.cos(a) * 5.5);
      b.rotation.y = a;
      P.add(b);
    }
    // curved hip roof with upturned corners (飞檐翘角)
    const tile = roofTileSet('#2f6b4a');
    const roofMat = new THREE.MeshStandardMaterial({ ...tile, roughness: 0.35, metalness: 0.15, side: THREE.DoubleSide });
    const E = 9, apexY = 7.2, NU = 28, NV = 14;
    const verts = [], uvs = [], idx = [];
    for (let side = 0; side < 4; side++) {
      const a0 = (side * Math.PI) / 2;
      const base = verts.length / 3;
      for (let j = 0; j <= NV; j++) {
        const v = j / NV;
        for (let i = 0; i <= NU; i++) {
          const u = i / NU;
          const t = (u - 0.5) * 2;
          const ex = t * E, ez = E;
          const corner = Math.pow(Math.abs(t), 6);
          let x = ex * (1 - v), z = ez * (1 - v);
          let y = apexY * Math.pow(v, 1.7) + corner * Math.pow(1 - v, 3) * 2.6; // concave sweep + upturned corners
          z += corner * (1 - v) * 0.8;
          const c = Math.cos(a0), s = Math.sin(a0);
          verts.push(x * c + z * s, y, -x * s + z * c);
          uvs.push(u * 3, v * 3);
        }
      }
      for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) {
        const a = base + j * (NU + 1) + i, b = a + 1, c2 = a + NU + 1, d = c2 + 1;
        idx.push(a, c2, b, b, c2, d);
      }
    }
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    rg.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    rg.setIndex(idx);
    rg.computeVertexNormals();
    const roof = new THREE.Mesh(rg, roofMat);
    roof.position.y = 15.6;
    roof.castShadow = false;
    P.add(roof);
    // gilded gourd finial (宝顶)
    const fin = new THREE.LatheGeometry([[0, 0], [0.8, 0.1], [0.5, 0.6], [0.9, 1.3], [0.4, 2.1], [0.1, 2.6], [0, 2.7]].map(([x, y]) => new THREE.Vector2(x, y)), 32);
    const finial = new THREE.Mesh(fin, new THREE.MeshStandardMaterial({ color: 0xd4a537, metalness: 0.9, roughness: 0.25 }));
    finial.position.y = 15.6 + apexY;
    P.add(finial);
    // bench inside
    const wood = woodSet({ base: '#6a3a1c', dark: 'rgba(30,10,4,', seed: 71 }, 256);
    const bench = new THREE.Mesh(new THREE.BoxGeometry(9, 0.5, 2), new THREE.MeshStandardMaterial({ ...wood, roughness: 0.5 }));
    bench.position.set(0, 4.2, -4.4);
    bench.castShadow = false;
    P.add(bench);
  }

  /** Everything in the garden is static: skip per-frame matrix updates. */
  freeze() {
    for (const o of this.scene.children) if (this._static.has(o)) { o.updateMatrixWorld(true); o.matrixAutoUpdate = false; o.traverse((c) => { c.matrixAutoUpdate = false; }); }
  }

  update(dt, time) { WIND.value = time; }
}
