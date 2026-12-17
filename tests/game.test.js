// Whole-game tests: several players sharing one in-memory "server".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryStore } from '../src/data/memory-db.js';
import { Game } from '../src/data/game.js';
import { CONFIG } from '../src/config.js';
import { weekKey, DAY, HOUR } from '../src/core/time.js';
import { weeklyTotals } from '../src/core/scores.js';

function setup(start = new Date(2026, 11, 16, 10).getTime()) {
  const store = createMemoryStore();
  const clock = { t: start };
  const player = async (uid) => {
    const g = new Game(store.as(uid), { now: () => clock.t });
    await g.init();
    return g;
  };
  return { store, clock, player };
}

async function squad(n = 2) {
  const env = setup();
  const players = [];
  const first = await env.player('p0');
  const { code } = await first.createHousehold({ householdName: 'Flat 4', playerName: 'Ari' });
  players.push(first);
  for (let i = 1; i < n; i++) {
    const p = await env.player(`p${i}`);
    await p.joinHousehold({ code, playerName: `Player ${i}` });
    players.push(p);
  }
  return { ...env, players, code };
}

async function stateOf(g) {
  return new Promise((resolve) => { let done = false; const un = g.watch((s) => { if (!done) { done = true; resolve(s); setTimeout(() => un(), 0); } }); });
}

async function ledger(g) {
  return g.db.query(g.H('ledger'));
}

async function totalsNow(g) {
  const h = await g.db.get(g.H());
  return weeklyTotals(await ledger(g), weekKey(g.now()), h.memberIds);
}

test('create a squad and join by code: a clean board, no example chore', async () => {
  const { players, code } = await squad(2);
  const [a, b] = players;
  assert.equal(a.hid, b.hid);
  assert.match(code, /^[A-Z2-9]{6}$/);
  const s = await stateOf(b);
  assert.equal(s.members.length, 2);
  assert.equal(s.missions.length, 0);
  // First win: add a chore and finish it.
  const { missionIds: [id] } = await b.captureChore('water the plants');
  assert.equal((await b.complete(id)).earned.total, 1); // S × dread 1
  assert.deepEqual(await totalsNow(a), { p0: 0, p1: 1 });
});

test('the old example chore is cleared from existing squads unless it was done', async () => {
  const { players } = await squad(2);
  const [a, b] = players;
  const example = (uid) => ({ choreId: null, choreTitle: 'Quick win', title: 'Put one thing back where it lives', order: 0, effort: 'S', dread: 1,
    status: 'claimed', claimedBy: uid, assigned: true, raided: false, createdAt: 1, openedAt: 1, active: true, doneWeek: null, passedBy: null });
  const ida = await a.db.add(a.H('missions'), example('p0'));
  const idb = await a.db.add(a.H('missions'), example('p1'));
  await b.complete(idb);
  const keep = await a.captureChore('mop the floor');
  assert.equal(await a.removeExampleMission(), 1);
  assert.equal(await a.db.get(a.H(`missions/${ida}`)), null);
  assert.equal((await a.db.get(a.H(`missions/${idb}`))).status, 'done', 'a done one stays: it counts in the scores');
  assert.ok(await a.db.get(a.H(`missions/${keep.missionIds[0]}`)));
  assert.equal(await a.removeExampleMission(), 0);
});

test('a returning player finds their squad again', async () => {
  const { store, clock, players } = await squad(2);
  const again = new Game(store.as('p1'), { now: () => clock.t });
  assert.equal(await again.init(), players[0].hid);
});

test('wrong codes and full squads are refused', async () => {
  const { players, player, code } = await squad(CONFIG.household.maxPlayers);
  const extra = await player('late');
  await assert.rejects(extra.joinHousehold({ code: 'ZZZZZZ', playerName: 'X' }), { code: 'bad-code' });
  await assert.rejects(extra.joinHousehold({ code, playerName: 'X' }), { code: 'full' });
  assert.equal((await players[0].db.get(players[0].H())).memberIds.length, CONFIG.household.maxPlayers);
});

test('a captured chore is one open mission; one tap claims and completes', async () => {
  const { players } = await squad(2);
  const [a, b] = players;
  const { missionIds } = await a.captureChore('clean the kitchen');
  assert.equal(missionIds.length, 1);
  const r = await b.complete(missionIds[0]); // straight from open
  assert.equal(r.earned.total, 6);           // L × dread 2
  assert.equal(r.choreCleared, true);
  await assert.rejects(a.complete(missionIds[0]), { code: 'taken' });
});

