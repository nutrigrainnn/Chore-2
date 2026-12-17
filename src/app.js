// Chore Warfare: boots the data layer, keeps UI state, routes between tabs and
// turns taps into game actions with instant feedback.
import { CONFIG } from './config.js';
import { firebaseConfig } from './firebase-config.js';
import { createMemoryStore } from './data/memory-db.js';
import { createFirebaseDb } from './data/firebase-db.js';
import { Game, GameError } from './data/game.js';
import { el, icon } from './ui/dom.js';
import { feel, toast, floatPoints, confetti } from './ui/feedback.js';
import { hqScreen, choresScreen, favoursScreen, squadScreen, missionSheet, creditsSheet } from './ui/screens.js';
import { onboardingScreen } from './ui/onboarding.js';
import { tourOverlay, TOUR } from './ui/tour.js';
import { createNotifier } from './ui/notify.js';
import { createPush, PushError } from './ui/push.js';
import { doneLine, clearedLine } from './ui/sarge.js';
import { displayPoints } from './core/points.js';
import { tierPrice } from './core/prizes.js';

const params = new URLSearchParams(location.search);
const TABS = ['hq', 'chores', 'favours', 'squad'];
const root = document.getElementById('root');
const push = createPush();
const notify = createNotifier({ pushOn: () => push.enabled });

const ui = {
  tab: TABS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'hq',
  sheet: null, justDone: null, photos: {}, confirmDelete: null, nameDraft: null,
  capture: '', listening: false,
  choreForm: { title: '', every: 1, unit: 'week', rotate: true, firstUp: null }, choreError: null,
  favourForm: { title: '', offer: '' }, favourError: null,
  prizeDraft: '', prizeError: null, prizeTier: CONFIG.prizes.defaultTier,
  onboarding: { name: '', code: (params.get('join') ?? '').toUpperCase(), mode: params.get('join') ? 'join' : 'start', error: null, busy: false },
  tour: null, tourDismissed: false,
  accountConflict: false, confirmSignOut: false, confirmLeave: false,
};
let state = null;
let game = null;
let unwatch = null;

/* ---------------- data ---------------- */

async function makeDb() {
  if (params.has('emulator')) {
    const sdk = await import('./vendor/firebase.js');
    return createFirebaseDb(sdk, { apiKey: 'demo-key', projectId: 'demo-chore-warfare', authDomain: 'localhost' },
      { emulator: { host: location.hostname, firestorePort: 8085, authPort: 9099 } });
  }
  if (firebaseConfig && !params.has('demo')) {
    const sdk = await import('./vendor/firebase.js');
    const local = ['localhost', '127.0.0.1'].includes(location.hostname);
    return createFirebaseDb(sdk, local ? firebaseConfig : { ...firebaseConfig, authDomain: location.host });
  }
  let uid = localStorage.getItem('cw.demoUid');
  if (!uid) { uid = `demo-${Math.random().toString(36).slice(2, 10)}`; localStorage.setItem('cw.demoUid', uid); }
  return createMemoryStore({ persistKey: 'cw.demo', storage: localStorage }).as(uid);
}

const AUTH_MESSAGES = {
  'auth/operation-not-allowed': 'Google sign-in isn\u2019t switched on yet.',
  'auth/unauthorized-domain': 'Google sign-in isn\u2019t set up for this address yet.',
  'auth/network-request-failed': 'Couldn\u2019t reach Google. Check your connection.',
  'auth/web-storage-unsupported': 'This browser is blocking what sign-in needs. Try another browser.',
  'auth/provider-already-linked': 'You\u2019re already saved to Google.',
  'auth/too-many-requests': 'Too many tries. Give it a minute.',
};

function friendly(e) {
  if (e instanceof GameError || e instanceof PushError) return e.message;
  if (AUTH_MESSAGES[e?.code]) return AUTH_MESSAGES[e.code];
  if (e?.code === 'unavailable') return 'You\u2019re offline. It\u2019ll sync when you\u2019re back.';
  if (e?.code === 'permission-denied') return 'HQ said no to that. Reload and try again?';
  return 'That didn\u2019t work. Try again?';
}

async function run(fn, { sound = true } = {}) {
  try { return await fn(); } catch (e) {
    console.error(e);
    if (sound) feel('oops');
    toast(friendly(e));
    return undefined;
  }
}

function startWatching() {
  unwatch?.();
  unwatch = game.watch((s) => {
    const prev = state;
    state = s;
    if (!s.household) { state = null; render(); return; }
    notify.check(prev, s);
    if (!s.tourDone && ui.tour === null && !ui.tourDismissed) ui.tour = 0;
    render();
  }, (e) => { console.error(e); toast(friendly(e)); });
  housekeeping();
}

