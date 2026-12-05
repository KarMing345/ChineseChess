// ============================================================
// board.js — the 3D board, capture trays, and all on-board indicators
// (legal-move dots, selection ring, last-move marks, check glow, cursor).
// ============================================================
import * as THREE from 'three';
import { boardTexture, boardNormal, woodSet, BOARD_W, BOARD_H } from './textures.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { TABLE } from './environment.js';

export const PIECE_R = 0.43;
export const PIECE_HH = 0.13; // half height
export const BOARD_TOP = 0;

/** Grid intersection (file x 0..8, rank y 0..9) → world position on the board surface. */
export function cellToWorld(x, y, out = new THREE.Vector3()) {
  return out.set(x - 4, BOARD_TOP, 4.5 - y);
}

export function worldToCell(p) {
  const x = Math.round(p.x + 4);
  const y = Math.round(4.5 - p.z);
  if (x < 0 || x > 8 || y < 0 || y > 9) return null;
  const dx = p.x - (x - 4), dz = p.z - (4.5 - y);
  if (dx * dx + dz * dz > 0.5 * 0.5) return null;
  return { x, y };
}

export class Board {
  constructor(scene, physics) {
    this.scene = scene;
    this.group = new THREE.Group();
    scene.add(this.group);

    // wooden slab
    const sideMat = new THREE.MeshPhysicalMaterial({ ...woodSet({ base: '#a86a33', dark: 'rgba(60,25,8,', seed: 11 }), roughness: 0.45, clearcoat: 0.7, clearcoatRoughness: 0.2 });
    const slab = new THREE.Mesh(new RoundedBoxGeometry(BOARD_W, 0.25, BOARD_H, 4, 0.08), sideMat);
    slab.position.y = BOARD_TOP - 0.125;
    slab.castShadow = slab.receiveShadow = true;
    this.group.add(slab);
    // printed playing surface (canvas texture)
    const topMat = new THREE.MeshPhysicalMaterial({ map: boardTexture(), normalMap: boardNormal(), normalScale: new THREE.Vector2(0.9, 0.9), roughness: 0.48, clearcoat: 0.45, clearcoatRoughness: 0.35 });
    const top = new THREE.Mesh(new THREE.PlaneGeometry(BOARD_W, BOARD_H), topMat);
    top.rotation.x = -Math.PI / 2;
    top.position.y = BOARD_TOP + 0.002;
    top.receiveShadow = true;
    this.group.add(top);
    this.surface = top;
    physics.addStatic(new THREE.Box3(
      new THREE.Vector3(-BOARD_W / 2, BOARD_TOP - 0.25, -BOARD_H / 2), new THREE.Vector3(BOARD_W / 2, BOARD_TOP, BOARD_H / 2)), 'board', 0.4, 0.3);
    // Box3 that bounds the playable area — used for cursor / hover boundaries (W10)
    this.bounds = new THREE.Box3(new THREE.Vector3(-4.5, -1, -5), new THREE.Vector3(4.5, 2, 5));

    // invisible plane for Raycaster picking of empty intersections (W11)
    this.pickPlane = new THREE.Mesh(new THREE.PlaneGeometry(BOARD_W, BOARD_H), new THREE.MeshBasicMaterial({ visible: false }));
    this.pickPlane.rotation.x = -Math.PI / 2;
    this.pickPlane.position.y = BOARD_TOP + 0.01;
    this.pickPlane.userData.kind = 'board';
    this.pickPlane.layers.set(1); // never rendered (not even by the AO normal pass); only ray-picked
    this.group.add(this.pickPlane);

    // capture trays (wooden boxes with physics walls)
    this.trays = {
      r: this._tray(physics, new THREE.Vector3(6.15, TABLE.topY, 3.0)), // black pieces the player captured
      b: this._tray(physics, new THREE.Vector3(-6.15, TABLE.topY, -3.0)), // red pieces Uncle Wang captured
    };

    this._markers();
  }

