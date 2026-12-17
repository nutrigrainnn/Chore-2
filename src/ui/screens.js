// The four tabs (HQ, Chores, Favours, Squad) and the pop-up sheets.
// Each screen is a function of ctx = { state, ui, game, act, go, set }.
import { CONFIG } from '../config.js';
import { el, icon, COLOUR_VAR, DREAD_COLOUR, EFFORT_NAME, plural, timeAgo, whenDue } from './dom.js';
import { displayPoints, isRaidable } from '../core/points.js';
import { daysLeftInWeek, DAY } from '../core/time.js';
import { nextAssignee, canCallCeasefire } from '../core/rules.js';
import { standingLine } from './sarge.js';
import { SHOP_CLOSED } from '../core/prizes.js';
import { prefs } from './feedback.js';

const nameOf = (state, uid) => (uid === state.uid ? 'You' : state.members.find(m => m.uid === uid)?.name ?? 'Someone');
const colourOf = (state, uid) => COLOUR_VAR[state.members.find(m => m.uid === uid)?.colour] ?? 'var(--c-white)';

function dread(d) {
  return el('span', { class: 'dread' },
    el('span', { 'aria-hidden': 'true' }, '\u25cf'.repeat(d) + '\u25cb'.repeat(3 - d)),
    el('span', { class: 'visually-hidden' }, `dread ${d} of 3`));
}

function who(state, uid) {
  return el('span', { class: 'who' }, el('span', { class: 'dot', style: `background:${colourOf(state, uid)}`, 'aria-hidden': 'true' }), nameOf(state, uid));
}

/* ================= HQ ================= */

export function missionCard(ctx, m, { quiet = false } = {}) {
  const { state } = ctx;
  const now = state.now;
  const mine = m.claimedBy === state.uid;
  const raid = isRaidable(m, now);
  const finished = ['pending', 'disputed', 'done'].includes(m.status);
  const pts = finished ? m.earned : displayPoints(m, now);

  const tags = [];
  if (raid) tags.push(el('span', { class: 'mission-tag' }, `Raid +${CONFIG.points.raidBonus}`));
  if (m.passedBy && m.status === 'open') tags.push(el('span', { class: 'mission-tag' }, 'Passed'));
  if (m.assigned && m.status === 'claimed' && mine) tags.push(el('span', { class: 'mission-tag' }, 'Your turn'));

  let status;
  if (m.status === 'open') status = 'up for grabs';
  else if (m.status === 'claimed') status = mine ? 'yours' : `${nameOf(state, m.claimedBy)}\u2019s`;
  else if (m.status === 'pending') status = `waiting for ${m.proof.needs - m.proof.approvals.length} thumbs-up`;
  else if (m.status === 'disputed') status = 'challenged: vote open';
  else status = `done by ${nameOf(state, m.completedBy)}`;

  let action = null;
  if (m.status === 'open') {
    action = el('button', { class: `btn ${raid ? 'btn--raid' : 'btn--go'}`, type: 'button', onClick: (e) => ctx.act.complete(m, e.currentTarget) }, raid ? 'Raid' : 'Done');
  } else if (m.status === 'claimed' && mine) {
    action = el('button', { class: 'btn btn--go', type: 'button', onClick: (e) => ctx.act.complete(m, e.currentTarget) }, 'Done');
  } else if (m.status === 'claimed') {
    action = el('span', { class: 'dot', style: `background:${colourOf(state, m.claimedBy)};width:22px;height:22px`, 'aria-hidden': 'true' });
  } else if (m.status === 'pending' && m.completedBy !== state.uid && !m.proof.approvals.includes(state.uid)) {
    action = el('button', { class: 'btn btn--sun', type: 'button', onClick: () => ctx.go.sheet({ type: 'mission', id: m.id }) }, icon('thumb', 20), 'Check');
  } else if (m.status === 'disputed' && m.completedBy !== state.uid && !m.challenge.votes[state.uid]) {
    action = el('button', { class: 'btn btn--sun', type: 'button', onClick: () => ctx.go.sheet({ type: 'mission', id: m.id }) }, 'Vote');
  } else if (finished) {
    action = el('span', { class: `done-badge${ctx.ui.justDone === m.id ? ' pop' : ''}` }, `+${m.earned}`);
  }

  return el('li', { class: `mission${raid ? ' mission--raid' : ''}${quiet ? ' mission--quiet' : ''}`, dataset: { mission: m.id } },
    el('div', { class: 'token', style: `background:${DREAD_COLOUR[m.dread]}`, role: 'img', 'aria-label': `${pts} points` }, pts),
    el('button', { class: 'mission-open', type: 'button', 'aria-label': `${m.title}, details`, onClick: () => ctx.go.sheet({ type: 'mission', id: m.id }) },
      el('span', { class: 'mission-title' }, m.title),
      el('span', { class: 'mission-meta' }, tags, `${EFFORT_NAME[m.effort]} \u00b7 `, dread(m.dread), ` \u00b7 ${status}`)),
    action);
}

