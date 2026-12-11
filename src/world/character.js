// ============================================================
// character.js — 老王 Uncle Wang, the park xiangqi master, built from
// primitives: flat cap, round glasses, white beard, classic white singlet
// (老头衫), big belly, a cattail-leaf fan and a jar of green tea.
// His right arm is a full IK HumanArm (he really picks up the pieces).
// Also builds the player's own arm (hoodie sleeve) on the near side.
// ============================================================
import * as THREE from 'three';
import { HumanArm } from './arm.js';
import { fabricTexture, knitSet, weaveNormal, skinNormal, normalTexture } from './textures.js';
import { buildHead, buildHand, muscleLathe } from './humanoid.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { TABLE } from './environment.js';
import { buildTorso } from './torso.js';
import { AnimStateMachine } from '../systems/animState.js';

const _w1 = new THREE.Vector3();
const _w2 = new THREE.Vector3();
const _w3 = new THREE.Vector3();
const _UP = new THREE.Vector3(0, 1, 0);
// left (fan) arm poses: shoulder flex x, humeral twist y, abduction z (order ZYX), elbow x, elbow z.
// Joint-limited. The elbow never folds shut, so blending between poses can't sweep the fan
// through his face: the brace pose is reached by twisting the upper arm outwards instead.
const LEFT_POSES = {
  fan: [-0.4, 0, 0.45, 0.93, -0.2],
  brace: [0.0, Math.PI, 1.45, 1.5, 0.0], // arm out to the side, forearm pointing back (= up while leaning far)
  down: [0.3, 0, 0.3, 2.65, 0.0], // defeat: the fan hangs by his side, slightly behind (clear of the table edge)
  up: [-0.25, 0, 2.55, 2.75, 0.0], // victory / table flip: fan held high
};
const LIMITS = { sx: [-2.0, 1.0], sy: [-0.3, 3.3], sz: [0.0, 2.8], ex: [0.35, 2.9], wz: [-0.9, 0.45] };

export class Uncle {
  constructor(scene) {
    this.scene = scene;
    this.hip = new THREE.Vector3(0, -1.2, -9.35); // seated, clear of the table edge
    this.hipDyn = this.hip.clone(); // hip incl. laugh bounce — what the IK arm uses
    this.root = new THREE.Group();
    this.root.position.copy(this.hip);
    scene.add(this.root);
    this.torso = new THREE.Group();
    this.torso.rotation.order = 'YXZ'; // turn (yaw) first, then lean forward (pitch)
    this.root.add(this.torso);
    this.lean = { th: 0, s: 0, rise: 0, yaw: 0 };
    this.anim = new AnimStateMachine();
    this.mood = 'idle';
    this.moodT = 0;
    this.lookTarget = new THREE.Vector3(0, 0, 0);
    this.parts = []; // meshes for Raycaster picking

    // ---------- materials (PBR + generated detail maps)
    const skin = new THREE.MeshStandardMaterial({ color: 0xc8875f, roughness: 0.5, normalMap: skinNormal(false), normalScale: new THREE.Vector2(0.35, 0.35) });
    this.skinMat = skin;
    const knit = knitSet('#f2efe6', true);
    const singlet = new THREE.MeshStandardMaterial({ ...knit, roughness: 0.92, alphaTest: 0.5, side: THREE.DoubleSide });
    const pantsMat = new THREE.MeshStandardMaterial({ map: fabricTexture('#2f3542', 5), normalMap: weaveNormal(5), roughness: 0.9 });
    const metal = new THREE.MeshStandardMaterial({ color: 0x2b2b2b, metalness: 0.85, roughness: 0.25 });
    const glass = new THREE.MeshPhysicalMaterial({ color: 0xe6f4ff, transparent: true, opacity: 0.22, roughness: 0.02, metalness: 0, clearcoat: 1, side: THREE.DoubleSide });
    const capMat = new THREE.MeshStandardMaterial({ map: fabricTexture('#5d6670', 8), normalMap: weaveNormal(8, [5, 5]), roughness: 0.85 });

    const add = (parent, mesh, x = 0, y = 0, z = 0, kind = 'uncle') => {
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.kind = kind;
      parent.add(mesh);
      this.parts.push(mesh);
      return mesh;
    };
    const lathe = (pts, seg = 64) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);

