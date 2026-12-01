// ══════════════════════════════════════════════════════════════
//  useFirestore.js  —  FMS Portal Data Hook
//  Sab kuch Firestore se load hoga, save hoga, real-time sync
// ══════════════════════════════════════════════════════════════

import { useSyncExternalStore } from "react";
import {
  collection,
  doc,
  onSnapshot,
  setDoc,
  deleteDoc,
  getDoc,
  getDocs,
  writeBatch,
} from "firebase/firestore";
import { db } from "./firebase";

// ── Collection names
const COL_CASES      = "cases";
const COL_USERS      = "users";
const COL_SETTINGS   = "settings";
const COL_MESSAGES   = "messages";
const COL_DASHBOARDS = "dashboards";
const COL_ACTIVITY_LOG = "activityLog";

// ── Default FMS Steps
const DEFAULT_FMS1 = [
  {id:1,name:"Primary Doc Checklist Issue & Document Collection",subSteps:[],nextLink:2},
  {id:2,name:"Secondary Specific Checklist & Document Collection",subSteps:[],nextLink:3},
  {id:3,name:"Further Checklist & Document Collection - 1 (if required)",subSteps:[],nextLink:4},
  {id:4,name:"Further Checklist & Document Collection - 2 (if required)",subSteps:[],nextLink:5},
  {id:5,name:"Further Checklist & Document Collection - 3 (if required)",subSteps:[],nextLink:6},
  {id:6,name:"Further Checklist & Document Collection - 4 (if required)",subSteps:[],nextLink:7},
  {id:7,name:"Preparation of Set (Soft copy & Hard copy)",subSteps:[],nextLink:8},
  {id:8,name:"Project Report Preparation",subSteps:[],nextLink:null},
];
const DEFAULT_FMS2 = [
  {id:9, name:"Board Note / Process Note / Loan Application Form",subSteps:[],nextLink:10},
  {id:10,name:"Legal Search of Primary & Collateral Property",subSteps:[],nextLink:11},
  {id:11,name:"Valuation of Primary & Collateral Property",subSteps:[],nextLink:12},
  {id:12,name:"TEV Report (if Applicable)",subSteps:[],nextLink:13},
  {id:13,name:"DDR Report",subSteps:[],nextLink:14},
  {id:14,name:"Query",subSteps:[],nextLink:15},
  {id:15,name:"Obtain Sanction Letter",subSteps:[],nextLink:16},
  {id:16,name:"Complete Documentation as per Sanction Letter",subSteps:[],nextLink:17},
  {id:17,name:"Pre Disbursement Condition",subSteps:[],nextLink:18},
  {id:18,name:"Disbursement of Term Loan",subSteps:[],nextLink:null},
];

// ── Default Users
const DEFAULT_USERS = [
  {id:"u1",username:"admin",password:"admin123",role:"admin",name:"Administrator",avatar:"AD",color:"#6366F1",canEdit:true},
  {id:"u2",username:"danesh",password:"danesh123",role:"user",name:"CA Danesh Sahu",avatar:"DS",color:"#F59E0B",canEdit:true},
  {id:"u3",username:"mustaqueem",password:"mq123",role:"user",name:"CA Mohd. Mustaqueem",avatar:"MM",color:"#EC4899",canEdit:true},
  {id:"u4",username:"anubhuti",password:"ac123",role:"user",name:"CA Anubhuti Chopda",avatar:"AC",color:"#10B981",canEdit:false},
  {id:"u5",username:"pulkit",password:"pp123",role:"user",name:"CA Pulkit Pagaria",avatar:"PP",color:"#8B5CF6",canEdit:false},
];

