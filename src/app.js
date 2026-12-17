// HQ preview. Sample data only, kept in memory: households, saving and the
// real breakdown arrive in later phases (see docs/plan.md).
import { CONFIG } from './config.js';
import { missionPoints, missionsAway } from './core/points.js';

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

const state = {
  season: 12,
  daysLeft: 3,
  me: 'you',
  players: [
    { id: 'you', name: 'You', score: 38, colour: 'var(--c-sky)' },
    { id: 'sam', name: 'Sam', score: 42, colour: 'var(--c-tomato)' },
    { id: 'jo',  name: 'Jo',  score: 21, colour: 'var(--c-grass)', catchUp: true },
  ],
  wallet: 38,
  wish: { title: 'Order takeaway', price: 50 },
  treaty: 'Losers cook Friday',
  missions: [
    { id: 1, title: 'Clear the bench',      effort: 'S', dread: 2, status: 'claimed', by: 'you' },
    { id: 2, title: 'Load the dishwasher',  effort: 'M', dread: 2, status: 'open' },
    { id: 3, title: 'Scoop the litter box', effort: 'L', dread: 3, status: 'open', idleHours: 26 },
  ],
};
let nextId = 4;

const EFFORT_NAME = { S: 'Small', M: 'Medium', L: 'Large' };
const TOKEN_COLOUR = { 1: 'var(--c-sky)', 2: 'var(--c-sun)', 3: 'var(--c-tomato)' };

/* ---------- tiny DOM helper (text is always set as text, never HTML) ---------- */
function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'style') node.style.cssText = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v);
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    node.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return node;
}

function ordinal(n) { return ['1st', '2nd', '3rd'][n - 1] ?? `${n}th`; }

function isRaidable(m) {
  return m.status === 'open' && (m.idleHours ?? 0) >= CONFIG.points.raidAfterHours;
}
function pointsFor(m) {
  return missionPoints(m.effort, m.dread) + (isRaidable(m) ? CONFIG.points.raidBonus : 0);
}

/* ---------- sergeant lines: teasing, never shaming ---------- */
function sargeLine() {
  const ranked = [...state.players].sort((a, b) => b.score - a.score);
  const leader = ranked[0];
  if (leader.id === state.me) return 'Sarge: You hold the lead. Don\u2019t get comfy.';
  return `Sarge: ${leader.name} has the lead. Your move, soldier.`;
}

/* ---------- render ---------- */
function renderScoreboard() {
  const ranked = [...state.players].sort((a, b) => b.score - a.score);
  const rank = new Map(ranked.map((p, i) => [p.id, i + 1]));
  const top = Math.max(1, ...state.players.map(p => p.score));
  return el('section', { class: 'panel scoreboard', 'aria-labelledby': 'sb-title' },
    el('h2', { id: 'sb-title', class: 'visually-hidden' }, 'Squad standings'),
    el('ol', { class: 'bars' },
      state.players.map(p => el('li', { class: 'bar-col' },
        el('span', { class: 'bar-score' }, p.score),
        el('div', { class: 'bar', 'aria-hidden': 'true', style: `height:${Math.round(p.score / top * 90)}px;background:${p.colour}` }),
        el('span', { class: 'bar-name' }, `${p.name} \u00b7 ${ordinal(rank.get(p.id))}`),
        p.catchUp ? el('span', { class: 'mission-meta' }, `\u00d7${CONFIG.points.lastPlaceMultiplier} catch-up`) : null,
      )),
    ),
    el('p', { class: 'sarge', 'aria-live': 'polite' }, sargeLine()),
  );
}

function renderWishlist() {
  const pct = Math.min(100, Math.round(state.wallet / state.wish.price * 100));
  const away = missionsAway(state.wallet, state.wish.price, 4);
  return el('section', { class: 'wishlist', 'aria-label': 'Wishlist' },
    el('div', { class: 'wishlist-icon', 'aria-hidden': 'true' }, bagIcon()),
    el('div', { class: 'wishlist-body' },
      el('div', { class: 'wishlist-top' },
        el('span', {}, state.wish.title),
        el('span', {}, `${state.wallet}/${state.wish.price}`)),
      el('div', { class: 'meter', role: 'progressbar', 'aria-label': `War chest toward ${state.wish.title}`,
        'aria-valuemin': '0', 'aria-valuemax': String(state.wish.price), 'aria-valuenow': String(state.wallet) },
        el('div', { class: 'meter-fill', style: `width:${pct}%` })),
      el('span', { class: 'wishlist-note' },
        away === 0 ? 'You can afford this now!' : `About ${away} mission${away === 1 ? '' : 's'} away`),
    ),
  );
}

