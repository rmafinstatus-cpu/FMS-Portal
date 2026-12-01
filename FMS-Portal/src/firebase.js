// ══════════════════════════════════════════════════════════════
//  firebase.js  —  FMS Portal Firebase Configuration
//  Step 1: Yahan apna Firebase config paste karo
//  Step 2: Firestore aur Auth dono enable karo Firebase Console mein
// ══════════════════════════════════════════════════════════════

import { initializeApp } from "firebase/app";
import { getFirestore, initializeFirestore, persistentLocalCache, persistentMultipleTabManager } from "firebase/firestore";

// 🔥 APNA CONFIG YAHAN DAALO (Firebase Console > Project Settings > Your Apps)
const firebaseConfig = {
  apiKey: "AIzaSyCUEBM1lNRSpsk12XJI9CpV6gDoWlduWPY",
  authDomain: "fms-portal-6940a.firebaseapp.com",
  projectId: "fms-portal-6940a",
  storageBucket: "fms-portal-6940a.firebasestorage.app",
  messagingSenderId: "702872349118",
  appId: "1:702872349118:web:676f4cb0c9377165baf1ef",
  measurementId: "G-Z0STEXJM8D"
};

const app = initializeApp(firebaseConfig);

// Speed: Firestore data browser (IndexedDB) me cache hota hai — dobara open karne par
// portal turant khulta hai, phir server se latest data live update ho jata hai.
// Kisi browser me cache support na ho to normal Firestore (pehle jaisa).
let _db;
try {
  _db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
} catch (e) {
  _db = getFirestore(app);
}
export const db = _db;
export default app;