// ── Default Reports Config
const DEFAULT_REPORTS_CFG = {
  pageTitle:"Reports & Analytics",
  pageSubtitle:"Bank-wise step completion and overall case progress",
  sec1:{
    visible:true,title:"All Projects — Progress Summary",
    showCols:{projectId:true,clientName:true,proposalType:true,teamLeader:true,banks:true,fms1pct:true,fms2pct:true,overdue:true,stage:true},
    colLabels:{projectId:"Project ID",clientName:"Client Name",proposalType:"Proposal Type",teamLeader:"Team Leader",banks:"Banks",fms1pct:"FMS1 %",fms2pct:"FMS2 %",overdue:"Overdue",stage:"Stage"},
    filter:"all",
  },
  sec2:{visible:true,title:"FMS1 — Step-wise Completion (Steps 1-8)",color:"#F59E0B",barStyle:"bar",showStepIds:true,visibleSteps:null,stepLabels:{}},
  sec3:{visible:true,title:"FMS2 — Bank-wise Step Completion (Steps 9-18)",color:"#2196F3",barStyle:"bar",showStepIds:true,visibleSteps:null,stepLabels:{}},
  sec4:{
    visible:true,title:"Team Leader Performance",
    showFms1Avg:true,showFms2Avg:true,showOverall:true,showProjectCount:true,
    cardStyle:"gradient",
    colors:{"CA Danesh Sahu":"#6366F1","CA Mohd. Mustaqueem":"#F59E0B","CA Anubhuti Chopda":"#EC4899","CA Pulkit Pagaria":"#10B981"},
  },
  sec5:{
    visible:true,title:"Summary Stats",
    pills:[
      {id:"total",label:"Total Projects",color:"#1557A0",visible:true},
      {id:"fms1",label:"FMS1 Active",color:"#F59E0B",visible:true},
      {id:"fms2",label:"FMS2 Active",color:"#2196F3",visible:true},
      {id:"overdue",label:"Overdue Steps",color:"#EF4444",visible:true},
      {id:"completed",label:"Completed",color:"#16A34A",visible:true},
      {id:"loan",label:"Total Loan",color:"#7C3AED",visible:true},
    ],
  },
  sec6:{
    visible:true,
    title:"All Projects — Bank-wise Step Dashboard",
    subtitle:"CA-wise project tracking · per-bank FMS2 step completion",
    visibleFms1Steps:null,visibleFms2Steps:null,
    fms1StepLabels:{},fms2StepLabels:{},
    fms1CellDoneMode:"checkmark",fms2CellDoneMode:"checkmark",
    tableHeaders:{projectDetails:"Project Details",fms1Header:"FMS1 — Document Collection",fms2Header:"FMS2 — Bank Processing",fms1Pct:"FMS1%",fms2Pct:"FMS2%"},
  },
  sec7:{visible:true,title:"Extra FMS Groups — Step Completion",fmsConfig:{}},
};

// ══════════════════════════════════════════════════════════════
//  SHARED STORE (speed) — pehle har useFirestore() call (App, FMS_BankWise,
//  AdminPanel) apna alag seed + listeners chalata tha (3x reads, 3x render).
//  Ab poore app me EK hi baar listeners lagte hain aur sab components same
//  data share karte hain. Hook ka return (state + functions) bilkul same hai.
// ══════════════════════════════════════════════════════════════
let _state = {
  cases: [], users: [],
  fms1Steps: DEFAULT_FMS1, fms2Steps: DEFAULT_FMS2,
  extraFms: [], displayPrefs: {}, messages: [], dashboards: [], activityLog: [],
  reportsCfg: DEFAULT_REPORTS_CFG, projectStatusCfg: {},
  fmsNames: {}, // ← NAYA: FMS1/FMS2 display names (Step Settings se rename)
  sheetSyncCfg: null, webhookCfg: { url: "" },
  loading: true, error: null,
};
const _subs = new Set();
const _set = (patch) => { _state = { ..._state, ...patch }; _subs.forEach((f) => f()); };
const _subscribe = (f) => { _subs.add(f); _start(); return () => _subs.delete(f); };
const _get = () => _state;
const setError = (msg) => _set({ error: msg });

