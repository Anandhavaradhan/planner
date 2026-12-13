// The parts of the Firebase SDK the planner uses. Bundled once into www/vendor/firebase.js
// with `npm run vendor`, so the web app itself still needs no build step.
export { initializeApp } from 'firebase/app';
export {
  initializeAuth, indexedDBLocalPersistence, browserLocalPersistence, browserPopupRedirectResolver,
  onAuthStateChanged, GoogleAuthProvider, signInWithCredential, signInWithPopup, signInWithRedirect,
  getRedirectResult, signOut
} from 'firebase/auth';
export {
  initializeFirestore, persistentLocalCache, doc, setDoc, onSnapshot, serverTimestamp
} from 'firebase/firestore';
