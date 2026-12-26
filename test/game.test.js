'use strict';

const test = require('node:test');
const assert = require('node:assert');
const g = require('../src/game');

function setup() {
  const s = g.newGame(['a', 'b', 'c']);
  s.discard = [{ id: 'hearts-8', suit: 'hearts', rank: '8' }];
  s.suit = 'hearts';
  s.turn = 0;
  s.players[0].hand = [
    { id: 'hearts-7', suit: 'hearts', rank: '7' },
    { id: 'bells-8', suit: 'bells', rank: '8' },
    { id: 'acorns-Q', suit: 'acorns', rank: 'Q' },
    { id: 'acorns-A', suit: 'acorns', rank: 'A' },
    { id: 'bells-9', suit: 'bells', rank: '9' },
  ];
  return s;
}

test('deck has 32 unique cards and a deal gives 4 each', () => {
  assert.strictEqual(new Set(g.createDeck().map((c) => c.id)).size, 32);
  const s = g.newGame(['a', 'b']);
  assert.ok(s.players.every((p) => p.hand.length === 4));
  assert.ok(!['7', 'A', 'Q'].includes(g.topCard(s).rank));
});

test('rejects unmatching card and wrong player', () => {
  const s = setup();
  assert.ok(g.play(s, 'a', 'bells-9').error);
  assert.ok(g.play(s, 'b', 'hearts-7').error);
});

test('matching rank changes suit', () => {
  const s = setup();
  assert.ok(g.play(s, 'a', 'bells-8').ok);
  assert.strictEqual(s.suit, 'bells');
  assert.strictEqual(s.turn, 1);
});

test('sevens stack and are drawn', () => {
  const s = setup();
  g.play(s, 'a', 'hearts-7');
  s.players[1].hand.push({ id: 'bells-7', suit: 'bells', rank: '7' });
  assert.ok(g.play(s, 'b', 'bells-7').ok);
  assert.strictEqual(s.drawPenalty, 4);
  const n = s.players[2].hand.length;
  g.draw(s, 'c');
  assert.strictEqual(s.players[2].hand.length, n + 4);
  assert.strictEqual(s.drawPenalty, 0);
});

test('ace forces next player to answer with ace or stand', () => {
  const s = setup();
  s.discard = [{ id: 'acorns-8', suit: 'acorns', rank: '8' }];
  s.suit = 'acorns';
  g.play(s, 'a', 'acorns-A');
  s.players[1].hand = [{ id: 'bells-8', suit: 'bells', rank: '8' }, { id: 'bells-A', suit: 'bells', rank: 'A' }];
  assert.ok(g.play(s, 'b', 'bells-8').error);
  g.draw(s, 'b');
  assert.strictEqual(s.skipPending, false);
  assert.strictEqual(s.turn, 2);
  assert.strictEqual(s.players[1].hand.length, 2);
});

test('queen picks suit and requires a valid one', () => {
  const s = setup();
  assert.ok(g.play(s, 'a', 'acorns-Q', 'nope').error);
  assert.ok(g.play(s, 'a', 'acorns-Q', 'leaves').ok);
  assert.strictEqual(s.suit, 'leaves');
});

test('emptying hand wins', () => {
  const s = setup();
  s.players[0].hand = [{ id: 'bells-8', suit: 'bells', rank: '8' }];
  g.play(s, 'a', 'bells-8');
  assert.strictEqual(s.winner, 'a');
});

test('discard is reshuffled when deck runs out', () => {
  const s = setup();
  s.discard = [{ id: 'x1', suit: 'bells', rank: '9' }, { id: 'x2', suit: 'bells', rank: '10' }, { id: 'hearts-8', suit: 'hearts', rank: '8' }];
  s.deck = [];
  const n = s.players[0].hand.length;
  g.draw(s, 'a');
  assert.strictEqual(s.players[0].hand.length, n + 1);
  assert.strictEqual(s.discard.length, 1);
});