test('claiming is first come, first served', async () => {
  const { players } = await squad(2);
  const [a, b] = players;
  const { missionIds } = await a.captureChore('water the plants');
  await a.claim(missionIds[0]);
  await assert.rejects(b.claim(missionIds[0]), { code: 'taken' });
  await assert.rejects(b.complete(missionIds[0]), { code: 'taken' });
  await a.unclaim(missionIds[0]);
  await b.claim(missionIds[0]);
});

test('old open missions can be raided for a bonus', async () => {
  const { players, clock } = await squad(2);
  const [a, b] = players;
  const { missionIds } = await a.captureChore('scoop the litter');
  clock.t += CONFIG.points.raidAfterHours * HOUR;
  const r = await b.complete(missionIds[0]);
  assert.ok(r.earned.parts.some(p => p.type === 'raid'));
});

test('the player in last place gets catch-up points', async () => {
  const { players } = await squad(2);
  const [a, b] = players;
  const big = await a.captureChore('clean the oven');
  for (const id of big.missionIds) await a.complete(id);
  const small = await a.captureChore('water the plants');
  const r = await b.complete(small.missionIds[0]);
  assert.ok(r.earned.parts.some(p => p.type === 'catch-up'));
});

test('the ledger is the source of truth for scores', async () => {
  const { players } = await squad(2);
  const [a, b] = players;
  await a.complete((await a.captureChore('clean the bathroom')).missionIds[0]);
  await b.complete((await a.captureChore('mop the floor')).missionIds[0]);
  const entries = await ledger(a);
  assert.equal(entries.length, 2);
  assert.ok(entries.every(e => e.type === 'mission' && e.weekKey === weekKey(a.now())));
  const s = await stateOf(a);
  assert.equal(s.totals.p0 + s.totals.p1, entries.reduce((t, e) => t + e.points, 0));
});

test('last week\u2019s winner gets one pass, once, and can hand a chore back', async () => {
  const { players, clock } = await squad(2);
  const [a, b] = players;
  const c = await a.captureChore('clean the kitchen');
  await a.complete(c.missionIds[0]);
  clock.t += 7 * DAY;
  assert.deepEqual((await b.settleWeek()).winners, ['p0']);
  await a.settleWeek(); // second device: no duplicate
  const passes = await a.db.query(a.H('passes'));
  assert.equal(passes.length, 1);
  assert.equal(passes[0].validWeek, weekKey(clock.t));

  const weekly = await a.captureChore('take out the bins', { repeat: { every: 1, unit: 'week' }, rotate: true, firstUp: 'p0' });
  const mine = weekly.missionIds[0];
  await assert.rejects(b.usePass(mine), { code: 'no-pass' });
  await a.usePass(mine);
  const another = await a.captureChore('feed the cat', { repeat: { every: 1, unit: 'day' }, rotate: true, firstUp: 'p0' });
  await assert.rejects(a.usePass(another.missionIds[0]), { code: 'no-pass' }, 'one pass per win');
  const m = await a.db.get(a.H(`missions/${mine}`));
  assert.equal(m.status, 'open');
  assert.equal(m.passedBy, 'p0');
  const r = await b.complete(mine);
  assert.ok(r.earned.parts.some(p => p.type === 'pass'));
});

test('passes from an old week can\u2019t be used', async () => {
  const { players, clock } = await squad(2);
  const [a] = players;
  const c = await a.captureChore('dishes');
  await a.complete(c.missionIds[0]);
  clock.t += 7 * DAY;
  await a.settleWeek();
  clock.t += 7 * DAY;
  const x = await a.captureChore('feed the cat', { repeat: { every: 1, unit: 'day' }, rotate: true, firstUp: 'p0' });
  await assert.rejects(a.usePass(x.missionIds[0]), { code: 'no-pass' });
});

test('no winner when nobody scores', async () => {
  const { players, clock } = await squad(2);
  clock.t += 7 * DAY;
  assert.deepEqual((await players[0].settleWeek()).winners, []);
});

