// Tiny promise-based tween runner driven by the main animation loop
// (so pausing the loop also pauses every animation).
//
// Every promise SETTLES: it resolves with `true` when the tween completes and
// with `false` when it is cancelled by clear() (restart / back to menu).
// Callers check the result (or the game's session id) before continuing,
// so no async animation is ever left suspended forever (fixes B-11).
export const Ease = {
  linear: (t) => t,
  inOut: (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  out: (t) => 1 - Math.pow(1 - t, 3),
  in: (t) => t * t * t,
  outBack: (t) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); },
};

export class Tweens {
  constructor() { this.list = []; }

  to(duration, fn, ease = Ease.inOut) {
    return new Promise((resolve) => {
      this.list.push({ t: 0, duration: Math.max(1e-4, duration), fn, ease, resolve });
    });
  }

  wait(duration) { return this.to(duration, () => {}, Ease.linear); }

  update(dt) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const tw = this.list[i];
      if (!tw) continue; // the list may have been cleared by a callback
      tw.t += dt;
      const k = Math.min(1, tw.t / tw.duration);
      tw.fn(tw.ease(k), k);
      if (k >= 1) {
        const at = this.list.indexOf(tw);
        if (at >= 0) this.list.splice(at, 1);
        tw.resolve(true);
      }
    }
  }

  /** Cancel everything; pending promises resolve with false. */
  clear() {
    const pending = this.list;
    this.list = [];
    for (const tw of pending) tw.resolve(false);
  }
}
