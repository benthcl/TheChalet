/**
 * Map app config — same Firebase project as the portal when used.
 * Local-first by default: no network required for Dev open + localStorage.
 */

/** When false, locations/items persist in localStorage only (no Firestore). */
export const USE_FIRESTORE = false;

/** Allow entering the map without Firebase Auth (local development). */
export const DEV_OPEN = true;

export const firebaseConfig = {
    apiKey: 'AIzaSyAiYXGjF9KB2Fd4qvdjjG4vWekLvbmsAik',
    authDomain: 'the-chalet-e4581.firebaseapp.com',
    projectId: 'the-chalet-e4581',
    storageBucket: 'the-chalet-e4581.firebasestorage.app',
    messagingSenderId: '139085912060',
    appId: '1:139085912060:web:51836f6ba88f32aed6c479'
};

export const ADMIN_EMAILS = ['thomasclubbben@gmail.com'];

export const STORAGE_KEYS = {
    locations: 'chalet.map.locations',
    items: 'chalet.map.items',
    session: 'chalet.map.session'
};

/** Lazy Firebase bootstrap — only when auth or Firestore is actually needed. */
let _firebase = null;

export async function getFirebase() {
    if (_firebase) return _firebase;
    const { initializeApp, getApps } = await import('https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js');
    const { getAuth } = await import('https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js');
    const { getFirestore } = await import('https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js');
    const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
    _firebase = { app, auth: getAuth(app), db: getFirestore(app) };
    return _firebase;
}