function scoreboard(ctx) {
  const { state } = ctx;
  const max = Math.max(1, ...state.ranking.map(r => r.points));
  const rank = Object.fromEntries(state.ranking.map(r => [r.uid, r.rank]));
  const lastWin = state.lastWeek.winners;
  let lastLine = null;
  if (state.members.length > 1 && lastWin.length) {
    const won = state.passes.find(p => lastWin.includes(p.uid))?.prizes ?? [];
    lastLine = `Last week: ${lastWin.map(u => nameOf(state, u)).join(' & ')} won the pass${won.length ? ` + ${won.join(', ')}` : ''}.`;
  }

  return el('section', { class: 'panel scoreboard', 'aria-labelledby': 'sb-title', 'data-tour': 'scoreboard' },
    el('h2', { id: 'sb-title', class: 'visually-hidden' }, 'This week\u2019s scores'),
    el('ol', { class: 'bars' }, state.members.map(m => {
      const pts = state.totals[m.uid] ?? 0;
      return el('li', { class: 'bar-col' },
        el('span', { class: 'bar-score' }, pts),
        el('div', { class: 'bar', 'aria-hidden': 'true', style: `height:${Math.max(6, Math.round(pts / max * 90))}px;background:${COLOUR_VAR[m.colour]}` }),
        el('span', { class: 'bar-name' }, m.uid === state.uid ? 'You' : m.name),
        el('span', { class: 'bar-tag' }, m.onCeasefire ? 'ceasefire' : state.members.length > 1 ? ['1st', '2nd', '3rd'][rank[m.uid] - 1] ?? `${rank[m.uid]}th` : 'this week'));
    })),
    el('p', { class: 'sarge' }, standingLine(state)),
    lastLine && el('p', { class: 'section-note', style: 'margin:0' }, lastLine));
}

/** The prize shop: spend saved-up points on the squad's prizes. The pass is still for the week's winner. */
function prizePanel(ctx) {
  const { state } = ctx;
  const solo = state.members.length === 1;
  const prev = state.lastWeek.totals[state.uid] ?? 0;
  const passHow = !solo ? 'Most points by Sunday night wins a pass: skip a chore next week.'
    : prev ? `Beat last week\u2019s ${prev} points to win a pass: skip a chore next week.` : 'Score any points this week to win a pass: skip a chore next week.';
  return el('section', { class: 'prize-panel', 'aria-labelledby': 'prize-title', 'data-tour': 'prize' },
    el('div', { class: 'prize-head' },
      el('div', { class: 'banner-icon', 'aria-hidden': 'true' }, icon('crown', 26)),
      el('div', { style: 'flex:1;min-width:0' },
        el('h2', { id: 'prize-title', class: 'display section-title' }, 'Prize shop'),
        el('p', { class: 'prize-how' }, 'Spend points you\u2019ve earned. They stay in the bank after Monday\u2019s reset.')),
      el('p', { class: 'bank' },
        el('span', { class: 'bank-num' }, state.balance),
        el('span', { class: 'bank-label' }, el('span', { class: 'visually-hidden' }, 'points '), 'to spend'))),
    state.prizes.length
      ? el('ul', { class: 'shop' }, state.prizes.map(p => {
        const short = p.price - state.balance;
        return el('li', { class: 'shop-item' },
          el('span', { class: 'price-tag', 'aria-hidden': 'true' }, p.price),
          el('span', { class: 'shop-text' }, p.text, el('span', { class: 'visually-hidden' }, `, ${p.price} points`)),
          state.shopClosed ? null
          : short > 0
            ? el('span', { class: 'shop-short' }, `${short} more`)
            : el('button', { class: 'btn btn--sun', type: 'button', 'aria-label': `Buy ${p.text} for ${p.price} points`, onClick: () => ctx.act.buyPrize(p) }, 'Buy'));
      }))
      : el('p', { class: 'muted', style: 'margin:0;font-size:var(--fs-sm)' }, 'The shop\u2019s empty. Add a few things worth saving up for.'),
    state.shopClosed && el('p', { class: 'muted', style: 'margin:0;font-size:var(--fs-sm)' }, SHOP_CLOSED),
    boughtList(ctx),
    el('p', { class: 'prize-pass' }, icon('pass', 18), passHow),
    el('button', { class: 'linkish', type: 'button', style: 'align-self:flex-start', onClick: () => ctx.go.prizes() },
      state.prizes.length ? 'Change the prizes' : 'Stock the shop'));
}

/** Prizes people have bought but not had yet. The buyer ticks them off, or hands them back for a refund. */
function boughtList(ctx) {
  const { state } = ctx;
  if (!state.buys.length) return null;
  return el('div', {},
    el('h3', { class: 'shop-sub' }, 'Bought'),
    el('ul', { class: 'prize-list', 'aria-label': 'Bought prizes' }, state.buys.map(b => {
      const mine = b.uid === state.uid;
      return el('li', {},
        el('span', {}, mine ? 'You' : nameOf(state, b.uid), ': ', b.text),
        mine && el('span', { class: 'row', style: 'gap:6px;flex-wrap:nowrap' },
          el('button', { class: 'btn btn--ghost', type: 'button', 'aria-label': `Hand back ${b.text} for ${b.price} points`, onClick: () => ctx.act.refundPrize(b) }, 'Hand back'),
          el('button', { class: 'btn', type: 'button', 'aria-label': `Had it: ${b.text}`, onClick: () => ctx.act.hadPrize(b) }, 'Had it')));
    })));
}

function section(title, note, items, opts = {}) {
  if (!items.length && !opts.always) return null;
  return el('section', { class: 'section', 'aria-label': title, 'data-tour': opts.tour },
    el('h2', { class: 'display section-title' }, title),
    note && el('p', { class: 'section-note' }, note),
    items.length ? el('ul', { class: 'missions' }, items) : opts.empty);
}

