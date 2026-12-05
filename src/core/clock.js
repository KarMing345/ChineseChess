// ============================================================
// clock.js — match timing from REAL elapsed time (fixes B-09, B-10).
//  • fed with the unclamped wall-clock delta, so a low frame rate or
//    a slow-motion effect never gives the player extra time;
//  • only runs while the match is actually being played (not paused);
//  • the per-move clock runs only during the player's turn and is reset
//    only when a NEW player turn begins — never by undo.
// ============================================================
export class MatchClock {
  constructor(moveLimit = 0) { this.reset(moveLimit); }

  reset(moveLimit = this.moveLimit) {
    this.moveLimit = moveLimit; // seconds per player move (0 = unlimited)
    this.total = 0; // seconds of match time
    this.move = 0; // seconds used on the current player move
  }

  /**
   * @param realDt seconds of wall-clock time since the last call
   * @param running the match is in progress (not paused, not over)
   * @param playerTurn it is the player's turn and they can act
   */
  tick(realDt, running, playerTurn) {
    if (!running || !(realDt > 0)) return;
    // A single huge gap (laptop sleep, debugger) is capped; normal low-FPS frames count in full.
    const dt = Math.min(realDt, 1.0);
    this.total += dt;
    if (playerTurn) this.move += dt;
  }

  /** A fresh player turn starts (after the AI has finished its move). */
  startPlayerTurn() { this.move = 0; }

  get remaining() { return this.moveLimit ? Math.max(0, this.moveLimit - this.move) : Infinity; }
  get expired() { return this.moveLimit > 0 && this.move >= this.moveLimit; }
}
