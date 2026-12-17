// Security rules, checked against the Firestore emulator (npm run test:rules).
import { test, before, after } from 'node:test';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, collection, getDocs, writeBatch } from 'firebase/firestore';

let env;
const HID = 'house1';
const member = (name, colour = 'sky') => ({ name, colour, joinedAt: 1, ceasefireUntil: 0, ceasefires: [], challenges: [] });

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-chore-warfare',
    firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8085 },
  });
});
after(async () => { await env?.cleanup(); });

async function seed(memberIds = ['alice']) {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, `households/${HID}`), {
      name: 'Flat', code: 'ABC234', createdBy: 'alice', memberIds,
      members: Object.fromEntries(memberIds.map(u => [u, member(u)])), settings: { verification: false },
    });
    await setDoc(doc(db, 'codes/ABC234'), { householdId: HID });
    await setDoc(doc(db, `households/${HID}/ledger/e1`), { uid: 'alice', points: 4, by: 'alice', weekKey: 'W' });
    await setDoc(doc(db, `households/${HID}/missions/m1`), { title: 'Dishes', status: 'open', active: true });
  });
}

const as = (uid) => env.authenticatedContext(uid).firestore();

test('creating a household with its code in one go works', async () => {
  await env.clearFirestore();
  const db = as('alice');
  const b = writeBatch(db);
  b.set(doc(db, 'households/h2'), { name: 'Mine', code: 'QWE234', createdBy: 'alice', memberIds: ['alice'], members: { alice: member('A') }, settings: {} });
  b.set(doc(db, 'codes/QWE234'), { householdId: 'h2' });
  b.set(doc(db, 'users/alice'), { householdId: 'h2' });
  await assertSucceeds(b.commit());
});

test('you cannot create a household that includes someone else', async () => {
  await env.clearFirestore();
  const db = as('alice');
  const b = writeBatch(db);
  b.set(doc(db, 'households/h3'), { name: 'X', code: 'ZXC234', createdBy: 'alice', memberIds: ['alice', 'bob'], members: { alice: member('A'), bob: member('B') } });
  b.set(doc(db, 'codes/ZXC234'), { householdId: 'h3' });
  await assertFails(b.commit());
});

test('outsiders cannot read missions or the ledger', async () => {
  await seed();
  await assertFails(getDocs(collection(as('mallory'), `households/${HID}/missions`)));
  await assertFails(getDocs(collection(as('mallory'), `households/${HID}/ledger`)));
  await assertSucceeds(getDocs(collection(as('alice'), `households/${HID}/missions`)));
});

test('signed-out visitors get nothing', async () => {
  await seed();
  const anon = env.unauthenticatedContext().firestore();
  await assertFails(getDoc(doc(anon, 'codes/ABC234')));
  await assertFails(getDoc(doc(anon, `households/${HID}`)));
});

test('codes can be looked up one at a time but not listed', async () => {
  await seed();
  await assertSucceeds(getDoc(doc(as('bob'), 'codes/ABC234')));
  await assertFails(getDocs(collection(as('bob'), 'codes')));
  await assertFails(getDocs(collection(as('bob'), 'households')));
});

test('an outsider can join by adding only themselves', async () => {
  await seed();
  const db = as('bob');
  await assertSucceeds(updateDoc(doc(db, `households/${HID}`), { memberIds: ['alice', 'bob'], 'members.bob': member('Bob') }));
});

test('an outsider cannot add someone else, remove anyone or change settings', async () => {
  await seed(['alice', 'carol']);
  const db = as('bob');
  await assertFails(updateDoc(doc(db, `households/${HID}`), { memberIds: ['alice', 'carol', 'dave'], 'members.dave': member('D') }));
  await assertFails(updateDoc(doc(db, `households/${HID}`), { memberIds: ['bob'], 'members.bob': member('B') }));
  await assertFails(updateDoc(doc(db, `households/${HID}`), { memberIds: ['alice', 'carol', 'bob'], 'members.bob': member('B'), 'settings.verification': true }));
});

test('nobody can join a full household', async () => {
  const eight = ['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8'];
  await seed(eight);
  await assertFails(updateDoc(doc(as('late'), `households/${HID}`), { memberIds: [...eight, 'late'], 'members.late': member('L') }));
});

test('members can change settings but not the member list', async () => {
  await seed(['alice', 'bob']);
  await assertSucceeds(updateDoc(doc(as('alice'), `households/${HID}`), { 'settings.verification': true }));
  await assertFails(updateDoc(doc(as('alice'), `households/${HID}`), { memberIds: ['alice'] }));
  await assertFails(deleteDoc(doc(as('alice'), `households/${HID}`)));
});

test('the ledger is append-only', async () => {
  await seed(['alice', 'bob']);
  const db = as('bob');
  await assertSucceeds(setDoc(doc(db, `households/${HID}/ledger/e2`), { uid: 'bob', points: 3, by: 'bob', weekKey: 'W' }));
  await assertFails(updateDoc(doc(db, `households/${HID}/ledger/e1`), { points: 99 }));
  await assertFails(deleteDoc(doc(db, `households/${HID}/ledger/e1`)));
  await assertFails(setDoc(doc(db, `households/${HID}/ledger/e3`), { uid: 'bob', points: 3, by: 'alice', weekKey: 'W' }));
  await assertFails(setDoc(doc(db, `households/${HID}/ledger/e4`), { uid: 'bob', points: 5000, by: 'bob', weekKey: 'W' }));
  await assertFails(setDoc(doc(db, `households/${HID}/ledger/e5`), { uid: 'mallory', points: 3, by: 'bob', weekKey: 'W' }));
});