export function hqScreen(ctx) {
  const { state } = ctx;
  const me = state.members.find(m => m.uid === state.uid);
  const ms = state.missions;
  const byOrder = (a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0);
  const needsMe = ms.filter(m => (m.status === 'pending' && m.completedBy !== state.uid && !m.proof.approvals.includes(state.uid))
    || (m.status === 'disputed' && m.completedBy !== state.uid && !m.challenge.votes[state.uid]));
  const mine = ms.filter(m => m.status === 'claimed' && m.claimedBy === state.uid).sort(byOrder);
  const open = ms.filter(m => m.status === 'open').sort((a, b) => Number(isRaidable(b, state.now)) - Number(isRaidable(a, state.now)) || byOrder(a, b));
  const theirs = ms.filter(m => m.status === 'claimed' && m.claimedBy !== state.uid).sort(byOrder);
  const waiting = ms.filter(m => ['pending', 'disputed'].includes(m.status) && !needsMe.includes(m));
  const done = ms.filter(m => m.status === 'done').sort((a, b) => b.completedAt - a.completedAt).slice(0, 6);

  const banners = [];
  const myWins = state.passes.filter(p => p.uid === state.uid);
  const owed = myWins.flatMap(p => (p.prizes ?? []).map((text, i) => ({ pass: p, i, text, got: (p.collected ?? []).includes(i) })));
  if (state.myPasses.length || owed.some(o => !o.got)) {
    banners.push(el('div', { class: 'banner', 'data-tour': 'pass' },
      el('div', { class: 'banner-icon' }, icon('crown', 28)),
      el('div', { class: 'banner-body' },
        el('p', {}, el('strong', {}, 'You won last week! '),
          state.myPasses.length
            ? ['Open one of your chores and tap ', el('strong', {}, 'Use pass'), ' to hand it back to the squad.']
            : 'Pass used.'),
        owed.length > 0 && el('ul', { class: 'prize-list', 'aria-label': 'Your prizes' }, owed.map(o => el('li', {},
          el('span', { class: o.got ? 'prize-got' : '' }, o.text, o.got && el('span', { class: 'visually-hidden' }, ' (had it)')),
          o.got
            ? el('span', { style: 'font-size:var(--fs-sm)', 'aria-hidden': 'true' }, 'Had it')
            : el('button', { class: 'btn', type: 'button', 'aria-label': `Had it: ${o.text}`, onClick: () => ctx.act.collectPrize(o.pass, o.i) }, 'Had it')))))));
  }
  if (me?.onCeasefire) {
    banners.push(el('div', { class: 'banner banner--sky' },
      el('div', { class: 'banner-icon' }, icon('flag', 28)),
      el('p', {}, el('strong', {}, `Ceasefire until ${new Date(me.ceasefireUntil).toLocaleDateString(undefined, { weekday: 'long' })}. `), 'Rest up. Your turns are skipped.')));
  }
  if (state.catchUp) {
    banners.push(el('div', { class: 'banner banner--grass' },
      el('div', { class: 'banner-icon' }, icon('plus', 28)),
      el('p', {}, el('strong', {}, `Catch-up: \u00d7${CONFIG.points.catchUpMultiplier} points `), 'on everything until you close the gap.')));
  }

  return el('main', { id: 'main', class: 'app', tabindex: '-1' },
    el('header', { class: 'page-head' },
      el('h1', { class: 'display' }, 'HQ'),
      el('div', { class: 'chips' },
        el('span', { class: 'chip chip--sun' }, state.household.name),
        el('span', { class: 'chip' }, `${plural(daysLeftInWeek(state.now), 'day')} left`))),
    ctx.demoNote,
    scoreboard(ctx),
    banners,
    section('Needs your thumbs-up', 'Check it, then thumbs-up or challenge.', needsMe.map(m => missionCard(ctx, m))),
    section('Your missions', null, mine.map(m => missionCard(ctx, m)), {
      always: true, tour: 'mine',
      empty: el('p', { class: 'section-note' }, ms.some(m => m.status === 'open')
        ? 'Nothing on your plate. Grab one below, or add a chore.'
        : 'Nothing here yet. Type a chore in the bar at the bottom (try \u201ctake out the bins\u201d), then tap Done when it\u2019s done.'),
    }),
    section('Up for grabs', 'Tap Done to claim and finish in one go.', open.map(m => missionCard(ctx, m)), { tour: 'open' }),
    section('Squad\u2019s on it', null, theirs.map(m => missionCard(ctx, m, { quiet: true }))),
    section('Waiting for a thumbs-up', null, waiting.map(m => missionCard(ctx, m, { quiet: true }))),
    section('Done this week', null, done.map(m => missionCard(ctx, m, { quiet: true }))),
    prizePanel(ctx),
    dispatches(ctx));
}

function dispatches(ctx) {
  const { state } = ctx;
  const items = state.ledger.slice(0, 8);
  if (!items.length) return null;
  return el('section', { class: 'section', 'aria-label': 'Dispatches' },
    el('h2', { class: 'display section-title' }, 'Dispatches'),
    el('ul', { class: 'feed' }, items.map(e => el('li', {},
      el('span', { class: 'pts' }, e.points > 0 ? `+${e.points}` : e.points),
      el('span', {}, el('strong', {}, nameOf(state, e.uid)), ' ', e.type === 'redo' ? `redo: ${e.title}` : e.title,
        el('span', { class: 'muted' }, ` \u00b7 ${timeAgo(e.at, state.now)}`))))));
}

/* ================= Chores ================= */

