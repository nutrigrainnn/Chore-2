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

  // Google sign-in uses the redirect flow: it works in home-screen apps where
  // pop-ups don't. We only look for a redirect result after starting one, so
  // normal launches never load Google's sign-in scripts.
  const REDIRECT_FLAG = 'cw.authRedirect';
  const storage = typeof sessionStorage === 'undefined' ? null : sessionStorage;
  const google = () => { const p = new sdk.GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' }); return p; };
  let pendingCredential = null;
  let conflict = false;

  const ref = (path) => sdk.doc(fs, path);
  const q = (coll, filters) => sdk.query(sdk.collection(fs, coll), ...filters.map(([f, op, v]) => sdk.where(f, op, v)));
  const rows = (snap) => snap.docs.map(d => ({ id: d.id, ...d.data() }));

  return {
    kind: 'firebase',
    get uid() { return auth.currentUser?.uid ?? null; },
    async signIn() {
      await auth.authStateReady();
      const mode = storage?.getItem(REDIRECT_FLAG);
      if (mode) {
        storage.removeItem(REDIRECT_FLAG);
        try {
          const r = await sdk.getRedirectResult(auth);
          this.redirectResult = r ? { done: true, mode } : null;
        } catch (e) {
          // This Google account already belongs to another player: offer to switch to it.
          if (e.code === 'auth/credential-already-in-use' || e.code === 'auth/email-already-in-use') {
            pendingCredential = sdk.GoogleAuthProvider.credentialFromError(e);
            conflict = true;
            this.redirectResult = { conflict: true };
          } else this.redirectResult = { error: e };
        }
      }
      if (!auth.currentUser) await sdk.signInAnonymously(auth);
      return auth.currentUser.uid;
    },
    redirectResult: null,
    /** Who's signed in on this device. Email stays on the device; it's never stored in the game. */
    account() {
      const u = auth.currentUser;
      if (!u) return null;
      const g = u.providerData.find(p => p.providerId === 'google.com');
      return { anonymous: u.isAnonymous, google: Boolean(g), email: g?.email ?? u.email ?? null, name: g?.displayName ?? u.displayName ?? null };
    },
    /** Sign in with Google, replacing this device's anonymous player. */
    googleSignIn() { storage?.setItem(REDIRECT_FLAG, 'signin'); return sdk.signInWithRedirect(auth, google()); },
    /** Keep this player and attach a Google account to them. */
    googleLink() { storage?.setItem(REDIRECT_FLAG, 'link'); return sdk.linkWithRedirect(auth.currentUser, google()); },
    get canSwitch() { return conflict; },
    /**
     * Become the player that Google account already belongs to. With the
     * credential from the failed link we switch straight away; without it,
     * Google sign-in runs again (the page leaves and comes back).
     */
    async switchToGoogle() {
      if (!conflict) throw new Error('No Google account to switch to.');
      if (!pendingCredential) return this.googleSignIn();
      await sdk.signInWithCredential(auth, pendingCredential);
      pendingCredential = null;
      conflict = false;
      return true;
    },
    signOut: () => sdk.signOut(auth),
    idToken: () => auth.currentUser?.getIdToken() ?? null,
    /** For tests: the same link/switch logic with a credential instead of a redirect. */
    async linkCredential(cred) {
      try { await sdk.linkWithCredential(auth.currentUser, cred); return { done: true }; } catch (e) {
        if (e.code === 'auth/credential-already-in-use') { pendingCredential = sdk.GoogleAuthProvider.credentialFromError(e) ?? cred; conflict = true; return { conflict: true }; }
        throw e;
      }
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