test('you can only point your own user record at a household you are in', async () => {
  await seed(['alice']);
  await assertSucceeds(setDoc(doc(as('alice'), 'users/alice'), { householdId: HID }));
  await assertFails(setDoc(doc(as('bob'), 'users/bob'), { householdId: HID }));
  await assertFails(setDoc(doc(as('bob'), 'users/alice'), { householdId: HID }));
  await assertFails(getDoc(doc(as('bob'), 'users/alice')));
});

test('favours are created in your own name', async () => {
  await seed(['alice', 'bob']);
  await assertSucceeds(setDoc(doc(as('bob'), `households/${HID}/favours/f1`), { from: 'bob', title: 'Parcel', offer: 'Coffee', status: 'open' }));
  await assertFails(setDoc(doc(as('bob'), `households/${HID}/favours/f2`), { from: 'alice', title: 'Parcel', offer: 'Coffee', status: 'open' }));
  await assertFails(updateDoc(doc(as('bob'), `households/${HID}/favours/f1`), { from: 'alice' }));
});

test('proof photos are size-limited and only visible to members', async () => {
  await seed(['alice', 'bob']);
  await assertSucceeds(setDoc(doc(as('alice'), `households/${HID}/proofs/m1`), { data: 'data:image/jpeg;base64,AAAA', by: 'alice', at: 1 }));
  await assertFails(setDoc(doc(as('alice'), `households/${HID}/proofs/m2`), { data: 'x'.repeat(300000), by: 'alice', at: 1 }));
  await assertFails(getDoc(doc(as('mallory'), `households/${HID}/proofs/m1`)));
  await assertSucceeds(deleteDoc(doc(as('bob'), `households/${HID}/proofs/m1`)));
});

test('unknown collections are closed', async () => {
  await seed(['alice']);
  await assertFails(setDoc(doc(as('alice'), `households/${HID}/secrets/x`), { a: 1 }));
});

test('push subscriptions: your own to write, the squad\u2019s to read', async () => {
  await seed(['alice', 'bob']);
  const sub = { subs: { d1: { endpoint: 'https://fcm.googleapis.com/fcm/send/x', keys: { p256dh: 'p', auth: 'a' } } }, at: 1 };
  await assertSucceeds(setDoc(doc(as('alice'), `households/${HID}/push/alice`), sub));
  await assertFails(setDoc(doc(as('alice'), `households/${HID}/push/bob`), sub));
  await assertSucceeds(getDoc(doc(as('bob'), `households/${HID}/push/alice`)));
  await assertFails(getDoc(doc(as('mallory'), `households/${HID}/push/alice`)));
  const many = { subs: Object.fromEntries(Array.from({ length: 11 }, (_, i) => [`d${i}`, sub.subs.d1])), at: 1 };
  await assertFails(setDoc(doc(as('alice'), `households/${HID}/push/alice`), many));
});

test('bought prizes: only the buyer can buy or tick one off, and the price is fixed', async () => {
  await seed(['alice', 'bob']);
  const buy = { uid: 'alice', prizeId: 'p1', text: 'Takeaway', price: 20, status: 'owed', at: 1, hadAt: null };
  await assertFails(setDoc(doc(as('bob'), `households/${HID}/buys/b1`), buy));
  await assertFails(setDoc(doc(as('mallory'), `households/${HID}/buys/b1`), { ...buy, uid: 'mallory' }));
  await assertFails(setDoc(doc(as('alice'), `households/${HID}/buys/b1`), { ...buy, status: 'had' }));
  await assertSucceeds(setDoc(doc(as('alice'), `households/${HID}/buys/b1`), buy));
  await assertSucceeds(getDocs(collection(as('bob'), `households/${HID}/buys`)));
  await assertFails(getDocs(collection(as('mallory'), `households/${HID}/buys`)));
  await assertFails(updateDoc(doc(as('bob'), `households/${HID}/buys/b1`), { status: 'had' }));
  await assertFails(updateDoc(doc(as('alice'), `households/${HID}/buys/b1`), { price: 1 }));
  await assertSucceeds(updateDoc(doc(as('alice'), `households/${HID}/buys/b1`), { status: 'had', hadAt: 2 }));
  await assertFails(deleteDoc(doc(as('alice'), `households/${HID}/buys/b1`)));
});

test('leaving: a member can remove only themselves', async () => {
  await seed(['alice', 'bob', 'carol']);
  const leave = (who, remove) => updateDoc(doc(as(who), `households/${HID}`), {
    memberIds: ['alice', 'bob', 'carol'].filter(u => u !== remove),
    members: Object.fromEntries(['alice', 'bob', 'carol'].filter(u => u !== remove).map(u => [u, member(u)])),
  });
  await assertFails(leave('alice', 'bob'));
  await assertFails(leave('mallory', 'alice'));
  await assertSucceeds(leave('bob', 'bob'));
  await assertFails(getDocs(collection(as('bob'), `households/${HID}/missions`)), 'gone means gone');
});