test('repeating chores come back on schedule and rotate', async () => {
  const { players, clock } = await squad(3);
  const [a, b, c] = players;
  const { choreId } = await a.captureChore('take out the bins', { repeat: { every: 1, unit: 'week' }, rotate: true, firstUp: 'p0' });
  const first = await a.db.query(a.H('missions'), [['choreId', '==', choreId], ['active', '==', true]]);
  assert.ok(first.every(m => m.claimedBy === 'p0' && m.assigned));

  assert.equal(await b.ensureRepeats(), 0, 'not due yet');
  clock.t += 7 * DAY;
  const made = await b.ensureRepeats();
  assert.equal(made, first.length);
  assert.equal(await c.ensureRepeats(), 0, 'another device does not duplicate');
  const round2 = await a.db.query(a.H('missions'), [['choreId', '==', choreId], ['active', '==', true]]);
  assert.equal(round2.length, first.length, 'last round\u2019s unfinished mission retires instead of piling up');
  assert.ok(round2.every(m => m.claimedBy === 'p1'));

  // p2 calls ceasefire: the rotation skips them
  await c.callCeasefire(2);
  clock.t += DAY;
  await a.db.update(a.H(`chores/${choreId}`), { nextDue: clock.t }); // due again while p2 is away
  await a.ensureRepeats();
  const round3 = await a.db.query(a.H('missions'), [['choreId', '==', choreId], ['active', '==', true]]);
  assert.ok(round3.every(m => m.claimedBy === 'p0'));
});

test('after a long break, a repeating chore comes back once, not ten times', async () => {
  const { players, clock } = await squad(1);
  const [a] = players;
  const { choreId } = await a.captureChore('water the plants', { repeat: { every: 1, unit: 'day' } });
  clock.t += 10 * DAY;
  await a.ensureRepeats();
  const active = await a.db.query(a.H('missions'), [['choreId', '==', choreId], ['active', '==', true]]);
  assert.equal(active.length, 1);
  const chore = await a.db.get(a.H(`chores/${choreId}`));
  assert.ok(chore.nextDue > clock.t);
});

test('paused repeating chores stay quiet', async () => {
  const { players, clock } = await squad(1);
  const [a] = players;
  const { choreId } = await a.captureChore('vacuum', { repeat: { every: 1, unit: 'day' } });
  await a.setChorePaused(choreId, true);
  clock.t += 3 * DAY;
  assert.equal(await a.ensureRepeats(), 0);
  await a.setChorePaused(choreId, false);
  assert.ok(await a.ensureRepeats() > 0);
});

test('favours: the asker offers their own reward', async () => {
  const { players } = await squad(3);
  const [a, b, c] = players;
  const fid = await a.askFavour({ title: 'Pick up my parcel', offer: 'I\u2019ll make you a coffee' });
  await assert.rejects(a.askFavour({ title: 'Something', offer: '' }), { code: 'no-offer' });
  await assert.rejects(a.favour(fid, 'take'), { code: 'not-allowed' });
  await b.favour(fid, 'take');
  await assert.rejects(c.favour(fid, 'take'), { code: 'not-allowed' });
  await b.favour(fid, 'done');
  await a.favour(fid, 'settle');
  assert.equal((await a.db.get(a.H(`favours/${fid}`))).status, 'settled');
  assert.equal((await ledger(a)).length, 0, 'favours pay in the offer, not points');
});

test('ceasefire hands your assigned chores back and is limited', async () => {
  const { players } = await squad(2);
  const [a, b] = players;
  await b.captureChore('take out the bins', { repeat: { every: 1, unit: 'week' }, rotate: true, firstUp: 'p0' });
  await a.callCeasefire(1);
  const mine = await a.db.query(a.H('missions'), [['claimedBy', '==', 'p0'], ['active', '==', true]]);
  assert.equal(mine.length, 0);
  await assert.rejects(a.callCeasefire(1), { code: 'already' });
  await assert.rejects(a.callCeasefire(CONFIG.ceasefire.maxDays + 1), { code: 'bad-days' });
});

test('verification: photo waits for 2 thumbs-up, then is deleted', async () => {
  const { players } = await squad(3);
  const [a, b, c] = players;
  await a.setVerification(true);
  const { missionIds } = await a.captureChore('scrub the oven');
  const r = await a.complete(missionIds[0], { photo: 'data:image/jpeg;base64,AAAA' });
  assert.equal(r.pending, true);
  assert.equal(r.earned.total, 9, 'points land straight away'); // L × dread 3
  assert.ok(await b.photo(missionIds[0]));
  await assert.rejects(a.approve(missionIds[0]), { code: 'own' });
  assert.equal(await b.approve(missionIds[0]), false);
  assert.equal(await c.approve(missionIds[0]), true);
  assert.equal(await b.photo(missionIds[0]), null, 'photo deleted after approval');
  assert.equal((await a.db.get(a.H(`missions/${missionIds[0]}`))).status, 'done');
});