export function choresScreen(ctx) {
  const { state, ui } = ctx;
  const f = ui.choreForm;
  const available = state.members.filter(m => !m.onCeasefire).map(m => m.uid);
  return el('main', { id: 'main', class: 'app', tabindex: '-1' },
    el('header', { class: 'page-head' }, el('h1', { class: 'display' }, 'Chores')),
    el('p', { class: 'section-note', style: 'margin:0' }, 'Repeating chores come back on their own. Turn on “take turns” and the squad rotates who\u2019s up.'),
    el('form', { class: 'card', 'data-tour': 'repeat-form', onSubmit: (e) => { e.preventDefault(); ctx.act.addRepeat(); } },
      el('h2', { class: 'display section-title' }, 'New repeating chore'),
      el('div', { class: 'field' },
        el('label', { for: 'rc-title' }, 'What needs doing?'),
        el('input', { id: 'rc-title', class: 'input', value: f.title, maxlength: String(CONFIG.missions.titleMaxLength), placeholder: 'Take out the bins', autocomplete: 'off', onInput: (e) => { f.title = e.target.value; } })),
      el('div', { class: 'field' },
        el('span', { class: 'label', id: 'rc-every-label' }, 'How often?'),
        el('div', { class: 'row', role: 'group', 'aria-labelledby': 'rc-every-label' },
          el('label', { class: 'visually-hidden', for: 'rc-every' }, 'Every'),
          el('span', {}, 'Every'),
          el('select', { id: 'rc-every', class: 'select', style: 'width:auto', onChange: (e) => { f.every = Number(e.target.value); } },
            Array.from({ length: 14 }, (_, i) => el('option', { value: String(i + 1), selected: f.every === i + 1 }, String(i + 1)))),
          el('div', { class: 'seg' }, ['day', 'week'].map(u => el('button', {
            type: 'button', 'aria-pressed': String(f.unit === u), onClick: () => { f.unit = u; ctx.rerender(); },
          }, f.every === 1 ? u : `${u}s`))))),
      state.members.length > 1 && el('label', { class: 'toggle' },
        el('span', {}, el('strong', {}, 'Take turns'), el('br'), el('span', { class: 'muted' }, 'Rotate through the squad each time')),
        el('input', { type: 'checkbox', checked: f.rotate, onChange: (e) => { f.rotate = e.target.checked; ctx.rerender(); } })),
      state.members.length > 1 && f.rotate && el('div', { class: 'field' },
        el('label', { for: 'rc-first' }, 'Who\u2019s first?'),
        el('select', { id: 'rc-first', class: 'select', onChange: (e) => { f.firstUp = e.target.value; } },
          state.members.map(m => el('option', { value: m.uid, selected: (f.firstUp ?? state.uid) === m.uid }, m.uid === state.uid ? 'Me' : m.name)))),
      ui.choreError && el('p', { class: 'form-error', role: 'alert' }, ui.choreError),
      el('button', { class: 'btn btn--go btn--wide', type: 'submit' }, icon('plus', 20), 'Add it')),
    el('section', { class: 'section', 'aria-label': 'Repeating chores' },
      el('h2', { class: 'display section-title' }, 'On repeat'),
      state.chores.length
        ? el('ul', { class: 'list' }, state.chores.map(c => {
          const next = c.rotate ? nextAssignee(state.memberIds, c.lastAssignee, available) : null;
          const every = `Every ${c.repeat.every === 1 ? c.repeat.unit : `${c.repeat.every} ${c.repeat.unit}s`}`;
          const confirming = ui.confirmDelete === c.id;
          return el('li', { class: 'card' },
            el('h3', {}, c.title),
            el('p', { class: 'muted' }, `${every} \u00b7 `,
              c.paused ? 'paused' : `back ${whenDue(c.nextDue, state.now)}`),
            el('p', {}, c.rotate ? (next ? ['Next up: ', who(state, next)] : 'Next up: whoever\u2019s free') : 'Up for grabs each time'),
            el('div', { class: 'btn-row' },
              el('button', { class: 'btn btn--ghost', type: 'button', onClick: () => ctx.act.pauseRepeat(c.id, !c.paused) }, c.paused ? 'Resume' : 'Pause'),
              el('button', { class: `btn ${confirming ? 'btn--raid' : 'btn--ghost'}`, type: 'button', onClick: () => ctx.act.deleteRepeat(c.id) }, confirming ? 'Tap again to remove' : 'Remove')));
        }))
        : el('p', { class: 'section-note' }, 'Nothing on repeat yet. Bins, dishes and laundry are good places to start.')));
}

/* ================= Favours ================= */

const OFFER_IDEAS = ['I\u2019ll make you a coffee', 'I\u2019ll do your dishes tonight', 'Your pick of the movie', 'I owe you a big one'];

function favourCard(ctx, f) {
  const { state } = ctx;
  const mineAsk = f.from === state.uid;
  const iTook = f.takenBy === state.uid;
  const buttons = [];
  if (f.status === 'open' && !mineAsk) buttons.push(el('button', { class: 'btn btn--go', type: 'button', onClick: () => ctx.act.favour(f, 'take') }, 'I\u2019ll do it'));
  if (f.status === 'open' && mineAsk) buttons.push(el('button', { class: 'btn btn--ghost', type: 'button', onClick: () => ctx.act.favour(f, 'cancel') }, 'Never mind'));
  if (f.status === 'taken' && iTook) {
    buttons.push(el('button', { class: 'btn btn--go', type: 'button', onClick: () => ctx.act.favour(f, 'done') }, 'Done it'));
    buttons.push(el('button', { class: 'btn btn--ghost', type: 'button', onClick: () => ctx.act.favour(f, 'release') }, 'Can\u2019t now'));
  }
  if (f.status === 'done' && mineAsk) buttons.push(el('button', { class: 'btn btn--sun', type: 'button', onClick: () => ctx.act.favour(f, 'settle') }, 'Reward given'));

  let line;
  if (f.status === 'open') line = mineAsk ? 'Waiting for a taker' : ['Asked by ', who(state, f.from)];
  else if (f.status === 'taken') line = [who(state, f.takenBy), ' is on it'];
  else line = [who(state, f.takenBy), ' did it. ', mineAsk ? 'Pay up when you can.' : `Waiting on ${nameOf(state, f.from)}\u2019s reward.`];

  return el('li', { class: 'card' },
    el('h3', {}, f.title),
    el('p', { class: 'offer' }, 'Reward: ', f.offer),
    el('p', { class: 'muted' }, line, ` \u00b7 ${timeAgo(f.createdAt, state.now)}`),
    buttons.length && el('div', { class: 'btn-row' }, buttons));
}