    // ---------- lower body: seated hips/thighs (pants) on the root; shoes stay planted on the
    // floor and the shins are re-fitted every frame, so standing up never detaches the legs
    const pants = add(this.root, new THREE.Mesh(lathe([[0, -5.2], [1.9, -5.2], [2.15, -4], [2.25, -2], [2.2, -0.4], [2.0, 0.2], [0, 0.2]]), pantsMat), 0, 0, 0.3);
    pants.scale.z = 0.82;
    this.legs = [];
    const shinGeo = new THREE.CylinderGeometry(0.62, 0.52, 1, 20, 1, true);
    shinGeo.translate(0, 0.5, 0);
    for (const sx of [-1, 1]) {
      const shoe = new THREE.Mesh(new RoundedBoxGeometry(1.2, 0.7, 2.4, 4, 0.3), new THREE.MeshStandardMaterial({ color: 0x1d1d1f, roughness: 0.8 }));
      shoe.position.set(this.hip.x + sx * 1.0, this.hip.y - 12.0, this.hip.z + 1.6);
      shoe.castShadow = true; shoe.userData.kind = 'uncle';
      scene.add(shoe);
      const shin = new THREE.Mesh(shinGeo, pantsMat);
      shin.castShadow = true; shin.userData.kind = 'uncle';
      scene.add(shin);
      this.legs.push({ sx, shoe, shin, knee: new THREE.Vector3(sx * 1.0, -4.7, 1.0), ankle: shoe.position.clone().add(new THREE.Vector3(0, 0.45, -0.45)) });
    }

    // ---------- torso: ONE continuous mesh, the singlet is painted into the same surface (A-04)
    const T = buildTorso('#c8875f', '#f2efe6');
    const body = add(this.torso, new THREE.Mesh(T.geometry, T.material));
    this.torsoMat = T.material;
    this.belly = body;
    this.bellyAnchor = new THREE.Object3D();
    this.bellyAnchor.position.set(0, 1.6, 2.2);
    this.torso.add(this.bellyAnchor);
    body.userData.kind = 'belly';
    for (const sx of [-1, 1]) {
      add(this.torso, new THREE.Mesh(new THREE.SphereGeometry(0.75, 32, 24), skin), sx * 1.95, 5.3, 0).scale.set(1, 0.92, 0.95); // deltoid
    }
    add(this.torso, new THREE.Mesh(lathe([[0.72, 0], [0.66, 0.7], [0.62, 1.4], [0, 1.4]], 40), skin), 0, 5.9, 0); // neck
    // ---------- the head: sculpted, with strand hair, beard and eyebrows
    const H = buildHead({ R: 1.25, skin, seed: 3, bald: true, beard: true, hairColor: 0xedebe5, browColor: 0xe9e6df, browBushy: 1.8, missingTooth: true, iris: '#2b1a0e', lip: 0x9a5046 });
    this.H = H;
    this.head = H.head;
    this.head.position.set(0, 7.55, 0.05);
    this.torso.add(this.head);
    this.head.traverse((m) => { if (m.isMesh) { m.userData.kind = 'uncle'; if (!m.isInstancedMesh) this.parts.push(m); } }); // hair strands are not pick targets (perf)
    this.headMat = H.faceMat;
    this.beard = H.beard;
    this.brows = H.brows;
    this.mouthG = H.mouth;

