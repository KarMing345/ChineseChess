// ============================================================
// audio.js — every sound is synthesised live with the Web Audio API (W13):
// wooden clacks, slams, whooshes, a bronze gong, guzheng-style plucks,
// a pentatonic background tune, and a sad "wah-wah" trombone.
// Uncle Wang's voice lines use the browser's SpeechSynthesis (if available).
// ============================================================

const PENTA = [293.66, 329.63, 369.99, 440.0, 493.88, 587.33, 659.25, 739.99, 880.0]; // D major pentatonic

export class AudioSys {
  constructor() {
    this.ctx = null;
    this.musicOn = true;
    this.voiceOn = true;
    this.volumes = { master: 0.9, music: 0.6, sfx: 0.9, voice: 0.9 }; // set from Settings
    this._musicTimer = null;
    this._nextNote = 0;
    this._phrase = 0;
  }

  /** Must be called from a user gesture (browser autoplay rules). */
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    const ctx = this.ctx;
    this.comp = ctx.createDynamicsCompressor();
    this.comp.connect(ctx.destination);
    this.master = ctx.createGain(); this.master.gain.value = 0.9; this.master.connect(this.comp);
    this.sfx = ctx.createGain(); this.sfx.gain.value = 1; this.sfx.connect(this.master);
    this.music = ctx.createGain(); this.music.gain.value = 0.22; this.music.connect(this.master);
    // simple feedback-delay "reverb" for the music
    const delay = ctx.createDelay(); delay.delayTime.value = 0.28;
    const fb = ctx.createGain(); fb.gain.value = 0.32;
    const wet = ctx.createGain(); wet.gain.value = 0.35;
    this.music.connect(delay); delay.connect(fb); fb.connect(delay); delay.connect(wet); wet.connect(this.master);
    // 1 s of white noise reused by all noise-based sounds
    const len = ctx.sampleRate;
    this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.applyVolumes();
    if (this.musicOn) this.startMusic();
  }

  /** push the Settings volumes into the gain nodes (smoothly, no clicks) */
  applyVolumes() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime, v = this.volumes;
    this.master.gain.setTargetAtTime(v.master, now, 0.03);
    this.sfx.gain.setTargetAtTime(v.sfx * 1.1, now, 0.03);
    this.music.gain.setTargetAtTime(0.37 * v.music, now, 0.03);
  }

  /** voice on/off — turning it off silences Uncle IMMEDIATELY (U-07) */
  setVoice(on) {
    this.voiceOn = on;
    if (!on && typeof speechSynthesis !== 'undefined') { try { speechSynthesis.cancel(); } catch { /* ignore */ } }
  }

  get ok() { return !!this.ctx; }
  get now() { return this.ctx.currentTime; }

  _env(g, t, peak, attack, decay) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }

  tone(freq, { type = 'sine', gain = 0.3, attack = 0.005, decay = 0.2, when = 0, slide = 0, dest = null, detune = 0 } = {}) {
    if (!this.ok) return;
    const t = this.now + when;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.detune.value = detune;
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, slide), t + attack + decay);
    this._env(g, t, gain, attack, decay);
    o.connect(g); g.connect(dest || this.sfx);
    o.start(t); o.stop(t + attack + decay + 0.05);
  }

  noise({ type = 'bandpass', freq = 1000, q = 1, gain = 0.3, attack = 0.002, decay = 0.1, when = 0, sweepTo = 0 } = {}) {
    if (!this.ok) return;
    const t = this.now + when;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + attack + decay);
    const g = this.ctx.createGain();
    this._env(g, t, gain, attack, decay);
    src.connect(f); f.connect(g); g.connect(this.sfx);
    src.start(t, Math.random() * 0.5); src.stop(t + attack + decay + 0.05);
  }

  // ---- game sounds -------------------------------------------------
  select() { this.tone(1250, { type: 'sine', gain: 0.12, decay: 0.07 }); this.tone(1880, { gain: 0.05, decay: 0.05, when: 0.02 }); }
  hover() { this.tone(900, { gain: 0.03, decay: 0.03 }); }
  error() { this.tone(220, { type: 'square', gain: 0.06, decay: 0.12 }); this.tone(180, { type: 'square', gain: 0.06, decay: 0.15, when: 0.08 }); }

  /** Wooden piece placed on the board. */
  clack(strength = 1) {
    const s = Math.min(2, strength);
    this.noise({ freq: 2300, q: 4, gain: 0.35 * s, decay: 0.05 });
    this.tone(640 + Math.random() * 80, { type: 'triangle', gain: 0.18 * s, decay: 0.05 });
    this.tone(150, { gain: 0.25 * s, decay: 0.1, slide: 90 });
  }

  /** The famous park-uncle SLAM (啪!). */
  slam(strength = 1) {
    this.clack(1.6 * strength);
    this.tone(75, { gain: 0.6 * strength, decay: 0.35, slide: 40 });
    this.noise({ type: 'lowpass', freq: 500, gain: 0.35 * strength, decay: 0.25 });
    // tea cup rattle
    for (let i = 0; i < 3; i++) this.tone(2600 + Math.random() * 900, { type: 'triangle', gain: 0.03 * strength, decay: 0.04, when: 0.05 + i * 0.05 });
  }

  whoosh() { this.noise({ freq: 400, q: 1.2, gain: 0.25, attack: 0.05, decay: 0.35, sweepTo: 2600 }); }
  pickup() { this.tone(500, { type: 'triangle', gain: 0.08, decay: 0.06, slide: 700 }); }
  impact(speed) { this.clack(Math.min(1.2, speed / 8)); }

  gong() {
    if (!this.ok) return;
    const base = 98;
    [1, 2.41, 2.98, 4.17, 5.43, 6.8].forEach((r, i) =>
      this.tone(base * r, { type: 'sine', gain: 0.22 / (i + 1), attack: 0.004, decay: 2.6 - i * 0.25, detune: (Math.random() - 0.5) * 12 }));
    this.noise({ type: 'lowpass', freq: 1200, gain: 0.2, decay: 0.3 });
  }

  /** Plucked-string note (guzheng-like): two detuned oscillators with a sharp envelope. */
  pluck(freq, when = 0, gain = 0.16, dest = null) {
    this.tone(freq, { type: 'triangle', gain, attack: 0.003, decay: 1.2, when, dest });
    this.tone(freq * 2, { type: 'sine', gain: gain * 0.35, attack: 0.002, decay: 0.5, when, dest, detune: 6 });
    this.tone(freq * 1.002, { type: 'sawtooth', gain: gain * 0.08, attack: 0.002, decay: 0.2, when, dest });
  }

  win() {
    [0, 1, 2, 3, 4, 5, 6, 8].forEach((n, i) => this.pluck(PENTA[n], i * 0.09, 0.2));
    [3, 5, 8].forEach((n) => this.pluck(PENTA[n], 0.9, 0.18));
    setTimeout(() => this.gong(), 900);
  }

  /** Sad trombone: wah… wah… wah… waaah */
  lose() {
    if (!this.ok) return;
    const notes = [311, 293, 277, 262];
    notes.forEach((f, i) => {
      const t = this.now + i * 0.55;
      const long = i === 3;
      const o = this.ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(f, t);
      if (long) {
        const lfo = this.ctx.createOscillator(); const lg = this.ctx.createGain();
        lfo.frequency.value = 6; lg.gain.value = 9;
        lfo.connect(lg); lg.connect(o.frequency); lfo.start(t); lfo.stop(t + 1.6);
      }
      const filt = this.ctx.createBiquadFilter(); filt.type = 'lowpass';
      filt.frequency.setValueAtTime(400, t); filt.frequency.linearRampToValueAtTime(1400, t + 0.15); filt.frequency.linearRampToValueAtTime(500, t + (long ? 1.4 : 0.45));
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.06);
      g.gain.exponentialRampToValueAtTime(0.0001, t + (long ? 1.6 : 0.5));
      o.connect(filt); filt.connect(g); g.connect(this.sfx);
      o.start(t); o.stop(t + (long ? 1.7 : 0.55));
    });
  }

  /** Table flip: crash + rain of wooden clacks. */
  crash() {
    this.noise({ type: 'lowpass', freq: 900, gain: 0.7, decay: 0.6 });
    this.tone(55, { gain: 0.7, decay: 0.6, slide: 30 });
    for (let i = 0; i < 14; i++) setTimeout(() => this.clack(0.4 + Math.random() * 0.6), 250 + Math.random() * 1400);
  }

  /** 啪！A big comedic face slap: sharp crack + fleshy thud + ringing. */
  slap(power = 1) {
    this.noise({ type: 'highpass', freq: 1800, gain: 0.9 * power, attack: 0.001, decay: 0.07 });
    this.noise({ type: 'bandpass', freq: 900, q: 1.5, gain: 0.6 * power, attack: 0.001, decay: 0.12 });
    this.tone(180, { gain: 0.5 * power, decay: 0.15, slide: 90 });
    this.tone(2400, { type: 'sine', gain: 0.04, attack: 0.05, decay: 1.2, when: 0.05 }); // ear ringing
  }

  bonk() {
    this.tone(520, { type: 'square', gain: 0.12, decay: 0.12, slide: 260 });
    this.tone(260, { type: 'triangle', gain: 0.3, decay: 0.2, slide: 130 });
  }

  coo() { // 咕咕
    for (let i = 0; i < 2; i++) this.tone(420, { type: 'sine', gain: 0.12, attack: 0.04, decay: 0.22, when: i * 0.32, slide: 300 });
  }

  flap() { for (let i = 0; i < 6; i++) this.noise({ freq: 700, q: 0.8, gain: 0.12, decay: 0.05, when: i * 0.06 }); }

  clap(n = 6) { for (let i = 0; i < n; i++) this.noise({ freq: 1500, q: 1, gain: 0.25, decay: 0.05, when: i * 0.17 + Math.random() * 0.03 }); }

  /** Rubber-arm stretch: rising cartoon "bwoing". */
  stretch() { this.tone(140, { type: 'sine', gain: 0.22, attack: 0.02, decay: 0.45, slide: 700 }); this.tone(143, { type: 'triangle', gain: 0.08, decay: 0.45, slide: 720 }); }

  splat() { this.noise({ type: 'lowpass', freq: 700, gain: 0.35, decay: 0.15 }); this.tone(90, { gain: 0.2, decay: 0.1 }); }

  whip() { this.noise({ freq: 600, q: 2, gain: 0.3, attack: 0.02, decay: 0.12, sweepTo: 4000 }); }

  glassClink() { [3100, 4200, 5300].forEach((f, i) => this.tone(f, { gain: 0.06, decay: 0.3, when: i * 0.03 })); }

  ding() { [880, 1320].forEach((f, i) => this.pluck(f, i * 0.08, 0.15)); }

  /** 惨叫鸡: a strangled rubber-chicken scream (sawtooth through vowel formants, pitch swoop + vibrato). */
  squeak(len = 0.7) {
    if (!this.ok) return;
    const t = this.now;
    const o = this.ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(700, t);
    o.frequency.exponentialRampToValueAtTime(1500, t + len * 0.25);
    o.frequency.exponentialRampToValueAtTime(1100, t + len * 0.7);
    o.frequency.exponentialRampToValueAtTime(600, t + len);
    const lfo = this.ctx.createOscillator(), lg = this.ctx.createGain();
    lfo.frequency.value = 23; lg.gain.value = 60;
    lfo.connect(lg); lg.connect(o.frequency);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.35, t + 0.03);
    g.gain.setValueAtTime(0.35, t + len * 0.8);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    for (const [f, q] of [[1100, 6], [2600, 8]]) {
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q;
      o.connect(bp); bp.connect(g);
    }
    g.connect(this.sfx);
    o.start(t); lfo.start(t); o.stop(t + len + 0.05); lfo.stop(t + len + 0.05);
  }

  pop() { this.tone(600, { type: 'sine', gain: 0.25, decay: 0.08, slide: 1400 }); }

  ouch() { this.tone(500, { type: 'triangle', gain: 0.2, attack: 0.01, decay: 0.3, slide: 260 }); }

  boing() { this.tone(180, { type: 'sine', gain: 0.25, decay: 0.35, slide: 520 }); }
  sip() { this.noise({ freq: 1800, q: 6, gain: 0.08, attack: 0.05, decay: 0.4, sweepTo: 700 }); }

  // ---- background music: generative pentatonic phrases ---------------
  startMusic() {
    if (!this.ok || this._musicTimer) return;
    this._nextNote = this.now + 0.2;
    this._musicTimer = setInterval(() => {
      while (this._nextNote < this.now + 0.6) {
        this._scheduleNote(this._nextNote);
        this._nextNote += this.musicMode === 'l5' ? 0.66 : 0.42;
      }
    }, 150);
  }

  _scheduleNote(t) {
    const step = this._phrase++ % 16;
    if (Math.random() < 0.25 && step % 4 !== 0) return;
    const idx = step % 8 === 7 ? 0 : Math.floor(Math.random() * 7);
    const when = Math.max(0, t - this.now);
    if (this.musicMode === 'l5') { // level 5: low, slow, tense (minor colour + a drum on the downbeat)
      const SCALE = [0.5, 0.595, 0.667, 0.749, 0.891, 1, 1.189];
      this.pluck(PENTA[0] * SCALE[idx] / 2, when, 0.13, this.music);
      if (step % 4 === 0) { this.tone(PENTA[0] / 5, { type: 'sine', gain: 0.16, decay: 2.2, when, dest: this.music }); this.tone(60, { gain: 0.22, decay: 0.3, slide: 40, when, dest: this.music }); }
      return;
    }
    this.pluck(PENTA[idx] / 2, when, 0.12, this.music);
    if (step % 4 === 0) this.tone(PENTA[0] / 4, { type: 'sine', gain: 0.1, decay: 1.4, when, dest: this.music });
  }

  /** 'normal' | 'l5' — the grandmaster gets his own music */
  setMusicMode(m) { this.musicMode = m; }

  stopMusic() { clearInterval(this._musicTimer); this._musicTimer = null; }

  toggleMusic() {
    this.musicOn = !this.musicOn;
    if (this.musicOn) this.startMusic(); else this.stopMusic();
    return this.musicOn;
  }

  /** Uncle Wang talks (browser TTS). Silently skipped when unavailable. */
  speak(text, { pitch = 0.75, rate = 1.15, interrupt = true, lang = 'zh-CN' } = {}) {
    if (!this.voiceOn || !('speechSynthesis' in window)) return;
    try {
      const u = new SpeechSynthesisUtterance(text.replace(/[~～…！!？?，,。]/g, ' '));
      u.lang = lang; u.pitch = pitch; u.rate = rate; u.volume = Math.min(1, this.volumes.voice * this.volumes.master);
      const re = lang === 'en-US' ? /^en/i : /zh[-_]CN/i;
      const voice = speechSynthesis.getVoices().find((v) => re.test(v.lang));
      if (voice) u.voice = voice;
      if (interrupt) speechSynthesis.cancel();
      speechSynthesis.speak(u);
    } catch { /* TTS is optional */ }
  }
}
