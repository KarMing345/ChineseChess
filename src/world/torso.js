// ============================================================
// torso.js — Uncle Wang's torso as ONE continuous mesh (A-04).
// The classic 老头衫 (white knitted singlet) is not a second shell over the
// body any more: it is painted into the same surface (colour, roughness and
// a combined height→normal map), and the fabric region is pushed out a few
// millimetres so the hem, neckline and armholes have a real lip.
// Breathing, belly jiggle, leaning and turning all deform this single mesh,
// so skin and singlet can never separate or z-fight.
// ============================================================
import * as THREE from 'three';
import { heightToNormal } from './textures.js';

// silhouette (radius, height) from the hips to the top of the neck base
export const TORSO_PROFILE = [[0.001, -0.4], [1.95, -0.4], [2.15, 0.6], [2.3, 1.6], [2.25, 2.6], [2.05, 3.6], [2.05, 4.6], [2.15, 5.2], [1.95, 5.6], [1.2, 6.0], [0.72, 6.2], [0.001, 6.25]];
const ROWS = 96, SEG = 96;

/** belly factor for the front of the body at height y (z > 0) */
export function bellyFactor(y, z) {
  if (z <= 0) return 0.7;
  return 0.72 + 0.42 * Math.exp(-((y - 1.5) ** 2) / 1.4);
}

/**
 * Coverage of the singlet (0..1) at body height y, lateral offset x and front/back.
 * Classic tank top: U-neck (deeper in front), straps over the shoulders, deep armholes.
 * Also returns the distance to the nearest fabric edge (for the ribbed binding).
 */
export function singletCoverage(y, x, front, feather = 0.05) {
  const ax = Math.abs(x);
  const S0 = 0.66, S1 = 1.12; // strap inner / outer edge
  let yTop;
  if (ax < S0) yTop = front ? 3.95 + 1.0 * Math.pow(ax / S0, 2.4) : 4.55 + 0.4 * Math.pow(ax / S0, 2);
  else if (ax > S1) yTop = 3.35 + 1.55 * (1 - THREE.MathUtils.smoothstep(ax, S1, 2.05));
  else yTop = front ? 4.95 : 4.95;
  const dBody = yTop - y; // >0 below the neckline / armhole edge
  const dStrap = Math.min(ax - S0, S1 - ax); // >0 inside the strap band
  const d = Math.max(dBody, dStrap);
  const cov = THREE.MathUtils.smoothstep(d, -feather, feather);
  return { cov, edge: d };
}

function smoothProfile() {
  const curve = new THREE.SplineCurve(TORSO_PROFILE.map(([r, y]) => new THREE.Vector2(r, y)));
  return curve.getSpacedPoints(ROWS - 1);
}

/**
 * Builds the torso: geometry (with per-vertex singlet weight), a material
 * with painted map / roughness / normal, and helpers.
 */