    // ---------- round wire glasses (detachable)
    this.glasses = new THREE.Group();
    const eyeC = H.eyes[0].position;
    this.glasses.position.set(0, eyeC.y, eyeC.z + 0.3);
    this.head.add(this.glasses);
    for (const sx of [-1, 1]) {
      add(this.glasses, new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.035, 12, 48), metal), sx * 0.43, 0, 0, 'glasses').castShadow = false;
      add(this.glasses, new THREE.Mesh(new THREE.CircleGeometry(0.32, 40), glass), sx * 0.43, 0, 0.004, 'glasses').castShadow = false;
      const temple = add(this.glasses, new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.3, 8), metal), sx * 0.8, 0.02, -0.62, 'glasses');
      temple.rotation.set(Math.PI / 2, sx * 0.12, 0);
      add(this.glasses, new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 8), metal), sx * 0.11, -0.08, -0.06, 'glasses'); // nose pads
    }
    const bridge = add(this.glasses, new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.028, 8, 16, Math.PI), metal), 0, 0.03, 0.02, 'glasses');
    bridge.castShadow = false;
    this.glassesHome = { pos: this.glasses.position.clone(), quat: this.glasses.quaternion.clone() };

    // ---------- flat cap (鸭舌帽), detachable — the bald spot underneath is part of the skull
    this.cap = new THREE.Group();
    this.cap.position.set(0, 0.86, -0.1);
    this.head.add(this.cap);
    const crown = add(this.cap, new THREE.Mesh(new THREE.SphereGeometry(1.33, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2.05), capMat), 0, 0, 0, 'cap');
    crown.scale.set(0.95, 0.5, 1.12);
    const band = add(this.cap, new THREE.Mesh(new THREE.CylinderGeometry(1.27, 1.29, 0.3, 48, 1, true), capMat), 0, -0.05, 0, 'cap');
    band.scale.z = 1.12;
    const brimShape = new THREE.Shape();
    brimShape.absellipse(0, 0, 1.0, 0.62, Math.PI, 2 * Math.PI, false, 0);
    const brim = add(this.cap, new THREE.Mesh(new THREE.ExtrudeGeometry(brimShape, { depth: 0.06, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, curveSegments: 32 }), capMat), 0, 0.12, 1.1, 'cap');
    brim.rotation.x = Math.PI / 2 + 0.2;
    add(this.cap, new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 12), capMat), 0, 0.73, 0, 'cap');
    this.capHome = { pos: this.cap.position.clone(), quat: this.cap.quaternion.clone() };

    // red hand prints on both cheeks (hidden until slapped)
    this.handprints = [-1, 1].map((sx) => {
      const hp = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 1.05), new THREE.MeshBasicMaterial({ map: handprintTexture(), transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
      const c = H.surf(sx * 0.72, -0.2, 0.7);
      hp.position.copy(c).multiplyScalar(1.02);
      hp.lookAt(c.clone().multiplyScalar(3));
      this.head.add(hp);
      return hp;
    });
    this.hs = { yaw: 0, roll: 0, pitch: 0, vy: 0, vr: 0, vp: 0 };
    this.bj = { x: 0, v: 0 };
    this.anger = 0;
    this.squint = 0;

    // ---------- left arm holding the cattail-leaf fan (FK rig, A-01 / A-05)
    // hierarchy: Shoulder → Elbow → Wrist → Hand → Grip Socket → Fan
    this.leftArm = new THREE.Group(); // shoulder joint
    this.leftArm.position.set(1.95, 5.3, 0);
    this.leftArm.rotation.order = 'ZYX'; // flex, then twist about the arm, then abduct
    this.torso.add(this.leftArm);
    const up = add(this.leftArm, new THREE.Mesh(muscleLathe(0.62, 0.5, 0.15, 0.4), skin), 0, -1.8, 0);
    up.scale.y = 3.6;
    up.rotation.x = Math.PI; // shoulder at the top
    this.leftFore = new THREE.Group(); // elbow joint
    this.leftFore.position.set(0, -3.6, 0);
    this.leftArm.add(this.leftFore);
    add(this.leftFore, new THREE.Mesh(new THREE.SphereGeometry(0.5, 24, 16), skin));
    const fore = add(this.leftFore, new THREE.Mesh(muscleLathe(0.5, 0.38, 0.16, 0.25), skin), 0, 1.6, 0);
    fore.scale.y = 3.2;
    this.leftWrist = new THREE.Group(); // wrist joint
    this.leftWrist.position.set(0, 3.35, 0);
    this.leftFore.add(this.leftWrist);
    const fist = buildHand(skin, null);
    fist.hand.scale.setScalar(1.2);
    fist.hand.rotation.set(-Math.PI / 2, 0, 0);
    for (const f of fist.fingers) { f.joints[0].rotation.x = 1.2; f.joints[1].rotation.x = 1.4; f.joints[2].rotation.x = 1.0; }
    fist.thumb.joints[0].rotation.set(0.6, 0.1, -0.4);
    this.leftWrist.add(fist.hand);
    this.leftHand = fist.hand;
    // grip socket inside the fist: undo the hand's own rotation/scale so the fan keeps wrist axes
    this.gripSocket = new THREE.Object3D();
    this.gripSocket.rotation.set(Math.PI / 2, 0, 0);
    this.gripSocket.scale.setScalar(1 / 1.2);
    fist.hand.add(this.gripSocket);
    this.fanProp = new THREE.Group(); // the fan itself (can be snatched away)
    this.gripSocket.add(this.fanProp);
    const handle = add(this.fanProp, new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 1.6, 12), new THREE.MeshStandardMaterial({ color: 0x6b4a2a, roughness: 0.6 })), 0, 0.85, 0.6, 'fan');
    const fan = add(this.fanProp, new THREE.Mesh(new THREE.CircleGeometry(1.25, 64), new THREE.MeshStandardMaterial({ map: fanTexture(), normalMap: normalTexture(fanTexture(true), 3), roughness: 0.85, side: THREE.DoubleSide })), 0, 2.45, 0.6, 'fan');
    fan.scale.set(0.9, 1.1, 1);
    fan.rotation.y = Math.PI / 2;
    const rim = add(this.fanProp, new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.05, 8, 64), new THREE.MeshStandardMaterial({ color: 0x7a5a2a, roughness: 0.6 })), 0, 2.45, 0.6, 'fan');
    rim.scale.set(0.9, 1.1, 1);
    rim.rotation.y = Math.PI / 2;
    this.fanHome = { parent: this.gripSocket, pos: this.fanProp.position.clone(), quat: this.fanProp.quaternion.clone() };
    this.fan = this.leftWrist; // back-compat
    this.fanDisc = fan;
    // continuous fan animation state: phase integrates a smoothed speed, so changing mood never jumps (A-01)
    this.fanState = { phase: 0, w: 4, amp: 0.45, pose: LEFT_POSES.fan.slice() };
    this._applyLeftPose(this.fanState.pose, 0);

    // ---------- right arm: full IK, really moves the pieces (with a wristwatch)
    this.arm = new HumanArm(scene, {
      kind: 'uncle',
      skinMat: skin,
      sleeveMat: null,
      nailMat: new THREE.MeshStandardMaterial({ color: 0xe8c2a8, roughness: 0.3 }),
      hip: this.hip,
      shoulderOffset: new THREE.Vector3(-1.95, 5.5, 0),
      facing: 1,
      pole: new THREE.Vector3(-1, -0.45, -0.25),
      upperLen: 4.2,
      foreLen: 3.9,
      restPinch: new THREE.Vector3(-2.7, 0.2, -5.95),
      thick: 1.35,
      handScale: 1.2,
      // whole-body reach WITHOUT stretching (A-03): lean up to 75°, stand up, shuffle forward, turn
      maxPitch: 1.3,
      maxSlide: 0.55,
      riseMax: 3.3,
      yawMax: 0.8,
      reachFactor: 0.99,
      flattenFar: true,
      minElbowY: 0.3, // elbow stays above the pieces / table
      minPinchY: 0.3, // the hand never goes through the board
      bodyCapsule: (a, b) => { // elbow stays outside his own belly
        this.torso.updateMatrixWorld(true);
        this.torso.localToWorld(a.set(0, 0.6, 0.4));
        this.torso.localToWorld(b.set(0, 4.6, 0.2));
        return 2.05;
      },
      applyLean: (th, s, rise, yaw) => {
        Object.assign(this.lean, { th, s, rise, yaw });
        this.root.position.set(this.hipDyn.x, this.hipDyn.y + rise, this.hipDyn.z + s);
        this.torso.rotation.set(th, yaw, 0);
      },
    });
    this.arm.o.hip = this.hipDyn;
    // the arm's ownership IS the state machine's ownership (one source of truth, A-06)
    const anim = this.anim;
    Object.defineProperty(this.arm, 'owner', {
      get: () => anim.owner,
      set: (v) => { if (v == null) { if (anim.owner) anim.release(anim.owner); } else anim.acquire(v); },
    });
    const watch = new THREE.Group();
    const strap = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.07, 10, 32), new THREE.MeshStandardMaterial({ color: 0xc9a24a, metalness: 0.9, roughness: 0.25 }));
    strap.scale.set(1, 0.75, 1.6);
    const face = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.06, 32), new THREE.MeshPhysicalMaterial({ color: 0xf4f1e6, clearcoat: 1, roughness: 0.1 }));
    face.position.y = 0.27;
    watch.add(strap, face);
    watch.position.z = -0.05;
    this.arm.hand.add(watch);
    this.arm.group.traverse((m) => { if (m.isMesh) this.parts.push(m); });
    this.arm.allowStretch = false; // Uncle Wang never uses a rubber arm

    // ---------- glass tea jar with floating leaves (泡茶杯)
    this.tea = new THREE.Group();
    const jarMat = new THREE.MeshPhysicalMaterial({ color: 0xeef8ff, transparent: true, opacity: 0.28, roughness: 0.03, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false });
    const jar = new THREE.Mesh(lathe([[0.42, -0.75], [0.46, -0.72], [0.48, 0.6], [0.47, 0.7], [0.44, 0.72], [0.42, -0.7]], 48), jarMat);
    const teaLiquid = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.42, 1.1, 40), new THREE.MeshStandardMaterial({ color: 0xa4a23a, roughness: 0.1, transparent: true, opacity: 0.8 }));
    teaLiquid.position.y = -0.17;
    const lid = new THREE.Mesh(lathe([[0, 0], [0.5, 0], [0.52, 0.12], [0.48, 0.2], [0.2, 0.24], [0.15, 0.32], [0, 0.33]], 48), new THREE.MeshPhysicalMaterial({ color: 0xb22222, roughness: 0.3, clearcoat: 0.8 }));
    lid.position.y = 0.72;
    this.tea.add(jar, teaLiquid, lid);
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x5a7a2a, roughness: 0.7, side: THREE.DoubleSide });
    for (let i = 0; i < 9; i++) { // tea leaves floating and sunk
      const lf = new THREE.Mesh(new THREE.CircleGeometry(0.09, 12), leafMat);
      lf.scale.set(0.45, 1, 1);
      lf.position.set((Math.random() - 0.5) * 0.6, i < 4 ? 0.36 : -0.6 + Math.random() * 0.15, (Math.random() - 0.5) * 0.6);
      lf.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      this.tea.add(lf);
    }
    this.tea.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.userData.kind = 'tea'; } });
    this.teaHome = new THREE.Vector3(-4.4, TABLE.topY + 0.75, -6.3);
    this.tea.position.copy(this.teaHome);
    scene.add(this.tea);
  }

  /** back-compat aliases used by older code */
  get eyes() { return this.H.eyes; }
  get mouth() { return this.mouthG; }

  headWorld(out = new THREE.Vector3()) { return this.head.getWorldPosition(out); }

  setVisible(visible) {
    this.root.visible = this.arm.group.visible = this.tea.visible = visible;
    for (const { shoe, shin } of this.legs) shoe.visible = shin.visible = visible;
  }

  /** Box3 around the head — used for slap / thrown-object hit tests (W10). */
  headBox(out = new THREE.Box3()) {
    const c = this.headWorld(new THREE.Vector3());
    return out.setFromCenterAndSize(c, new THREE.Vector3(2.8, 3.0, 2.8));
  }

  /** Is this mesh part of the head (face, glasses, cap)? */
  isHeadPart(obj) {
    for (let o = obj; o; o = o.parent) if (o === this.head) return true;
    return false;
  }

  /** Slapped! side = -1 / +1 (which cheek), power 0..2 */
  slapFace(side, power = 1) {
    this.hs.vy += side * -9 * power;
    this.hs.vr += side * 6 * power;
    this.hs.vp += -3 * power;
    const hp = this.handprints[side < 0 ? 0 : 1];
    hp.material.opacity = 1;
    this.squint = 1.5;
    this.anger = Math.min(100, this.anger + 30 * power);
  }

  bonk(power = 1) {
    this.hs.vp += 8 * power;
    this.hs.vr += (Math.random() - 0.5) * 8 * power;
    this.squint = 1;
  }

  pokeBelly(power = 1) { this.bj.v += 6 * power; }

  /** Detach glasses / cap into the world so physics can take over. */
  detach(group, scene) {
    if (group.parent === scene) return false;
    scene.attach(group); // keeps the world transform
    return true;
  }

  reattach(group) {
    if (group === this.fanProp) {
      this.fanHome.parent.add(group);
      group.position.copy(this.fanHome.pos); group.quaternion.copy(this.fanHome.quat); group.scale.setScalar(1);
      return;
    }
    const home = group === this.glasses ? this.glassesHome : this.capHome;
    group.scale.setScalar(1);
    this.head.add(group);
    group.position.copy(home.pos);
    group.quaternion.copy(home.quat);
  }

  get glassesOn() { return this.glasses.parent === this.head; }
  get capOn() { return this.cap.parent === this.head; }
  get fanOn() { return this.fanProp.parent === this.fanHome.parent; }
  chinWorld(out = new THREE.Vector3()) { return this.head.localToWorld(out.set(0, -1.25, 1.5)); }

  /** idle | think | laugh | angry | shock | smug | sad */
  setMood(m, dur = 2.5) { this.mood = m; this.moodT = dur; this.anim.setMood(m); }

  resetPose() {
    this.root.rotation.set(0, 0, 0);
    this.root.position.copy(this.hip);
    this.hipDyn.copy(this.hip);
    this.torso.rotation.set(0, 0, 0);
    this.anim.reset();
    this.arm.lean = 0; this.arm.yaw = 0; this.arm.release();
    Object.assign(this.fanState, { phase: 0, w: 4, amp: 0.45 });
    this.fanState.pose = LEFT_POSES.fan.slice();
    this._applyLeftPose(this.fanState.pose, 0);
    this.tea.position.copy(this.teaHome);
    this.tea.quaternion.identity();
    this.mood = 'idle';
    this.reattach(this.glasses);
    this.reattach(this.cap);
    this.reattach(this.fanProp);
    for (const hp of this.handprints) hp.material.opacity = 0;
    this.anger = 0;
    Object.assign(this.hs, { yaw: 0, roll: 0, pitch: 0, vy: 0, vr: 0, vp: 0 });
    this.skinMat.emissive.setRGB(0, 0, 0);
    this.headMat.emissive.setRGB(0, 0, 0);
    this.torsoMat.emissive.setRGB(0, 0, 0);
  }

  /** left arm: pose = [shoulderX, twist, shoulderZ, elbowX, elbowZ]; wrist flex = fan swing (joint-limited) */
  _applyLeftPose(p, swing) {
    const c = THREE.MathUtils.clamp;
    this.leftArm.rotation.set(c(p[0], ...LIMITS.sx), c(p[1], ...LIMITS.sy), c(p[2], ...LIMITS.sz));
    this.leftFore.rotation.set(c(p[3], ...LIMITS.ex), 0, p[4] + swing * 0.18);
    this.leftWrist.rotation.set(0, 0, c(swing, ...LIMITS.wz));
  }

  /** the fan's world-space bounding sphere samples (for clipping tests) */
  fanSamples(out = []) {
    out.length = 0;
    this.fanDisc.updateWorldMatrix(true, false);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      out.push(this.fanDisc.localToWorld(new THREE.Vector3(Math.cos(a) * 1.25, Math.sin(a) * 1.25, 0)));
    }
    out.push(this.fanDisc.localToWorld(new THREE.Vector3()));
    return out;
  }

  update(dt, time) {
    if (this.moodT > 0) { this.moodT -= dt; if (this.moodT <= 0) { this.mood = 'idle'; this.anim.setMood('idle'); } }
    this.anim.update(dt);
    const m = this.mood;
    // laugh bounce goes into the hip the IK arm uses too, so shoulder and arm never separate
    this.hipDyn.copy(this.hip);
    if (m === 'laugh') this.hipDyn.y += Math.abs(Math.sin(time * 14)) * 0.25;
    // the right arm first: it decides how far the body leans / stands / turns (applyLean)
    this.arm.update(dt, time);
    const L = this.lean;
    // breathing + belly jiggle deform the one torso mesh
    const br = 1 + Math.sin(time * 1.6) * 0.012 + this.bj.x * 0.5;
    this.belly.scale.set(1 + this.bj.x * 0.25, 1, br);
    // look at the action — head angles are relative to the (leaning, turning) torso
    const hw = this.headWorld(_w1);
    const dx = this.lookTarget.x - hw.x, dz = this.lookTarget.z - hw.z;
    let yaw = THREE.MathUtils.clamp(Math.atan2(dx, dz), -0.6, 0.6) - L.yaw;
    let pitch = 0.35, roll = 0;
    let mouthOpen = 0.25, browY = 0.72, browTilt = 0;
    switch (m) {
      case 'think': roll = Math.sin(time * 1.2) * 0.12; pitch = 0.45; browTilt = 0.15; break;
      case 'laugh': pitch = -0.15; mouthOpen = 1.4 + Math.sin(time * 20) * 0.4; browY = 0.8; break;
      case 'angry': yaw += Math.sin(time * 25) * 0.05; browTilt = -0.4; browY = 0.62; mouthOpen = 0.6; break;
      case 'shock': pitch = -0.1; mouthOpen = 1.7; browY = 0.9; break;
      case 'smug': roll = 0.15; mouthOpen = 0.45; browTilt = 0.25; break;
      case 'sad': pitch = 0.6; mouthOpen = 0.3; browTilt = 0.35; break;
      case 'shake': yaw = Math.sin(time * 18) * 0.5; break;
      case 'stare': pitch = 0.2; browTilt = -0.45; browY = 0.6; mouthOpen = 0.12; this.squint = Math.max(this.squint, 0.05); break;
      case 'victory': roll = Math.sin(time * 2) * 0.1; pitch = -0.1; mouthOpen = 0.9 + Math.sin(time * 9) * 0.3; browY = 0.82; break;
    }
    pitch = THREE.MathUtils.clamp(pitch - L.th, -0.75, 0.8); // neck limits
    yaw = THREE.MathUtils.clamp(yaw, -0.75, 0.75);
    // head wobble spring (slaps, bonks) — remove last frame's offset first
    const hs = this.hs;
    this.head.rotation.y -= hs.yaw; this.head.rotation.z -= hs.roll; this.head.rotation.x -= hs.pitch;
    hs.vy += (-hs.yaw * 160 - hs.vy * 9) * dt; hs.yaw += hs.vy * dt;
    hs.vr += (-hs.roll * 160 - hs.vr * 9) * dt; hs.roll += hs.vr * dt;
    hs.vp += (-hs.pitch * 160 - hs.vp * 9) * dt; hs.pitch += hs.vp * dt;
    // belly jiggle spring
    this.bj.v += (-this.bj.x * 220 - this.bj.v * 5) * dt; this.bj.x += this.bj.v * dt;
    // anger: decays slowly, turns the face red
    this.anger = Math.max(0, this.anger - dt * 2.5);
    const red = THREE.MathUtils.smoothstep(this.anger, 25, 100);
    this.skinMat.emissive.setRGB(red * 0.38, 0, 0.02);
    this.torsoMat.emissive.setRGB(red * 0.25, 0, 0.01);
    this.headMat.emissive.setRGB(red * 0.45, 0, 0.02);
    if (this.anger > 60 && m === 'idle') { browTilt = -0.35; browY = 0.64; }
    for (const hp of this.handprints) { hp.material.opacity = Math.max(0, hp.material.opacity - dt * 0.08); hp.visible = hp.material.opacity > 0.01; }
    this.squint = Math.max(0, this.squint - dt);
    const k = Math.min(1, dt * 6);
    this.head.rotation.y += (yaw - this.head.rotation.y) * k;
    this.head.rotation.x += (pitch - this.head.rotation.x) * k;
    this.head.rotation.z += (roll - this.head.rotation.z) * k;
    this.head.rotation.y += hs.yaw; this.head.rotation.z += hs.roll; this.head.rotation.x += hs.pitch;
    // mouth: drop the jaw / lower lip
    this.H.jaw.position.y += (-mouthOpen * 0.11 - this.H.jaw.position.y) * k;
    this.H.mouth.children[0].scale.y += (0.35 + mouthOpen * 0.5 - this.H.mouth.children[0].scale.y) * k;
    this.brows.forEach((b, i) => {
      const sx = i === 0 ? -1 : 1;
      const a = this.H.browAnchor[i];
      b.position.y += (a.y + (browY - 0.72) * 0.9 - b.position.y) * k;
      b.rotation.z = sx * browTilt * 0.9;
    });
    // eyelids: sleepy-open, blink, squint without glasses
    const blink = (time % 4.2) < 0.12 || this.squint > 0;
    const lidGoal = blink ? 0.55 : this.glassesOn ? -0.5 : -0.05;
    for (const l of this.H.lids) l.rotation.x += (lidGoal - l.rotation.x) * Math.min(1, dt * 25);

    // ---- the fan arm (A-01, A-05): continuous phase, smoothed speed, mood behaviours, safe pose
    const F = this.fanState;
    const fp = this.anim.fanParams();
    const leanW = this.arm.lean;
    let wGoal = fp.w;
    if (fp.w > 0 && this.anger > 60 && this.anim.state === 'Fanning') wGoal = 4 + this.anger / 10;
    const sk = Math.min(1, dt * (fp.w === 0 ? 2.2 : 3)); // shock: decelerate to a stop
    F.w += (wGoal - F.w) * sk;
    if (fp.amp !== null) F.amp += (fp.amp - F.amp) * Math.min(1, dt * 2.5);
    F.phase = (F.phase + F.w * dt) % (Math.PI * 200);
    const mode = this.anim.leftArmMode(leanW);
    const goalPose = LEFT_POSES[mode];
    const pk = Math.min(1, dt * (mode === 'brace' ? 9 : 4)); // get out of the way fast
    for (let i = 0; i < 5; i++) F.pose[i] += (goalPose[i] - F.pose[i]) * pk;
    const swing = -0.2 + Math.sin(F.phase) * F.amp * (this.fanOn ? 1 : 0.3);
    this._applyLeftPose(F.pose, swing);

    // ---- shins: knee follows the hips, ankle stays on the floor
    this.root.updateMatrixWorld(true);
    for (const leg of this.legs) {
      const kn = this.root.localToWorld(_w2.copy(leg.knee));
      const d = _w3.subVectors(kn, leg.ankle);
      const len = d.length();
      leg.shin.position.copy(leg.ankle);
      leg.shin.scale.set(1, len, 1);
      leg.shin.quaternion.setFromUnitVectors(_UP, d.divideScalar(len));
    }
  }
}

