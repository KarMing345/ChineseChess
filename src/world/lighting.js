// ============================================================
// lighting.js — per-level lighting presets (Phase 4, R-01 / R-02).
// Every level has its OWN complete preset instead of sliding one warm
// gradient from morning to night. Two separate layers:
//   • ATMOSPHERE: sky, fog, sun / moon, hemisphere, lanterns, exposure, bloom
//     — sets the time of day and the mood;
//   • BOARD KEY: a neutral, shadowless overhead spot that only covers the
//     table, so the pieces read the same at dawn, dusk and night.
// Switching level blends from the current preset to the next one; every
// value is interpolated with the same weight, so there is no seam (R-01).
// ============================================================
import * as THREE from 'three';

export const PRESETS = {
  menu: {
    name: '菜单 Menu',
    sky: ['#86b9e0', '#cfe3ef', '#f2ede0'], clouds: 0.55, cloudTint: '#ffffff', stars: 0, glow: 0.15,
    fog: ['#dfe9ec', 45, 125],
    sun: { color: '#fff3e2', intensity: 2.3, elev: 0.85, azim: -0.55 },
    hemi: { sky: '#dbeaf6', ground: '#6e5f48', intensity: 1.0 },
    board: { color: '#fffaf2', intensity: 0.25 },
    lantern: 0, exposure: 1.0, night: 0, ibl: 0.35,
  },
  1: { // 清晨 early morning: low, soft, cool-to-peach, light mist
    name: '清晨 Early morning',
    sky: ['#9fc3e2', '#dbe6ee', '#f6e2cf'], clouds: 0.5, cloudTint: '#fff2e6', stars: 0, glow: 0.35,
    fog: ['#e6e3df', 28, 105],
    sun: { color: '#ffe6cc', intensity: 1.9, elev: 0.38, azim: -0.95 },
    hemi: { sky: '#cfe0ef', ground: '#6a5d4a', intensity: 0.95 },
    board: { color: '#fffaf3', intensity: 0.4 },
    lantern: 0, exposure: 1.02, night: 0, ibl: 0.33,
  },
  2: { // 上午 late morning: clear and bright, neutral white sun
    name: '上午 Morning',
    sky: ['#6fa9dc', '#b9d7ec', '#eaf2f4'], clouds: 0.6, cloudTint: '#ffffff', stars: 0, glow: 0.1,
    fog: ['#dceaf0', 50, 135],
    sun: { color: '#fff7ec', intensity: 2.25, elev: 0.95, azim: -0.45 },
    hemi: { sky: '#d9eaf7', ground: '#706048', intensity: 0.9 },
    board: { color: '#ffffff', intensity: 0.1 },
    lantern: 0, exposure: 0.96, night: 0, ibl: 0.3,
  },
  3: { // 下午 afternoon: warm but NOT yellow — the warmth is in the sky and sun angle
    name: '下午 Afternoon',
    sky: ['#6c9ecf', '#c3d4e0', '#f1e2cf'], clouds: 0.45, cloudTint: '#fff4e8', stars: 0, glow: 0.25,
    fog: ['#e4e1da', 45, 125],
    sun: { color: '#ffeedd', intensity: 2.3, elev: 0.72, azim: 0.6 },
    hemi: { sky: '#d4e2ee', ground: '#6c5a44', intensity: 0.92 },
    board: { color: '#fffaf4', intensity: 0.3 },
    lantern: 0, exposure: 0.98, night: 0.05, ibl: 0.32,
  },
  4: { // 黄昏 dusk: orange/violet sky allowed, the board itself stays natural
    name: '黄昏 Dusk',
    sky: ['#3f4f86', '#c97a6a', '#f5a764'], clouds: 0.38, cloudTint: '#ffb48a', stars: 0.15, glow: 0.7,
    fog: ['#b98e86', 38, 115],
    sun: { color: '#ffa86e', intensity: 1.35, elev: 0.16, azim: 1.0 },
    hemi: { sky: '#8c88b8', ground: '#4c3c2e', intensity: 0.6 },
    board: { color: '#fff4ea', intensity: 0.85 },
    lantern: 0.45, exposure: 1.0, night: 0.45, ibl: 0.18,
  },
  5: { // 夜晚 night: cool blue moonlight, warm lanterns, neutral board fill
    name: '夜晚 Night',
    sky: ['#070d22', '#16224a', '#2b3660'], clouds: 0.1, cloudTint: '#8f9cc8', stars: 1, glow: 0,
    fog: ['#1a2340', 30, 100],
    sun: { color: '#a9bcff', intensity: 0.55, elev: 0.95, azim: 0.35 }, // the moon
    hemi: { sky: '#2c3a72', ground: '#16140f', intensity: 0.32 },
    board: { color: '#fff3e6', intensity: 0.95 },
    lantern: 1, exposure: 0.92, night: 1, ibl: 0.06,
  },
};

const C = (h) => new THREE.Color(h);

