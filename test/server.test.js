'use strict';

const test = require('node:test');
const assert = require('node:assert');
const WebSocket = require('ws');
const { server, wss } = require('../src/server');

function client(port) {
  const ws = new WebSocket(`ws://localhost:${port}`);
  const queue = [];
  let waiter;
  ws.on('message', (d) => {
    const m = JSON.parse(d);
    if (waiter) {
      const w = waiter;
      waiter = null;
      w(m);
    } else queue.push(m);
  });
  const next = () => new Promise((r) => (queue.length ? r(queue.shift()) : (waiter = r)));
  const until = async (type, pred = () => true) => {
    for (;;) {
      const m = await next();
      if (m.type === type && pred(m)) return m;
    }
  };
  return new Promise((r) =>
    ws.on('open', () => {
      ws.send(JSON.stringify({ type: 'hello' }));
      r({ ws, until, send: (m) => ws.send(JSON.stringify(m)) });
    }),
  );
}

test('two players can create, join and start a game', async () => {
  await new Promise((r) => server.listen(0, r));
  const port = server.address().port;
  const a = await client(port);
  const b = await client(port);
  await a.until('hello');
  await b.until('hello');
  a.send({ type: 'create', name: 'Anna' });
  const lobby = await a.until('state');
  b.send({ type: 'join', code: lobby.code, name: 'Bob' });
  await b.until('state');
  a.send({ type: 'start' });
  const sa = await a.until('state', (m) => m.started);
  const sb = await b.until('state', (m) => m.started);
  assert.strictEqual(sa.hand.length, 4);
  assert.strictEqual(sb.hand.length, 4);
  assert.strictEqual(sa.turn, sa.you);
  a.ws.close();
  b.ws.close();
  wss.clients.forEach((c) => c.terminate());
  server.close();
});
