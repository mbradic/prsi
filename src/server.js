'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');
const game = require('./game');

const PUBLIC = path.join(__dirname, '..', 'public');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
};
const MAX_PLAYERS = 4;
const MIN_PLAYERS = 2;

const server = http.createServer((req, res) => {
  let urlPath;
  try {
    urlPath = decodeURIComponent(req.url.split('?')[0]);
  } catch {
    res.writeHead(400).end();
    return;
  }
  const rel = urlPath === '/' ? 'index.html' : urlPath;
  const file = path.normalize(path.join(PUBLIC, rel));
  if (!file.startsWith(PUBLIC + path.sep)) {
    res.writeHead(403).end();
    return;
  }
  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(404).end('Nenalezeno');
      return;
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
});

const rooms = new Map(); // code -> room
const clients = new Map(); // token -> { ws, roomCode }

function makeCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code;
  do {
    code = Array.from({ length: 4 }, () => chars[crypto.randomInt(chars.length)]).join('');
  } while (rooms.has(code));
  return code;
}

function send(ws, msg) {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg));
}

function cleanName(name) {
  return String(name || '').replace(/\s+/g, ' ').trim().slice(0, 16) || 'Hráč';
}

function roomView(room, token) {
  const g = room.game;
  const view = {
    type: 'state',
    code: room.code,
    you: token,
    host: room.host,
    started: !!g,
    players: room.players.map((p) => ({
      id: p.token,
      name: p.name,
      connected: !!(clients.get(p.token) && clients.get(p.token).ws),
      cards: g ? g.players.find((x) => x.id === p.token).hand.length : 0,
    })),
  };
  if (g) {
    const me = g.players.find((p) => p.id === token);
    Object.assign(view, {
      hand: me.hand.map((c) => ({ ...c, playable: !g.winner && g.players[g.turn].id === token && game.canPlay(g, c) })),
      top: game.topCard(g),
      suit: g.suit,
      turn: g.players[g.turn].id,
      drawPenalty: g.drawPenalty,
      skipPending: g.skipPending,
      deckSize: g.deck.length,
      winner: g.winner,
    });
  }
  return view;
}

function broadcast(room) {
  for (const p of room.players) {
    const c = clients.get(p.token);
    if (c) send(c.ws, roomView(room, p.token));
  }
}

function leaveRoom(token) {
  const c = clients.get(token);
  if (!c || !c.roomCode) return;
  const room = rooms.get(c.roomCode);
  c.roomCode = null;
  if (!room) return;
  room.players = room.players.filter((p) => p.token !== token);
  if (room.players.length === 0) {
    rooms.delete(room.code);
    return;
  }
  if (room.host === token) room.host = room.players[0].token;
  room.game = null; // hra bez hráče se ruší
  broadcast(room);
}

function handle(token, msg) {
  const c = clients.get(token);
  const room = c.roomCode && rooms.get(c.roomCode);
  switch (msg.type) {
    case 'create': {
      if (room) leaveRoom(token);
      const code = makeCode();
      const r = { code, host: token, players: [{ token, name: cleanName(msg.name) }], game: null };
      rooms.set(code, r);
      c.roomCode = code;
      return broadcast(r);
    }
    case 'join': {
      const r = rooms.get(String(msg.code || '').toUpperCase().trim());
      if (!r) return send(c.ws, { type: 'error', message: 'Místnost neexistuje.' });
      if (r.players.some((p) => p.token === token)) return broadcast(r);
      if (r.game) return send(c.ws, { type: 'error', message: 'Hra už běží.' });
      if (r.players.length >= MAX_PLAYERS) return send(c.ws, { type: 'error', message: 'Místnost je plná.' });
      if (room) leaveRoom(token);
      r.players.push({ token, name: cleanName(msg.name) });
      c.roomCode = r.code;
      return broadcast(r);
    }
    case 'leave':
      leaveRoom(token);
      return send(c.ws, { type: 'left' });
    case 'start': {
      if (!room || room.host !== token) return;
      if (room.players.length < MIN_PLAYERS) return send(c.ws, { type: 'error', message: 'Potřeba alespoň 2 hráči.' });
      if (room.game && !room.game.winner) return;
      room.game = game.newGame(room.players.map((p) => p.token));
      return broadcast(room);
    }
    case 'play':
    case 'draw': {
      if (!room || !room.game) return;
      const res =
        msg.type === 'play' ? game.play(room.game, token, msg.card, msg.suit) : game.draw(room.game, token);
      if (res.error) return send(c.ws, { type: 'error', message: res.error });
      return broadcast(room);
    }
  }
}

const wss = new WebSocketServer({ server, maxPayload: 4096 });

wss.on('connection', (ws) => {
  let token = null;
  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    if (!msg || typeof msg.type !== 'string') return;
    if (!token) {
      if (msg.type !== 'hello') return;
      token = typeof msg.token === 'string' && clients.has(msg.token) ? msg.token : crypto.randomUUID();
      const existing = clients.get(token);
      if (existing) existing.ws = ws;
      else clients.set(token, { ws, roomCode: null });
      send(ws, { type: 'hello', token });
      const room = clients.get(token).roomCode && rooms.get(clients.get(token).roomCode);
      if (room) broadcast(room);
      return;
    }
    handle(token, msg);
  });
  ws.on('close', () => {
    if (!token) return;
    const c = clients.get(token);
    if (!c || c.ws !== ws) return;
    c.ws = null;
    const room = c.roomCode && rooms.get(c.roomCode);
    if (room) broadcast(room);
    // po 5 minutách bez připojení hráče odstraníme
    setTimeout(() => {
      const cur = clients.get(token);
      if (cur && !cur.ws) {
        leaveRoom(token);
        clients.delete(token);
      }
    }, 5 * 60 * 1000).unref();
  });
  ws.on('error', () => {});
});

if (require.main === module) {
  const PORT = process.env.PORT || 3000;
  server.listen(PORT, () => console.log(`Prší běží na http://localhost:${PORT}`));
}

module.exports = { server, wss };