  _tray(physics, c) {
    const W = 2.4, D = 5.0, H = 0.5, T = 0.14;
    const mat = new THREE.MeshPhysicalMaterial({ ...woodSet({ base: '#6b3b1c', dark: 'rgba(30,10,4,', seed: 33 }, 256), roughness: 0.5, clearcoat: 0.5 });
    const g = new THREE.Group();
    g.position.copy(c);
    const parts = [
      [W, T, D, 0, T / 2, 0],
      [T, H, D, -W / 2 + T / 2, H / 2, 0], [T, H, D, W / 2 - T / 2, H / 2, 0],
      [W, H, T, 0, H / 2, -D / 2 + T / 2], [W, H, T, 0, H / 2, D / 2 - T / 2],
    ];
    for (const [sx, sy, sz, x, y, z] of parts) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat);
      m.position.set(x, y, z);
      m.castShadow = m.receiveShadow = true;
      g.add(m);
      const center = new THREE.Vector3(x, y, z).add(c);
      physics.addStatic(new THREE.Box3().setFromCenterAndSize(center, new THREE.Vector3(sx, sy, sz)), 'tray', 0.3, 0.4);
    }
    this.scene.add(g);
    return { center: c.clone(), W, D, count: 0 };
  }

  /** Where the next captured piece should land in a tray (spread in a 2×5 grid, then stacked). */
  traySlot(side) {
    const t = this.trays[side];
    const i = t.count++;
    const col = i % 2, row = Math.floor(i / 2) % 5, layer = Math.floor(i / 10);
    return new THREE.Vector3(
      t.center.x + (col - 0.5) * 1.0 + (Math.random() - 0.5) * 0.15,
      t.center.y + 0.3 + layer * 0.3,
      t.center.z + (row - 2) * 0.92 + (Math.random() - 0.5) * 0.15,
    );
  }

  resetTrays() { this.trays.r.count = 0; this.trays.b.count = 0; }

  _markers() {
    // Every marker has its own SHAPE (not only a colour) so it reads for colour-blind players too:
    //  move = solid dot · capture = crosshair (4 brackets) · selected = rotating ring with notches
    //  last move = diamond · hint = dashed ring · check = ring with 8 spikes
    this.dotGeo = new THREE.CircleGeometry(0.16, 24);
    this.dotMat = new THREE.MeshBasicMaterial({ color: 0x2f8f5b, transparent: true, opacity: 0.85, depthWrite: false });
    this.capGeo = crosshairGeometry(0.56);
    this.capMat = new THREE.MeshBasicMaterial({ color: 0x9e292b, transparent: true, opacity: 0.95, depthWrite: false, side: THREE.DoubleSide });
    this.dotPool = [];
    this.markerGroup = new THREE.Group();
    this.group.add(this.markerGroup);

    const mk = (geo, color) => {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide }));
      m.rotation.x = -Math.PI / 2;
      m.visible = false;
      m.renderOrder = 3;
      this.group.add(m);
      return m;
    };
    this.selectRing = mk(notchedRingGeometry(0.5, 0.62, 4), 0xc5a46d);
    this.checkRing = mk(spikedRingGeometry(0.52, 0.66, 8, 0.22), 0x9e292b);
    this.hintRings = [mk(dashedRingGeometry(0.5, 0.6, 10), 0x2a6fd6), mk(dashedRingGeometry(0.5, 0.6, 10), 0x2a6fd6)];
    this.lastMarks = [mk(new THREE.RingGeometry(0.58, 0.66, 4), 0x293d35), mk(new THREE.RingGeometry(0.58, 0.66, 4), 0x293d35)];
    for (const m of this.lastMarks) m.rotation.z = Math.PI / 4;
    this.cursor = mk(new THREE.RingGeometry(0.6, 0.7, 4), 0xc5a46d);
    this.cursor.rotation.z = Math.PI / 4;
    this.hoverRing = mk(new THREE.RingGeometry(0.5, 0.56, 40), 0xffffff);
    this.hoverRing.material.opacity = 0.5;
    this.readable = false;
  }

  /** high-contrast mode: bigger markers, brighter colours, no transparency pulse */
  setReadable(on) {
    this.readable = on;
    const s = on ? 1.25 : 1;
    this.dotMat.color.set(on ? 0x00a651 : 0x2f8f5b);
    this.capMat.color.set(on ? 0xe0001b : 0x9e292b);
    for (const m of [this.selectRing, this.checkRing, ...this.hintRings, ...this.lastMarks, this.cursor]) m.scale.setScalar(s);
    this.dotScale = on ? 1.5 : 1;
    for (const m of this.dotPool) if (m.geometry === this.dotGeo) m.scale.setScalar(this.dotScale);
  }

  _place(mesh, x, y, h = 0.012) {
    cellToWorld(x, y, mesh.position);
    mesh.position.y = BOARD_TOP + h;
    mesh.visible = true;
  }

  showMoves(moves, board) {
    this.clearMoves();
    moves.forEach((m, i) => {
      const capture = !!board[m.ty][m.tx];
      let mesh = this.dotPool[i];
      if (!mesh) {
        mesh = new THREE.Mesh(this.dotGeo, this.dotMat);
        mesh.rotation.x = -Math.PI / 2;
        mesh.renderOrder = 2;
        this.markerGroup.add(mesh);
        this.dotPool.push(mesh);
      }
      mesh.geometry = capture ? this.capGeo : this.dotGeo;
      mesh.material = capture ? this.capMat : this.dotMat;
      mesh.scale.setScalar(capture ? (this.readable ? 1.15 : 1) : (this.dotScale || 1));
      mesh.userData = { kind: 'target', x: m.tx, y: m.ty };
      this._place(mesh, m.tx, m.ty, capture ? 0.02 : 0.015);
    });
  }

  clearMoves() { for (const m of this.dotPool) { m.visible = false; m.userData.kind = 'off'; } }

  /** Visible legal-move markers, used as Raycaster targets. */
  targetMeshes() { return this.dotPool.filter((m) => m.visible); }

  setSelected(cell) { if (cell) this._place(this.selectRing, cell.x, cell.y); else this.selectRing.visible = false; }
  setCheck(cell) { if (cell) this._place(this.checkRing, cell.x, cell.y, 0.018); else this.checkRing.visible = false; }
  setLastMove(m) {
    if (!m) { this.lastMarks.forEach((r) => (r.visible = false)); return; }
    this._place(this.lastMarks[0], m.fx, m.fy, 0.008);
    this._place(this.lastMarks[1], m.tx, m.ty, 0.008);
  }
  setHint(m) {
    if (!m) { this.hintRings.forEach((r) => (r.visible = false)); return; }
    this._place(this.hintRings[0], m.fx, m.fy, 0.02);
    this._place(this.hintRings[1], m.tx, m.ty, 0.02);
  }
  setCursor(cell) { if (cell) this._place(this.cursor, cell.x, cell.y, 0.025); else this.cursor.visible = false; }
  setHover(cell) { if (cell) this._place(this.hoverRing, cell.x, cell.y, 0.01); else this.hoverRing.visible = false; }

  update(dt, time) {
    const pulse = 0.55 + 0.45 * Math.sin(time * 8);
    const base = this.readable ? 1.25 : 1;
    this.checkRing.material.opacity = this.readable ? 1 : pulse;
    this.checkRing.scale.setScalar(base * (1 + 0.12 * Math.sin(time * 8)));
    this.checkRing.rotation.z += dt * 0.8;
    for (const r of this.hintRings) r.rotation.z += dt * 0.6;
    this.selectRing.rotation.z += dt * 1.5;
    for (const r of this.hintRings) r.material.opacity = 0.5 + 0.5 * Math.sin(time * 6);
    this.cursor.material.opacity = 0.6 + 0.4 * Math.sin(time * 5);
    this.dotMat.opacity = this.readable ? 1 : 0.65 + 0.25 * Math.sin(time * 4);
  }
}

