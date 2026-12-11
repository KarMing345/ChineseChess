// ============================================================
// pieces.js — 3D xiangqi pieces: turned boxwood discs (LatheGeometry)
// with an engraved canvas-texture face. Also handles the little
// gravity "hop" pieces make when Uncle Wang slams the board.
// ============================================================
import * as THREE from 'three';
import { NAMES } from '../core/rules.js';
import { pieceFaceTexture, pieceFaceNormal, woodSet } from './textures.js';
import { PIECE_R, PIECE_HH, BOARD_TOP, cellToWorld } from './board.js';
import { GRAVITY } from '../systems/physics.js';

export class PieceSet {
  constructor(scene) {
    this.scene = scene;
    this.meshes = new Map(); // piece id → Group
    const r = PIECE_R, h = PIECE_HH, b = 0.045;
    // rounded disc profile, revolved around Y
    const pts = [
      new THREE.Vector2(0, -h), new THREE.Vector2(r - b, -h), new THREE.Vector2(r - b * 0.3, -h + b * 0.3),
      new THREE.Vector2(r, -h + b), new THREE.Vector2(r, h - b), new THREE.Vector2(r - b * 0.3, h - b * 0.3),
      new THREE.Vector2(r - b, h), new THREE.Vector2(0, h),
    ];
    this.bodyGeo = new THREE.LatheGeometry(pts, 72);
    this.faceGeo = new THREE.CircleGeometry(r - b * 0.95, 64);
    const wood = woodSet({ base: '#d9a866', dark: 'rgba(110,60,20,', seed: 77, rings: 20 }, 256, null, 2);
    this.bodyMat = new THREE.MeshPhysicalMaterial({ ...wood, roughness: 0.4, clearcoat: 0.6, clearcoatRoughness: 0.2 });
    this.faceMats = new Map();
    this.hopping = new Set();
    this.faceAngle = 0;
  }

  faceMat(char, side) {
    const key = char + side;
    if (!this.faceMats.has(key)) {
      this.faceMats.set(key, new THREE.MeshPhysicalMaterial({ map: pieceFaceTexture(char, side), normalMap: pieceFaceNormal(char), normalScale: new THREE.Vector2(0.8, 0.8), roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.2 }));
    }
    return this.faceMats.get(key);
  }

  create(p) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(this.bodyGeo, this.bodyMat);
    body.castShadow = body.receiveShadow = true;
    const face = new THREE.Mesh(this.faceGeo, this.faceMat(NAMES[p.s][p.t], p.s));
    face.rotation.x = -Math.PI / 2; // canvas "up" faces away from the player → readable
    face.rotation.z = this.faceAngle;
    face.position.y = PIECE_HH + 0.001;
    face.receiveShadow = true;
    g.add(body, face);
    g.userData = { kind: 'piece', pieceId: p.id, side: p.s, type: p.t, hop: { y: 0, v: 0, tilt: new THREE.Vector2(), tiltV: new THREE.Vector2() }, lift: 0 };
    for (const c of g.children) c.userData.root = g;
    this.scene.add(g);
    this.meshes.set(p.id, g);
    return g;
  }

  get(id) { return this.meshes.get(id); }

  setFacingBlack(black) {
    this.faceAngle = black ? Math.PI : 0;
    for (const mesh of this.meshes.values()) mesh.children[1].rotation.z = this.faceAngle;
  }

  restPosition(x, y, out = new THREE.Vector3()) {
    cellToWorld(x, y, out);
    out.y = BOARD_TOP + PIECE_HH;
    return out;
  }

  /** Put every piece that is on the board exactly on its intersection, upright. */
  syncToBoard(board, physics) {
    const onBoard = new Set();
    for (let y = 0; y < 10; y++)
      for (let x = 0; x < 9; x++) {
        const p = board[y][x];
        if (!p) continue;
        onBoard.add(p.id);
        let m = this.meshes.get(p.id);
        if (!m) m = this.create(p);
        if (physics) physics.remove(m);
        m.visible = true;
        m.userData.cell = { x, y };
        m.userData.lift = 0;
        m.quaternion.identity();
        this.restPosition(x, y, m.position);
        m.userData.hop.y = 0; m.userData.hop.v = 0;
      }
    return onBoard;
  }

  removeAll(physics) {
    for (const m of this.meshes.values()) {
      if (physics) physics.remove(m);
      this.scene.remove(m);
    }
    this.meshes.clear();
    this.hopping.clear();
  }

  boardMeshes(board) {
    const out = [];
    for (let y = 0; y < 10; y++) for (let x = 0; x < 9; x++) {
      const p = board[y][x];
      if (p) { const m = this.meshes.get(p.id); if (m) out.push(m); }
    }
    return out;
  }

  /** Impulse from a slam: nearby pieces jump under gravity and wobble. */
  slamImpulse(center, strength, board, exceptId = -1) {
    for (const m of this.boardMeshes(board)) {
      if (m.userData.pieceId === exceptId || m.userData.held) continue;
      const d = Math.hypot(m.position.x - center.x, m.position.z - center.z);
      const R = 3.5 + strength * 2.5;
      if (d > R) continue;
      const k = 1 - d / R;
      const hop = m.userData.hop;
      hop.v += strength * k * (2.5 + Math.random() * 1.5);
      hop.tiltV.x += (Math.random() - 0.5) * strength * k * 6;
      hop.tiltV.y += (Math.random() - 0.5) * strength * k * 6;
      this.hopping.add(m);
    }
  }

  update(dt, time) {
    for (const m of this.hopping) {
      const hop = m.userData.hop;
      if (m.userData.held || m.userData.body) { this.hopping.delete(m); continue; }
      hop.v += GRAVITY * dt;
      hop.y += hop.v * dt;
      if (hop.y <= 0) {
        hop.y = 0;
        hop.v = -hop.v * 0.32;
        if (hop.v < 0.4) hop.v = 0;
      }
      // tilt: damped spring back to flat
      hop.tiltV.x += (-hop.tilt.x * 80 - hop.tiltV.x * 6) * dt;
      hop.tiltV.y += (-hop.tilt.y * 80 - hop.tiltV.y * 6) * dt;
      hop.tilt.x += hop.tiltV.x * dt;
      hop.tilt.y += hop.tiltV.y * dt;
      m.rotation.set(hop.tilt.x, 0, hop.tilt.y);
      const c = m.userData.cell;
      if (c) m.position.y = BOARD_TOP + PIECE_HH + hop.y + m.userData.lift;
      if (hop.y === 0 && hop.v === 0 && Math.abs(hop.tilt.x) + Math.abs(hop.tilt.y) < 0.002 && Math.abs(hop.tiltV.x) + Math.abs(hop.tiltV.y) < 0.01) {
        m.rotation.set(0, 0, 0);
        this.hopping.delete(m);
      }
    }
    // selected piece floats & bobs
    for (const m of this.meshes.values()) {
      if (m.userData.selected && !m.userData.held && !m.userData.body) {
        m.userData.lift += (0.35 - m.userData.lift) * Math.min(1, dt * 10);
        m.position.y = BOARD_TOP + PIECE_HH + m.userData.lift + Math.sin(time * 5) * 0.04;
        m.rotation.y = Math.sin(time * 2) * 0.15;
      } else if (m.userData.lift > 0.001 && !m.userData.held && !m.userData.body) {
        m.userData.lift *= Math.max(0, 1 - dt * 12);
        m.position.y = BOARD_TOP + PIECE_HH + m.userData.lift;
        m.rotation.y *= 0.8;
        if (m.userData.lift < 0.002) { m.userData.lift = 0; m.rotation.y = 0; }
      }
    }
  }
}
