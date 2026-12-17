// The push pipeline against the emulators: a player's move goes to the
// server, which reads Firestore as that player and decides who to tell.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import * as app from 'firebase/app';
import * as auth from 'firebase/auth';
import * as firestore from 'firebase/firestore';
import { createFirebaseDb } from '../../src/data/firebase-db.js';
import { Game } from '../../src/data/game.js';
import { DAY } from '../../src/core/time.js';
import { createFirestoreReader } from '../../server/firestore-rest.js';
import { createNotifier, NotifyError } from '../../server/notify.js';

const sdk = { ...app, ...auth, ...firestore };
const config = { apiKey: 'demo-key', projectId: 'demo-chore-warfare', authDomain: 'demo-chore-warfare.firebaseapp.com' };
const emulator = { host: '127.0.0.1', firestorePort: 8085, authPort: 9099 };
const dbs = [];
after(async () => { for (const d of dbs) await d.terminate(); });
const clock = { t: Date.now() };

async function device(name) {
  const db = createFirebaseDb(sdk, config, { emulator, name });
  dbs.push(db);
  const g = new Game(db, { now: () => clock.t });
  await g.init();
  return g;
}
const sub = (who) => ({ endpoint: `https://fcm.googleapis.com/fcm/send/${who}`, keys: { p256dh: 'p', auth: 'a' } });

test('moves become notifications for the right people, once, and only for real moves', async () => {
  const sent = [];
  const reader = createFirestoreReader({ projectId: 'demo-chore-warfare', base: 'http://127.0.0.1:8085/v1/projects/demo-chore-warfare/databases/(default)/documents' });
  const notify = createNotifier({ reader, send: async (s, data) => { sent.push({ to: s.endpoint.split('/').pop(), body: data.body }); return 201; }, now: () => clock.t });

  const ari = await device('n-ari');
  const bo = await device('n-bo');
  const cy = await device('n-cy');
  const { code } = await ari.createHousehold({ playerName: 'Ari' });
  await bo.joinHousehold({ code, playerName: 'Bo' });
  await cy.joinHousehold({ code, playerName: 'Cy' });
  for (const [g, n] of [[ari, 'ari'], [bo, 'bo']]) await g.savePushSubscription(sub(n));
  const hid = ari.hid;
  const token = async (g) => g.db.idToken();

  // Bo takes the lead: Ari hears about it (Cy has push off).
  const { missionIds: [oven] } = await ari.captureChore('scrub the oven');
  await bo.complete(oven);
  assert.equal(await notify(await token(bo), { hid, type: 'scored', id: oven }), 1);
  assert.deepEqual(sent.splice(0), [{ to: 'ari', body: 'Bo just took the lead. Your move.' }]);
  assert.equal(await notify(await token(bo), { hid, type: 'scored', id: oven }), 0, 'each move is announced once');

  // Ari can't pretend Bo's move was theirs.
  assert.equal(await notify(await token(ari), { hid, type: 'scored', id: oven }), 0);

  // Favours: posted → the squad; taken and done → the asker.
  const fid = await ari.askFavour({ title: 'Grab milk', offer: 'Coffee on me' });
  assert.equal(await notify(await token(ari), { hid, type: 'favour', id: fid }), 1);
  assert.deepEqual(sent.splice(0), [{ to: 'bo', body: 'Ari needs a favour: Grab milk. Reward: Coffee on me' }]);
  await bo.favour(fid, 'take');
  await notify(await token(bo), { hid, type: 'favour', id: fid });
  await bo.favour(fid, 'done');
  await notify(await token(bo), { hid, type: 'favour', id: fid });
  // Ari's daily cap (2) was used by the lead and the "taken" message.
  assert.deepEqual(sent.splice(0), [{ to: 'ari', body: 'Bo is doing your favour: Grab milk' }]);

  // Outsiders and junk are refused.
  const eve = await device('n-eve');
  await assert.rejects(notify(await token(eve), { hid, type: 'scored', id: oven }), (e) => e instanceof NotifyError && e.status === 403);
  await assert.rejects(notify('not-a-token', { hid, type: 'scored', id: oven }), (e) => e instanceof NotifyError && e.status === 401);
  await assert.rejects(notify(await token(bo), { hid: '../x', type: 'scored', id: oven }), (e) => e.status === 400);
  await assert.rejects(notify(await token(bo), { hid, type: 'launch', id: oven }), (e) => e.status === 400);

  // Next week: the winner hears they won (a new day, so a fresh cap).
  clock.t += 7 * DAY;
  const { winners, newPasses } = await cy.settleWeek();
  assert.deepEqual(winners, [bo.uid]);
  assert.equal(newPasses.length, 1);
  assert.equal(await notify(await token(cy), { hid, type: 'won', id: newPasses[0] }), 1);
  assert.match(sent.splice(0)[0].body, /^You won last week!/);
  assert.deepEqual((await cy.settleWeek()).newPasses, [], 'the pass is only created once');
});