/** Blue-sleeved right arm. The other seat is rotated 180° around the board. */
export function createPlayerArm(scene, seat = 1, materials) {
  const skin = materials?.skinMat || new THREE.MeshStandardMaterial({ color: 0xe6b08c, roughness: 0.5, normalMap: skinNormal(false), normalScale: new THREE.Vector2(0.3, 0.3) });
  const sleeve = materials?.sleeveMat || new THREE.MeshStandardMaterial({ map: fabricTexture('#2f6db3', 4), normalMap: weaveNormal(4, [4, 8]), roughness: 0.85 });
  return new HumanArm(scene, {
    kind: 'player',
    skinMat: skin,
    sleeveMat: sleeve,
    sleeveFore: true,
    nailMat: materials?.nailMat || new THREE.MeshStandardMaterial({ color: 0xf6d2c4, roughness: 0.3 }),
    hip: new THREE.Vector3(0, -1.2, 13.6 * seat),
    shoulderOffset: new THREE.Vector3(3.3 * seat, 5.7, 0),
    facing: -seat,
    pole: new THREE.Vector3(seat, -0.9, 0.3 * seat),
    upperLen: 4.3,
    foreLen: 4.0,
    restPinch: new THREE.Vector3(3.8 * seat, 1.2, 6.2 * seat),
    maxPitch: 0.8,
    maxSlide: 4.5,
    risePerSlide: 0.3,
    minElbowY: 0.2,
    applyLean: null,
  });
}