test('verification in a two-player squad needs one thumbs-up', async () => {
  const { players } = await squad(2);
  const [a, b] = players;
  await a.setVerification(true);
  const { missionIds } = await a.captureChore('dishes');
  await a.complete(missionIds[0]);
  assert.equal(await b.approve(missionIds[0]), true);
});

test('a challenge goes to a vote; redo takes the points back and reopens it', async () => {
  const { players } = await squad(4);
  const [a, b, c, d] = players;
  await a.setVerification(true);
  const { missionIds } = await a.captureChore('scrub the oven');
  const id = missionIds[0];
  await a.complete(id, { photo: 'data:image/jpeg;base64,AAAA' });
  assert.equal(await b.challenge(id), 'open');
  await assert.rejects(c.vote(id, 'maybe'), { code: 'bad-vote' });
  assert.equal(await c.vote(id, 'redo'), 'redo'); // 2 of 3 eligible
  assert.deepEqual((await totalsNow(a)).p0, 0);
  const m = await a.db.get(a.H(`missions/${id}`));
  assert.equal(m.status, 'open');
  assert.equal(await a.photo(id), null);
  await assert.rejects(d.challenge(id), { code: 'not-pending' });
});

test('a tied challenge goes to the player who did the chore', async () => {
  const { players } = await squad(3);
  const [a, b, c] = players;
  await a.setVerification(true);
  const { missionIds } = await a.captureChore('scrub the oven');
  await a.complete(missionIds[0]);
  await b.challenge(missionIds[0]);
  assert.equal(await c.vote(missionIds[0], 'fair'), 'fair');
  assert.equal((await totalsNow(a)).p0, 9);
});

test('one challenge per player per week', async () => {
  const { players } = await squad(3);
  const [a, b] = players;
  await a.setVerification(true);
  const missionIds = [(await a.captureChore('clean the bathroom')).missionIds[0], (await a.captureChore('mop the floor')).missionIds[0]];
  await a.complete(missionIds[0]);
  await a.complete(missionIds[1]);
  await b.challenge(missionIds[0]);
  await assert.rejects(b.challenge(missionIds[1]), { code: 'limit' });
});

test('missions can be tweaked or removed before they\u2019re done, not after', async () => {
  const { players } = await squad(1);
  const [a] = players;
  const { missionIds } = await a.captureChore('sort the shed');
  await a.editMission(missionIds[0], { dread: 3, effort: 'L' });
  const r = await a.complete(missionIds[0]);
  assert.equal(r.earned.total, 9);
  await assert.rejects(a.editMission(missionIds[0], { dread: 1 }), { code: 'locked' });
  await assert.rejects(a.deleteMission(missionIds[0]), { code: 'locked' });
});

test('snapshot hides stale favours and shows my usable passes', async () => {
  const { players, clock } = await squad(2);
  const [a] = players;
  await a.askFavour({ title: 'Old one', offer: 'A biscuit' });
  clock.t += (CONFIG.favours.openForDays + 1) * DAY;
  await a.askFavour({ title: 'New one', offer: 'A cuppa' });
  const s = await stateOf(a);
  assert.deepEqual(s.favours.map(f => f.title), ['New one']);
  assert.deepEqual(s.myPasses, []);
});

test('proof photos are one squad-wide setting, and everyone sees who changed it', async () => {
  const { players } = await squad(3);
  const [a, b, c] = players;
  await b.setVerification(true);
  const s = await stateOf(c);
  assert.equal(s.verification, true, 'on for everyone, not just the player who flipped it');
  assert.equal(s.verificationBy, 'p1');
  const { missionIds } = await c.captureChore('scrub the oven');
  assert.equal((await c.complete(missionIds[0], { photo: 'data:image/jpeg;base64,AAAA' })).pending, true);
});

