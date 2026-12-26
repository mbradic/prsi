'use strict';

const SUIT = {
  hearts: { sym: '♥', name: 'Srdce' },
  leaves: { sym: '♠', name: 'Listy' },
  bells: { sym: '●', name: 'Kule' },
  acorns: { sym: '♣', name: 'Žaludy' },
};
const RANK = { J: 'Sp', Q: 'Sv', K: 'K', A: 'A' };

const app = document.getElementById('app');
const toastEl = document.getElementById('toast');
let ws;
let token = localStorage.getItem('prsi-token');
let state = null;
let connected = false;
let pickingSuitFor = null;
let lastWinnerShown = null;

function el(tag, props = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e[k] = v;
  }
  for (const c of children.flat()) if (c != null) e.append(c);
  return e;
}

function toast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => toastEl.classList.remove('show'), 2500);
}

function send(msg) {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg));
}

function connect() {
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`);
  ws.onopen = () => {
    connected = true;
    send({ type: 'hello', token });
  };
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.type === 'hello') {
      token = msg.token;
      localStorage.setItem('prsi-token', token);
      const code = new URLSearchParams(location.search).get('room');
      if (code && !state) {
        const name = localStorage.getItem('prsi-name');
        if (name) send({ type: 'join', code, name });
      }
    } else if (msg.type === 'state') {
      state = msg;
      pickingSuitFor = null;
    } else if (msg.type === 'left') {
      state = null;
      history.replaceState(null, '', location.pathname);
    } else if (msg.type === 'error') {
      toast(msg.message);
    }
    render();
  };
  ws.onclose = () => {
    connected = false;
    render();
    setTimeout(connect, 1500);
  };
}

function nameOf(id) {
  const p = state.players.find((x) => x.id === id);
  return p ? p.name : '?';
}

function cardEl(card, opts = {}) {
  const tag = opts.onclick ? 'button' : 'div';
  const c = el(tag, { class: `card ${card.suit}${opts.playable ? ' playable' : ''}${opts.dim ? ' dim' : ''}`, onclick: opts.onclick, disabled: opts.disabled });
  c.title = `${SUIT[card.suit].name} ${card.rank}`;
  const label = RANK[card.rank] || card.rank;
  c.append(el('span', {}, label), el('span', { class: 's' }, SUIT[card.suit].sym), el('span', {}, label));
  return c;
}

function renderLobby() {
  const nameInput = el('input', { placeholder: 'Tvoje jméno', maxLength: 16, value: localStorage.getItem('prsi-name') || '' });
  const codeInput = el('input', { placeholder: 'Kód místnosti', maxLength: 4 });
  const prefill = new URLSearchParams(location.search).get('room');
  if (prefill) codeInput.value = prefill.toUpperCase();
  const saveName = () => localStorage.setItem('prsi-name', nameInput.value.trim());
  return [
    el('h1', {}, '🂡 Prší'),
    el('div', { class: 'panel' },
      nameInput,
      el('button', { onclick: () => { saveName(); send({ type: 'create', name: nameInput.value }); }, disabled: !connected }, 'Vytvořit novou hru'),
    ),
    el('div', { class: 'panel' },
      codeInput,
      el('button', { class: 'secondary', onclick: () => { saveName(); send({ type: 'join', code: codeInput.value, name: nameInput.value }); }, disabled: !connected }, 'Připojit se ke hře'),
    ),
    !connected ? el('p', { class: 'status' }, 'Připojování k serveru…') : null,
  ];
}

function renderWaiting() {
  const link = `${location.origin}${location.pathname}?room=${state.code}`;
  const isHost = state.host === state.you;
  return [
    el('h1', {}, 'Čekárna'),
    el('div', { class: 'panel' },
      el('div', { class: 'code' }, state.code),
      el('button', { class: 'secondary', onclick: () => { (navigator.clipboard ? navigator.clipboard.writeText(link) : Promise.reject()).then(() => toast('Odkaz zkopírován'), () => prompt('Odkaz pro přátele:', link)); } }, 'Zkopírovat odkaz'),
      el('ul', { class: 'players' }, state.players.map((p) => el('li', {}, p.name + (p.id === state.host ? ' 👑' : ''), el('span', {}, p.connected ? '🟢' : '⚪')))),
      isHost
        ? el('button', { onclick: () => send({ type: 'start' }), disabled: state.players.length < 2 }, state.players.length < 2 ? 'Čekání na další hráče (2–4)' : 'Začít hru')
        : el('p', {}, 'Čekání, až hostitel začne hru…'),
    ),
    el('button', { class: 'secondary', onclick: () => send({ type: 'leave' }) }, 'Odejít'),
  ];
}

function statusText() {
  if (state.winner) return state.winner === state.you ? '🎉 Vyhrál jsi!' : `Vyhrál ${nameOf(state.winner)}.`;
  const mine = state.turn === state.you;
  const who = mine ? 'Jsi na tahu' : `Hraje ${nameOf(state.turn)}`;
  if (state.drawPenalty) return `${who} – zahraj sedmu, nebo ber ${state.drawPenalty} karty`;
  if (state.skipPending) return `${who} – zahraj eso, nebo stůj`;
  return `${who}. Barva: ${SUIT[state.suit].sym} ${SUIT[state.suit].name}`;
}

function renderGame() {
  const mine = state.turn === state.you && !state.winner;
  const others = state.players.filter((p) => p.id !== state.you);
  const drawLabel = state.skipPending ? 'Stát' : state.drawPenalty ? `Ber ${state.drawPenalty}` : 'Líznout';
  const nodes = [
    el('div', { class: 'opponents' }, others.map((p) =>
      el('div', { class: `opp${p.id === state.turn ? ' turn' : ''}${p.connected ? '' : ' off'}` }, el('div', {}, p.name), el('div', {}, `🂠 ${p.cards}`)))),
    el('div', { class: 'table' },
      el('div', { class: 'pile' },
        el('button', { class: 'card back', onclick: () => send({ type: 'draw' }), disabled: !mine, title: 'Líznout' }),
        el('div', {}, mine ? drawLabel : `Balíček: ${state.deckSize}`)),
      el('div', { class: 'pile' }, cardEl(state.top), el('div', {}, `${SUIT[state.suit].sym} ${SUIT[state.suit].name}`))),
    el('div', { class: 'status' }, statusText()),
    el('div', { class: 'hand' }, state.hand.map((c) =>
      cardEl(c, {
        playable: c.playable,
        dim: mine && !c.playable,
        disabled: !c.playable,
        onclick: () => {
          if (c.rank === 'Q') pickingSuitFor = c.id;
          else send({ type: 'play', card: c.id });
          render();
        },
      }))),
  ];
  if (state.winner) {
    nodes.push(el('div', { class: 'row' },
      state.host === state.you ? el('button', { onclick: () => send({ type: 'start' }) }, 'Hrát znovu') : el('p', {}, 'Čekání na hostitele…'),
      el('button', { class: 'secondary', onclick: () => send({ type: 'leave' }) }, 'Odejít')));
  } else {
    nodes.push(el('button', { class: 'secondary', onclick: () => confirm('Opravdu odejít? Hra se zruší.') && send({ type: 'leave' }) }, 'Odejít'));
  }
  if (pickingSuitFor) {
    nodes.push(el('div', { class: 'modal', onclick: (e) => { if (e.target.classList.contains('modal')) { pickingSuitFor = null; render(); } } },
      el('div', { class: 'box' }, el('div', {}, 'Vyber barvu'),
        el('div', { class: 'suits' }, Object.keys(SUIT).map((s) =>
          el('button', { class: `card ${s}`, title: SUIT[s].name, onclick: () => send({ type: 'play', card: pickingSuitFor, suit: s }) }, el('span', { class: 's' }, SUIT[s].sym)))))));
  }
  return nodes;
}

function render() {
  app.replaceChildren(...(!state ? renderLobby() : !state.started ? renderWaiting() : renderGame()));
  if (state && state.winner && lastWinnerShown !== state.winner) {
    lastWinnerShown = state.winner;
    if (navigator.vibrate) navigator.vibrate(200);
  }
  if (!state || !state.winner) lastWinnerShown = null;
}

render();
connect();
