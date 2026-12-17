// The parts of the Firebase SDK the app uses. Bundled into src/vendor/firebase.js
// by `npm run vendor`, so the browser loads Firebase from our own server.
export { initializeApp } from 'firebase/app';
export {
  getAuth, signInAnonymously, connectAuthEmulator, signOut,
  GoogleAuthProvider, signInWithRedirect, linkWithRedirect, getRedirectResult,
  signInWithCredential, linkWithCredential,
} from 'firebase/auth';
export {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager, connectFirestoreEmulator,
  doc, collection, getDoc, getDocs, setDoc, updateDoc, deleteDoc, addDoc,
  query, where, onSnapshot, runTransaction, terminate,
} from 'firebase/firestore';