// ── INITIALISE: seed defaults if Firestore is empty (sab checks ek saath — parallel)
async function seedIfEmpty() {
  const safe = (p) => p.catch((e) => console.error("Seed error:", e));
  await Promise.all([
    // Seed users
    safe((async () => {
      const usersSnap = await getDocs(collection(db, COL_USERS));
      if (usersSnap.empty) {
        const batch = writeBatch(db);
        DEFAULT_USERS.forEach(u => { batch.set(doc(db, COL_USERS, u.id), u); });
        await batch.commit();
      }
    })()),
    // Seed steps
    safe((async () => {
      const s = await getDoc(doc(db, COL_SETTINGS, "steps"));
      if (!s.exists()) await setDoc(doc(db, COL_SETTINGS, "steps"), { fms1: DEFAULT_FMS1, fms2: DEFAULT_FMS2 });
    })()),
    // Seed display prefs
    safe((async () => {
      const s = await getDoc(doc(db, COL_SETTINGS, "displayPrefs"));
      if (!s.exists()) await setDoc(doc(db, COL_SETTINGS, "displayPrefs"), { adminOverrides:{}, adminLocks:{}, userPrefs:{} });
    })()),
    // Seed reportsCfg
    safe((async () => {
      const s = await getDoc(doc(db, COL_SETTINGS, "reportsCfg"));
      if (!s.exists()) await setDoc(doc(db, COL_SETTINGS, "reportsCfg"), DEFAULT_REPORTS_CFG);
    })()),
    // Seed extraFms
    safe((async () => {
      const s = await getDoc(doc(db, COL_SETTINGS, "extraFms"));
      if (!s.exists()) await setDoc(doc(db, COL_SETTINGS, "extraFms"), { list: [] });
    })()),
    // Seed projectStatusCfg
    safe((async () => {
      const s = await getDoc(doc(db, COL_SETTINGS, "projectStatusCfg"));
      if (!s.exists()) {
        await setDoc(doc(db, COL_SETTINGS, "projectStatusCfg"), {
          statuses:{},
          labels:{running:"Running",completed:"Completed",drop:"Drop",postSanction:"Post Sanction"},
          colors:{running:"#2196F3",completed:"#16A34A",drop:"#EF4444",postSanction:"#7C3AED"},
          showInDashboard:true,showInReports:true,showInAllProjects:true,showInBankWise:true,
        });
      }
    })()),
    // Seed webhookCfg — is browser ka purana localStorage URL ek baar Firestore me migrate
    safe((async () => {
      const s = await getDoc(doc(db, COL_SETTINGS, "webhookCfg"));
      if (!s.exists()) {
        let migratedUrl = "";
        try { migratedUrl = localStorage.getItem("fms_sheet_webhook_url") || ""; } catch {}
        await setDoc(doc(db, COL_SETTINGS, "webhookCfg"), { url: migratedUrl });
      }
    })()),
    // Seed sheetSyncCfg — is browser ka purana localStorage data ek baar Firestore me migrate
    safe((async () => {
      const s = await getDoc(doc(db, COL_SETTINGS, "sheetSyncCfg"));
      if (!s.exists()) {
        const ls = (k, d = "") => { try { return localStorage.getItem(k) || d; } catch { return d; } };
        await setDoc(doc(db, COL_SETTINGS, "sheetSyncCfg"), {
          url1: ls("fms_sync_url1"), url2: ls("fms_sync_url2"),
          url3: ls("fms_sync_url3"), url4: ls("fms_sync_url4"),
          autoSync: ls("fms_auto_sync") === "true",
          intervalMin: parseInt(ls("fms_sync_interval", "30")) || 30,
        });
      }
    })()),
  ]);
}

// ── REALTIME LISTENERS — app me sirf ek baar (listeners turant start, seed background me)
let _started = false;
function _start() {
  if (_started) return;
  _started = true;

  // Cases — real-time
  onSnapshot(
    collection(db, COL_CASES),
    (snap) => _set({ cases: snap.docs.map(d => d.data()), loading: false }),
    (err)  => _set({ error: err.message, loading: false })
  );
  // Users — real-time
  onSnapshot(collection(db, COL_USERS), (snap) => _set({ users: snap.docs.map(d => d.data()) }), (err) => setError(err.message));
  // Steps settings — real-time
  onSnapshot(doc(db, COL_SETTINGS, "steps"), (snap) => {
    if (snap.exists()) {
      const d = snap.data(); const p = {};
      if (d.fms1) p.fms1Steps = d.fms1;
      if (d.fms2) p.fms2Steps = d.fms2;
      _set(p);
    }
  }, (err) => setError(err.message));
  // FMS display names — real-time (sirf naam; steps/data alag)
  onSnapshot(doc(db, COL_SETTINGS, "fmsNames"), (snap) => { _set({ fmsNames: snap.exists() ? (snap.data() || {}) : {} }); }, (err) => console.error("fmsNames:", err.message));
  // Display prefs — real-time
  onSnapshot(doc(db, COL_SETTINGS, "displayPrefs"), (snap) => { if (snap.exists()) _set({ displayPrefs: snap.data() }); }, (err) => setError(err.message));
  // Messages — real-time
  onSnapshot(collection(db, COL_MESSAGES), (snap) => {
    const data = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
    _set({ messages: data });
  }, (err) => setError(err.message));
  // Activity Log (sub-step check/uncheck, step Completed) — real-time
  onSnapshot(collection(db, COL_ACTIVITY_LOG), (snap) => {
    const data = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (b.ts || 0) - (a.ts || 0));
    _set({ activityLog: data });
  }, (err) => setError(err.message));
  // Dashboards — real-time
  onSnapshot(collection(db, COL_DASHBOARDS), (snap) => _set({ dashboards: snap.docs.map(d => ({ id: d.id, ...d.data() })) }), (err) => setError(err.message));
  // Reports Config — real-time
  onSnapshot(doc(db, COL_SETTINGS, "reportsCfg"), (snap) => { if (snap.exists()) _set({ reportsCfg: snap.data() }); }, (err) => setError(err.message));
  // ExtraFms — real-time
  onSnapshot(doc(db, COL_SETTINGS, "extraFms"), (snap) => { if (snap.exists()) _set({ extraFms: snap.data().list || [] }); }, (err) => setError(err.message));
  // Project Status Config — real-time
  onSnapshot(doc(db, COL_SETTINGS, "projectStatusCfg"), (snap) => { if (snap.exists()) _set({ projectStatusCfg: snap.data() }); }, (err) => setError(err.message));
  // Sheet Webhook Config — real-time
  onSnapshot(doc(db, COL_SETTINGS, "webhookCfg"), (snap) => { if (snap.exists()) _set({ webhookCfg: snap.data() }); }, (err) => setError(err.message));
  // Import Sheet Sync Config — real-time
  onSnapshot(doc(db, COL_SETTINGS, "sheetSyncCfg"), (snap) => { if (snap.exists()) _set({ sheetSyncCfg: snap.data() }); }, (err) => setError(err.message));

  // Defaults seed — background me (listeners ko rokta nahi)
  seedIfEmpty();
}