export function buildTorso(skinHex = '#c8875f', singletHex = '#f2efe6') {
  const pts = smoothProfile();
  const geo = new THREE.LatheGeometry(pts, SEG);
  const pos = geo.attributes.position;
  const fabric = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i);
    let z = pos.getZ(i);
    z *= bellyFactor(y, z);
    const { cov } = singletCoverage(y, x, z > 0, 0.08);
    fabric[i] = y > -0.35 ? cov : 0;
    // fabric thickness: push outwards a little where the singlet is
    const rr = Math.hypot(x, z);
    if (rr > 0.05 && fabric[i] > 0) {
      const push = 0.035 * fabric[i];
      pos.setXYZ(i, x + (x / rr) * push, y, z + (z / rr) * push);
    } else pos.setZ(i, z);
  }
  geo.setAttribute('fabric', new THREE.BufferAttribute(fabric, 1));
  geo.computeVertexNormals();

  // ---- painted textures in the lathe's UV space (u = angle, v = profile index)
  const W = 1024, H = 512;
  const col = document.createElement('canvas'); col.width = W; col.height = H;
  const hgt = document.createElement('canvas'); hgt.width = W; hgt.height = H;
  const rgh = document.createElement('canvas'); rgh.width = W; rgh.height = H;
  const cctx = col.getContext('2d'), hctx = hgt.getContext('2d'), rctx = rgh.getContext('2d');
  const cimg = cctx.createImageData(W, H), himg = hctx.createImageData(W, H), rimg = rctx.createImageData(W, H);
  // canvas pixels are sRGB: parse the hex directly (THREE.Color would give linear values)
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [sr, sg, sb] = hex(skinHex), [kr, kg, kb] = hex(singletHex);
  // tiny holes (破洞) in the singlet, (u, v) in texture space
  const holes = [[0.035, 0.32, 0.006, 0.012], [0.91, 0.43, 0.004, 0.008], [0.52, 0.27, 0.005, 0.01]];
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const pore = new Float32Array(W * H);
  for (let i = 0; i < pore.length; i++) pore[i] = rnd();
  for (let py = 0; py < H; py++) {
    const v = 1 - py / (H - 1); // canvas is flipped onto the texture
    const f = v * (ROWS - 1);
    const i0 = Math.min(ROWS - 2, Math.floor(f)), t = f - i0;
    const r = pts[i0].x * (1 - t) + pts[i0 + 1].x * t;
    const y = pts[i0].y * (1 - t) + pts[i0 + 1].y * t;
    for (let px = 0; px < W; px++) {
      const u = px / (W - 1);
      const phi = u * Math.PI * 2;
      const x = Math.sin(phi) * r, front = Math.cos(phi) > 0;
      let { cov, edge } = y > -0.35 ? singletCoverage(y, x, front, 0.02) : { cov: 0, edge: -1 };
      for (const [hu, hv, ru, rv] of holes) {
        const dd = ((u - hu) / ru) ** 2 + ((v - hv) / rv) ** 2;
        if (dd < 1) cov *= THREE.MathUtils.smoothstep(dd, 0.55, 1);
      }
      // knit: vertical ribs around the body + faint horizontal courses
      const rib = 0.5 + 0.5 * Math.sin(u * Math.PI * 2 * 150);
      const course = 0.5 + 0.5 * Math.sin(v * Math.PI * 2 * 110);
      const binding = cov > 0.5 && edge < 0.16 ? 1 : 0; // ribbed binding along the edges
      const shade = 0.9 + 0.08 * rib + 0.02 * course - binding * 0.05;
      // a lived-in singlet: slightly yellowed under the arms and at the belly fold
      const yellow = (Math.abs(Math.sin(phi)) > 0.8 && y > 2.6 ? 0.06 : 0) + (front && y > 0.3 && y < 0.8 ? 0.04 : 0);
      const fr = kr * shade, fg = kg * shade * (1 - yellow * 0.3), fb = kb * shade * (1 - yellow);
      const pn = pore[py * W + px];
      const sk = 0.96 + pn * 0.06;
      const o = (py * W + px) * 4;
      cimg.data[o] = sr * sk * (1 - cov) + fr * cov;
      cimg.data[o + 1] = sg * sk * (1 - cov) + fg * cov;
      cimg.data[o + 2] = sb * sk * (1 - cov) + fb * cov;
      cimg.data[o + 3] = 255;
      // height: pores on skin, ribs on fabric, raised binding
      const hFab = 150 + rib * 60 + course * 12 + (binding ? 45 + 25 * Math.sin(u * Math.PI * 2 * 300) : 0);
      const hSkin = 128 + (pn - 0.5) * 30;
      const hh = hSkin * (1 - cov) + hFab * cov;
      himg.data[o] = himg.data[o + 1] = himg.data[o + 2] = hh; himg.data[o + 3] = 255;
      const rough = 120 * (1 - cov) + 238 * cov; // skin 0.47, cotton 0.93
      rimg.data[o] = rimg.data[o + 1] = rimg.data[o + 2] = rough; rimg.data[o + 3] = 255;
    }
  }
  cctx.putImageData(cimg, 0, 0); hctx.putImageData(himg, 0, 0); rctx.putImageData(rimg, 0, 0);
  const map = new THREE.CanvasTexture(col); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  const roughnessMap = new THREE.CanvasTexture(rgh);
  const normalMap = new THREE.CanvasTexture(heightToNormal(hgt, 1.6));
  for (const t of [map, roughnessMap, normalMap]) { t.wrapS = THREE.RepeatWrapping; }
  const mat = new THREE.MeshStandardMaterial({ map, roughnessMap, normalMap, roughness: 1, normalScale: new THREE.Vector2(0.6, 0.6) });
  return { geometry: geo, material: mat, profile: pts };
}