let lastHousekeeping = 0;
async function housekeeping() {
  if (!game?.hid || Date.now() - lastHousekeeping < 60_000) return;
  lastHousekeeping = Date.now();
  await run(async () => {
    await game.removeExampleMission();
    await game.openBank();
    const made = await game.ensureRepeats();
    const { winners, newPasses } = await game.settleWeek();
    for (const pid of newPasses) push.event('won', pid);
    if (made) toast(`Repeating chores are back: ${made} new mission${made === 1 ? '' : 's'}.`);
    return winners;
  }, { sound: false });
}
setInterval(housekeeping, 5 * 60_000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) housekeeping(); });

/* ---------------- actions ---------------- */

const findMission = (id) => state?.missions.find(m => m.id === id);

const act = {
  async onboard() {
    const o = ui.onboarding;
    if (o.busy) return;
    o.error = null;
    if (!o.name.trim()) { o.error = 'Pick a name first.'; render(); return; }
    o.busy = true; render();
    try {
      if (o.mode === 'join') await game.joinHousehold({ code: o.code, playerName: o.name });
      else await game.createHousehold({ playerName: o.name });
      feel('cleared');
      history.replaceState(null, '', location.pathname + (params.has('demo') ? '?demo' : params.has('emulator') ? '?emulator' : '') + '#hq');
      ui.tab = 'hq';
      startWatching();
    } catch (e) {
      console.error(e);
      o.error = friendly(e);
      feel('oops');
    } finally { o.busy = false; render(); }
  },

  async complete(m, from, { close = false } = {}) {
    feel('done');
    floatPoints(displayPoints(m, state.now), from);
    ui.justDone = m.id;
    if (close) ui.sheet = null;
    render();
    const r = await run(() => game.complete(m.id));
    if (!r) return;
    push.event('scored', m.id);
    if (r.choreCleared) { confetti(); feel('cleared'); toast(`+${r.earned.total} \u00b7 ${clearedLine(Date.now())}`); }
    else {
      const extra = r.earned.parts.filter(p => p.type !== 'base').map(p => p.type).join(', ');
      toast(`+${r.earned.total}${extra ? ` (${extra} bonus)` : ''} \u00b7 ${r.pending ? 'Waiting for a thumbs-up.' : doneLine(Date.now())}`, 1800);
    }
  },

  async completeWithPhoto(m, file) {
    if (!file) return;
    feel('done');
    ui.sheet = null; render();
    const photo = await run(() => compressPhoto(file));
    if (!photo) return;
    const r = await run(() => game.complete(m.id, { photo }));
    if (r) { push.event('scored', m.id); toast(`+${r.earned.total} \u00b7 Photo sent. Waiting for a thumbs-up.`); }
  },

  async claim(m) { feel('claim'); ui.sheet = null; render(); await run(() => game.claim(m.id)); },
  async unclaim(m) { feel('tap'); ui.sheet = null; render(); await run(() => game.unclaim(m.id)); },
  async edit(m, patch) { feel('tap'); await run(() => game.editMission(m.id, patch)); },
  async deleteMission(m) {
    if (ui.confirmDelete !== m.id) { ui.confirmDelete = m.id; render(); return; }
    ui.confirmDelete = null; ui.sheet = null; render();
    await run(() => game.deleteMission(m.id));
  },
  async usePass(m) {
    feel('pass'); ui.sheet = null; render();
    if (await run(() => game.usePass(m.id))) toast('Pass used. That one\u2019s back on the board.');
  },
  async approve(m) { feel('done'); ui.sheet = null; render(); const done = await run(() => game.approve(m.id)); if (done) toast('Approved. Photo deleted.'); },
  async challenge(m) {
    feel('tap'); ui.sheet = null; render();
    const r = await run(() => game.challenge(m.id));
    if (r) toast(r === 'redo' ? 'Challenge upheld. It\u2019s back on the board.' : 'Challenge sent. The squad will vote.');
  },
  async vote(m, choice) {
    feel('tap'); ui.sheet = null; render();
    const r = await run(() => game.vote(m.id, choice));
    if (r === 'redo') toast('The squad says redo. Points returned.');
    else if (r === 'fair') toast('The squad says fair. Points stay.');
    else if (r) toast('Vote counted.');
  },
  async loadPhoto(id) {
    ui.photos[id] = null;
    const data = await run(() => game.photo(id), { sound: false });
    ui.photos[id] = data ?? null;
    render();
  },

  async capture(text) {
    const t = (text ?? ui.capture).trim();
    if (!t) return;
    feel('claim');
    ui.capture = '';
    render();
    const r = await run(() => game.captureChore(t));
    if (r) toast('On the board. Tap it to tweak effort and dread.');
  },
  voice() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { toast('Voice isn\u2019t available in this browser. Type it instead.'); return; }
    if (ui.listening) return;
    const rec = new SR();
    rec.lang = navigator.language || 'en-NZ';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    ui.listening = true; feel('tap'); render();
    rec.onresult = (e) => { const said = e.results[0][0].transcript; ui.capture = said; act.capture(said); };
    rec.onerror = () => toast('Didn\u2019t catch that. Try again?');
    rec.onend = () => { ui.listening = false; render(); };
    rec.start();
  },

  async addRepeat() {
    const f = ui.choreForm;
    ui.choreError = null;
    if (!f.title.trim()) { ui.choreError = 'What needs doing?'; render(); return; }
    feel('claim');
    const r = await run(() => game.captureChore(f.title, { repeat: { every: f.every, unit: f.unit }, rotate: f.rotate && state.members.length > 1, firstUp: f.firstUp ?? state.uid }));
    if (r) { f.title = ''; toast('On repeat. This round\u2019s on the board.'); render(); }
  },
  async pauseRepeat(id, paused) { feel('tap'); await run(() => game.setChorePaused(id, paused)); },
  async deleteRepeat(id) {
    if (ui.confirmDelete !== id) { ui.confirmDelete = id; render(); return; }
    ui.confirmDelete = null;
    await run(() => game.deleteChore(id));
  },

  async askFavour() {
    const f = ui.favourForm;
    ui.favourError = null;
    if (!f.title.trim()) { ui.favourError = 'What\u2019s the favour?'; render(); return; }
    if (!f.offer.trim()) { ui.favourError = 'Offer something in return. It\u2019s only fair.'; render(); return; }
    feel('favour');
    const id = await run(() => game.askFavour(f));
    if (id) push.event('favour', id);
    if (id) { f.title = ''; f.offer = ''; toast('Favour posted. The squad can see it.'); render(); }
  },
  async addPrize() {
    ui.prizeError = null;
    if (!ui.prizeDraft.trim()) { ui.prizeError = 'Name the prize first.'; render(); return; }
    feel('tap');
    if (await run(() => game.addPrize(ui.prizeDraft, tierPrice(ui.prizeTier)))) { ui.prizeDraft = ''; toast('In the shop. Worth saving up for.'); render(); }
  },
  async removePrize(p) { feel('tap'); await run(() => game.removePrize(p.id)); },
  async setPrizePrice(p, price) { feel('tap'); await run(() => game.setPrizePrice(p.id, price)); },
  async buyPrize(p) {
    feel('cleared');
    const b = await run(() => game.buyPrize(p.id));
    if (b) { confetti(); toast(`Bought: ${b.text}. Enjoy the spoils.`); }
  },
  async hadPrize(b) {
    feel('favour');
    if (await run(() => game.hadPrize(b.id))) toast('Spoils enjoyed. Back to it.');
  },
  async refundPrize(b) {
    feel('tap');
    if (await run(() => game.refundPrize(b.id))) toast(`Handed back. ${b.price} points back in the bank.`);
  },
  async collectPrize(pass, i) {
    feel('favour');
    if (await run(() => game.collectPrize(pass.id, i))) toast('Enjoy the spoils.');
  },
  async favour(f, action) {
    feel(action === 'settle' || action === 'done' ? 'favour' : 'tap');
    if (!(await run(async () => { await game.favour(f.id, action); return true; }))) return;
    if (action === 'take' || action === 'done') push.event('favour', f.id);
    if (action === 'take') toast('You\u2019re on it. Hit Done it when it\u2019s done.');
    if (action === 'settle') toast('Square! Thanks for paying up.');
  },

  async ceasefire(days) { feel('pass'); if (await run(() => game.callCeasefire(days))) toast('Ceasefire called. Rest up, soldier.'); },
  async endCeasefire() { feel('claim'); if (await run(async () => { await game.endCeasefire(); return true; })) toast('Welcome back.'); },
  async rename() {
    if (ui.nameDraft === null) return;
    feel('tap');
    if (await run(async () => { await game.rename(ui.nameDraft); return true; })) { ui.nameDraft = null; toast('Name updated.'); }
  },
  async verification(on) {
    feel('tap');
    if (await run(() => game.setVerification(on))) toast(on ? 'Proof photos on for the whole squad.' : 'Proof photos off for the whole squad.');
  },
  async notifications(on) {
    if (push.available) {
      const ok = await run(() => (on ? push.enable() : push.disable()));
      if (ok && on) toast('Notifications on. Max 2 a day, never nagging.');
    } else await notify.setEnabled(on);
    render();
  },

  /* ---------- account ---------- */
  async googleLink() {
    feel('tap');
    await run(() => game.db.googleLink());       // leaves the page; comes back signed in
  },
  async googleSignIn() {
    feel('tap');
    await run(() => game.db.googleSignIn());
  },
  async googleSwitch() {
    feel('tap');
    // Either switches now (then reload as that player) or leaves for Google sign-in.
    if (await run(() => game.db.switchToGoogle())) location.reload();
  },
  cancelSwitch() { ui.accountConflict = false; render(); },
  async signOut() {
    if (!ui.confirmSignOut) { ui.confirmSignOut = true; render(); return; }
    feel('tap');
    await push.disable().catch(() => {});
    if (await run(async () => { await game.db.signOut(); return true; })) location.replace(location.pathname);
  },
  async leaveSquad() {
    if (!ui.confirmLeave) { ui.confirmLeave = true; render(); return; }
    feel('tap');
    const squad = state?.household?.name ?? 'the squad';
    unwatch?.(); unwatch = null;
    if (await run(() => game.leaveHousehold())) {
      state = null; ui.confirmLeave = false; ui.tab = 'hq';
      history.replaceState(null, '', location.pathname + (params.has('demo') ? '?demo' : params.has('emulator') ? '?emulator' : ''));
      toast(`You\u2019ve left ${squad}. Start a new squad or join another.`);
      render();
    } else {
      ui.confirmLeave = false;
      startWatching();
    }
  },
  async shareInvite() {
    const link = `${location.origin}/?join=${state.household.code}`;
    const text = `Join my Chore Warfare squad! Code ${state.household.code}`;
    feel('tap');
    if (navigator.share) { try { await navigator.share({ title: 'Chore Warfare', text, url: link }); return; } catch { /* cancelled */ } }
    try { await navigator.clipboard.writeText(`${text}: ${link}`); toast('Invite link copied.'); } catch { toast(`Your code is ${state.household.code}`); }
  },

  tourStep(n) { ui.tour = n; if (TOUR[n].tab !== ui.tab) setTab(TOUR[n].tab, false); render(); },
  async endTour() {
    ui.tour = null; ui.tourDismissed = true;
    setTab('hq', false); render();
    await run(() => game.markTourDone(), { sound: false });
  },
  replayTour() { ui.tourDismissed = false; act.tourStep(0); },
};

