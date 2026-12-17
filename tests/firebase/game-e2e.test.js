// The real game code against the Firebase emulators, with security rules on:
// two players on separate "devices" play a short game.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import * as app from 'firebase/app';
import * as auth from 'firebase/auth';
import * as firestore from 'firebase/firestore';
import { createFirebaseDb } from '../../src/data/firebase-db.js';
import { Game } from '../../src/data/game.js';
import { DAY } from '../../src/core/time.js';

const sdk = { ...app, ...auth, ...firestore };
const config = { apiKey: 'demo-key', projectId: 'demo-chore-warfare', authDomain: 'demo-chore-warfare.firebaseapp.com' };
const emulator = { host: '127.0.0.1', firestorePort: 8085, authPort: 9099 };
const dbs = [];
const clock = { t: Date.now() };

async function device(name) {
  const db = createFirebaseDb(sdk, config, { emulator, name });
  dbs.push(db);
  const g = new Game(db, { now: () => clock.t });
  await g.init();
  return g;
}

after(async () => { for (const d of dbs) await d.terminate(); });

test('two players play a game through Firebase with the rules on', async () => {
  const ari = await device('ari');
  const bo = await device('bo');
  assert.notEqual(ari.uid, bo.uid);

  const { code } = await ari.createHousehold({ householdName: 'Flat 4', playerName: 'Ari' });
  await bo.joinHousehold({ code, playerName: 'Bo' });

  const seen = await new Promise((resolve, reject) => {
    const un = bo.watch((s) => { if (s.members?.length === 2) { setTimeout(un, 0); resolve(s); } }, reject);
  });
  assert.deepEqual(seen.members.map(m => m.name).sort(), ['Ari', 'Bo']);

  const { missionIds } = await ari.captureChore('clean the kitchen');
  await bo.claim(missionIds[0]);
  await assert.rejects(ari.claim(missionIds[0]), { code: 'taken' });
  const r = await bo.complete(missionIds[0]);
  assert.equal(r.earned.total, 6); // L × dread 2
  await ari.complete((await ari.captureChore('clean the bathroom')).missionIds[0]);

  const fid = await bo.askFavour({ title: 'Grab milk', offer: 'I\u2019ll do your dishes' });
  await ari.favour(fid, 'take');

  await ari.captureChore('take out the bins', { repeat: { every: 1, unit: 'week' }, rotate: true, firstUp: ari.uid });

  await bo.addPrize('Picks the takeaway', 20);

  // Proof photos: squad-wide; switching off waves through what's waiting.
  await bo.setVerification(true);
  const oven = (await ari.captureChore('scrub the oven')).missionIds[0];
  assert.equal((await ari.complete(oven, { photo: 'data:image/jpeg;base64,AAAA' })).pending, true);
  await bo.setVerification(false);
  assert.equal((await ari.db.get(ari.H(`missions/${oven}`))).status, 'done');

  clock.t += 7 * DAY;
  assert.deepEqual((await bo.settleWeek()).winners, [ari.uid]);
  const [pass] = await ari.db.query(ari.H('passes'), [['uid', '==', ari.uid]]);
  assert.equal(pass.validWeek > pass.wonWeek, true);

  // Prize shop: last week's points are still there to spend.
  const shop = (await ari.db.get(ari.H())).settings.prizes;
  await assert.rejects(bo.buyPrize(shop[0].id), { code: 'short' });
  await ari.complete((await ari.captureChore('clean the garage')).missionIds[0]);
  const bought = await ari.buyPrize(shop[0].id);
  assert.equal(bought.price, 20);
  await assert.rejects(bo.hadPrize(bought.id), { code: 'not-yours' });
  await ari.hadPrize(bought.id);
  assert.ok(await ari.ensureRepeats() > 0);

  // Bo leaves: their claimed mission goes back, and they're out of the squad.
  const left = (await bo.captureChore('mop the floor')).missionIds[0];
  await bo.claim(left);
  await bo.leaveHousehold();
  assert.equal((await ari.db.get(ari.H(`missions/${left}`))).status, 'open');
  assert.deepEqual((await ari.db.get(ari.H())).memberIds, [ari.uid]);
  await assert.rejects(bo.db.query(`households/${ari.hid}/missions`, []), { code: 'permission-denied' });
  assert.equal(await bo.init(), null);
  await bo.joinHousehold({ code, playerName: 'Bo' });
  assert.equal((await ari.db.get(ari.H())).memberIds.length, 2);

  const again = await device('ari-again');
  assert.equal(again.uid === ari.uid, false, 'a new device is a new anonymous player');
});
