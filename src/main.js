// ============================================================
// main.js — bootstrap (W7): renderer, scene, perspective camera,
// animation loop with a clamped delta, and window-resize handling.
// ============================================================
import './style.css';
import * as THREE from 'three';
import { Tweens } from './systems/tween.js';
import { Physics } from './systems/physics.js';
import { AudioSys } from './systems/audio.js';
import { CameraRig } from './systems/cameraRig.js';
import { Environment } from './world/environment.js';
import { Board } from './world/board.js';
import { PieceSet } from './world/pieces.js';
import { Uncle, createPlayerArm } from './world/character.js';
import { Hud } from './ui/hud.js';
import { applyIcons } from './ui/icons.js';
import { FX } from './systems/fx.js';
import { Pigeon, Bystander } from './world/props.js';
import { RubberChicken } from './world/toys.js';
import { worldToCell, PIECE_HH } from './world/board.js';
import { Game } from './game.js';
import { PostFX } from './systems/post.js';
import { Flora } from './world/flora.js';

const app = document.getElementById('app');
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(1);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false; // Phase 7: shadows are re-rendered at 30 Hz (see tick), not every frame
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 400);

const tweens = new Tweens();
const physics = new Physics();
const audio = new AudioSys();
applyIcons(document); // SVG line icons instead of emoji (U-05)
const hud = new Hud();
const rig = new CameraRig(camera, renderer.domElement, tweens);
const env = new Environment(scene, physics);
const flora = new Flora(scene, physics);
const post = new PostFX(renderer, scene, camera);
const board = new Board(scene, physics);
const pieces = new PieceSet(scene);
let modelsReady = false; // the loading screen stays until the GLB models of the pieces are in
pieces.load().then(() => { modelsReady = true; }, (e) => { console.error(e); document.getElementById('loading').textContent = game.t('loadFailed'); });
const uncle = new Uncle(scene);
const playerArm = createPlayerArm(scene);
const blackPlayerArm = createPlayerArm(scene, -1, playerArm.o);
blackPlayerArm.group.visible = false;
const fx = new FX(scene, camera);
const pigeon = new Pigeon(scene);
const li = new Bystander(scene);
const chicken = new RubberChicken(scene);

const game = new Game({ scene, camera, renderer, rig, tweens, physics, audio, hud, env, board, pieces, uncle, playerArm, blackPlayerArm, fx, pigeon, li, chicken, post });

// Performance: tiny parts (finger joints, nails, teeth, buttons, studs…) don't need to cast shadows —
// each caster is one more draw call in the shadow pass, and their shadows are invisible anyway.
{
  const sphere = new THREE.Sphere();
  const s = new THREE.Vector3();
  scene.updateMatrixWorld(true);
  scene.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || !o.castShadow || !o.geometry) return;
    if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
    sphere.copy(o.geometry.boundingSphere);
    o.getWorldScale(s);
    if (sphere.radius * Math.max(s.x, s.y, s.z) < 0.32 && o.userData.kind !== 'piece') o.castShadow = false;
  });
}
game.post = post;
// Development-only hooks (dropped from the production build: import.meta.env.DEV is false there):
//   window.__game for console testing, and ?debugLevel=N to open any level WITHOUT
//   touching the saved unlock progress (used for the Phase 4 lighting comparison shots).
if (import.meta.env.DEV) {
  window.__game = game;
  const dl = Number(new URLSearchParams(location.search).get('debugLevel'));
  if (dl >= 1 && dl <= 5) setTimeout(() => game.newGame(dl), 300);
}
window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyG') { // graphics toggle goes through Settings so it is saved and the settings screen stays in sync
    game.settings.set('quality', post.quality === 'high' ? 'fast' : 'high');
    hud.toast(post.quality === 'high' ? game.t('set.qHigh') : game.t('set.qFast'), '', true);
  }
});

/** Height the pigeon stands at: on top of a piece if it is on one. */
function cellHeight(p) {
  const c = worldToCell(p);
  return c && game.b[c.y][c.x] ? PIECE_HH * 2 : 0;
}