async function compressPhoto(file) {
  const { photoMaxSide, photoMaxBytes } = CONFIG.verification;
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, photoMaxSide / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  for (let q = 0.7; q >= 0.25; q -= 0.15) {
    const url = c.toDataURL('image/jpeg', q);
    if (url.length * 0.75 <= photoMaxBytes) return url;
  }
  throw new GameError('photo-too-big', 'That photo is too big. Try another.');
}

/* ---------------- routing + render ---------------- */

function setTab(tab, focus = true) {
  ui.tab = tab;
  ui.confirmDelete = null;
  ui.confirmLeave = false;
  if (location.hash !== `#${tab}`) history.replaceState(null, '', `#${tab}`);
  if (focus) { render(); window.scrollTo(0, 0); document.getElementById('main')?.focus({ preventScroll: true }); }
}
window.addEventListener('hashchange', () => { const t = location.hash.slice(1); if (TABS.includes(t)) setTab(t); });

const go = {
  /** Open the Squad tab at the prizes card. */
  prizes() {
    history.pushState(null, '', '#squad');
    setTab('squad');
    requestAnimationFrame(() => {
      const card = document.querySelector('[data-tour="prizes"]');
      card?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      document.getElementById('prize-new')?.focus({ preventScroll: true });
    });
  },
  sheet(s) { ui.sheet = s; ui.confirmDelete = null; render(); if (s) requestAnimationFrame(() => document.querySelector('.sheet')?.focus()); },
};