export function favoursScreen(ctx) {
  const { state, ui } = ctx;
  const f = ui.favourForm;
  const forMe = state.favours.filter(x => (x.status === 'open' && x.from !== state.uid) || (x.status === 'done' && x.from === state.uid) || (x.status === 'taken' && x.takenBy === state.uid));
  const rest = state.favours.filter(x => !forMe.includes(x));
  return el('main', { id: 'main', class: 'app', tabindex: '-1' },
    el('header', { class: 'page-head' }, el('h1', { class: 'display' }, 'Favours')),
    el('p', { class: 'section-note', style: 'margin:0' }, 'Need a hand? Ask the squad and name your own reward. No points, just a fair trade.'),
    el('form', { class: 'card', 'data-tour': 'favour-form', onSubmit: (e) => { e.preventDefault(); ctx.act.askFavour(); } },
      el('div', { class: 'field' },
        el('label', { for: 'fv-title' }, 'What do you need?'),
        el('input', { id: 'fv-title', class: 'input', value: f.title, maxlength: String(CONFIG.favours.titleMaxLength), placeholder: 'Pick up my parcel', autocomplete: 'off', onInput: (e) => { f.title = e.target.value; } })),
      el('div', { class: 'field' },
        el('label', { for: 'fv-offer' }, 'What will you give?'),
        el('input', { id: 'fv-offer', class: 'input', value: f.offer, maxlength: String(CONFIG.favours.offerMaxLength), placeholder: 'Your reward, your call', autocomplete: 'off', onInput: (e) => { f.offer = e.target.value; } }),
        el('div', { class: 'chips', 'aria-label': 'Ideas' }, OFFER_IDEAS.map(idea => el('button', {
          type: 'button', class: 'chip chip--pick', onClick: () => { f.offer = idea; ctx.rerender(); },
        }, idea)))),
      ui.favourError && el('p', { class: 'form-error', role: 'alert' }, ui.favourError),
      el('button', { class: 'btn btn--go btn--wide', type: 'submit' }, icon('favour', 20), 'Ask the squad')),
    forMe.length > 0 && el('section', { class: 'section', 'aria-label': 'Over to you' },
      el('h2', { class: 'display section-title' }, 'Over to you'),
      el('ul', { class: 'list' }, forMe.map(x => favourCard(ctx, x)))),
    el('section', { class: 'section', 'aria-label': 'All favours' },
      el('h2', { class: 'display section-title' }, 'All favours'),
      rest.length ? el('ul', { class: 'list' }, rest.map(x => favourCard(ctx, x)))
        : el('p', { class: 'section-note' }, forMe.length ? 'That\u2019s everything.' : 'No favours yet. Be the first to ask.')));
}

/* ================= Squad ================= */

export function squadScreen(ctx) {
  const { state, ui } = ctx;
  const me = state.members.find(m => m.uid === state.uid);
  const can = canCallCeasefire(me, state.now);
  const full = state.members.length >= CONFIG.household.maxPlayers;
  return el('main', { id: 'main', class: 'app', tabindex: '-1' },
    el('header', { class: 'page-head' }, el('h1', { class: 'display' }, 'Squad'), el('span', { class: 'chip chip--sun' }, state.household.name)),
    el('section', { class: 'section', 'aria-label': 'Invite', 'data-tour': 'invite' },
      el('h2', { class: 'display section-title' }, 'Recruit'),
      full ? el('p', { class: 'section-note' }, `Your squad is full (${CONFIG.household.maxPlayers} players).`) : [
        el('p', { class: 'section-note' }, `Share this code. Up to ${CONFIG.household.maxPlayers} players.`),
        el('div', { class: 'code-box', 'aria-label': `Invite code ${state.household.code.split('').join(' ')}` }, state.household.code),
        el('button', { class: 'btn btn--sky btn--wide', type: 'button', onClick: () => ctx.act.shareInvite() }, icon('copy', 20), 'Share invite')]),
    el('section', { class: 'section', 'aria-label': 'Members' },
      el('h2', { class: 'display section-title' }, 'This week'),
      el('ul', { class: 'list' }, state.ranking.map(r => {
        const m = state.members.find(x => x.uid === r.uid);
        return el('li', { class: 'member' },
          el('span', { class: 'token token--sm', style: `background:${COLOUR_VAR[m.colour]}`, 'aria-hidden': 'true' }, r.rank),
          el('span', { class: 'member-name' }, m.uid === state.uid ? `${m.name} (you)` : m.name,
            m.onCeasefire && el('span', { class: 'muted' }, ' \u00b7 ceasefire')),
          el('span', { class: 'display' }, `${r.points} pts`));
      }))),
    el('section', { class: 'card', 'aria-label': 'Ceasefire', 'data-tour': 'ceasefire' },
      el('h2', { class: 'display section-title' }, 'Ceasefire'),
      me.onCeasefire
        ? [el('p', {}, `You\u2019re on ceasefire until ${new Date(me.ceasefireUntil).toLocaleString(undefined, { weekday: 'long', hour: 'numeric', minute: '2-digit' })}.`),
          el('button', { class: 'btn btn--ghost', type: 'button', onClick: () => ctx.act.endCeasefire() }, 'I\u2019m back')]
        : [el('p', {}, 'Sick, away or swamped? Your turns are skipped and your chores go back to the squad. No penalty.'),
          can.ok
            ? el('div', { class: 'btn-row' }, Array.from({ length: CONFIG.ceasefire.maxDays }, (_, i) => el('button', {
              class: 'btn btn--sky', type: 'button', onClick: () => ctx.act.ceasefire(i + 1),
            }, plural(i + 1, 'day'))))
            : el('p', { class: 'muted' }, `You\u2019ve had ${CONFIG.ceasefire.perFourWeeks} ceasefires in the last four weeks. More soon.`)]),
    prizesCard(ctx),
    el('section', { class: 'card', 'aria-label': 'Squad rules' },
      el('h2', { class: 'display section-title' }, 'Squad rules'),
      el('p', { class: 'muted', style: 'font-size:var(--fs-sm)' }, 'One setting for the whole squad. Anyone can change it, and everyone gets told who did.'),
      toggle('Proof photos', `Finished missions need a thumbs-up from ${state.approvalsNeeded === 1 ? 'the other player' : state.approvalsNeeded > 1 ? `${state.approvalsNeeded} other players` : 'the squad (once someone joins)'}. Points land straight away. Photos are deleted once approved.`, state.verification, (on) => ctx.act.verification(on)),
      state.verificationBy && el('p', { class: 'muted', style: 'font-size:var(--fs-sm)' },
        `Turned ${state.verification ? 'on' : 'off'} by ${nameOf(state, state.verificationBy)} ${timeAgo(state.verificationAt, state.now)}.`)),
    accountCard(ctx),
    el('section', { class: 'card', 'aria-label': 'Your settings' },
      el('h2', { class: 'display section-title' }, 'Just for you'),
      el('form', { class: 'row', onSubmit: (e) => { e.preventDefault(); ctx.act.rename(); } },
        el('label', { for: 'my-name', class: 'visually-hidden' }, 'Your name'),
        el('input', { id: 'my-name', class: 'input', style: 'flex:1;min-width:0', value: ui.nameDraft ?? me.name, maxlength: String(CONFIG.household.nameMaxLength), onInput: (e) => { ui.nameDraft = e.target.value; } }),
        el('button', { class: 'btn', type: 'submit' }, 'Rename')),
      toggle('Sounds', 'Bleeps and fanfares', prefs.sound, (on) => { prefs.sound = on; ctx.rerender(); }),
      toggle('Vibration', 'A little buzz on phones that support it', prefs.haptics, (on) => { prefs.haptics = on; ctx.rerender(); }),
      notificationsSetting(ctx)),
    leaveCard(ctx),
    el('div', { class: 'btn-row' },
      el('button', { class: 'btn btn--ghost', type: 'button', onClick: () => ctx.act.replayTour() }, 'Show me around again'),
      el('button', { class: 'btn btn--ghost', type: 'button', onClick: () => ctx.go.sheet({ type: 'credits' }) }, 'Credits')),
    ctx.demoNote);
}