// ---------- marker shapes (flat, in the XY plane; rotated onto the board) ----------
function merge(parts) {
  const pos = [];
  for (const g of parts) {
    const gg = g.index ? g.toNonIndexed() : g;
    const a = gg.attributes.position.array;
    for (let i = 0; i < a.length; i++) pos.push(a[i]);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return out;
}
/** four corner brackets around the point: a crosshair */
function crosshairGeometry(r) {
  const parts = [];
  for (let i = 0; i < 4; i++) {
    const a0 = i * Math.PI / 2 + 0.25, len = Math.PI / 2 - 0.5;
    parts.push(new THREE.RingGeometry(r - 0.09, r, 12, 1, a0, len));
    const tick = new THREE.PlaneGeometry(0.22, 0.07);
    tick.translate(r + 0.02, 0, 0);
    tick.rotateZ(i * Math.PI / 2);
    parts.push(tick);
  }
  return merge(parts);
}
function dashedRingGeometry(r0, r1, n) {
  const parts = [];
  for (let i = 0; i < n; i++) parts.push(new THREE.RingGeometry(r0, r1, 6, 1, (i / n) * Math.PI * 2, (Math.PI * 2 / n) * 0.55));
  return merge(parts);
}
function notchedRingGeometry(r0, r1, n) {
  const parts = [];
  for (let i = 0; i < n; i++) parts.push(new THREE.RingGeometry(r0, r1, 10, 1, (i / n) * Math.PI * 2 + 0.12, (Math.PI * 2 / n) - 0.24));
  return merge(parts);
}
function spikedRingGeometry(r0, r1, n, spike) {
  const parts = [new THREE.RingGeometry(r0, r1, 48)];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const tri = new THREE.BufferGeometry();
    const c = Math.cos(a), s = Math.sin(a), w = 0.09;
    tri.setAttribute('position', new THREE.Float32BufferAttribute([
      (r1 - 0.02) * c - w * s, (r1 - 0.02) * s + w * c, 0,
      (r1 + spike) * c, (r1 + spike) * s, 0,
      (r1 - 0.02) * c + w * s, (r1 - 0.02) * s - w * c, 0,
    ], 3));
    parts.push(tri);
  }
  return merge(parts);
}