function dock(ctx) {
  const counts = {
    hq: state.missions.filter(m => (m.status === 'pending' && m.completedBy !== state.uid && !m.proof.approvals.includes(state.uid))
      || (m.status === 'disputed' && m.completedBy !== state.uid && !m.challenge.votes[state.uid])).length,
    favours: state.favours.filter(f => (f.status === 'open' && f.from !== state.uid) || (f.status === 'done' && f.from === state.uid)).length,
  };
  const labels = { hq: 'HQ', chores: 'Chores', favours: 'Favours', squad: 'Squad' };
  const icons = { hq: 'hq', chores: 'repeat', favours: 'favour', squad: 'squad' };
  return el('div', { class: 'dock' },
    ui.tab === 'hq' && el('form', { class: 'capture', 'data-tour': 'capture', 'aria-label': 'Add a chore', onSubmit: (e) => { e.preventDefault(); act.capture(); } },
      el('label', { for: 'capture-input', class: 'visually-hidden' }, 'New chore'),
      el('input', { id: 'capture-input', class: 'input', value: ui.capture, autocomplete: 'off', maxlength: String(CONFIG.missions.titleMaxLength),
        placeholder: ui.listening ? 'Listening\u2026' : 'What needs doing?', onInput: (e) => { ui.capture = e.target.value; } }),
      ui.capture.trim()
        ? el('button', { class: 'btn btn--go', type: 'submit', 'aria-label': 'Add chore' }, icon('send'))
        : el('button', { class: 'btn btn--sky', type: 'button', 'aria-label': 'Say a chore', 'aria-pressed': String(ui.listening), onClick: () => act.voice() }, icon('mic'))),
    el('nav', { class: 'nav', 'aria-label': 'Main' }, TABS.map(t => el('a', {
      href: `#${t}`, 'aria-current': ui.tab === t ? 'page' : null,
    }, icon(icons[t], 26), labels[t], counts[t] ? el('span', { class: 'badge', 'aria-label': `${counts[t]} need you` }, counts[t]) : null))));
}