function leaveCard(ctx) {
  const { state, ui } = ctx;
  const solo = state.members.length === 1;
  return el('section', { class: 'card', 'aria-label': 'Leave the squad' },
    el('h2', { class: 'display section-title' }, 'Leave the squad'),
    el('p', { class: 'muted', style: 'font-size:var(--fs-sm)' }, ui.confirmLeave
      ? (solo
        ? `You\u2019re the only one in ${state.household.name}. Leave and it sits empty until someone joins with the code.`
        : `Your claimed missions go back to the squad, and you drop off the scoreboard. You can rejoin any time with code ${state.household.code}.`)
      : 'Moving out, or joining a different squad? You can leave any time.'),
    el('div', { class: 'btn-row' },
      el('button', { class: `btn ${ui.confirmLeave ? 'btn--raid' : 'btn--ghost'}`, type: 'button', onClick: () => ctx.act.leaveSquad() },
        ui.confirmLeave ? `Yes, leave ${state.household.name}` : 'Leave squad'),
      ui.confirmLeave && el('button', { class: 'btn btn--ghost', type: 'button', onClick: () => { ui.confirmLeave = false; ctx.rerender(); } }, 'Stay')));
}

function notificationsSetting(ctx) {
  const cap = `at most ${CONFIG.notifications.maxPerDay} a day`;
  if (ctx.push.available) return toggle('Notifications', `Rival moves, favours and wins, ${cap}, even when the app\u2019s closed`, ctx.push.enabled, (on) => ctx.act.notifications(on));
  if (ctx.push.needsHomeScreen) {
    return el('div', { class: 'toggle' }, el('span', {}, el('strong', {}, 'Notifications'), el('br'),
      el('span', { class: 'muted', style: 'font-size:var(--fs-sm)' }, 'On iPhone: tap Share, then Add to Home Screen. Open Chore Warfare from your Home Screen and switch these on there.')));
  }
  return toggle('Notifications', `Rival moves and favours, ${cap}, while the app is open in a tab`, ctx.notify.enabled, (on) => ctx.act.notifications(on));
}

function accountCard(ctx) {
  const a = ctx.account;
  if (!a) return null;
  const { ui, act } = ctx;
  const head = el('h2', { class: 'display section-title' }, 'Your account');
  if (ui.accountConflict) {
    return el('section', { class: 'card', 'aria-label': 'Your account' }, head,
      el('p', { role: 'alert' }, 'That Google account already has a player. Switch to it? The player on this phone stays in the squad, but you won\u2019t be able to get back to them.'),
      el('div', { class: 'btn-row' },
        el('button', { class: 'btn btn--sky', type: 'button', onClick: () => act.googleSwitch() }, 'Switch to that player'),
        el('button', { class: 'btn btn--ghost', type: 'button', onClick: () => act.cancelSwitch() }, 'Keep this one')));
  }
  if (a.google) {
    return el('section', { class: 'card', 'aria-label': 'Your account' }, head,
      el('p', {}, 'Saved to Google', a.email && [' as ', el('strong', { style: 'overflow-wrap:anywhere' }, a.email)], '. Sign in with Google on any phone to get back here.'),
      el('button', { class: `btn ${ui.confirmSignOut ? 'btn--raid' : 'btn--ghost'}`, type: 'button', onClick: () => act.signOut() }, ui.confirmSignOut ? 'Tap again to sign out' : 'Sign out of this phone'));
  }
  return el('section', { class: 'card', 'aria-label': 'Your account' }, head,
    el('p', {}, 'You\u2019re playing without an account. Clear your browser or switch phones and this player is gone.'),
    el('button', { class: 'btn btn--sky btn--wide', type: 'button', onClick: () => act.googleLink() }, 'Save with Google'),
    el('p', { class: 'muted', style: 'font-size:var(--fs-sm)' }, 'Keeps your squad, points and passes. Your email stays on this phone; the squad never sees it.'));
}