test('turning proof photos off waves through anything waiting, but not a challenge', async () => {
  const { players } = await squad(3);
  const [a, b] = players;
  await a.setVerification(true);
  const [waiting] = (await a.captureChore('scrub the oven')).missionIds;
  const [challenged] = (await a.captureChore('wash the windows')).missionIds;
  await a.complete(waiting, { photo: 'data:image/jpeg;base64,AAAA' });
  await a.complete(challenged, { photo: 'data:image/jpeg;base64,BBBB' });
  await b.challenge(challenged);
  await b.setVerification(false);
  assert.equal((await a.db.get(a.H(`missions/${waiting}`))).status, 'done');
  assert.equal(await a.photo(waiting), null, 'photo deleted');
  assert.equal((await a.db.get(a.H(`missions/${challenged}`))).status, 'disputed', 'the vote still happens');
  assert.ok(await a.photo(challenged));
});

test('prize shop: the squad adds priced prizes, anyone buys with saved-up points', async () => {
  const { players, clock } = await squad(2);
  const [a, b] = players;
  const [small, medium, big] = CONFIG.prizes.tiers.map(t => t.price);
  await a.addPrize('  Picks the takeaway ', small);
  await b.addPrize('Breakfast in bed', big);
  await b.addPrize('Chooses the movie'); // default tier
  await assert.rejects(b.addPrize('picks the takeaway'), { code: 'dupe' });
  await assert.rejects(a.addPrize('   '), { code: 'empty' });
  await assert.rejects(a.addPrize('Odd price', 37), { code: 'price' });
  let s = await stateOf(b);
  assert.deepEqual(s.prizes.map(p => [p.text, p.price]), [['Picks the takeaway', small], ['Chooses the movie', medium], ['Breakfast in bed', big]], 'cheapest first');
  const movie = s.prizes[1];
  await a.setPrizePrice(movie.id, small);
  await b.removePrize((await stateOf(b)).prizes.find(p => p.text === 'Chooses the movie').id);
  for (let i = 0; i < CONFIG.prizes.max - 2; i++) await a.addPrize(`Prize ${i}`);
  await assert.rejects(a.addPrize('one too many'), { code: 'limit' });
  for (let i = 0; i < CONFIG.prizes.max - 2; i++) await a.removePrize((await stateOf(a)).prizes.find(p => p.text === `Prize ${i}`).id);

  s = await stateOf(a);
  const takeaway = s.prizes.find(p => p.price === small);
  assert.equal(s.balance, 0);
  await assert.rejects(a.buyPrize(takeaway.id), { code: 'short' });

  // Earn across two weeks: points carry over.
  let earnedA = 0;
  while (earnedA < small / 2) earnedA += (await a.complete((await a.captureChore('scrub the oven')).missionIds[0])).earned.total;
  clock.t += 7 * DAY;
  while (earnedA < small) earnedA += (await a.complete((await a.captureChore('scrub the oven')).missionIds[0])).earned.total;
  s = await stateOf(a);
  assert.equal(s.balance, earnedA, 'last week\u2019s points are still in the bank');
  const weekly = s.totals[a.uid];

  const bought = await a.buyPrize(takeaway.id);
  assert.equal(bought.left, earnedA - small);
  s = await stateOf(b);
  assert.equal(s.totals[a.uid], weekly, 'spending never lowers the weekly score');
  assert.equal(s.buys.length, 1);
  assert.equal(s.buys[0].uid, a.uid);
  assert.equal((await stateOf(a)).balance, earnedA - small);
  await assert.rejects(b.hadPrize(bought.id), { code: 'not-yours' });

  // Refund before you've had it; then buy again and tick it off.
  await a.refundPrize(bought.id);
  assert.equal((await stateOf(a)).balance, earnedA);
  const again = await a.buyPrize(takeaway.id);
  await a.hadPrize(again.id);
  await assert.rejects(a.refundPrize(again.id), { code: 'had' });
  assert.equal((await stateOf(a)).buys.length, 0, 'had prizes leave the list');
  assert.equal((await stateOf(a)).balance, earnedA - small);

  // The winner still gets the pass, without prizes attached.
  clock.t += 7 * DAY;
  await b.settleWeek();
  const [pass] = await a.db.query(a.H('passes'));
  assert.equal(pass.uid, a.uid);
  assert.equal(pass.prizes, undefined);
});

