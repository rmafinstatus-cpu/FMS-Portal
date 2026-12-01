# FMS Portal — Firebase Setup Guide
## Pura Step-by-Step Guide (Hindi)

---

## STEP 1 — Firebase Project Banao (5 minute)

1. Browser mein jaao: https://console.firebase.google.com
2. "Add project" click karo
3. Project name: `fms-portal` → Continue
4. Google Analytics: OFF karo → "Create project"

---

## STEP 2 — Firestore Database Enable Karo

1. Firebase Console → Left sidebar → **Firestore Database**
2. "Create database" click karo
3. **"Start in test mode"** select karo → Next
4. Location: **asia-south1** (India ke liye best) → Enable

---

## STEP 3 — Authentication Enable Karo

1. Firebase Console → Left sidebar → **Authentication**
2. "Get started" click karo
3. **Email/Password** provider → Enable toggle ON → Save

---

## STEP 4 — Firebase Config Copy Karo

1. Firebase Console → ⚙️ **Project Settings** (gear icon, top left)
2. Scroll down → "Your apps" section → Web icon `</>` click karo
3. App nickname: `fms-web` → "Register app"
4. Ek config object milega aise:

```javascript
const firebaseConfig = {
  apiKey: "AIzaSy...",
  authDomain: "fms-portal-xxxxx.firebaseapp.com",
  projectId: "fms-portal-xxxxx",
  storageBucket: "fms-portal-xxxxx.appspot.com",
  messagingSenderId: "123456789",
  appId: "1:123456789:web:abcdef"
};
```

---

## STEP 5 — Config File Update Karo

`src/firebase.js` file kholein aur apna config daalen:

```javascript
const firebaseConfig = {
  apiKey: "YAHAN_APNA_API_KEY",        // ← Copy karo
  authDomain: "YAHAN_APNA_DOMAIN",     // ← Copy karo
  projectId: "YAHAN_APNA_PROJECT_ID",  // ← Copy karo
  storageBucket: "YAHAN_STORAGE",      // ← Copy karo
  messagingSenderId: "YAHAN_SENDER",   // ← Copy karo
  appId: "YAHAN_APP_ID",               // ← Copy karo
};
```

---

## STEP 6 — Firestore Security Rules Set Karo

1. Firebase Console → Firestore → **Rules** tab
2. `firestore.rules` file ka content copy karein
3. Rules editor mein paste karein → **Publish**

---

## STEP 7 — Local Development

Computer mein Node.js install hona chahiye (https://nodejs.org).

Terminal (Command Prompt) mein:

```bash
# Is folder mein jaao
cd fms-portal

# Dependencies install karo (pehli baar sirf)
npm install

# Development server start karo
npm start
```

Browser mein `http://localhost:3000` automatically khulega.

---

## STEP 8 — GitHub par Upload Karo

```bash
# Git initialize (pehli baar)
git init
git add .
git commit -m "FMS Portal with Firebase"

# GitHub par new repository banao (github.com → New repo → fms-portal)
# Phir yeh commands chalao:
git remote add origin https://github.com/TUMHARA_USERNAME/fms-portal.git
git branch -M main
git push -u origin main
```

---

## STEP 9 — Vercel par Deploy Karo (Free Web URL)

1. https://vercel.com par jaao → GitHub se signup/login karo
2. "New Project" → Tumhara `fms-portal` repo select karo
3. Framework: **Create React App** (auto-detect ho jaayega)
4. "Deploy" click karo

5-10 minute mein tumhe ek URL milega:
```
https://fms-portal-abc123.vercel.app
```

**Yahi URL sabhi users ko share karo!**

---

## FILE STRUCTURE

```
fms-portal/
├── public/
│   └── index.html          ← HTML template
├── src/
│   ├── firebase.js         ← 🔥 APNA CONFIG YAHAN DAALO
│   ├── useFirestore.js     ← Sab data operations
│   ├── App.jsx             ← Main wrapper (Firebase + FMS)
│   ├── FMS_Core.jsx        ← Original FMS app (patched)
│   └── index.js            ← Entry point
├── firestore.rules         ← Security rules
├── vercel.json             ← Deployment config
└── package.json            ← Dependencies
```

---

## DATA FLOW

```
User → FMSApp (FMS_Core.jsx)
         ↓ save/delete/update
      window.__FMS_FIREBASE__ callbacks
         ↓
      useFirestore.js
         ↓
      Firebase Firestore (cloud)
         ↓ real-time onSnapshot
      Sab browsers update ho jaate hain
```

---

## COMMON ERRORS

### "Firebase: Error (auth/invalid-api-key)"
→ `src/firebase.js` mein apiKey galat hai. Firebase Console se dobara copy karo.

### "Missing or insufficient permissions"
→ Firestore Rules update nahi kiya. Step 6 dobara karo.

### "npm: command not found"
→ Node.js install nahi hai. https://nodejs.org se download karo.

### Data save ho raha hai lekin load nahi ho raha
→ Firestore mein test mode set karo (Step 2) ya Rules check karo (Step 6).

---

## SUPPORT

Koi problem ho toh Firebase Console → Firestore → Data tab mein check karein
ki data wahan save ho raha hai ya nahi.
