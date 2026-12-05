// ============================================================
// environment.js — the setting: a Chinese neighbourhood park where
// uncles play xiangqi under the trees. Lights (W8): hemisphere sky light,
// a shadow-casting sun, and warm red lantern point lights.
// The time of day moves from morning to night as the levels rise.
// ============================================================
import * as THREE from 'three';
import { PRESETS, resolvePreset, blendPresets, paintSky } from './lighting.js';
import { woodTexture, woodSet, stoneSet, drawSky, lanternTexture, BOARD_W, BOARD_H, noiseCanvas, normalTexture } from './textures.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const TABLE = { halfX: 7.6, halfZ: 7.0, topY: -0.25, thick: 0.6, floorY: -13.5 };

export class Environment {
  constructor(scene, physics) {
    this.scene = scene;
    this.physics = physics;
    this.lanternLights = [];
    this.swingers = [];
    this.tableGroup = new THREE.Group();
    scene.add(this.tableGroup);

    this._sky();
    this._lights();
    this._ground();
    this._table();
    this._lanterns();
    this._props();
    this.setLighting('menu');
  }

  _sky() {
    this.skyCanvas = document.createElement('canvas');
    this.skyCanvas.width = 512; this.skyCanvas.height = 256;
    this.skyTex = new THREE.CanvasTexture(this.skyCanvas);
    this.skyTex.colorSpace = THREE.SRGBColorSpace;
    this.scene.background = this.skyTex;
    this.scene.fog = new THREE.Fog(0xcfe3ee, 40, 120);
  }

  _lights() {
    this.hemi = new THREE.HemisphereLight(0xdff1ff, 0x6b5a3e, 1.1);
    this.scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight(0xfff1d6, 2.4);
    this.sun.position.set(-14, 30, 12);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -13; sc.right = 13; sc.top = 13; sc.bottom = -13; sc.near = 5; sc.far = 70; // tight: only the table area needs crisp shadows
    // shadow acne fix: tiny depth bias + a normal offset scaled to the 26-unit / 2048 px texel size
    this.sun.shadow.bias = -0.00015;
    this.sun.shadow.normalBias = 0.045;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);