const PRIZE_IDEAS = [
  ['Chooses the movie', 'small'], ['Gets the comfy spot on the couch', 'small'],
  ['Picks Friday\u2019s takeaway', 'medium'], ['Breakfast in bed', 'big'],
];
const tierLabel = (t) => `${t.label} \u00b7 ${t.price}`;

function prizesCard(ctx) {
  const { state, ui } = ctx;
  const full = state.prizes.length >= CONFIG.prizes.max;
  const ideas = PRIZE_IDEAS.filter(([i]) => !state.prizes.some(p => p.text === i));
  const tiers = CONFIG.prizes.tiers;
  return el('section', { class: 'card', 'aria-label': 'Prize shop', 'data-tour': 'prizes' },
    el('h2', { class: 'display section-title' }, 'Prize shop'),
    el('p', { class: 'muted', style: 'font-size:var(--fs-sm)' }, state.members.length > 1
      ? 'Anyone can buy these with points they\u2019ve earned. Points stay in the bank after the weekly reset, and spending never touches the scoreboard. Anyone can add, re-price or remove a prize.'
      : 'Buy these with points you\u2019ve earned. Points stay in the bank after the weekly reset, and spending never touches your score. Treat yourself.'),
    state.prizes.length > 0 && el('ul', { class: 'list' }, state.prizes.map(p => el('li', { class: 'prize-row' },
      el('span', { class: 'prize-text' }, p.text, el('span', { class: 'muted', style: 'font-size:var(--fs-xs)' }, ` \u00b7 added by ${nameOf(state, p.by)}`)),
      el('span', { class: 'row', style: 'gap:6px;flex-wrap:nowrap' },
        el('label', { for: `price-${p.id}`, class: 'visually-hidden' }, `Price of ${p.text}`),
        el('select', { id: `price-${p.id}`, class: 'select', style: 'width:auto', onChange: (e) => ctx.act.setPrizePrice(p, Number(e.target.value)) },
          tiers.map(t => el('option', { value: String(t.price), selected: t.price === p.price }, tierLabel(t)))),
        el('button', { class: 'btn btn--ghost btn--icon', type: 'button', 'aria-label': `Remove prize: ${p.text}`, onClick: () => ctx.act.removePrize(p) }, icon('close', 20)))))),
    full
      ? el('p', { class: 'muted', style: 'font-size:var(--fs-sm)' }, `That\u2019s the most (${CONFIG.prizes.max}). Remove one to add another.`)
      : [
        el('form', { class: 'stack', style: 'gap:var(--sp-2)', onSubmit: (e) => { e.preventDefault(); ctx.act.addPrize(); } },
          el('div', { class: 'row' },
            el('label', { for: 'prize-new', class: 'visually-hidden' }, 'New prize'),
            el('input', { id: 'prize-new', class: 'input', style: 'flex:1;min-width:0', value: ui.prizeDraft, maxlength: String(CONFIG.prizes.textMaxLength), placeholder: 'e.g. Picks the takeaway', onInput: (e) => { ui.prizeDraft = e.target.value; } }),
            el('button', { class: 'btn btn--sun', type: 'submit' }, icon('plus', 20), 'Add')),
          el('div', { class: 'row', style: 'gap:var(--sp-2)' },
            el('span', { id: 'prize-tier-l', style: 'font-weight:700;font-size:var(--fs-sm)' }, 'Price'),
            el('div', { class: 'seg', role: 'group', 'aria-labelledby': 'prize-tier-l' }, tiers.map(t => el('button', {
              type: 'button', 'aria-pressed': String(ui.prizeTier === t.key), onClick: () => { ui.prizeTier = t.key; ctx.rerender(); },
            }, tierLabel(t)))))),
        ui.prizeError && el('p', { class: 'form-error', role: 'alert' }, ui.prizeError),
        ideas.length > 0 && el('div', { class: 'chips', 'aria-label': 'Prize ideas' }, ideas.map(([idea, tier]) => el('button', {
          type: 'button', class: 'chip chip--pick', onClick: () => { ui.prizeDraft = idea; ui.prizeTier = tier; ctx.rerender(); },
        }, idea)))]);
}

function toggle(title, note, on, change) {
  return el('label', { class: 'toggle' },
    el('span', {}, el('strong', {}, title), el('br'), el('span', { class: 'muted', style: 'font-size:var(--fs-sm)' }, note)),
    el('input', { type: 'checkbox', checked: on, onChange: (e) => change(e.target.checked) }));
}

/* ================= Sheets ================= */