// ══════════════════════════════════════════════════════════════
//  CASES
// ══════════════════════════════════════════════════════════════
const saveCase = async (updatedCase) => {
  try   { await setDoc(doc(db, COL_CASES, updatedCase.id), updatedCase); }
  catch (e) { setError(e.message); }
};
const addCase = async (newCase) => {
  try   { await setDoc(doc(db, COL_CASES, newCase.id), newCase); }
  catch (e) { setError(e.message); }
};
const deleteCase = async (id) => {
  try   { await deleteDoc(doc(db, COL_CASES, id)); }
  catch (e) { setError(e.message); }
};

// ══════════════════════════════════════════════════════════════
//  USERS
// ══════════════════════════════════════════════════════════════
const saveUser = async (user) => {
  try   { await setDoc(doc(db, COL_USERS, user.id), user); }
  catch (e) { setError(e.message); }
};
const deleteUser = async (id) => {
  try   { await deleteDoc(doc(db, COL_USERS, id)); }
  catch (e) { setError(e.message); }
};
const addUser = async (user) => {
  try   { await setDoc(doc(db, COL_USERS, user.id), user); }
  catch (e) { setError(e.message); }
};
const loginUser = async (username, password) => {
  // Live users list pehle se loaded ho to turant check (network wait nahi)
  const match = (list) => list.find(u => u.username === username.trim() && u.password === password) || null;
  const quick = _state.users.length ? match(_state.users) : null;
  if (quick) return quick;
  try {
    const snap = await getDocs(collection(db, COL_USERS));
    return match(snap.docs.map(d => d.data()));
  } catch (e) { setError(e.message); return null; }
};

// ══════════════════════════════════════════════════════════════
//  STEPS / DISPLAY PREFS
// ══════════════════════════════════════════════════════════════
const saveSteps = async (fms1, fms2) => {
  try   { await setDoc(doc(db, COL_SETTINGS, "steps"), { fms1, fms2 }); }
  catch (e) { setError(e.message); }
};
const saveFmsNames = async (names) => {
  try   { await setDoc(doc(db, COL_SETTINGS, "fmsNames"), names, { merge: true }); }
  catch (e) { setError(e.message); }
};
const saveDisplayPrefs = async (prefsData) => {
  try   { await setDoc(doc(db, COL_SETTINGS, "displayPrefs"), prefsData); }
  catch (e) { setError(e.message); }
};

