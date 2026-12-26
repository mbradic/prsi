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

const SVG = {
  hearts: '<path fill="#d62828" d="M12 22S3 16 3 9.500A5 5 0 0 1 12 7a5 5 0 0 1 9 2.500C21 16 12 22 12 22z"/>',
  leaves: '<path fill="#2f9e44" stroke="#1b5e20" stroke-width="1" d="M12 1C5 5 3 12 7.500 17.500c1.600 2 3.300 2.800 4.500 5.500 1.200-2.700 2.900-3.500 4.500-5.500C21 12 19 5 12 1z"/><path stroke="#1b5e20" stroke-width="1" fill="none" d="M12 4v17M12 10l-3-2M12 14l3-2M12 14l-3-2"/>',
  bells: '<circle cx="12" cy="13" r="9" fill="#f2b705" stroke="#b07a00" stroke-width="1.200"/><path stroke="#b07a00" stroke-width="1.500" fill="none" d="M4 14h16M12 14v4"/><circle cx="12" cy="18.500" r="1.200" fill="#b07a00"/><circle cx="12" cy="2.800" r="1.800" fill="none" stroke="#b07a00" stroke-width="1.200"/>',
  acorns: '<path fill="#a9743a" stroke="#5a3a14" stroke-width="1" d="M6 11c0 7 2.800 11 6 11s6-4 6-11z"/><path fill="#6b8e23" stroke="#3d5214" stroke-width="1" d="M4.500 11.500C4.500 7 8 5 12 5s7.500 2 7.500 6.500z"/><path stroke="#3d5214" stroke-width="1.500" d="M12 5V2"/>',
};
const PIPS = {
  7: [[36, 20], [64, 20], [36, 50], [64, 50], [36, 80], [64, 80], [50, 35]],
  8: [[36, 20], [64, 20], [36, 50], [64, 50], [36, 80], [64, 80], [50, 35], [50, 65]],
  9: [[36, 18], [64, 18], [36, 39], [64, 39], [36, 61], [64, 61], [36, 82], [64, 82], [50, 50]],
  10: [[36, 18], [64, 18], [36, 39], [64, 39], [36, 61], [64, 61], [36, 82], [64, 82], [50, 29], [50, 71]],
};
const COURT = { J: 'Spodek', Q: 'Svršek', K: 'Král', A: 'Eso' };

function suitIcon(suit, cls = '') {
  const s = el('span', { class: `ico ${cls}` });
  s.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${SVG[suit]}</svg>`;
  return s;
}

function cardEl(card, opts = {}) {
  const tag = opts.onclick ? 'button' : 'div';
  const c = el(tag, { class: `card ${card.suit}${opts.playable ? ' playable' : ''}${opts.dim ? ' dim' : ''}`, onclick: opts.onclick, disabled: opts.disabled });
  c.title = `${SUIT[card.suit].name} ${COURT[card.rank] || card.rank}`;
  const label = RANK[card.rank] || card.rank;
  const corner = (cls) => el('span', { class: `corner ${cls}` }, el('span', {}, label), suitIcon(card.suit));
  c.append(corner('tl'), corner('br'));
  if (PIPS[card.rank]) {
    for (const [x, y] of PIPS[card.rank]) {
      const pip = suitIcon(card.suit, `pip${y > 50 ? ' flip' : ''}`);
      pip.style.left = `${x}%`;
      pip.style.top = `${y}%`;
      c.append(pip);
    }
  } else {
    c.append(suitIcon(card.suit, `big${card.rank === 'A' ? ' ace' : ''}`), el('span', { class: 'court' }, COURT[card.rank]));
  }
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
      el('div', { class: 'pile' }, cardEl(state.top), el('div', {}, suitIcon(state.suit, 'inline'), ` ${SUIT[state.suit].name}`))),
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
          el('button', { class: `card ${s}`, title: SUIT[s].name, onclick: () => send({ type: 'play', card: pickingSuitFor, suit: s }) }, suitIcon(s)))))));
  }
  return nodes;
}

function render() {
  app.replaceChildren(...(!state ? renderLobby() : !state.started ? renderWaiting() : renderGame()).filter(Boolean));
  if (state && state.winner && lastWinnerShown !== state.winner) {
    lastWinnerShown = state.winner;
    if (navigator.vibrate) navigator.vibrate(200);
  }
  if (!state || !state.winner) lastWinnerShown = null;
}

render();
connect();
