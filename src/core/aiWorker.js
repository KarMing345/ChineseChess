// Runs the AI search off the main thread so the 3D scene keeps a steady frame rate.
import { searchBestMove, AI_LEVELS } from './ai.js';

self.onmessage = (e) => {
  const { id, board, side, level, noiseBoost = 0, historyKeys = [] } = e.data;
  const base = AI_LEVELS[Math.max(1, Math.min(AI_LEVELS.length - 1, level))];
  const cfg = { ...base, noise: base.noise + noiseBoost }; // e.g. Uncle lost his glasses
  try {
    const move = searchBestMove(board, side, cfg, historyKeys);
    self.postMessage({ id, move });
  } catch (err) {
    self.postMessage({ id, move: null, error: String(err && err.message || err) });
  }
};
