// ============================================================
// animState.js — Uncle Wang's animation state machine (A-06).
// One place that answers "what is Uncle doing right now?":
//   • a BASE state from his mood (Idle, Fanning, Thinking, Laughing, Angry,
//     Shocked, Victory, Defeat) — drives face, fan speed and left-arm pose;
//   • an ACTION state for the right arm (Reaching → Grabbing → Lifting →
//     Moving → Placing → Releasing → Retracting, Drinking, TableFlip),
//     which only the current owner of the arm may change.
// Pure JS (no three.js) so it is covered by Node unit tests.
// ============================================================

export const BASE_STATES = ['Idle', 'Fanning', 'Thinking', 'Laughing', 'Angry', 'Shocked', 'Victory', 'Defeat'];
export const ACTION_STATES = ['Reaching', 'Grabbing', 'Lifting', 'Moving', 'Placing', 'Releasing', 'Retracting', 'Drinking', 'TableFlip', 'Slapping', 'Fetching'];
export const ANIM_STATES = [...BASE_STATES, ...ACTION_STATES];

// the pick-and-place sequence must go forward in this order (states may be skipped, never reversed)
const MOVE_SEQ = ['Reaching', 'Grabbing', 'Lifting', 'Moving', 'Placing', 'Releasing', 'Retracting'];

// mood name used elsewhere in the game → base state
const MOOD_TO_BASE = { idle: 'Fanning', think: 'Thinking', laugh: 'Laughing', angry: 'Angry', shake: 'Angry', shock: 'Shocked', stare: 'Shocked', smug: 'Fanning', sad: 'Defeat', victory: 'Victory', defeat: 'Defeat' };

export class AnimStateMachine {
  constructor() {
    this.base = 'Fanning';
    this.action = null;
    this.owner = null; // who owns the right arm
    this.t = 0; // time in the current (effective) state
    this.log = []; // last transitions, for debugging / tests
  }

  get state() { return this.action || this.base; }

  setMood(mood) {
    const b = MOOD_TO_BASE[mood] || 'Fanning';
    if (b !== this.base) { this.base = b; if (!this.action) this._enter(b); }
  }

  /** Take the right arm. Returns false when someone else is already using it. */
  acquire(owner) {
    if (this.owner && this.owner !== owner) return false;
    this.owner = owner;
    return true;
  }

  /** Change the action state. Only the owner may do it; the move sequence never goes backwards. */
  setAction(owner, state) {
    if (owner !== this.owner) return false;
    if (!ACTION_STATES.includes(state)) throw new Error(`unknown action state ${state}`);
    const a = MOVE_SEQ.indexOf(this.action), b = MOVE_SEQ.indexOf(state);
    if (a >= 0 && b > 0 && b < a) return false; // e.g. Placing → Lifting is not allowed (a new pick may restart at Reaching)
    this.action = state;
    this._enter(state);
    return true;
  }

  /** Give the arm back; Uncle returns to his mood state. */
  release(owner) {
    if (owner !== this.owner) return false;
    this.owner = null;
    this.action = null;
    this._enter(this.base);
    return true;
  }

  /** Hard reset (new match / menu). */
  reset() { this.owner = null; this.action = null; this.base = 'Fanning'; this.t = 0; this.log.length = 0; }

  update(dt) { this.t += dt; }

  _enter(s) {
    this.t = 0;
    this.log.push(s);
    if (this.log.length > 40) this.log.shift();
  }

  // ---- what the body should do in the current state
  /** left (fan) arm: 'fan' normal fanning, 'brace' safe pose while reaching far, 'down', 'up' */
  leftArmMode(lean = 0) {
    const s = this.state;
    if (s === 'TableFlip' || s === 'Victory') return 'up';
    if (lean > 0.35) return 'brace'; // big right-arm reach: keep the fan arm out of the way of the table
    if (s === 'Defeat') return 'down';
    return 'fan';
  }

  /** fan angular speed (rad/s) and amplitude for the current state */
  fanParams() {
    switch (this.state) {
      case 'Thinking': return { w: 7, amp: 0.5 };
      case 'Angry': return { w: 16, amp: 0.62 };
      case 'Shocked': return { w: 0, amp: null }; // decelerate to a stop, hold the angle
      case 'Defeat': return { w: 1.6, amp: 0.15 };
      case 'Victory': return { w: 9, amp: 0.75 };
      case 'Laughing': return { w: 6, amp: 0.4 };
      case 'TableFlip': return { w: 0, amp: null };
      case 'Drinking': return { w: 2.5, amp: 0.3 };
      default: return { w: 4, amp: 0.45 };
    }
  }
}