export function missionSheet(ctx, m) {
  const { state, ui } = ctx;
  if (!m) return el('div', { class: 'sheet' }, el('p', {}, 'That mission has gone.'), closeBtn(ctx));
  const mine = m.claimedBy === state.uid;
  const editable = m.status === 'open' || (m.status === 'claimed' && mine);
  const finished = ['pending', 'disputed', 'done'].includes(m.status);
  const pts = finished ? m.earned : displayPoints(m, state.now);
  const parts = [];

  parts.push(el('div', { class: 'row', style: 'justify-content:space-between;flex-wrap:nowrap' },
    el('h2', { class: 'display', id: 'sheet-title' }, m.title),
    el('div', { class: 'token', style: `background:${DREAD_COLOUR[m.dread]}`, role: 'img', 'aria-label': `${pts} points` }, pts)));

  if (editable) {
    parts.push(el('div', { class: 'field' }, el('span', { class: 'label', id: 'eff-l' }, 'Effort'),
      el('div', { class: 'seg', role: 'group', 'aria-labelledby': 'eff-l' }, ['S', 'M', 'L'].map(e => el('button', {
        type: 'button', 'aria-pressed': String(m.effort === e), onClick: () => ctx.act.edit(m, { effort: e }),
      }, EFFORT_NAME[e])))));
    parts.push(el('div', { class: 'field' }, el('span', { class: 'label', id: 'dr-l' }, 'Dread'),
      el('div', { class: 'seg', role: 'group', 'aria-labelledby': 'dr-l' }, [1, 2, 3].map(d => el('button', {
        type: 'button', 'aria-pressed': String(m.dread === d), onClick: () => ctx.act.edit(m, { dread: d }),
      }, ['Fine', 'Meh', 'Ugh'][d - 1])))));
  }

  const actions = [];
  if (m.status === 'open' || (m.status === 'claimed' && mine)) {
    actions.push(el('button', { class: 'btn btn--go btn--wide', type: 'button', onClick: (e) => ctx.act.complete(m, e.currentTarget, { close: true }) }, 'Done'));
    if (state.verification && state.approvalsNeeded > 0) {
      actions.push(el('label', { class: 'btn btn--sun btn--wide', for: 'proof-input' }, icon('camera', 20), 'Done, with a photo'),
        el('input', { id: 'proof-input', type: 'file', accept: 'image/*', capture: 'environment', class: 'visually-hidden', onChange: (e) => ctx.act.completeWithPhoto(m, e.target.files[0]) }));
    }
  }
  if (m.status === 'open') actions.push(el('button', { class: 'btn btn--wide', type: 'button', onClick: () => ctx.act.claim(m) }, 'Claim it for later'));
  if (m.status === 'claimed' && mine && state.myPasses.length) {
    actions.push(el('button', { class: 'btn btn--sky btn--wide', type: 'button', onClick: () => ctx.act.usePass(m) }, icon('pass', 20), 'Use pass: hand it back'));
  }
  if (m.status === 'claimed' && mine && !m.assigned) actions.push(el('button', { class: 'btn btn--ghost btn--wide', type: 'button', onClick: () => ctx.act.unclaim(m) }, 'Put it back'));

  if (m.status === 'pending' || m.status === 'disputed') {
    const photo = ui.photos[m.id];
    if (m.proof?.photo) {
      if (photo === undefined) ctx.act.loadPhoto(m.id);
      parts.push(photo ? el('img', { class: 'photo', src: photo, alt: `Proof photo for ${m.title}` }) : el('p', { class: 'muted' }, 'Loading photo\u2026'));
    }
    parts.push(el('p', {}, who(state, m.completedBy), ` finished this ${timeAgo(m.completedAt, state.now)}.`));
  }
  if (m.status === 'pending') {
    parts.push(el('p', { class: 'muted' }, `${m.proof.approvals.length} of ${m.proof.needs} thumbs-up.`));
    if (m.completedBy !== state.uid && !m.proof.approvals.includes(state.uid)) {
      actions.push(el('button', { class: 'btn btn--go btn--wide', type: 'button', onClick: () => ctx.act.approve(m) }, icon('thumb', 20), 'Looks good'));
      actions.push(el('button', { class: 'btn btn--ghost btn--wide', type: 'button', onClick: () => ctx.act.challenge(m) }, 'Not up to spec (challenge)'));
    }
  }
  if (m.status === 'disputed') {
    const votes = Object.values(m.challenge.votes);
    parts.push(el('p', {}, `${nameOf(state, m.challenge.by)} challenged this. Votes so far: ${votes.filter(v => v === 'redo').length} redo, ${votes.filter(v => v === 'fair').length} fair. A tie goes to ${nameOf(state, m.completedBy)}.`));
    if (m.completedBy !== state.uid && !m.challenge.votes[state.uid]) {
      actions.push(el('div', { class: 'btn-row' },
        el('button', { class: 'btn btn--go', type: 'button', onClick: () => ctx.act.vote(m, 'fair') }, 'Fair enough'),
        el('button', { class: 'btn btn--raid', type: 'button', onClick: () => ctx.act.vote(m, 'redo') }, 'Needs a redo')));
    }
  }
  if (editable) {
    const confirming = ui.confirmDelete === m.id;
    actions.push(el('button', { class: `btn btn--wide ${confirming ? 'btn--raid' : 'btn--ghost'}`, type: 'button', onClick: () => ctx.act.deleteMission(m) }, confirming ? 'Tap again to delete' : 'Delete mission'));
  }
  return el('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'sheet-title' }, parts, actions, closeBtn(ctx));
}

function closeBtn(ctx) {
  return el('button', { class: 'btn btn--ghost btn--wide', type: 'button', onClick: () => ctx.go.sheet(null) }, 'Close');
}

export function creditsSheet(ctx) {
  return el('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'sheet-title' },
    el('h2', { class: 'display', id: 'sheet-title' }, 'Credits'),
    el('p', {}, 'Chore Warfare: chore battles for ADHD households.'),
    el('ul', { class: 'stack', style: 'padding-left:20px;margin:0' },
      el('li', {}, el('strong', {}, 'Bungee'), ' by David Jonathan Ross and The Bungee Project Authors. SIL Open Font License 1.1.'),
      el('li', {}, el('strong', {}, 'Lexend'), ' by The Lexend Project Authors. SIL Open Font License 1.1.'),
      el('li', {}, el('strong', {}, 'Firebase'), ' JavaScript SDK by Google. Apache License 2.0.'),
      el('li', {}, 'Icons and sounds made for Chore Warfare.')),
    closeBtn(ctx));
}