test('prize shop: a redo takes the points back out of the bank, and old households open their bank from the ledger', async () => {
  const { players, store } = await squad(3);
  const [a, b, c] = players;
  await b.setVerification(true);
  const mid = (await a.captureChore('scrub the oven')).missionIds[0];
  const { earned } = await a.complete(mid);
  assert.equal((await stateOf(a)).balance, earned.total);
  await b.challenge(mid);
  await b.vote(mid, 'redo');
  await c.vote(mid, 'redo');
  assert.equal((await stateOf(a)).balance, 0);
  await b.setVerification(false);

  // A household from before the shop: no running totals yet.
  await a.complete((await a.captureChore('scrub the oven')).missionIds[0]);
  const raw = store.as('p0');
  await raw.update(a.H(), { 'members.p0.earned': null, 'members.p0.spent': null });
  assert.equal(await a.openBank(), true);
  assert.equal(await a.openBank(), false, 'only once');
  assert.equal((await stateOf(a)).balance, earned.total);
  const h = await a.db.get(a.H());
  assert.equal(h.members.p0.spent, 0);
});

test('prizes saved before prices existed cost the default tier', async () => {
  const { players } = await squad(1);
  const [a] = players;
  await a.db.update(a.H(), { 'settings.prizes': [{ id: 'old', text: 'Old prize', by: 'p0', at: 1 }] });
  const s = await stateOf(a);
  assert.equal(s.prizes[0].price, CONFIG.prizes.tiers.find(t => t.key === CONFIG.prizes.defaultTier).price);
});

test('leaving the squad: chores and favours go back, and you can rejoin with the code', async () => {
  const { players, code, store, clock } = await squad(3);
  const [a, b, c] = players;
  const claimed = (await c.captureChore('scrub the oven')).missionIds[0];
  await c.claim(claimed);
  await c.complete((await c.captureChore('clean the bathroom')).missionIds[0]);
  const fAsk = await c.askFavour({ title: 'Grab milk', offer: 'Coffee' });
  const fTake = await a.askFavour({ title: 'Post a parcel', offer: 'Biscuits' });
  await c.favour(fTake, 'take');
  // A's mission waits for 2 thumbs-up; C gave one, then leaves.
  await a.setVerification(true);
  const waiting = (await a.captureChore('mop the floor')).missionIds[0];
  await a.complete(waiting);
  await c.approve(waiting);

  assert.equal(await c.leaveHousehold(), true);
  assert.equal(c.hid, null);
  const h = await a.db.get(a.H());
  assert.deepEqual(h.memberIds, ['p0', 'p1']);
  assert.equal(h.members.p2, undefined);
  const m = await a.db.get(a.H(`missions/${claimed}`));
  assert.equal(m.status, 'open');
  assert.equal(m.claimedBy, null);
  assert.equal((await a.db.get(a.H(`favours/${fAsk}`))).status, 'cancelled');
  assert.equal((await a.db.get(a.H(`favours/${fTake}`))).status, 'open');
  const w = await a.db.get(a.H(`missions/${waiting}`));
  assert.deepEqual([w.status, w.proof.needs, w.proof.approvals], ['pending', 1, []], 'now needs the one other player');
  await b.approve(waiting);
  assert.equal((await a.db.get(a.H(`missions/${waiting}`))).status, 'done');

  const s = await stateOf(a);
  assert.deepEqual(s.members.map(x => x.uid), ['p0', 'p1']);
  assert.equal(s.totals.p2, undefined, 'off the scoreboard');
  assert.equal((await a.db.query(a.H('ledger'), [['uid', '==', 'p2']])).length, 1, 'history stays');

  // Fresh start for the leaver.
  const again = new Game(store.as('p2'), { now: () => clock.t });
  assert.equal(await again.init(), null);
  await again.joinHousehold({ code, playerName: 'Back again' });
  assert.equal((await a.db.get(a.H())).memberIds.length, 3);
});

test('leaving a pending mission of your own waves it through', async () => {
  const { players } = await squad(2);
  const [a, b] = players;
  await a.setVerification(true);
  const mid = (await b.captureChore('mop the floor')).missionIds[0];
  await b.complete(mid, { photo: 'data:image/jpeg;base64,AAAA' });
  await b.leaveHousehold();
  assert.equal((await a.db.get(a.H(`missions/${mid}`))).status, 'done');
  assert.equal(await a.db.get(a.H(`proofs/${mid}`)), null);
});