function render() {
  const active = document.activeElement;
  const focusId = active?.id;
  const sel = focusId && typeof active.selectionStart === 'number' ? [active.selectionStart, active.selectionEnd] : null;

  const ctx = {
    state, ui, game, act, go, notify, push, rerender: render,
    get account() { return game?.db.kind === 'firebase' ? game.db.account() : null; },
    get demoNote() { return game?.db.kind === 'memory' ? el('p', { class: 'demo-note' }, 'Demo mode: everything is saved on this device only.') : null; },
  };

  const nodes = [];
  if (!game) nodes.push(el('main', { id: 'main', class: 'app app--bare' }, el('p', {}, 'Loading\u2026')));
  else if (!state) nodes.push(onboardingScreen(ctx));
  else {
    const screen = { hq: hqScreen, chores: choresScreen, favours: favoursScreen, squad: squadScreen }[ui.tab];
    nodes.push(screen(ctx), dock(ctx));
    if (ui.sheet) {
      const inner = ui.sheet.type === 'credits' ? creditsSheet(ctx) : missionSheet(ctx, findMission(ui.sheet.id));
      inner.tabIndex = -1;
      nodes.push(el('div', {
        class: 'scrim', onClick: (e) => { if (e.target === e.currentTarget) go.sheet(null); },
        onKeydown: (e) => { if (e.key === 'Escape') go.sheet(null); },
      }, inner));
    }
    if (ui.tour !== null && !ui.sheet) nodes.push(...tourOverlay(ctx, ui.tour));
  }
  root.replaceChildren(...nodes);
  ui.justDone = null;

  if (focusId && ui.tour === null) {
    const again = document.getElementById(focusId);
    if (again && again !== document.activeElement) {
      again.focus({ preventScroll: true });
      if (sel && typeof again.setSelectionRange === 'function') try { again.setSelectionRange(...sel); } catch { /* not a text field */ }
    }
  }
}

/* ---------------- boot ---------------- */

(async function boot() {
  render();
  try {
    const db = await makeDb();
    game = new Game(db);
    push.attach(game);
    const hid = await game.init();
    const back = db.redirectResult;          // just came back from Google sign-in
    if (back?.done && back.mode === 'link') toast('Saved to Google. Sign in on any phone to get back here.');
    if (back?.done && back.mode === 'signin') {
      toast(hid ? 'Welcome back, soldier.' : 'Signed in. Now start or join a squad.');
      if (!hid) ui.onboarding.name ||= (db.account()?.name ?? '').split(' ')[0].slice(0, CONFIG.household.nameMaxLength);
    }
    if (back?.conflict) { ui.accountConflict = true; ui.tab = 'squad'; }
    if (back?.error) toast(friendly(back.error));
    push.refresh();
    if (hid) startWatching(); else render();
  } catch (e) {
    console.error(e);
    root.replaceChildren(el('main', { class: 'app app--bare' },
      el('h1', { class: 'display' }, 'Chore Warfare'),
      el('p', {}, 'Couldn\u2019t reach HQ. Check your connection and reload.')));
  }
})();