// ══════════════════════════════════════════════════════════════
//  MESSAGES
// ══════════════════════════════════════════════════════════════
const sendMessage = async (msg) => {
  try {
    const id = "m" + Date.now();
    await setDoc(doc(db, COL_MESSAGES, id), {
      ...msg, id, read: false,
      createdAt: new Date().toISOString().split("T")[0],
    });
  } catch (e) { setError(e.message); }
};
const markMessageRead = async (msgId) => {
  try {
    const ref  = doc(db, COL_MESSAGES, msgId);
    const snap = await getDoc(ref);
    if (snap.exists()) await setDoc(ref, { ...snap.data(), read: true });
  } catch (e) { setError(e.message); }
};
const markAllMessagesRead = async (userId) => {
  try {
    const snap  = await getDocs(collection(db, COL_MESSAGES));
    const batch = writeBatch(db);
    snap.docs.forEach(d => {
      const m = d.data();
      if (m.toId === userId && !m.read) {
        batch.set(doc(db, COL_MESSAGES, d.id), { ...m, read: true });
      }
    });
    await batch.commit();
  } catch (e) { setError(e.message); }
};
const deleteMessage = async (msgId) => {
  try   { await deleteDoc(doc(db, COL_MESSAGES, msgId)); }
  catch (e) { setError(e.message); }
};

// ══════════════════════════════════════════════════════════════
//  ACTIVITY LOG (sub-step check/uncheck, step Completed)
// ══════════════════════════════════════════════════════════════
const addActivityLog = async (entry) => {
  try {
    const id = "log_" + Date.now() + "_" + Math.floor(Math.random() * 10000);
    await setDoc(doc(db, COL_ACTIVITY_LOG, id), { ...entry, id, ts: Date.now() });
  } catch (e) { setError(e.message); }
};

// ══════════════════════════════════════════════════════════════
//  DASHBOARDS
// ══════════════════════════════════════════════════════════════
const saveDashboards = async (dashList) => {
  try {
    const existingSnap = await getDocs(collection(db, COL_DASHBOARDS));
    const existingIds  = existingSnap.docs.map(d => d.id);
    const newIds       = dashList.map(d => d.id);
    const batch        = writeBatch(db);
    existingIds
      .filter(id => !newIds.includes(id))
      .forEach(id => batch.delete(doc(db, COL_DASHBOARDS, id)));
    dashList.forEach(d => batch.set(doc(db, COL_DASHBOARDS, d.id), d));
    await batch.commit();
  } catch (e) { setError(e.message); }
};

// ══════════════════════════════════════════════════════════════
//  REPORTS CONFIG / EXTRA FMS / PROJECT STATUS / WEBHOOK / SHEET SYNC
// ══════════════════════════════════════════════════════════════
const saveReportsCfg = async (cfg) => {
  try   { await setDoc(doc(db, COL_SETTINGS, "reportsCfg"), cfg); }
  catch (e) { setError(e.message); }
};
const saveExtraFms = async (list) => {
  try   { await setDoc(doc(db, COL_SETTINGS, "extraFms"), { list }); }
  catch (e) { setError(e.message); }
};
const saveProjectStatusCfg = async (cfg) => {
  try   { await setDoc(doc(db, COL_SETTINGS, "projectStatusCfg"), cfg); }
  catch (e) { setError(e.message); }
};
const saveWebhookCfg = async (cfg) => {
  try   { await setDoc(doc(db, COL_SETTINGS, "webhookCfg"), cfg); }
  catch (e) { setError(e.message); }
};
const saveSheetSyncCfg = async (cfg) => {
  try   { await setDoc(doc(db, COL_SETTINGS, "sheetSyncCfg"), cfg, { merge: true }); }
  catch (e) { setError(e.message); }
};

const ACTIONS = {
  saveCase, addCase, deleteCase,
  saveUser, deleteUser, addUser, loginUser,
  saveSteps, saveDisplayPrefs, saveFmsNames,
  sendMessage, markMessageRead, markAllMessagesRead, deleteMessage,
  addActivityLog,
  saveDashboards, saveReportsCfg, saveExtraFms, saveProjectStatusCfg,
  saveWebhookCfg, saveSheetSyncCfg,
};

// ══════════════════════════════════════════════════════════════
//  MAIN HOOK — return bilkul pehle jaisa (state + functions)
// ══════════════════════════════════════════════════════════════
export function useFirestore() {
  const s = useSyncExternalStore(_subscribe, _get);
  return {
    // State
    cases: s.cases, users: s.users, fms1Steps: s.fms1Steps, fms2Steps: s.fms2Steps,
    extraFms: s.extraFms, displayPrefs: s.displayPrefs, loading: s.loading, error: s.error,
    messages: s.messages, dashboards: s.dashboards, reportsCfg: s.reportsCfg,
    projectStatusCfg: s.projectStatusCfg, activityLog: s.activityLog, webhookCfg: s.webhookCfg,
    sheetSyncCfg: s.sheetSyncCfg, fmsNames: s.fmsNames,
    ...ACTIONS,
  };
}
