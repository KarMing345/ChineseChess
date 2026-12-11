import { randomBytes, randomInt } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import {
  RED, BLACK, createInitialBoard, gameStatus, inBoard, legalMovesFrom, makeMove, opp, positionKey,
} from '../src/core/rules.js';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ROOM_TTL = 2 * 60 * 60 * 1000;
const BODY_LIMIT = 1024;

const problem = (status, code) => Object.assign(new Error(code), { status, code });
const token = () => randomBytes(24).toString('hex');
const send = (res, status, data) => {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
};

async function readBody(req) {
  if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) throw problem(415, 'badRequest');
  let size = 0;
  let body = '';
  // Drain oversized requests without retaining their contents.
  for await (const chunk of req) {
    size += chunk.length;
    if (size <= BODY_LIMIT) body += chunk;
  }
  if (size > BODY_LIMIT) throw problem(413, 'badRequest');
  try {
    const data = JSON.parse(body);
    if (data && typeof data === 'object' && !Array.isArray(data)) return data;
  } catch { /* invalid JSON */ }
  throw problem(400, 'badRequest');
}

function snapshot(room) {
  return {
    code: room.code, status: room.status, turn: room.turn, check: room.check,
    revision: room.moves.length, moves: room.moves, result: room.result,
    seconds: room.started ? Math.max(0, Math.floor(((room.ended || Date.now()) - room.started) / 1000)) : 0,
  };
}

function finish(room, winner, reason) {
  room.status = 'over';
  room.result = { winner, reason };
  room.ended = Date.now();
}

function movePiece(room, side, { revision, move }) {
  if (room.status !== 'playing' || side !== room.turn || revision !== room.moves.length) {
    throw problem(409, 'stale');
  }
  const { fx, fy, tx, ty } = move || {};
  if (![fx, fy, tx, ty].every(Number.isInteger) || !inBoard(fx, fy) || !inBoard(tx, ty)
    || room.board[fy][fx]?.s !== side
    || !legalMovesFrom(room.board, fx, fy).some((m) => m.tx === tx && m.ty === ty)) {
    throw problem(422, 'illegal');
  }

  const validMove = { fx, fy, tx, ty };
  const captured = makeMove(room.board, validMove);
  room.moves.push({ side, move: validMove });
  room.turn = opp(side);
  room.noCapture = captured ? 0 : room.noCapture + 1;
  const status = gameStatus(room.board, room.turn);
  room.check = status.check ? room.turn : null;
  const key = positionKey(room.board, room.turn);
  const repeats = (room.positions.get(key) || 0) + 1;
  room.positions.set(key, repeats);
  if (status.over) finish(room, status.winner, status.reason);
  else if (repeats >= 3) finish(room, null, 'repetition');
  else if (room.noCapture >= 120) finish(room, null, 'nocapture');
}

export function createLanMiddleware(isNetworkListening = () => true) {
  const rooms = new Map();

  return async (req, res, next) => {
    const path = req.url.split('?')[0];
    if (!path.startsWith('/api/lan/')) return next();
    const route = path.slice('/api/lan/'.length);
    try {
      if (req.method === 'GET' && route === 'info') {
        const interfaces = Object.values(networkInterfaces()).flat().filter(
          (n) => n && n.family === 'IPv4' && !n.internal && !n.address.startsWith('169.254.'),
        );
        const privateLan = interfaces.filter((n) => /^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)/.test(n.address));
        const addresses = (privateLan.length ? privateLan : interfaces).map(
          (n) => `http://${n.address}:${req.socket.localPort}/`,
        );
        const network = isNetworkListening();
        return send(res, 200, { network, addresses: network ? [...new Set(addresses)] : [] });
      }

      // Complete request parsing before checking or mutating room state.
      const body = req.method === 'POST' ? await readBody(req) : null;
      const now = Date.now();
      for (const [code, room] of rooms) if (now - room.updated > ROOM_TTL) rooms.delete(code);

      if (req.method === 'POST' && route === 'create') {
        if (rooms.size >= 64) throw problem(503, 'capacity');
        let code;
        do {
          code = Array.from({ length: 6 }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join('');
        } while (rooms.has(code));
        const board = createInitialBoard();
        const room = {
          code, board, players: { r: token(), b: null }, status: 'waiting',
          turn: RED, check: null, moves: [], result: null, noCapture: 0, updated: now,
          positions: new Map([[positionKey(board, RED), 1]]),
        };
        rooms.set(code, room);
        return send(res, 201, { side: RED, token: room.players.r, state: snapshot(room) });
      }

      if (req.method === 'POST' && route === 'join') {
        const code = typeof body.code === 'string' ? body.code.trim().toUpperCase() : '';
        const room = rooms.get(code);
        if (!room) throw problem(404, 'missing');
        if (room.status !== 'waiting') throw problem(409, 'full');
        room.players.b = token();
        room.status = 'playing';
        room.started = room.updated = now;
        return send(res, 200, { side: BLACK, token: room.players.b, state: snapshot(room) });
      }

      const [code, action, ...rest] = route.split('/');
      const room = rooms.get(code);
      if (!room || rest.length) throw problem(404, 'missing');
      const auth = req.headers.authorization?.match(/^Bearer ([a-f0-9]{48})$/)?.[1];
      const side = auth && [RED, BLACK].find((s) => room.players[s] === auth);
      if (!side) throw problem(403, 'access');
      room.updated = now;
      if (req.method === 'GET' && !action) return send(res, 200, snapshot(room));
      if (req.method !== 'POST') throw problem(405, 'badRequest');
      if (action === 'move') movePiece(room, side, body);
      else if (action === 'leave') {
        if (room.status === 'waiting') {
          rooms.delete(code);
          return send(res, 200, { status: 'closed' });
        }
        if (room.status === 'playing') finish(room, opp(side), 'resign');
      } else throw problem(404, 'missing');
      return send(res, 200, snapshot(room));
    } catch (err) {
      if (res.destroyed) return;
      if (!err.status) console.error('[LAN]', err);
      send(res, err.status || 500, { error: err.status ? err.code : 'server' });
    }
  };
}

export function lanPlugin() {
  const configure = (server) => {
    server.middlewares.use(createLanMiddleware(() => {
      const ip = server.httpServer?.address()?.address;
      return !!ip && !ip.startsWith('127.') && ip !== '::1';
    }));
  };
  return { name: 'xiangqi-lan', configureServer: configure, configurePreviewServer: configure };
}
