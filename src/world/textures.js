// ============================================================
// textures.js — every texture in the game is drawn procedurally with
// the Canvas 2D API (W13), so no external image assets are needed.
// ============================================================
import * as THREE from 'three';

export const CJK_FONT = '"KaiTi","STKaiti","Kaiti SC","楷体","BiauKai","Noto Serif SC","Noto Serif CJK SC","Songti SC","SimSun",serif';

function rng(seed) { // mulberry32 — deterministic textures
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function toTexture(canvas, { repeat = null, srgb = true } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  if (repeat) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat[0], repeat[1]);
  }
  return tex;
}

/** Wood grain: base colour + wavy dark rings + fine noise. */
export function drawWood(ctx, w, h, { base = '#c8924f', dark = 'rgba(90,45,15,', seed = 1, rings = 38, vertical = false } = {}) {
  const r = rng(seed);
  ctx.save();
  if (vertical) { ctx.translate(w, 0); ctx.rotate(Math.PI / 2); [w, h] = [h, w]; }
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < rings; i++) {
    const y0 = r() * h;
    const amp = 4 + r() * 14;
    const freq = 0.004 + r() * 0.01;
    const ph = r() * 10;
    ctx.strokeStyle = dark + (0.06 + r() * 0.16).toFixed(3) + ')';
    ctx.lineWidth = 1 + r() * 3.5;
    ctx.beginPath();
    for (let x = 0; x <= w; x += 6) {
      const y = y0 + Math.sin(x * freq + ph) * amp + Math.sin(x * freq * 3.1 + ph * 2) * amp * 0.25;
      x === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  // knots
  for (let i = 0; i < 3; i++) {
    const kx = r() * w, ky = r() * h, kr = 6 + r() * 12;
    const g = ctx.createRadialGradient(kx, ky, 1, kx, ky, kr);
    g.addColorStop(0, dark + '0.45)');
    g.addColorStop(1, dark + '0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(kx, ky, kr * 2, kr, 0, 0, Math.PI * 2); ctx.fill();
  }
  const img = ctx.getImageData(0, 0, w, h);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (r() - 0.5) * 14;
    img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n;
  }
  ctx.putImageData(img, 0, 0);
  ctx.restore();
}

export function woodTexture(opts = {}, size = 512, repeat = null) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  drawWood(c.getContext('2d'), size, size, opts);
  return toTexture(c, { repeat });
}

// Board geometry constants shared with board.js
export const BOARD_MARGIN = 0.75;
export const BOARD_W = 8 + BOARD_MARGIN * 2; // 9.5
export const BOARD_H = 9 + BOARD_MARGIN * 2; // 10.5

