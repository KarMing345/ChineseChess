// ============================================================
// post.js — the "cinematic" render path:
//   RenderPass → UnrealBloom (lanterns, emissive glow) → OutputPass (ACES + sRGB) → SMAA
// plus an image-based environment (RoomEnvironment → PMREM) so lacquer,
// glass, metal and skin get soft realistic reflections.
// G toggles between HIGH (post-processing) and FAST (direct render).
// ============================================================
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export class PostFX {
  constructor(renderer, scene, camera) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.quality = 'high';
    try { this.quality = localStorage.getItem('xq3d.gfx') || 'high'; } catch { /* ignore */ }

    // image-based lighting for physically based materials
    const pmrem = new THREE.PMREMGenerator(renderer);
    this.envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = this.envTex;
    if (scene.environmentIntensity === undefined || scene.environmentIntensity === 1) scene.environmentIntensity = 0.35; // the lighting preset owns it afterwards
    pmrem.dispose();

    const w = window.innerWidth, h = window.innerHeight;
    this.composer = new EffectComposer(renderer);
    this.composer.addPass(new RenderPass(scene, camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.32, 0.55, 0.88);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.smaa = new SMAAPass(w * renderer.getPixelRatio(), h * renderer.getPixelRatio());
    this.composer.addPass(this.smaa);
    this.night = 0;
    // ---- adaptive resolution: keep the frame time near 60 fps
    this.maxPR = Math.min(window.devicePixelRatio || 1, 1.5);
    this.scale = this.quality === 'high' ? this.maxPR : 1;
    this.frameMs = 16;
    this.lastAdjust = 0;
  }

  /** Called every frame with the real frame time; lowers/raises the render resolution. */
  adapt(realDtMs, now, onChange) {
    if (realDtMs > 120 || document.hidden) return; // tab switch / throttled background page
    this.frameMs += (realDtMs - this.frameMs) * 0.05;
    if (now - this.lastAdjust < 1500) return;
    const cap = this.quality === 'high' ? this.maxPR : Math.min(1, this.maxPR);
    let next = this.scale;
    // vsync-locked 60 Hz ≈ 16.7 ms: only drop resolution when we clearly miss frames (< ~42 fps)
    if (this.frameMs > 24 && this.scale > 0.55) next = Math.max(0.55, this.scale * 0.85);
    else if (this.frameMs < 18.5 && this.scale < cap) next = Math.min(cap, this.scale * 1.1);
    if (next !== this.scale) { this.scale = next; this.lastAdjust = now; onChange(next); }
  }

  toggle() {
    this.quality = this.quality === 'high' ? 'fast' : 'high';
    this.lastAdjust = 0;
    try { localStorage.setItem('xq3d.gfx', this.quality); } catch { /* ignore */ }
    return this.quality;
  }

  setSize(w, h) {
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(w, h);
  }

  /** Bloom only matters when the lanterns glow: by day we render directly (with MSAA) and skip every extra pass. */
  setNight(t) { this.night = t; this.bloom.strength = 0.22 + t * 0.55; }

  render() {
    if (this.quality === 'high' && this.night > 0.45) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }
}
