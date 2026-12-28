// ============================================================
// pieces.js — the 3D xiangqi pieces: engraved boxwood discs, loaded
// with GLTFLoader from 14 model files (public/models/*.glb, one for
// each character). Also handles the little gravity "hop" pieces make
// when Uncle Wang slams the board.
// ============================================================
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { PIECE_HH, BOARD_TOP, cellToWorld } from './board.js';
import { GRAVITY } from '../systems/physics.js';

// model file of a piece = type + side, e.g. models/general_red.glb
const TYPE_FILE = { K: 'general', A: 'advisor', B: 'elephant', N: 'horse', R: 'chariot', C: 'cannon', P: 'soldier' };
const SIDE_FILE = { r: 'red', b: 'black' };

export class PieceSet {
  constructor(scene) {
    this.scene = scene;
    this.meshes = new Map(); // piece id → Group
    this.models = new Map(); // side + type ('rK') → [body, face] meshes from the GLB file
    this.hopping = new Set();
    this.faceAngle = 0;
  }

  /** Load the 14 model files. Pieces already standing on the board get their model here. */
  async load() {
    const loader = new GLTFLoader();
    const jobs = [];
    for (const s in SIDE_FILE) for (const t in TYPE_FILE) {
      const url = `${import.meta.env.BASE_URL}models/${TYPE_FILE[t]}_${SIDE_FILE[s]}.glb`;
      jobs.push(loader.loadAsync(url).then((gltf) => {
        const body = gltf.scene.getObjectByName('body'), face = gltf.scene.getObjectByName('face');
        body.castShadow = body.receiveShadow = face.receiveShadow = true;
        for (const { material } of [body, face]) material.map.anisotropy = material.normalMap.anisotropy = 8; // sharp characters at a low angle
        this.models.set(s + t, [body, face]);
      }));
    }
    await Promise.all(jobs);
    for (const g of this.meshes.values()) this._addModel(g);
  }

  /** Put a copy of the model into a piece (geometry, materials and textures are shared). */
  _addModel(g) {
    const model = this.models.get(g.userData.side + g.userData.type);
    if (!model || g.children.length) return; // still loading (load() adds it later), or already there
    const [body, face] = model.map((m) => m.clone());
    face.rotation.z = this.faceAngle;
    g.add(body, face);
    for (const c of g.children) c.userData.root = g;
  }

  create(p) {
    const g = new THREE.Group();
    g.userData = { kind: 'piece', pieceId: p.id, side: p.s, type: p.t, hop: { y: 0, v: 0, tilt: new THREE.Vector2(), tiltV: new THREE.Vector2() }, lift: 0 };
    this._addModel(g);
    this.scene.add(g);
    this.meshes.set(p.id, g);
    return g;
  }

  get(id) { return this.meshes.get(id); }

  setFacingBlack(black) {
    this.faceAngle = black ? Math.PI : 0;
    for (const mesh of this.meshes.values()) if (mesh.children[1]) mesh.children[1].rotation.z = this.faceAngle; // [1] = the face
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