/** The playing surface: 9×10 intersections, palaces, river 楚河 汉界, position marks. */
export function boardTexture() {
  const S = 128; // pixels per board unit
  const c = document.createElement('canvas');
  c.width = Math.round(BOARD_W * S);
  c.height = Math.round(BOARD_H * S);
  const ctx = c.getContext('2d');
  drawWood(ctx, c.width, c.height, { base: '#e2b779', dark: 'rgba(120,70,25,', seed: 7, rings: 60 });
  // canvas px for a grid point (col 0..8, row 0..9; row 0 = red side at the bottom)
  const px = (col) => (BOARD_MARGIN + col) * S;
  const py = (row) => (BOARD_MARGIN + (9 - row)) * S;
  const ink = '#3b1d0e';
  ctx.strokeStyle = ink;
  ctx.lineCap = 'round';

  // double outer frame
  ctx.lineWidth = 7;
  ctx.strokeRect(px(0) - 14, py(9) - 14, 8 * S + 28, 9 * S + 28);
  ctx.lineWidth = 3;
  // horizontal lines
  for (let r = 0; r < 10; r++) { ctx.beginPath(); ctx.moveTo(px(0), py(r)); ctx.lineTo(px(8), py(r)); ctx.stroke(); }
  // vertical lines — the inner seven are broken by the river
  for (let f = 0; f < 9; f++) {
    ctx.beginPath();
    if (f === 0 || f === 8) { ctx.moveTo(px(f), py(0)); ctx.lineTo(px(f), py(9)); }
    else { ctx.moveTo(px(f), py(0)); ctx.lineTo(px(f), py(4)); ctx.moveTo(px(f), py(5)); ctx.lineTo(px(f), py(9)); }
    ctx.stroke();
  }
  // palaces (九宫)
  for (const [r0, r1] of [[0, 2], [7, 9]]) {
    ctx.beginPath();
    ctx.moveTo(px(3), py(r0)); ctx.lineTo(px(5), py(r1));
    ctx.moveTo(px(5), py(r0)); ctx.lineTo(px(3), py(r1));
    ctx.stroke();
  }
  // position marks for cannons and soldiers (炮位、兵位)
  const mark = (f, r) => {
    const g = 10, l = 22;
    for (const sx of [-1, 1]) {
      if ((f === 0 && sx < 0) || (f === 8 && sx > 0)) continue;
      for (const sy of [-1, 1]) {
        const x = px(f) + sx * g, y = py(r) + sy * g;
        ctx.beginPath();
        ctx.moveTo(x + sx * l, y); ctx.lineTo(x, y); ctx.lineTo(x, y + sy * l);
        ctx.stroke();
      }
    }
  };
  ctx.lineWidth = 2.5;
  for (const [f, r] of [[1, 2], [7, 2], [1, 7], [7, 7]]) mark(f, r);
  for (const f of [0, 2, 4, 6, 8]) { mark(f, 3); mark(f, 6); }

  // river: soft blue wash + calligraphy
  const ry = py(5), rh = S;
  const grad = ctx.createLinearGradient(0, ry, 0, ry + rh);
  grad.addColorStop(0, 'rgba(70,120,140,0.0)');
  grad.addColorStop(0.5, 'rgba(70,120,140,0.16)');
  grad.addColorStop(1, 'rgba(70,120,140,0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(px(0) + 2, ry + 2, 8 * S - 4, rh - 4);
  ctx.fillStyle = ink;
  ctx.font = `bold ${S * 0.62}px ${CJK_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const cy = ry + rh / 2;
  // 楚河 faces the player, 汉界 is rotated to face Uncle Wang — as on a real board
  ctx.fillText('楚', px(1.5), cy); ctx.fillText('河', px(2.6), cy);
  ctx.save(); ctx.translate(px(6), cy); ctx.rotate(Math.PI);
  ctx.fillText('界', -S * 0.55, 0); ctx.fillText('汉', S * 0.55, 0);
  ctx.restore();
  ctx.font = `${S * 0.16}px ${CJK_FONT}`;
  ctx.globalAlpha = 0.55;
  ctx.fillText('观棋不语真君子 · 落子无悔大丈夫', px(4), py(0) + S * 0.52);
  ctx.globalAlpha = 1;
  return toTexture(c);
}

const faceCache = new Map();
/** Engraved character face for a piece (red or black ink on boxwood). */
export function pieceFaceTexture(char, side) {
  const key = char + side;
  if (faceCache.has(key)) return faceCache.get(key);
  const N = 256;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(N * 0.4, N * 0.38, 10, N / 2, N / 2, N * 0.55);
  g.addColorStop(0, '#f6dfb4');
  g.addColorStop(0.7, '#e7c48c');
  g.addColorStop(1, '#c99a5c');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, N, N);
  // faint grain
  const r = rng(char.charCodeAt(0));
  ctx.strokeStyle = 'rgba(140,90,40,0.10)';
  for (let i = 0; i < 18; i++) {
    ctx.lineWidth = 1 + r() * 2;
    ctx.beginPath();
    const y0 = r() * N;
    for (let x = 0; x <= N; x += 8) ctx.lineTo(x, y0 + Math.sin(x * 0.03 + i) * 6);
    ctx.stroke();
  }
  const color = side === 'r' ? '#b5121b' : '#161616';
  ctx.strokeStyle = color;
  ctx.lineWidth = 7;
  ctx.beginPath(); ctx.arc(N / 2, N / 2, N * 0.40, 0, Math.PI * 2); ctx.stroke();
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(N / 2, N / 2, N * 0.355, 0, Math.PI * 2); ctx.stroke();
  ctx.font = `bold ${N * 0.46}px ${CJK_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // engraved look: light lower-right edge, dark upper-left, then ink
  ctx.fillStyle = 'rgba(255,245,220,0.8)';
  ctx.fillText(char, N / 2 + 2, N / 2 + 6);
  ctx.fillStyle = 'rgba(60,30,10,0.6)';
  ctx.fillText(char, N / 2 - 2, N / 2 + 2);
  ctx.fillStyle = color;
  ctx.fillText(char, N / 2, N / 2 + 4);
  const t = toTexture(c);
  faceCache.set(key, t);
  return t;
}

/** Weathered granite paving for the park floor. */
export function stoneTileTexture() {
  const N = 512;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const ctx = c.getContext('2d');
  const r = rng(42);
  const n = 4, s = N / n;
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      const v = 150 + r() * 35;
      ctx.fillStyle = `rgb(${v},${v - 4},${v - 10})`;
      ctx.fillRect(i * s, j * s, s, s);
      for (let k = 0; k < 220; k++) {
        const d = (r() - 0.5) * 50;
        ctx.fillStyle = `rgba(${v + d},${v + d},${v + d - 6},0.5)`;
        ctx.fillRect(i * s + r() * s, j * s + r() * s, 2 + r() * 3, 2 + r() * 3);
      }
    }
  ctx.strokeStyle = 'rgba(60,55,50,0.8)';
  ctx.lineWidth = 4;
  for (let i = 0; i <= n; i++) {
    ctx.beginPath(); ctx.moveTo(i * s, 0); ctx.lineTo(i * s, N); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i * s); ctx.lineTo(N, i * s); ctx.stroke();
  }
  return toTexture(c, { repeat: [14, 14] });
}