/** Resolve a preset into concrete THREE values (so blending is uniform). */
export function resolvePreset(p) {
  return {
    sky: p.sky.map(C), clouds: p.clouds, cloudTint: C(p.cloudTint), stars: p.stars, glow: p.glow,
    fog: [C(p.fog[0]), p.fog[1], p.fog[2]],
    sun: { color: C(p.sun.color), intensity: p.sun.intensity, elev: p.sun.elev, azim: p.sun.azim },
    hemi: { sky: C(p.hemi.sky), ground: C(p.hemi.ground), intensity: p.hemi.intensity },
    board: { color: C(p.board.color), intensity: p.board.intensity },
    lantern: p.lantern, exposure: p.exposure, night: p.night, ibl: p.ibl ?? 0.35,
  };
}

/** Blend two resolved presets with ONE weight k (continuous by construction, R-01). */
export function blendPresets(a, b, k) {
  const n = (x, y) => x + (y - x) * k;
  const c = (x, y) => x.clone().lerp(y, k);
  return {
    sky: a.sky.map((col, i) => c(col, b.sky[i])), clouds: n(a.clouds, b.clouds), cloudTint: c(a.cloudTint, b.cloudTint),
    stars: n(a.stars, b.stars), glow: n(a.glow, b.glow),
    fog: [c(a.fog[0], b.fog[0]), n(a.fog[1], b.fog[1]), n(a.fog[2], b.fog[2])],
    sun: { color: c(a.sun.color, b.sun.color), intensity: n(a.sun.intensity, b.sun.intensity), elev: n(a.sun.elev, b.sun.elev), azim: n(a.sun.azim, b.sun.azim) },
    hemi: { sky: c(a.hemi.sky, b.hemi.sky), ground: c(a.hemi.ground, b.hemi.ground), intensity: n(a.hemi.intensity, b.hemi.intensity) },
    board: { color: c(a.board.color, b.board.color), intensity: n(a.board.intensity, b.board.intensity) },
    lantern: n(a.lantern, b.lantern), exposure: n(a.exposure, b.exposure), night: n(a.night, b.night), ibl: n(a.ibl, b.ibl),
  };
}

let _seed = 1;
const rnd = () => { _seed = (_seed * 16807) % 2147483647; return _seed / 2147483647; };

/** Paint the sky: three colour stops, sun/moon glow, soft clouds, stars. */
export function paintSky(canvas, P) {
  const ctx = canvas.getContext('2d');
  const { width: w, height: h } = canvas;
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#' + P.sky[0].getHexString());
  g.addColorStop(0.55, '#' + P.sky[1].getHexString());
  g.addColorStop(1, '#' + P.sky[2].getHexString());
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  // horizon glow on the sun's side
  if (P.glow > 0.01) {
    const gx = w * (0.5 + P.sun.azim * 0.25), gy = h * 0.95;
    const rg = ctx.createRadialGradient(gx, gy, 4, gx, gy, w * 0.45);
    const sc = P.sun.color;
    rg.addColorStop(0, `rgba(${(sc.r * 255) | 0},${(sc.g * 230) | 0},${(sc.b * 200) | 0},${0.55 * P.glow})`);
    rg.addColorStop(1, 'rgba(255,200,150,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, w, h);
  }
  _seed = 3;
  if (P.stars > 0.01) {
    for (let i = 0; i < 260; i++) {
      const x = rnd() * w, y = rnd() * h * 0.7, s = rnd();
      ctx.fillStyle = `rgba(255,255,255,${(0.25 + s * 0.75) * P.stars * (1 - y / (h * 0.8))})`;
      ctx.fillRect(x, y, s > 0.92 ? 2 : 1, s > 0.92 ? 2 : 1);
    }
    if (P.stars > 0.6) { // the moon
      const mx = w * 0.72, my = h * 0.2;
      const mg = ctx.createRadialGradient(mx, my, 2, mx, my, 40);
      mg.addColorStop(0, 'rgba(235,240,255,0.95)'); mg.addColorStop(0.25, 'rgba(220,228,255,0.85)'); mg.addColorStop(0.3, 'rgba(180,195,255,0.25)'); mg.addColorStop(1, 'rgba(150,170,255,0)');
      ctx.fillStyle = mg; ctx.beginPath(); ctx.arc(mx, my, 40, 0, Math.PI * 2); ctx.fill();
    }
  }
  _seed = 9;
  const t = P.cloudTint;
  for (let i = 0; i < 16; i++) {
    const x = rnd() * w, y = h * (0.12 + rnd() * 0.45), rr = 26 + rnd() * 70;
    const cg = ctx.createRadialGradient(x, y, 2, x, y, rr);
    cg.addColorStop(0, `rgba(${(t.r * 255) | 0},${(t.g * 255) | 0},${(t.b * 255) | 0},${P.clouds})`);
    cg.addColorStop(1, `rgba(${(t.r * 255) | 0},${(t.g * 255) | 0},${(t.b * 255) | 0},0)`);
    ctx.fillStyle = cg;
    ctx.beginPath(); ctx.ellipse(x, y, rr * 2.3, rr * 0.9, 0, 0, Math.PI * 2); ctx.fill();
  }
}