let _hpTex = null;
/** A red cartoon hand print drawn on canvas. */
function handprintTexture() {
  if (_hpTex) return _hpTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = 'rgba(230,30,40,0.85)';
  ctx.beginPath(); ctx.ellipse(64, 84, 28, 30, 0, 0, Math.PI * 2); ctx.fill();
  const fingers = [[30, 46, -0.5, 9, 24], [48, 30, -0.15, 9, 30], [66, 26, 0, 9, 32], [84, 30, 0.15, 8.5, 29], [100, 64, 0.9, 9, 22]];
  for (const [x, y, r, w, h] of fingers) { ctx.save(); ctx.translate(x, y); ctx.rotate(r); ctx.beginPath(); ctx.ellipse(0, 0, w, h, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore(); }
  _hpTex = new THREE.CanvasTexture(c);
  _hpTex.colorSpace = THREE.SRGBColorSpace;
  return _hpTex;
}

/** Cattail-leaf fan (蒲扇): radial veins + woven binding. height=true → grayscale relief */
function fanTexture(height = false) {
  const N = 256;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const ctx = c.getContext('2d');
  ctx.fillStyle = height ? '#808080' : '#d6b468';
  ctx.fillRect(0, 0, N, N);
  for (let i = 0; i < 90; i++) {
    const a = (i / 90) * Math.PI * 2;
    ctx.strokeStyle = height ? (i % 2 ? '#fff' : '#000') : `rgba(${120 + (i % 3) * 20},${90 + (i % 3) * 10},30,0.45)`;
    ctx.lineWidth = height ? 2 : 1.5;
    ctx.beginPath(); ctx.moveTo(N / 2, N * 0.9); ctx.lineTo(N / 2 + Math.cos(a) * N, N * 0.9 + Math.sin(a) * N); ctx.stroke();
  }
  for (let r = 30; r < N; r += 26) { // woven rings
    ctx.strokeStyle = height ? '#000' : 'rgba(110,70,20,0.5)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(N / 2, N * 0.9, r, 0, Math.PI * 2); ctx.stroke();
  }
  if (height) return c;
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
