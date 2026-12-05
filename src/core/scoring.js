// ============================================================
// scoring.js — one place for every score rule (fixes B-01).
// The live score is always DERIVED from counters, so a penalty can
// never be applied twice, and an undo can only reverse what that move did.
// ============================================================
import { VALUES } from './rules.js';

export const SCORE_RULES = {
  captureFactor: 0.1, // capturing: +10% of the piece value (Chariot +90)
  lostFactor: 0.05, // losing a piece: −5% of its value (Chariot −45)
  hint: 30,
  undo: 20,
  winPerLevel: 500,
  timeBonusMax: 300, // time bonus = max(0, 300 − seconds / 2)
};

export class ScoreBook {
  constructor() { this.reset(); }

  reset() {
    this.capture = 0; // points from pieces you captured
    this.lost = 0; // penalty for pieces Uncle captured
    this.hints = 0;
    this.undos = 0;
  }

  /** side = who captured ('r' = the player). Returns the change to the live score. */
  recordCapture(side, type) {
    if (side === 'r') { const v = VALUES[type] * SCORE_RULES.captureFactor; this.capture += v; return v; }
    const v = VALUES[type] * SCORE_RULES.lostFactor; this.lost += v; return -v;
  }

  /** Exactly reverses recordCapture (used by undo). */
  revertCapture(side, type) {
    if (side === 'r') this.capture -= VALUES[type] * SCORE_RULES.captureFactor;
    else this.lost -= VALUES[type] * SCORE_RULES.lostFactor;
  }

  useHint() { this.hints++; }
  useUndo() { this.undos++; }

  get hintPenalty() { return this.hints * SCORE_RULES.hint; }
  get undoPenalty() { return this.undos * SCORE_RULES.undo; }

  /** Score shown during play. */
  get live() {
    return Math.max(0, Math.round(this.capture - this.lost - this.hintPenalty - this.undoPenalty));
  }

  /** Final breakdown — penalties appear once, as line items, never re-subtracted. */
  final(result, level, seconds) {
    const winBonus = result === 'win' ? SCORE_RULES.winPerLevel * level : 0;
    const timeBonus = result === 'win' ? Math.max(0, Math.round(SCORE_RULES.timeBonusMax - seconds / 2)) : 0;
    const raw = this.capture - this.lost - this.hintPenalty - this.undoPenalty + winBonus + timeBonus;
    return {
      capture: Math.round(this.capture),
      lost: Math.round(this.lost),
      hintPenalty: this.hintPenalty,
      undoPenalty: this.undoPenalty,
      winBonus,
      timeBonus,
      total: Math.max(0, Math.round(raw)),
    };
  }
}