function dreadText(d) {
  return el('span', {},
    el('span', { 'aria-hidden': 'true' }, '\u25cf'.repeat(d)),
    el('span', { class: 'visually-hidden' }, `${d} of 3`));
}

function renderMission(m) {
  const raid = isRaidable(m);
  const pts = pointsFor(m);
  let action;
  if (m.status === 'done') {
    action = el('span', { class: `done-badge${m.justDone ? ' pop' : ''}` }, `+${m.earned}!`);
  } else if (m.status === 'claimed' && m.by === state.me) {
    action = el('button', { class: 'btn btn--go', type: 'button', onclick: () => complete(m.id) }, 'Done');
  } else if (raid) {
    action = el('button', { class: 'btn btn--raid', type: 'button', onclick: () => claim(m.id) }, 'Raid');
  } else {
    action = el('button', { class: 'btn', type: 'button', onclick: () => claim(m.id) }, 'Claim');
  }
  const who = m.status === 'done' ? 'done' : m.status === 'claimed' ? 'yours' : raid ? `raid +${CONFIG.points.raidBonus}` : 'open';
  return el('li', { class: `mission${raid ? ' mission--raid' : ''}${m.status === 'done' ? ' mission--done' : ''}` },
    el('div', { class: 'token', style: `background:${TOKEN_COLOUR[m.dread]}`, 'aria-label': `${pts} points`, role: 'img' }, pts),
    el('div', { class: 'mission-body' },
      el('span', { class: 'mission-title' }, m.title),
      el('span', { class: 'mission-meta' }, `${EFFORT_NAME[m.effort]} \u00b7 dread `, dreadText(m.dread), ` \u00b7 ${who}`)),
    action,
  );
}

function render() {
  const root = document.getElementById('hq');
  root.replaceChildren(
    el('header', { class: 'hq-header' },
      el('h1', { class: 'display' }, 'HQ'),
      el('div', { class: 'chips' },
        el('span', { class: 'chip chip--sun' }, `Season ${state.season}`),
        el('span', { class: 'chip' }, `${state.daysLeft} days left`))),
    renderScoreboard(),
    renderWishlist(),
    el('section', { 'aria-labelledby': 'm-title', style: 'display:flex;flex-direction:column;gap:12px' },
      el('h2', { id: 'm-title', class: 'display section-title' }, 'Missions'),
      el('ul', { class: 'missions' }, state.missions.map(renderMission))),
    el('div', { class: 'treaty' }, el('strong', {}, 'Treaty: '), state.treaty),
    el('p', { class: 'preview-note' }, 'Preview build \u00b7 sample squad \u00b7 nothing is saved yet'),
  );
  state.missions.forEach(m => { m.justDone = false; });
}

/* ---------- actions ---------- */
function claim(id) {
  const m = state.missions.find(x => x.id === id);
  if (!m || m.status !== 'open') return;
  m.status = 'claimed';
  m.by = state.me;
  render();
}

function complete(id) {
  const m = state.missions.find(x => x.id === id);
  if (!m || m.status !== 'claimed') return;
  const earned = pointsFor(m);
  m.status = 'done';
  m.earned = earned;
  m.justDone = !reduceMotion.matches;
  const me = state.players.find(p => p.id === state.me);
  me.score += earned;
  state.wallet += earned;
  if (navigator.vibrate) navigator.vibrate(30);
  render();
}

function capture(title) {
  const clean = title.trim().slice(0, 80);
  if (!clean) return;
  // Phase 4 replaces this with the real breakdown into steps.
  state.missions.unshift({ id: nextId++, title: clean, effort: 'S', dread: 1, status: 'claimed', by: state.me });
  render();
}

/* ---------- icons (drawn for this project) ---------- */
function svg(paths, size = 28) {
  const ns = 'http://www.w3.org/2000/svg';
  const s = document.createElementNS(ns, 'svg');
  s.setAttribute('width', size); s.setAttribute('height', size);
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('fill', 'none');
  s.setAttribute('stroke', 'currentColor'); s.setAttribute('stroke-width', '2.6');
  s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round');
  s.setAttribute('aria-hidden', 'true');
  for (const d of paths) {
    const p = document.createElementNS(ns, 'path');
    p.setAttribute('d', d);
    s.append(p);
  }
  return s;
}
function bagIcon() { return svg(['M4 9h16l-2 11H6z', 'M9 9V6a3 3 0 0 1 6 0v3']); }
export function micIcon() { return svg(['M9 6a3 3 0 0 1 6 0v5a3 3 0 0 1-6 0z', 'M5 11a7 7 0 0 0 14 0', 'M12 18v3'], 24); }

/* ---------- boot ---------- */
document.getElementById('capture-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const input = document.getElementById('capture-input');
  capture(input.value);
  input.value = '';
});
document.getElementById('mic').append(micIcon());
render();
