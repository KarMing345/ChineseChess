// ============================================================
// settings.js — player settings, saved in localStorage (W14 / U-01).
// Every change is applied immediately and persisted; listeners are
// notified with (key, value) so each system reacts on its own.
// ============================================================
const KEY = 'xq3d.settings';

export const DEFAULTS = {
  master: 0.9, // 0..1
  music: 0.6,
  sfx: 0.9,
  voice: 0.9,
  voiceOn: true, // Uncle's spoken lines (subtitles are always shown)
  cameraFollow: true,
  cameraShake: true,
  animSpeed: 1, // 0.75 | 1 | 1.25 | 1.5
  reducedMotion: false, // no shake, no slow-motion, shorter comedy
  lang: 'zh', // 'zh' | 'en'
  quality: 'high', // 'high' | 'fast'
  readability: false, // bigger, high-contrast board markers
};

export class Settings {
  constructor(storage = globalThis.localStorage) {
    this.storage = storage;
    this.values = { ...DEFAULTS };
    this.listeners = [];
    try {
      const raw = storage && storage.getItem(KEY);
      if (raw) {
        const saved = JSON.parse(raw);
        for (const k of Object.keys(DEFAULTS)) if (k in saved && typeof saved[k] === typeof DEFAULTS[k]) this.values[k] = saved[k];
      }
    } catch { /* private mode / corrupt data → defaults */ }
    // respect the operating system's reduced-motion preference on first run
    try {
      if (!(storage && storage.getItem(KEY)) && globalThis.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) this.values.reducedMotion = true;
    } catch { /* ignore */ }
  }

  get(k) { return this.values[k]; }

  set(k, v) {
    if (!(k in DEFAULTS)) throw new Error(`unknown setting ${k}`);
    if (typeof v !== typeof DEFAULTS[k]) return false;
    if (typeof v === 'number') v = Math.max(0, Math.min(k === 'animSpeed' ? 2 : 1, v));
    if (this.values[k] === v) return true;
    this.values[k] = v;
    this._save();
    for (const fn of this.listeners) fn(k, v);
    return true;
  }

  reset() {
    this.values = { ...DEFAULTS };
    this._save();
    for (const k of Object.keys(DEFAULTS)) for (const fn of this.listeners) fn(k, this.values[k]);
  }

  onChange(fn) { this.listeners.push(fn); return () => { this.listeners = this.listeners.filter((f) => f !== fn); }; }

  /** push every current value to the listeners (initial apply) */
  applyAll() { for (const k of Object.keys(DEFAULTS)) for (const fn of this.listeners) fn(k, this.values[k]); }

  _save() { try { this.storage && this.storage.setItem(KEY, JSON.stringify(this.values)); } catch { /* ignore */ } }
}
