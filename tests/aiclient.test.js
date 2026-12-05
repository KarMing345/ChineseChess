// AIClient regression tests (B-05 worker errors / timeouts, B-06 cancellation) using fake workers.
import { AIClient } from '../src/core/aiClient.js';
import { createInitialBoard, legalMoves, RED } from '../src/core/rules.js';
import { searchBestMove, AI_LEVELS } from '../src/core/ai.js';

let pass = 0, fail = 0;
const ok = (c, n, x = '') => { if (c) pass++; else { fail++; console.log('FAIL', n, x); } };
const legal = (b, m) => m && legalMoves(b, RED).some((x) => x.fx === m.fx && x.fy === m.fy && x.tx === m.tx && x.ty === m.ty);
const board = createInitialBoard();
const req = { board, side: RED, level: 1 };

/** A fake worker whose behaviour we control. */
function fake(mode) {
  const w = { terminated: false, posted: 0 };
  w.postMessage = (d) => {
    w.posted++;
    if (mode === 'ok') setTimeout(() => w.onmessage({ data: { id: d.id, move: searchBestMove(d.board, d.side, AI_LEVELS[1]) } }), 5);
    if (mode === 'crash') setTimeout(() => w.onerror({ preventDefault() {} }), 5);
    if (mode === 'error-reply') setTimeout(() => w.onmessage({ data: { id: d.id, move: null, error: 'boom' } }), 5);
    // 'hang' never answers
  };
  w.terminate = () => { w.terminated = true; };
  return w;
}

{ // normal answer
  const c = new AIClient(() => fake('ok'), { marginMs: 200 });
  const r = await c.request(req);
  ok(legal(board, r.move) && !r.fallback, 'worker answer delivered');
}
{ // crash → fallback move, worker respawned
  let spawned = 0;
  const c = new AIClient(() => { spawned++; return fake(spawned === 1 ? 'crash' : 'ok'); }, { marginMs: 200 });
  const r = await c.request(req);
  ok(legal(board, r.move) && r.fallback, 'crash answered by a legal fallback move', JSON.stringify(r));
  ok(spawned === 2, 'worker respawned after a crash', spawned);
  const r2 = await c.request(req);
  ok(legal(board, r2.move) && !r2.fallback, 'next request uses the new worker');
}
{ // hang → watchdog timeout → fallback, hung worker terminated
  const workers = [];
  const c = new AIClient(() => { const w = fake(workers.length === 0 ? 'hang' : 'ok'); workers.push(w); return w; }, { marginMs: 100 });
  const t = Date.now();
  const r = await c.request(req); // level 1 time 300 + 100 margin
  ok(legal(board, r.move) && r.reason === 'timeout', 'hung worker → timeout fallback', JSON.stringify(r));
  ok(Date.now() - t < 1500, 'watchdog fired in time');
  ok(workers[0].terminated && workers.length === 2, 'hung worker terminated and replaced');
}
{ // error reply → fallback
  const c = new AIClient(() => fake('error-reply'), { marginMs: 200 });
  const r = await c.request(req);
  ok(legal(board, r.move) && r.fallback && r.reason === 'boom', 'error reply → fallback');
}
{ // no Worker support at all
  const c = new AIClient(null);
  const r = await c.request(req);
  ok(legal(board, r.move) && r.reason === 'no worker', 'works without Worker support');
}
{ // cancelAll: pending request settles as cancelled, never delivers a move
  const c = new AIClient(() => fake('hang'), { marginMs: 5000 });
  const p = c.request(req);
  c.cancelAll();
  const r = await p;
  ok(r.cancelled && r.move === null && !c.busy, 'cancelled request settles without a move');
}

console.log(`aiclient tests: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