/** Sky gradient + soft clouds; redrawn when the time of day changes. */
export function drawSky(canvas, top, bottom, cloudAlpha) {
  const ctx = canvas.getContext('2d');
  const { width: w, height: h } = canvas;
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, top);
  g.addColorStop(1, bottom);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  const r = rng(9);
  for (let i = 0; i < 14; i++) {
    const x = r() * w, y = h * (0.1 + r() * 0.45), rr = 30 + r() * 70;
    const cg = ctx.createRadialGradient(x, y, 2, x, y, rr);
    cg.addColorStop(0, `rgba(255,255,255,${cloudAlpha})`);
    cg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = cg;
    ctx.beginPath(); ctx.ellipse(x, y, rr * 2.2, rr, 0, 0, Math.PI * 2); ctx.fill();
  }
}

/** Red silk lantern with gold bands and the character 福. */
export function lanternTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#d0141e';
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = 'rgba(120,0,0,0.5)';
  ctx.lineWidth = 3;
  for (let x = 0; x < 256; x += 21) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 128); ctx.stroke(); }
  ctx.fillStyle = '#f2c14e';
  ctx.fillRect(0, 0, 256, 12); ctx.fillRect(0, 116, 256, 12);
  ctx.font = `bold 56px ${CJK_FONT}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('福', 64, 66); ctx.fillText('福', 192, 66);
  return toTexture(c);
}

/** Fabric texture for the uncle's singlet / the player's sleeve. */
export function fabricTexture(color, seed = 3) {
  const N = 128;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const ctx = c.getContext('2d');
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, N, N);
  const r = rng(seed);
  for (let y = 0; y < N; y += 2) {
    ctx.fillStyle = `rgba(0,0,0,${0.03 + r() * 0.05})`;
    ctx.fillRect(0, y, N, 1);
  }
  for (let x = 0; x < N; x += 2) {
    ctx.fillStyle = `rgba(255,255,255,${0.02 + r() * 0.04})`;
    ctx.fillRect(x, 0, 1, N);
  }
  return toTexture(c, { repeat: [3, 3] });
}

// ======================================================================
// Detail maps: everything below generates NORMAL maps from height fields
// so flat polygons catch light like carved wood, knitted cotton, skin pores…
// ======================================================================

/** Convert a grayscale height canvas into a tangent-space normal map canvas. */
export function heightToNormal(src, strength = 2.5, invert = false) {
  const w = src.width, h = src.height;
  const sctx = src.getContext('2d');
  const sd = sctx.getImageData(0, 0, w, h).data;
  const out = document.createElement('canvas');
  out.width = w; out.height = h;
  const octx = out.getContext('2d');
  const img = octx.createImageData(w, h);
  const d = img.data;
  const H = (x, y) => sd[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
  const s = invert ? -strength : strength;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const dx = (H(x - 1, y) - H(x + 1, y)) * s;
      const dy = (H(x, y - 1) - H(x, y + 1)) * s;
      const len = Math.hypot(dx, dy, 1);
      const i = (y * w + x) * 4;
      d[i] = ((dx / len) * 0.5 + 0.5) * 255;
      d[i + 1] = (-(dy / len) * 0.5 + 0.5) * 255;
      d[i + 2] = ((1 / len) * 0.5 + 0.5) * 255;
      d[i + 3] = 255;
    }
  octx.putImageData(img, 0, 0);
  return out;
}

export function normalTexture(heightCanvas, strength = 2.5, repeat = null, invert = false) {
  const t = new THREE.CanvasTexture(heightToNormal(heightCanvas, strength, invert));
  t.colorSpace = THREE.NoColorSpace;
  t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  return t;
}

/** Fractal value noise (tileable) drawn as grayscale. */
export function noiseCanvas(size = 256, { scale = 8, octaves = 4, seed = 1, contrast = 1 } = {}) {
  const r = rng(seed);
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const layers = [];
  for (let o = 0; o < octaves; o++) {
    const n = scale * (1 << o);
    const grid = new Float32Array(n * n).map(() => r());
    layers.push({ n, grid, amp: 1 / (1 << o) });
  }
  const smooth = (t) => t * t * (3 - 2 * t);
  let max = 0;
  const vals = new Float32Array(size * size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      let v = 0;
      for (const { n, grid, amp } of layers) {
        const fx = (x / size) * n, fy = (y / size) * n;
        const x0 = Math.floor(fx), y0 = Math.floor(fy);
        const tx = smooth(fx - x0), ty = smooth(fy - y0);
        const g = (i, j) => grid[((j % n) * n) + (i % n)];
        const a = g(x0, y0) + (g(x0 + 1, y0) - g(x0, y0)) * tx;
        const b = g(x0, y0 + 1) + (g(x0 + 1, y0 + 1) - g(x0, y0 + 1)) * tx;
        v += (a + (b - a) * ty) * amp;
      }
      vals[y * size + x] = v;
      max = Math.max(max, v);
    }
  for (let i = 0; i < vals.length; i++) {
    const v = Math.min(255, Math.max(0, ((vals[i] / max - 0.5) * contrast + 0.5) * 255));
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v;
    img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/** Wood colour map + matching grain normal map (same pattern). */
export function woodSet(opts = {}, size = 512, repeat = null, normalStrength = 3) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  drawWood(c.getContext('2d'), size, size, opts);
  const map = toTexture(c, { repeat });
  const normalMap = normalTexture(c, normalStrength, repeat);
  return { map, normalMap };
}

/** Engraved-board height map: lines and characters are cut INTO the wood. */
export function boardNormal() {
  const S = 64;
  const c = document.createElement('canvas');
  c.width = Math.round(BOARD_W * S); c.height = Math.round(BOARD_H * S);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  const px = (col) => (BOARD_MARGIN + col) * S;
  const py = (row) => (BOARD_MARGIN + (9 - row)) * S;
  ctx.strokeStyle = '#000';
  ctx.lineWidth = 3;
  ctx.filter = 'blur(1px)';
  for (let r = 0; r < 10; r++) { ctx.beginPath(); ctx.moveTo(px(0), py(r)); ctx.lineTo(px(8), py(r)); ctx.stroke(); }
  for (let f = 0; f < 9; f++) {
    ctx.beginPath();
    if (f === 0 || f === 8) { ctx.moveTo(px(f), py(0)); ctx.lineTo(px(f), py(9)); }
    else { ctx.moveTo(px(f), py(0)); ctx.lineTo(px(f), py(4)); ctx.moveTo(px(f), py(5)); ctx.lineTo(px(f), py(9)); }
    ctx.stroke();
  }
  for (const [r0, r1] of [[0, 2], [7, 9]]) {
    ctx.beginPath(); ctx.moveTo(px(3), py(r0)); ctx.lineTo(px(5), py(r1)); ctx.moveTo(px(5), py(r0)); ctx.lineTo(px(3), py(r1)); ctx.stroke();
  }
  ctx.lineWidth = 5;
  ctx.strokeRect(px(0) - 7, py(9) - 7, 8 * S + 14, 9 * S + 14);
  ctx.font = `bold ${S * 0.62}px ${CJK_FONT}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#000';
  const cy = py(5) + S / 2;
  ctx.fillText('楚', px(1.5), cy); ctx.fillText('河', px(2.6), cy);
  ctx.save(); ctx.translate(px(6), cy); ctx.rotate(Math.PI);
  ctx.fillText('界', -S * 0.55, 0); ctx.fillText('汉', S * 0.55, 0);
  ctx.restore();
  // fine wood grain on top
  ctx.filter = 'none';
  ctx.globalAlpha = 0.25;
  ctx.drawImage(noiseCanvas(256, { scale: 4, octaves: 3, seed: 5 }), 0, 0, c.width, c.height);
  return normalTexture(c, 4);
}

