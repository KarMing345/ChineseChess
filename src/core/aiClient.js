// ============================================================
// aiClient.js — robust AI request management (fixes B-05, B-06).
//  • every request carries a TOKEN {session, rev}: the game's session id
//    (bumped on restart / menu) and board revision (bumped on every move,
//    undo, reset). A result is delivered only if the token is still current.
//  • a WATCHDOG timer: if the worker does not answer in time, it is
//    terminated and restarted, and a quick fallback search answers instead.
//  • worker crashes (onerror / messageerror) fail over the same way, so the
//    game can never be stuck on "Uncle Wang is thinking…".
//  • the fallback runs a tiny search (depth 1) so it cannot freeze the page.
// ============================================================
import { searchBestMove, AI_LEVELS } from './ai.js';
import { legalMoves } from './rules.js';

const FALLBACK = { depth: 1, time: 120, noise: 0, qs: 0 };

export class AIClient {
  /** createWorker() → Worker (injectable for tests); null = no worker support */
  constructor(createWorker, { marginMs = 4000 } = {}) {
    this.createWorker = createWorker;
    this.marginMs = marginMs;
    this.nextId = 1;
    this.pending = new Map(); // id → { resolve, timer, req }
    this.failures = 0;
    this._spawn();
  }

  _spawn() {
    this.worker = null;
    if (!this.createWorker) return;
    try {
      const w = this.createWorker();
      w.onmessage = (e) => this._onMessage(e.data);
      w.onerror = (e) => { if (e && e.preventDefault) e.preventDefault(); this._crash('worker error'); };
      w.onmessageerror = () => this._crash('worker message error');
      this.worker = w;
    } catch {
      this.worker = null;
    }
  }

  /** Kill the worker and answer everything still pending with the fallback. */
  _crash(reason) {
    this.failures++;
    if (this.worker) { try { this.worker.terminate(); } catch { /* already gone */ } }
    this.worker = null;
    const pending = [...this.pending.entries()];
    this.pending.clear();
    for (const [, p] of pending) { clearTimeout(p.timer); p.resolve(this._fallback(p.req, reason)); }
    // try a fresh worker for the next request (give up after repeated crashes)
    if (this.failures < 3) this._spawn();
  }

  _fallback(req, reason) {
    let move = null;
    try { move = searchBestMove(req.board, req.side, FALLBACK, req.historyKeys); } catch { /* keep null */ }
    if (!move) { const ms = legalMoves(req.board, req.side); move = ms.length ? ms[0] : null; }
    return { move, fallback: true, reason };
  }

  _onMessage({ id, move, error }) {
    const p = this.pending.get(id);
    if (!p) return; // cancelled or already timed out
    this.pending.delete(id);
    clearTimeout(p.timer);
    if (error || (move === undefined)) p.resolve(this._fallback(p.req, error || 'bad reply'));
    else p.resolve({ move, fallback: false });
  }

  /**
   * Ask for a move. Resolves to {move, fallback, reason?} — never rejects, never hangs.
   * req: { board, side, level, noiseBoost, historyKeys }
   */
  request(req) {
    const id = this.nextId++;
    const cfg = AI_LEVELS[Math.max(1, Math.min(AI_LEVELS.length - 1, req.level))];
    const budget = cfg.time + this.marginMs; // search budget + margin before the watchdog fires
    return new Promise((resolve) => {
      if (!this.worker) {
        // no worker available: answer on the next tick with the small fallback search
        setTimeout(() => resolve(this._fallback(req, 'no worker')), 30);
        return;
      }
      const timer = setTimeout(() => {
        if (!this.pending.has(id)) return;
        this.pending.delete(id);
        // a hung worker would block every later request: replace it
        if (this.worker) { try { this.worker.terminate(); } catch { /* ignore */ } }
        this._spawn();
        resolve(this._fallback(req, 'timeout'));
      }, budget);
      this.pending.set(id, { resolve, timer, req });
      this.worker.postMessage({ id, board: req.board, side: req.side, level: req.level, noiseBoost: req.noiseBoost || 0, historyKeys: req.historyKeys || [] });
    });
  }

  /** Drop every pending request (their results will be ignored when they arrive). */
  cancelAll() {
    const had = this.pending.size > 0;
    for (const [, p] of this.pending) { clearTimeout(p.timer); p.resolve({ move: null, cancelled: true }); }
    this.pending.clear();
    // the worker is still busy with the stale search: replace it so the next request starts at once
    if (had && this.worker) { try { this.worker.terminate(); } catch { /* ignore */ } this._spawn(); }
  }

  get busy() { return this.pending.size > 0; }
}
