// Firebase (Cloud Firestore + anonymous Auth) behind the same small interface
// as memory-db.js. The Firebase SDK is passed in, so the browser can use the
// vendored bundle and the tests can use the npm package.

export function createFirebaseDb(sdk, config, { emulator = null, name = undefined } = {}) {
  const app = sdk.initializeApp(config, name);
  const auth = sdk.getAuth(app);
  const fs = sdk.initializeFirestore(app, emulator || !sdk.persistentLocalCache ? {} : { localCache: sdk.persistentLocalCache({ tabManager: sdk.persistentMultipleTabManager() }) });
  if (emulator) {
    sdk.connectFirestoreEmulator(fs, emulator.host, emulator.firestorePort);
    sdk.connectAuthEmulator(auth, `http://${emulator.host}:${emulator.authPort}`, { disableWarnings: true });
  }

  const ref = (path) => sdk.doc(fs, path);
  const q = (coll, filters) => sdk.query(sdk.collection(fs, coll), ...filters.map(([f, op, v]) => sdk.where(f, op, v)));
  const rows = (snap) => snap.docs.map(d => ({ id: d.id, ...d.data() }));

  return {
    kind: 'firebase',
    get uid() { return auth.currentUser?.uid ?? null; },
    async signIn() {
      await auth.authStateReady();
      if (!auth.currentUser) await sdk.signInAnonymously(auth);
      return auth.currentUser.uid;
    },
    newId: () => sdk.doc(sdk.collection(fs, '_ids')).id,
    async get(path) { const s = await sdk.getDoc(ref(path)); return s.exists() ? s.data() : null; },
    set: (path, data) => sdk.setDoc(ref(path), data),
    update: (path, partial) => sdk.updateDoc(ref(path), partial),
    delete: (path) => sdk.deleteDoc(ref(path)),
    async add(coll, data) { const r = await sdk.addDoc(sdk.collection(fs, coll), data); return r.id; },
    async query(coll, filters = []) { return rows(await sdk.getDocs(q(coll, filters))); },
    watchDoc(path, cb, onError) {
      return sdk.onSnapshot(ref(path), s => cb(s.exists() ? s.data() : null), onError);
    },
    watchQuery(coll, filters, cb, onError) {
      return sdk.onSnapshot(q(coll, filters), s => cb(rows(s)), onError);
    },
    transaction(fn) {
      return sdk.runTransaction(fs, async (t) => fn({
        get: async (path) => { const s = await t.get(ref(path)); return s.exists() ? s.data() : null; },
        set: (path, data) => t.set(ref(path), data),
        update: (path, data) => t.update(ref(path), data),
        delete: (path) => t.delete(ref(path)),
      }));
    },
    async terminate() { await sdk.terminate(fs); },
  };
}
