import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js';
import { getAuth } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js';
import { getFirestore } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js';
import { getStorage } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-storage.js';

const firebaseConfig = {
  apiKey: "AIzaSyAiYXGjF9KB2Fd4qvdjjG4vWekLvbmsAik",
  authDomain: "the-chalet-e4581.firebaseapp.com",
  projectId: "the-chalet-e4581",
  storageBucket: "the-chalet-e4581.firebasestorage.app",
  messagingSenderId: "139085912060",
  appId: "1:139085912060:web:51836f6ba88f32aed6c479"
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);

// Names, admins and email settings. Kept Firebase-free so functions/ can use them too.
export * from './family.js';

/**
 * Leaderboard scoring. Keep LIVE false until you're ready —
 * everyone shows 0 and profiles have no point history yet.
 */
export const LEADERBOARD_SCORING_LIVE = false;
export const LEADERBOARD_SCORE_FROM = '2026-07-28';

/**
 * Chalet coordinates for weather (Open-Meteo / Météo-France AROME).
 * Les Contamines-Montjoie — house: 45°49'46.10"N 6°43'38.31"E, 1,094 m
 */
export const CHALET_LOCATION = {
    label: 'Les Contamines-Montjoie',
    latitude: 45.829472,
    longitude: 6.727308,
    elevation: 1094,
    timezone: 'Europe/Paris'
};
