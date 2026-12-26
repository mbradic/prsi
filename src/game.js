'use strict';

const SUITS = ['hearts', 'leaves', 'bells', 'acorns'];
const RANKS = ['7', '8', '9', '10', 'J', 'Q', 'K', 'A'];

function shuffle(arr, rng = Math.random) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function createDeck() {
  const deck = [];
  for (const suit of SUITS) for (const rank of RANKS) deck.push({ id: `${suit}-${rank}`, suit, rank });
  return deck;
}

function isSpecial(card) {
  return card.rank === '7' || card.rank === 'A' || card.rank === 'Q';
}

function newGame(playerIds, rng = Math.random) {
  const deck = shuffle(createDeck(), rng);
  const players = playerIds.map((id) => ({ id, hand: deck.splice(0, 4) }));
  // První karta na stole nesmí být speciální
  const idx = deck.findIndex((c) => !isSpecial(c));
  const top = deck.splice(idx, 1)[0];
  return {
    players,
    deck,
    discard: [top],
    suit: top.suit,
    turn: 0,
    drawPenalty: 0,
    skipPending: false,
    winner: null,
  };
}

function topCard(state) {
  return state.discard[state.discard.length - 1];
}

function canPlay(state, card) {
  if (state.drawPenalty > 0) return card.rank === '7';
  if (state.skipPending) return card.rank === 'A';
  if (card.rank === 'Q') return true;
  return card.rank === topCard(state).rank || card.suit === state.suit;
}

function drawCards(state, player, n, rng = Math.random) {
  for (let i = 0; i < n; i++) {
    if (state.deck.length === 0) {
      if (state.discard.length <= 1) return;
      const top = state.discard.pop();
      state.deck = shuffle(state.discard, rng);
      state.discard = [top];
    }
    player.hand.push(state.deck.shift());
  }
}

function advance(state) {
  state.turn = (state.turn + 1) % state.players.length;
}

function play(state, playerId, cardId, chosenSuit) {
  if (state.winner) return { error: 'Hra už skončila.' };
  const player = state.players[state.turn];
  if (player.id !== playerId) return { error: 'Nejsi na tahu.' };
  const i = player.hand.findIndex((c) => c.id === cardId);
  if (i < 0) return { error: 'Tuto kartu nemáš.' };
  const card = player.hand[i];
  if (!canPlay(state, card)) return { error: 'Tuto kartu nelze zahrát.' };
  if (card.rank === 'Q' && !SUITS.includes(chosenSuit)) return { error: 'Vyber barvu.' };

  player.hand.splice(i, 1);
  state.discard.push(card);
  state.suit = card.rank === 'Q' ? chosenSuit : card.suit;
  if (card.rank === '7') state.drawPenalty += 2;
  if (card.rank === 'A') state.skipPending = true;

  if (player.hand.length === 0) {
    state.winner = player.id;
    return { ok: true };
  }
  advance(state);
  return { ok: true };
}

function draw(state, playerId, rng = Math.random) {
  if (state.winner) return { error: 'Hra už skončila.' };
  const player = state.players[state.turn];
  if (player.id !== playerId) return { error: 'Nejsi na tahu.' };
  if (state.skipPending) {
    state.skipPending = false; // hráč stojí
  } else if (state.drawPenalty > 0) {
    drawCards(state, player, state.drawPenalty, rng);
    state.drawPenalty = 0;
  } else {
    drawCards(state, player, 1, rng);
  }
  advance(state);
  return { ok: true };
}

module.exports = { SUITS, RANKS, createDeck, newGame, canPlay, play, draw, topCard };