    // BOARD KEY (functional light): neutral, shadowless, only the table is inside its cone.
    // It is independent of the atmosphere, so the pieces read the same at every time of day.
    this.boardKey = new THREE.SpotLight(0xffffff, 0, 0, 0.265, 0.4, 0);
    this.boardKey.position.set(0, 26, 3.2); // tilted towards the player so the cone ends before Uncle's belly
    this.boardKey.target.position.set(0, 0, 0.9);
    this.boardKey.castShadow = false; // a second shadow pass would cost a whole extra scene render
    this.scene.add(this.boardKey, this.boardKey.target);
    this.fill = this.boardKey; // back-compat name
  }

  _ground() {
    const stone = stoneSet();
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(220, 220),
      new THREE.MeshStandardMaterial({ ...stone, roughness: 0.92, metalness: 0, normalScale: new THREE.Vector2(0.8, 0.8) }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = TABLE.floorY;
    ground.receiveShadow = true;
    this.scene.add(ground);
    this.physics.addStatic(new THREE.Box3(
      new THREE.Vector3(-110, TABLE.floorY - 2, -110), new THREE.Vector3(110, TABLE.floorY, 110)), 'floor', 0.3, 0.35);
  }

  /** A Ming-style lacquered hardwood table: rounded top, waisted apron with
   *  a curved 壶门 cut-out, turned legs ending in horse-hoof feet, and stretchers. */
  _table() {
    const g = this.tableGroup;
    const top = woodSet({ base: '#6e3a1c', dark: 'rgba(35,12,4,', seed: 21, rings: 70 }, 1024, null, 2.5);
    const lacquer = new THREE.MeshPhysicalMaterial({ ...top, roughness: 0.42, clearcoat: 0.85, clearcoatRoughness: 0.18, metalness: 0 });
    const legWood = woodSet({ base: '#5a2e16', dark: 'rgba(30,10,4,', seed: 5, vertical: true }, 512, null, 2);
    const legMat = new THREE.MeshPhysicalMaterial({ ...legWood, roughness: 0.45, clearcoat: 0.6, clearcoatRoughness: 0.3 });
    const topMesh = new THREE.Mesh(new RoundedBoxGeometry(TABLE.halfX * 2, TABLE.thick, TABLE.halfZ * 2, 6, 0.18), lacquer);
    topMesh.position.y = TABLE.topY - TABLE.thick / 2;
    topMesh.castShadow = topMesh.receiveShadow = true;
    g.add(topMesh);
    // waist (束腰): a recessed band under the top
    const waist = new THREE.Mesh(new RoundedBoxGeometry(TABLE.halfX * 2 - 0.5, 0.3, TABLE.halfZ * 2 - 0.5, 3, 0.06), legMat);
    waist.position.y = TABLE.topY - TABLE.thick - 0.15;
    g.add(waist);
    // aprons with a curved lower edge
    const apronY = TABLE.topY - TABLE.thick - 0.3;
    const makeApron = (len) => {
      const sh = new THREE.Shape();
      const h = 1.3, half = len / 2;
      sh.moveTo(-half, 0); sh.lineTo(half, 0); sh.lineTo(half, -h);
      sh.lineTo(half - 1.2, -h);
      sh.bezierCurveTo(half - 2.2, -h * 0.35, -half + 2.2, -h * 0.35, -half + 1.2, -h); // 壶门 arch
      sh.lineTo(-half, -h); sh.lineTo(-half, 0);
      return new THREE.ExtrudeGeometry(sh, { depth: 0.22, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 2, curveSegments: 32 });
    };
    for (const sz of [-1, 1]) {
      const a = new THREE.Mesh(makeApron(TABLE.halfX * 2 - 1.6), legMat);
      a.position.set(0, apronY, sz * (TABLE.halfZ - 0.75) - 0.11);
      a.castShadow = true; g.add(a);
    }
    for (const sx of [-1, 1]) {
      const a = new THREE.Mesh(makeApron(TABLE.halfZ * 2 - 1.6), legMat);
      a.rotation.y = Math.PI / 2;
      a.position.set(sx * (TABLE.halfX - 0.75) - 0.11, apronY, 0);
      a.castShadow = true; g.add(a);
    }
    // turned legs with horse-hoof feet (马蹄足)
    const legH = -TABLE.floorY + TABLE.topY - TABLE.thick - 0.3;
    const prof = [[0, 0], [0.62, 0], [0.7, 0.12], [0.55, 0.5], [0.42, 0.9], [0.4, 1.4], [0.44, legH * 0.5], [0.46, legH - 1.8], [0.55, legH - 1.6], [0.55, legH - 1.3], [0.47, legH - 1.2], [0.5, legH], [0, legH]];
    const legGeo = new THREE.LatheGeometry(prof.map(([x, y]) => new THREE.Vector2(x, y)), 40);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const leg = new THREE.Mesh(legGeo, legMat);
      leg.position.set(sx * (TABLE.halfX - 0.9), TABLE.floorY, sz * (TABLE.halfZ - 0.9));
      leg.castShadow = leg.receiveShadow = true;
      g.add(leg);
    }
    // stretchers (枨)
    for (const sz of [-1, 1]) {
      const st = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, TABLE.halfX * 2 - 1.8, 16), legMat);
      st.rotation.z = Math.PI / 2;
      st.position.set(0, TABLE.floorY + 2.2, sz * (TABLE.halfZ - 0.9));
      st.castShadow = true; g.add(st);
    }
    for (const sx of [-1, 1]) {
      const st = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, TABLE.halfZ * 2 - 1.8, 16), legMat);
      st.rotation.x = Math.PI / 2;
      st.position.set(sx * (TABLE.halfX - 0.9), TABLE.floorY + 2.6, 0);
      st.castShadow = true; g.add(st);
    }
    this.physics.addStatic(new THREE.Box3(
      new THREE.Vector3(-TABLE.halfX, TABLE.topY - TABLE.thick, -TABLE.halfZ),
      new THREE.Vector3(TABLE.halfX, TABLE.topY, TABLE.halfZ)), 'table', 0.35, 0.3);

    // carved stone drum stools (石鼓凳)
    const stoneNoise = noiseCanvas(256, { scale: 10, octaves: 4, seed: 44, contrast: 1.1 });
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0xa29d92, roughness: 0.88, normalMap: normalTexture(stoneNoise, 2.5) });
    const sh = -TABLE.floorY - 6.5;
    const drum = [[0, 0], [2.3, 0], [2.5, 0.3], [2.6, 0.6], [2.4, 0.8], [2.9, sh * 0.3], [3.05, sh * 0.5], [2.9, sh * 0.7], [2.4, sh - 0.8], [2.6, sh - 0.6], [2.5, sh - 0.3], [2.3, sh], [0, sh]];
    const drumGeo = new THREE.LatheGeometry(drum.map(([x, y]) => new THREE.Vector2(x, y)), 64);
    const studMat = new THREE.MeshStandardMaterial({ color: 0x8c877c, roughness: 0.7 });
    for (const z of [-11.5, 13]) {
      const stool = new THREE.Mesh(drumGeo, stoneMat);
      stool.position.set(0, TABLE.floorY, z);
      stool.castShadow = stool.receiveShadow = true;
      this.scene.add(stool);
      const studs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.12, 10, 8), studMat, 56); // drum studs (鼓钉)
      let n = 0;
      for (const y of [0.9, sh - 0.95]) for (let i = 0; i < 28; i++) {
        const a = (i / 28) * Math.PI * 2;
        studs.setMatrixAt(n++, new THREE.Matrix4().makeTranslation(Math.cos(a) * 2.45, TABLE.floorY + y, z + Math.sin(a) * 2.45));
      }
      this.scene.add(studs);
    }
  }

  _lanterns() {
    const tex = lanternTexture();
    const lanternMat = new THREE.MeshStandardMaterial({ map: tex, emissive: 0xff2a10, emissiveMap: tex, emissiveIntensity: 0.6, roughness: 0.6 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xd4a537, metalness: 0.7, roughness: 0.35 });
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x4a2a18, roughness: 0.8 });
    const tasselMat = new THREE.MeshStandardMaterial({ color: 0xe8b23a, roughness: 0.8 });
    const positions = [[-15, -9], [15, -9], [-15, 11], [15, 11]];
    positions.forEach(([x, z], i) => {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.3, 26, 8), poleMat);
      pole.position.set(x, TABLE.floorY + 13, z);
      pole.castShadow = false;
      this.scene.add(pole);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(Math.abs(x) * 0.35, 0.25, 0.25), poleMat);
      arm.position.set(x - Math.sign(x) * Math.abs(x) * 0.175, TABLE.floorY + 25.5, z);
      this.scene.add(arm);
      const hang = new THREE.Group();
      hang.position.set(x - Math.sign(x) * Math.abs(x) * 0.33, TABLE.floorY + 25.4, z);
      const string = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 3, 4), poleMat);
      string.position.y = -1.5;
      const body = new THREE.Mesh(new THREE.SphereGeometry(1.4, 48, 32), lanternMat);
      body.scale.set(1, 0.85, 1);
      body.position.y = -4.1;
      const capT = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.75, 0.3, 32), goldMat);
      capT.position.y = -2.9;
      const capB = capT.clone(); capB.position.y = -5.3;
      const tassel = new THREE.Mesh(new THREE.ConeGeometry(0.3, 1.6, 8), tasselMat);
      tassel.position.y = -6.2; tassel.rotation.x = Math.PI;
      hang.add(string, body, capT, capB, tassel);
      const light = new THREE.PointLight(0xffa565, 0, 40, 1.6); // warm amber light (the silk is red, the flame is not)
      light.position.y = -4.1;
      hang.add(light);
      this.scene.add(hang);
      this.lanternLights.push({ light, mat: lanternMat });
      this.swingers.push({ obj: hang, phase: i * 1.7, amp: 0.06, lantern: true });
    });
    this.lanternMat = lanternMat;
  }

  _props() {
    // a bird cage hanging from a branch: classic park-uncle accessory
    const cage = new THREE.Group();
    const wire = new THREE.MeshStandardMaterial({ color: 0x8a6a3a, roughness: 0.6, metalness: 0.2 });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 0.2, 20), wire);
    cage.add(base);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.6, 4), wire);
      bar.position.set(Math.cos(a) * 1.25, 1.3, Math.sin(a) * 1.25);
      cage.add(bar);
    }
    for (let i = 0; i < 7; i++) { // domed top made of bent bamboo ribs
      const rib = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.03, 6, 32, Math.PI), wire);
      rib.rotation.y = (i / 7) * Math.PI;
      rib.position.y = 2.6;
      cage.add(rib);
    }
    const hook = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.04, 8, 24), wire);
    hook.position.y = 4.05; cage.add(hook);
    const bird = new THREE.Mesh(new THREE.SphereGeometry(0.4, 12, 8), new THREE.MeshStandardMaterial({ color: 0xf2d43a, roughness: 0.5 }));
    bird.position.y = 1.0; bird.scale.set(1, 0.9, 1.3); cage.add(bird);
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.3, 6), new THREE.MeshStandardMaterial({ color: 0xff8a00 }));
    beak.rotation.x = Math.PI / 2; beak.position.set(0, 1.1, 0.55); cage.add(beak);
    cage.position.set(13, 4, -16);
    this.scene.add(cage);
    this.bird = bird;
    this.swingers.push({ obj: cage, phase: 0.3, amp: 0.05 });
  }

  /** Switch lighting to a level preset (1..5) or 'menu'. dur > 0 blends smoothly (no seam, R-01). */
  setLighting(key, dur = 0) {
    const to = resolvePreset(PRESETS[key] || PRESETS.menu);
    this.presetKey = key;
    if (dur > 0 && this.cur) { this.blend = { from: this.cur, to, t: 0, dur }; return; }
    this.blend = null;
    this._apply(to);
  }

  /** back-compat: t 0..1 → nearest level preset */
  setTimeOfDay(t) { this.setLighting(t <= 0 ? 'menu' : Math.min(5, 1 + Math.round(t * 4))); }

  _apply(P) {
    this.cur = P;
    this.tod = P.night; // read by post-processing (bloom) and props
    this.exposure = P.exposure;
    this.scene.environmentIntensity = P.ibl; // image-based light follows the time of day (night is no longer lit like day)
    paintSky(this.skyCanvas, P);
    this.skyTex.needsUpdate = true;
    this.scene.fog.color.copy(P.fog[0]);
    this.scene.fog.near = P.fog[1]; this.scene.fog.far = P.fog[2];
    this.sun.color.copy(P.sun.color);
    this.sun.intensity = P.sun.intensity;
    const e = P.sun.elev, az = P.sun.azim, R = 34;
    this.sun.position.set(Math.sin(az) * Math.cos(e) * R, Math.sin(e) * R + 3, Math.cos(az) * Math.cos(e) * R * 0.6 + 6);
    this.hemi.color.copy(P.hemi.sky);
    this.hemi.groundColor.copy(P.hemi.ground);
    this.hemi.intensity = P.hemi.intensity;
    this.boardKey.color.copy(P.board.color);
    this.boardKey.intensity = P.board.intensity;
    this.boardKey.visible = P.board.intensity > 0.02;
    for (const l of this.lanternLights) {
      l.base = P.lantern * 40;
      l.light.visible = P.lantern > 0.05; // lights cost per pixel: only on when they matter
      l.light.intensity = l.base;
      l.mat.emissiveIntensity = 0.35 + P.lantern * 1.4;
    }
  }

  update(dt, time) {
    if (this.blend) { // smooth level-to-level lighting change; sky repainted at most ~15× per second
      const B = this.blend;
      B.t += dt;
      const k = Math.min(1, B.t / B.dur);
      if (k >= 1 || (this._skyT = (this._skyT || 0) + dt) > 0.066) {
        this._skyT = 0;
        this._apply(blendPresets(B.from, B.to, k * k * (3 - 2 * k)));
      }
      if (k >= 1) this.blend = null;
    }
    for (const s of this.swingers) {
      s.obj.rotation.z = Math.sin(time * (s.lantern ? 1.3 : 0.6) + s.phase) * s.amp;
      if (s.lantern) s.obj.rotation.x = Math.cos(time * 1.1 + s.phase) * s.amp * 0.6;
    }
    if (this.bird) this.bird.position.y = 1.0 + Math.abs(Math.sin(time * 6)) * 0.12;
    // lantern flicker
    for (const l of this.lanternLights) l.light.intensity = l.base * (0.94 + Math.random() * 0.08);
  }
}

export { BOARD_W, BOARD_H };