const pieceNormalCache = new Map();
/** Engraved character relief for a piece face. */
export function pieceFaceNormal(char) {
  if (pieceNormalCache.has(char)) return pieceNormalCache.get(char);
  const N = 256;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, N, N);
  ctx.filter = 'blur(1.5px)';
  ctx.strokeStyle = '#000';
  ctx.lineWidth = 7; ctx.beginPath(); ctx.arc(N / 2, N / 2, N * 0.4, 0, Math.PI * 2); ctx.stroke();
  ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(N / 2, N / 2, N * 0.355, 0, Math.PI * 2); ctx.stroke();
  ctx.font = `bold ${N * 0.46}px ${CJK_FONT}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#000';
  ctx.fillText(char, N / 2, N / 2 + 4);
  const t = normalTexture(c, 5);
  pieceNormalCache.set(char, t);
  return t;
}

/** Ribbed knit (老头衫 singlet) height + colour, with a couple of moth holes. */
export function knitSet(color = '#f3f1ea', holes = true) {
  const N = 256;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const ctx = c.getContext('2d');
  for (let x = 0; x < N; x++) {
    const v = 150 + Math.sin((x / N) * Math.PI * 2 * 32) * 70;
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(x, 0, 1, N);
  }
  for (let y = 0; y < N; y += 4) { ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.fillRect(0, y, N, 1); }
  const normalMap = normalTexture(c, 3, [4, 4]);
  const cc = document.createElement('canvas');
  cc.width = cc.height = N;
  const cx = cc.getContext('2d');
  cx.fillStyle = color; cx.fillRect(0, 0, N, N);
  cx.globalAlpha = 0.18; cx.drawImage(c, 0, 0); cx.globalAlpha = 1;
  if (holes) { // 破洞 — two tiny holes, the true mark of a veteran's singlet
    cx.clearRect(60, 90, 9, 7); cx.clearRect(180, 40, 6, 6);
  }
  const map = toTexture(cc, { repeat: [4, 4] });
  return { map, normalMap };
}

/** Generic fabric weave normal. */
export function weaveNormal(seed = 1, repeat = [6, 6]) {
  const N = 128;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const ctx = c.getContext('2d');
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const v = 128 + Math.sin(x * 0.8) * 50 * (Math.floor(y / 4) % 2 ? 1 : -1) + Math.sin(y * 0.8) * 40;
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(x, y, 1, 1);
  }
  return normalTexture(c, 1.5, repeat);
}

/** Skin: fine pores + wrinkles drawn as soft lines (forehead, crow's feet, smile lines). */
export function skinNormal(wrinkles = true) {
  const N = 512;
  const c = noiseCanvas(N, { scale: 32, octaves: 2, seed: 77, contrast: 0.6 });
  const ctx = c.getContext('2d');
  if (wrinkles) {
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.filter = 'blur(2px)';
    ctx.lineWidth = 4;
    // the sphere UV: u wraps around (front of face ≈ u 0.25 for +z), v from top
    for (let i = 0; i < 4; i++) { // forehead lines
      ctx.beginPath();
      for (let u = 0.12; u <= 0.38; u += 0.01) ctx.lineTo(u * N, (0.3 + i * 0.03) * N + Math.sin(u * 40 + i) * 3);
      ctx.stroke();
    }
    for (const side of [0.15, 0.35]) for (let i = 0; i < 3; i++) { // crow's feet
      ctx.beginPath(); ctx.moveTo(side * N, 0.44 * N); ctx.lineTo((side + (side < 0.25 ? -0.05 : 0.05)) * N, (0.40 + i * 0.04) * N); ctx.stroke();
    }
    for (const side of [0.19, 0.31]) { // nasolabial folds
      ctx.beginPath(); ctx.moveTo((side + (side < 0.25 ? 0.03 : -0.03)) * N, 0.52 * N); ctx.quadraticCurveTo(side * N, 0.6 * N, (side + (side < 0.25 ? 0.01 : -0.01)) * N, 0.66 * N); ctx.stroke();
    }
    ctx.filter = 'none';
  }
  return normalTexture(c, 2.2);
}

/** Granite pavers: colour + grout/pitting normal. */
export function stoneSet() {
  const map = stoneTileTexture();
  const N = 512;
  const c = noiseCanvas(N, { scale: 16, octaves: 4, seed: 3, contrast: 1.4 });
  const ctx = c.getContext('2d');
  ctx.strokeStyle = '#000';
  ctx.lineWidth = 7;
  ctx.filter = 'blur(2px)';
  const s = N / 4;
  for (let i = 0; i <= 4; i++) {
    ctx.beginPath(); ctx.moveTo(i * s, 0); ctx.lineTo(i * s, N); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i * s); ctx.lineTo(N, i * s); ctx.stroke();
  }
  return { map, normalMap: normalTexture(c, 4, [14, 14]) };
}

/** Bark: vertical furrows. */
export function barkSet() {
  const N = 256;
  const r = rng(12);
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#808080'; ctx.fillRect(0, 0, N, N);
  for (let i = 0; i < 60; i++) {
    const x = r() * N, w = 2 + r() * 6;
    ctx.fillStyle = `rgba(0,0,0,${0.3 + r() * 0.5})`;
    ctx.beginPath();
    for (let y = 0; y <= N; y += 8) ctx.lineTo(x + Math.sin(y * 0.05 + i) * 6, y);
    for (let y = N; y >= 0; y -= 8) ctx.lineTo(x + w + Math.sin(y * 0.05 + i) * 6, y);
    ctx.fill();
  }
  const normalMap = normalTexture(c, 5, [2, 3]);
  const cc = document.createElement('canvas');
  cc.width = cc.height = N;
  const cx = cc.getContext('2d');
  cx.fillStyle = '#5b4632'; cx.fillRect(0, 0, N, N);
  cx.globalAlpha = 0.6; cx.globalCompositeOperation = 'multiply'; cx.drawImage(c, 0, 0);
  const map = toTexture(cc, { repeat: [2, 3] });
  return { map, normalMap };
}

/** A cluster of leaves with alpha, for instanced foliage cards. */
export function leafClusterTexture(hue = 0.27, seed = 4) {
  const N = 256;
  const r = rng(seed);
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const ctx = c.getContext('2d');
  for (let i = 0; i < 70; i++) {
    const x = N / 2 + (r() - 0.5) * N * 0.75, y = N / 2 + (r() - 0.5) * N * 0.75;
    if (Math.hypot(x - N / 2, y - N / 2) > N * 0.42) continue;
    const l = 30 + r() * 25;
    const col = new THREE.Color().setHSL(hue + (r() - 0.5) * 0.05, 0.45 + r() * 0.2, 0.22 + r() * 0.2);
    ctx.save();
    ctx.translate(x, y); ctx.rotate(r() * Math.PI * 2);
    ctx.fillStyle = col.getStyle();
    ctx.beginPath(); ctx.ellipse(0, 0, l * 0.32, l * 0.6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,220,0.25)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(0, -l * 0.55); ctx.lineTo(0, l * 0.55); ctx.stroke();
    ctx.restore();
  }
  return toTexture(c);
}

/** Grass blades card. */
export function grassTexture() {
  const W = 128, H = 128;
  const r = rng(8);
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  for (let i = 0; i < 40; i++) {
    const x = r() * W, h = H * (0.5 + r() * 0.5), lean = (r() - 0.5) * 30;
    const col = new THREE.Color().setHSL(0.24 + r() * 0.06, 0.5, 0.25 + r() * 0.2);
    ctx.fillStyle = col.getStyle();
    ctx.beginPath(); ctx.moveTo(x - 2.5, H); ctx.quadraticCurveTo(x + lean * 0.3, H - h * 0.6, x + lean, H - h); ctx.lineTo(x + 2.5, H); ctx.fill();
  }
  return toTexture(c);
}

/** Glazed roof tiles (琉璃瓦) for the pavilion. */
export function roofTileSet(color = '#2f6b4a') {
  const N = 256;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const ctx = c.getContext('2d');
  const hc = document.createElement('canvas');
  hc.width = hc.height = N;
  const hx = hc.getContext('2d');
  for (let x = 0; x < N; x++) {
    const v = Math.abs(Math.sin((x / N) * Math.PI * 8));
    hx.fillStyle = `rgb(${v * 255},${v * 255},${v * 255})`;
    hx.fillRect(x, 0, 1, N);
  }
  for (let y = 0; y < N; y += 32) { hx.fillStyle = 'rgba(0,0,0,0.5)'; hx.fillRect(0, y, N, 3); }
  ctx.fillStyle = color; ctx.fillRect(0, 0, N, N);
  ctx.globalAlpha = 0.35; ctx.globalCompositeOperation = 'overlay'; ctx.drawImage(hc, 0, 0);
  return { map: toTexture(c, { repeat: [3, 3] }), normalMap: normalTexture(hc, 4, [3, 3]) };
}

/** Iris + pupil + catch-light for an eyeball (front at u=0.25 on a sphere). */
export function eyeTexture(iris = '#3b2414') {
  const W = 256, H = 128;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#f6f1ea'; ctx.fillRect(0, 0, W, H);
  // faint veins
  ctx.strokeStyle = 'rgba(200,60,60,0.25)';
  for (let i = 0; i < 10; i++) { ctx.beginPath(); ctx.moveTo(Math.random() * W, Math.random() * H); ctx.lineTo(W * 0.25 + (Math.random() - 0.5) * 30, H / 2 + (Math.random() - 0.5) * 30); ctx.stroke(); }
  const cx = W * 0.25, cy = H / 2; // SphereGeometry: u = 0.25 faces +z
  const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, 22);
  g.addColorStop(0, '#000'); g.addColorStop(0.35, '#000'); g.addColorStop(0.4, iris); g.addColorStop(0.95, '#120a05'); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.ellipse(cx, cy, 22, 24, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.beginPath(); ctx.arc(cx - 6, cy - 7, 4, 0, Math.PI * 2); ctx.fill();
  return toTexture(c);
}
