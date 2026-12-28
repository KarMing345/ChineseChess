import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createLanMiddleware } from '../src/server/lan.js';

const app = createServer((req, res) => createHandler(req, res, () => res.writeHead(404).end()));
const createHandler = createLanMiddleware();
await new Promise((resolve) => app.listen(0, '127.0.0.1', resolve));
const root = `http://127.0.0.1:${app.address().port}/api/lan/`;
const send = async (path, body, token) => {
  const res = await fetch(root + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  return [res.status, await res.json()];
};

try {
  const [created, red] = await send('create', {});
  assert.equal(created, 201);
  assert.equal(red.side, 'r');
  assert.equal(red.state.status, 'waiting');
  const room = red.state.code;
  const move = (token, revision, move) => send(`${room}/move`, { revision, move }, token);
  const opening = { fx: 7, fy: 2, tx: 4, ty: 2 };
  assert.equal((await move(red.token, 0, opening))[0], 409);
  const [joined, black] = await send('join', { code: room.toLowerCase() });
  assert.equal(joined, 200);
  assert.equal(black.side, 'b');
  assert.equal(black.state.status, 'playing');
  assert.equal((await send('join', { code: room }))[0], 409);
  assert.equal((await send(room))[0], 403);
  assert.equal((await move(black.token, 0, opening))[0], 409);
  assert.equal((await move(red.token, 0, { ...opening, tx: 99 }))[0], 422);
  assert.equal((await move(red.token, 0, opening))[0], 200);
  const reply = { fx: 1, fy: 7, tx: 1, ty: 0 };
  const [moved, state] = await move(black.token, 1, reply);
  assert.equal(moved, 200);
  assert.deepEqual(state.moves.map(({move}) => move), [opening, reply]);
  assert.deepEqual((await send(room, undefined, red.token))[1], state);
  assert.equal((await move(black.token, 1, reply))[0], 409);
  const [, ended] = await send(`${room}/leave`, {}, red.token);
  assert.deepEqual(ended.result, { winner: 'b', reason: 'resign' });
  assert.deepEqual((await send(room, undefined, black.token))[1], ended);
  assert.equal((await move(red.token, 2, { fx: 0, fy: 3, tx: 0, ty: 4 }))[0], 409);

  const [, drawRed] = await send('create', {});
  const drawRoom = drawRed.state.code;
  const [, drawBlack] = await send('join', { code: drawRoom });
  const cycle = [[1, 0, 2, 2], [1, 9, 2, 7], [2, 2, 1, 0], [2, 7, 1, 9]];
  let drawState;
  for (let revision = 0; revision < 8; revision++) {
    const [fx, fy, tx, ty] = cycle[revision % 4];
    const result = await send(`${drawRoom}/move`, { revision, move: { fx, fy, tx, ty } }, (revision % 2 ? drawBlack : drawRed).token);
    assert.equal(result[0], 200);
    drawState = result[1];
    assert.equal(drawState.status, revision === 7 ? 'over' : 'playing');
  }
  assert.deepEqual(drawState.result, { winner: null, reason: 'repetition' });
  assert.deepEqual((await send(drawRoom, undefined, drawBlack.token))[1], drawState);
  console.log('LAN transport, authority, captures, resignation, and threefold draw passed');
} finally {
  await new Promise((resolve, reject) => app.close((err) => err ? reject(err) : resolve()));
}