function onResize() {
  const w = window.innerWidth, h = window.innerHeight;
  camera.aspect = w / h;
  // keep the whole board WIDTH in view on narrow / portrait screens: hold the horizontal
  // field of view of a 4:3 window and derive the vertical one from it (capped at 100°)
  const REF = 4 / 3, hTan = Math.tan(THREE.MathUtils.degToRad(50) / 2) * REF;
  camera.fov = camera.aspect < REF ? Math.min(100, THREE.MathUtils.radToDeg(2 * Math.atan(hTan / camera.aspect))) : 50;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(post.scale);
  renderer.setSize(w, h);
  post.setSize(w, h);
}
window.addEventListener('resize', onResize);
onResize();

const fpsEl = document.createElement('div');
fpsEl.id = 'fps';
document.body.appendChild(fpsEl);
const clock = new THREE.Clock();
let cpuMs = 0, frameN = 0;
let elapsed = 0;
const bubblePos = new THREE.Vector3();
const BUBBLE_UP = new THREE.Vector3(0, 2.3, 0), LI_UP = new THREE.Vector3(0, 2.2, 0); // no per-frame allocation
const _orbitAxis = new THREE.Vector3(0, 1, 0), _orbitOff = new THREE.Vector3();
let shadowFrame = 0;
const screen = { x: 0, y: 0 };
let first = true;

function tick() {
  const rawDt = clock.getDelta();
  const realDt = Math.min(rawDt, 1 / 20); // clamp for animation/physics stability only
  post.adapt(rawDt * 1000, performance.now(), () => onResize());
  const tickStart = performance.now();
  const paused = game.state === 'paused';
  game.tickReal(rawDt); // match clocks use REAL time, never the clamped/slowed animation time (B-09)
  const dt = realDt * game.timeScale * (game.animSpeed || 1); // slow-motion + the animation-speed setting
  if (!paused) {
    elapsed += dt;
    tweens.update(dt);
    physics.step(dt);
    game.update(dt, elapsed);
    game.hand.update(dt, elapsed);
    pieces.update(dt, elapsed);
    if (game.lanSide) blackPlayerArm.update(dt, elapsed);
    else uncle.update(dt, elapsed);
    playerArm.update(dt, elapsed);
    env.update(dt, elapsed);
    flora.update(dt, elapsed);
    board.update(dt, elapsed);
    fx.update(dt, elapsed);
    li.update(dt, elapsed);
    chicken.update(dt);
    pigeon.update(dt, elapsed, game.state === 'playing' && !game.lanSide, cellHeight);
  }
  if (game.state === 'menu') { // slow attract-mode orbit behind the title screen
    const off = _orbitOff.copy(camera.position).sub(rig.controls.target).applyAxisAngle(_orbitAxis, dt * 0.08);
    camera.position.copy(rig.controls.target).add(off);
  }
  rig.update(realDt);

  // speech bubble follows Uncle Wang's head
  uncle.headWorld(bubblePos).add(BUBBLE_UP).project(camera);
  screen.x = (bubblePos.x * 0.5 + 0.5) * window.innerWidth;
  screen.y = (-bubblePos.y * 0.5 + 0.5) * window.innerHeight;
  hud.updateBubble(paused ? 0 : realDt, bubblePos.z < 1 ? screen : null);
  li.headWorld(bubblePos).add(LI_UP).project(camera);
  hud.updateLiBubble(paused ? 0 : realDt, bubblePos.z < 1 ? { x: (bubblePos.x * 0.5 + 0.5) * window.innerWidth, y: (-bubblePos.y * 0.5 + 0.5) * window.innerHeight } : null);

  post.setNight(env.tod || 0);
  renderer.toneMappingExposure = env.exposure || 1; // per-level exposure (Phase 4)
  // shadows at 30 Hz: every other frame (and every frame while things fly during a table flip)
  if ((shadowFrame++ & 1) === 0 || game.flipped) renderer.shadowMap.needsUpdate = true;
  post.render();
  cpuMs += (performance.now() - tickStart - cpuMs) * 0.05;
  if ((frameN++ & 15) === 0) fpsEl.textContent = `${Math.round(1000 / post.frameMs)} FPS · ${Math.round(post.scale * 100)}% · ${cpuMs.toFixed(1)}ms`;
  if (first && modelsReady) { first = false; document.getElementById('loading').classList.add('done'); }
}
renderer.setAnimationLoop(tick);
