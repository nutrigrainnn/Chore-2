// Google accounts against the Auth emulator: saving an anonymous player to
// Google keeps everything; a Google account that already has a player can be
// switched to instead.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import * as app from 'firebase/app';
import * as auth from 'firebase/auth';
import * as firestore from 'firebase/firestore';
import { createFirebaseDb } from '../../src/data/firebase-db.js';
import { Game } from '../../src/data/game.js';

const sdk = { ...app, ...auth, ...firestore };
const config = { apiKey: 'demo-key', projectId: 'demo-chore-warfare', authDomain: 'demo-chore-warfare.firebaseapp.com' };
const emulator = { host: '127.0.0.1', firestorePort: 8085, authPort: 9099 };
const dbs = [];
after(async () => { for (const d of dbs) await d.terminate(); });

async function device(name) {
  const db = createFirebaseDb(sdk, config, { emulator, name });
  dbs.push(db);
  const g = new Game(db);
  await g.init();
  return g;
}
// The Auth emulator accepts an unsigned Google ID token.
const SAM = `g-sam-${Date.now()}`;
const SAM_EMAIL = `${SAM}@example.com`;
const googleCred = (sub, email) => auth.GoogleAuthProvider.credential(JSON.stringify({ sub, email, email_verified: true, name: 'Sam Test' }));

test('save to Google keeps the player; a new phone gets back in', async () => {
  const phone1 = await device('acct-phone1');
  assert.equal(phone1.db.account().anonymous, true);
  await phone1.createHousehold({ playerName: 'Sam' });
  const uid = phone1.uid;
  assert.deepEqual(await phone1.db.linkCredential(googleCred(SAM, SAM_EMAIL)), { done: true });
  const a = phone1.db.account();
  assert.equal(a.anonymous, false);
  assert.equal(a.google, true);
  assert.equal(a.email, SAM_EMAIL);
  assert.equal(phone1.uid, uid, 'same player after linking');

  const phone2 = await device('acct-phone2');
  assert.equal(await phone2.init(), null, 'a fresh phone starts with no squad');
  await phone2.db.linkCredential(googleCred(SAM, SAM_EMAIL)).then(r => assert.deepEqual(r, { conflict: true }));
  assert.equal(phone2.db.canSwitch, true);
  await phone2.db.switchToGoogle();
  assert.equal(phone2.uid, uid, 'signed in as the saved player');
  assert.equal(await phone2.init(), phone1.hid, 'and back in the same squad');
});

test('push subscriptions are saved per device and can be removed', async () => {
  const g = await device('acct-push');
  await g.createHousehold({ playerName: 'Pip' });
  const sub = (n) => ({ endpoint: `https://fcm.googleapis.com/fcm/send/device${n}`, keys: { p256dh: 'p', auth: 'a' } });
  await g.savePushSubscription(sub(1));
  await g.savePushSubscription(sub(2));
  await g.savePushSubscription(sub(1));
  let doc = await g.db.get(g.H(`push/${g.uid}`));
  assert.equal(Object.keys(doc.subs).length, 2);
  await g.removePushSubscription(sub(1).endpoint);
  doc = await g.db.get(g.H(`push/${g.uid}`));
  assert.deepEqual(Object.values(doc.subs).map(s => s.endpoint), [sub(2).endpoint]);
});
