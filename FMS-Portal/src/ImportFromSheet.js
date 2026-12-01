// -------------------------------------------------------------------
//  ImportFromSheet.js  •  Google Sheets Bulk Import for FMS Portal
//  ---------------------------------------------------------------
//  Is file ko apne project mein paste karo aur FMS_BankWise.js mein
//  import karke AdminPanel ke andar use karo.
//  Firebase save/load same structure mein hoga jaise Form1+Form2 submit karne par.
//
//  ✅ NEW: FMS1 Sheet → Step 1 Planned (col N) + Actual (col O)
//  ✅ NEW: FMS2 Sheet → Step 9 Planned (col L) + Actual (col M) per bank
//  ✅ Column order adjuster UI included
//  ✅ FIXED: syncSheetUrl → syncUrl1/2/3/4 ReferenceError resolved
//  ✅ FIXED: showSyncPreview / syncPreview / useFetchedData removed
// -------------------------------------------------------------------

import { useState, useEffect, useCallback, useRef } from "react";

// --- CONSTANTS (same as main file) -------------------------------
const C = {
  primary: "#1557A0", accent: "#2196F3", success: "#16A34A",
  warning: "#F59E0B", danger: "#DC2626", bg: "#F4F7FB",
  white: "#FFFFFF", border: "#DDE3EE", text: "#1A2B45",
  muted: "#6B7A99", sidebar: "#0D2137"
};
const btn = (v = "primary") => ({
  display: "inline-flex", alignItems: "center", gap: 7,
  padding: "9px 20px", borderRadius: 8, border: "none",
  fontWeight: 700, fontSize: 13, cursor: "pointer",
  transition: "all 0.15s", fontFamily: "inherit",
  ...(v === "primary" ? { background: `linear-gradient(135deg,${C.primary},${C.accent})`, color: "#fff", boxShadow: "0 3px 10px rgba(21,87,160,0.3)" } :
    v === "success" ? { background: "linear-gradient(135deg,#15803D,#22C55E)", color: "#fff" } :
    v === "danger"  ? { background: "#FEE2E2", color: "#B91C1C", border: "1.5px solid #FECACA" } :
    v === "outline" ? { background: "#fff", color: C.text, border: "1.5px solid " + C.border } :
    v === "ghost"   ? { background: "transparent", color: C.muted } : {})
});

// --- HELPERS -----------------------------------------------------
const genId = () => "C-" + new Date().getFullYear() + "-" + String(Math.floor(Math.random() * 9000) + 1000);
const todayStr = () => new Date().toISOString().split("T")[0];

// Date normalize: "15/04/2024" ya "2024-04-15" ya "April 15, 2024" → "YYYY-MM-DD"
function normalizeDate(raw) {
  if (!raw || !raw.trim()) return "";
  const s = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const m1 = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m1) return `${m1[3]}-${m1[2].padStart(2,"0")}-${m1[1].padStart(2,"0")}`;
  const m2 = s.match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/);
  if (m2) return `${m2[3]}-${m2[1].padStart(2,"0")}-${m2[2].padStart(2,"0")}`;
  const d = new Date(s);
  if (!isNaN(d)) return d.toISOString().split("T")[0];
  return "";
}

// Sheet ke "Actual" ya "Status" column me kabhi date ki jagah seedha
// "Done" / "Completed" / "Yes" jaisa text likha hota hai — is case me bhi
// step ko Completed maanna chahiye, sirf date parse na ho pane par blank
// mat chhodo.
const DONE_TEXT_WORDS = new Set(["done", "completed", "complete", "yes", "y", "ok", "✓", "✔", "d", "ho gaya", "hogaya"]);
function isDoneText(raw) {
  const t = (raw || "").trim().toLowerCase();
  return t.length > 0 && DONE_TEXT_WORDS.has(t);
}
// Actual cell resolve karo: real date mile to date return karo, warna agar
// "Done" jaisa text ho to sentinel "DONE" return karo (matlab: completed,
// specific date pata nahi), warna khaali string.
function resolveActualCell(raw) {
  const date = normalizeDate(raw);
  if (date) return date;
  if (isDoneText(raw)) return "DONE";
  return "";
}
// FMS2 sheet me Actual ke baad ek alag "Status" column hoti hai (har step ke
// liye) jisme "Done" likha hota hai. Actual cell me date ho to woh priority
// leta hai; warna Actual ya Status column me se kisi me bhi "Done" jaisa
// text mile to bhi step Completed maana jayega.
function resolveStepCompletion(actualRaw, statusRaw) {
  const date = normalizeDate(actualRaw);
  if (date) return date;
  if (isDoneText(actualRaw) || isDoneText(statusRaw)) return "DONE";
  return "";
}

// FMS2 sheet ke Status column me "NA" (Not Applicable) likha ho to portal me
// us step ka status "N/A" set hona chahiye.
const NA_TEXT_WORDS = new Set(["na", "n/a", "n.a.", "n.a", "not applicable", "not-applicable"]);
function isNaText(raw) {
  const t = (raw || "").trim().toLowerCase();
  return t.length > 0 && NA_TEXT_WORDS.has(t);
}

const initSteps = (steps) =>
  steps.reduce((a, s) => ({
    ...a,
    [s.id]: { planned: "", actual: "", status: "Pending", remarks: "", assignedTo: "", subStepsDone: {} }
  }), {});

const initBankFms2 = (banks, fms2Steps) =>
  banks.reduce((a, _, i) => ({ ...a, [i]: initSteps(fms2Steps) }), {});

// -- Module-level sheet-fetch helpers --
function sheetUrlToCsvModule(url) {
  if (!url || !url.trim()) return null;
  try {
    const idM = url.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
    if (!idM) return null;
    const gidM = url.match(/[#&?]gid=(\d+)/);
    return `https://docs.google.com/spreadsheets/d/${idM[1]}/export?format=csv&gid=${gidM ? gidM[1] : "0"}`;
  } catch { return null; }
}

async function fetchSheetTextModule(url) {
  const csvUrl = sheetUrlToCsvModule(url);
  if (!csvUrl) throw new Error("Invalid URL — must be a Google Sheet share link");
  try {
    const r = await fetch(csvUrl, { mode: "cors" });
    if (r.ok) { const t = await r.text(); if (t && t.trim().length > 5) return t; }
  } catch (_) {}
  try {
    const r = await fetch(`https://api.allorigins.win/get?url=${encodeURIComponent(csvUrl)}`);
    if (r.ok) { const d = await r.json(); if (d.contents && d.contents.trim().length > 5) return d.contents; }
  } catch (_) {}
  throw new Error("Fetch failed. Set the sheet to 'Anyone with link → Viewer'.");
}

function csvToTsvModule(csv) {
  if (!csv) return "";
  return csv.split("\n").map(line => {
    const fields = []; let cur = "", inQ = false;
    for (const ch of line) {
      if (ch === '"') { inQ = !inQ; }
      else if (ch === "," && !inQ) { fields.push(cur); cur = ""; }
      else { cur += ch; }
    }
    fields.push(cur);
    return fields.map(f => f.replace(/^"|"$/g, "").trim()).join("\t");
  }).join("\n");
}

// -- MERGE HELPER: sheet data ko EXISTING case ke saath merge karo -----
// Naye banks add karta hai (duplicate nahi), FMS1/FMS2 step dates sirf
// tabhi overwrite karta hai jab sheet me woh field khaali na ho — existing
// manual data (jo sheet me khaali hai) kabhi blank nahi hoti.
function mergeSheetIntoExistingCase(existing, proj, fms1Steps, fms2Steps) {
  // -- FMS1 steps merge --
  const fms1 = { ...(existing.fms1 || initSteps(fms1Steps)) };
  const applyFms1 = (stepId, planned, actual) => {
    if (!fms1[stepId]) return;
    const isDone = actual === "DONE";
    const realActual = isDone ? "" : actual;
    if (!planned && !realActual && !isDone) return; // sheet me kuch nahi — existing untouched
    fms1[stepId] = {
      ...fms1[stepId],
      planned: planned || fms1[stepId].planned || "",
      actual:  realActual || fms1[stepId].actual || "",
      status:  (isDone || realActual) ? "Completed" : (planned ? "In Progress" : (fms1[stepId].status || "Pending")),
    };
  };
  applyFms1(1, proj.fms1Step1Planned, proj.fms1Step1Actual);
  applyFms1(2, proj.fms1Step2Planned, proj.fms1Step2Actual);
  applyFms1(7, proj.fms1Step7Planned, proj.fms1Step7Actual);
  applyFms1(8, proj.fms1Step8Planned, proj.fms1Step8Actual);

  // -- Banks merge (add new banks from sheet, don't duplicate existing) --
  const existingBanks = (existing.form2Data && existing.form2Data.banks) || [];
  const bankKey = (b) => `${(b.bank || "").trim().toLowerCase()}|||${(b.branch || "").trim().toLowerCase()}`;
  const existingKeys = new Set(existingBanks.map(bankKey));
  const newBanks = (proj.banks || []).filter(b => b.bank && !existingKeys.has(bankKey(b)));
  const mergedBanks = [...existingBanks, ...newBanks];

  // NOTE: bankFms2 app me hamesha OBJECT hota hai (keyed by index "0","1","2"...),
  // Array nahi — initBankFms2() bhi object hi banata hai. Array methods (.map/.push)
  // use karne se "is not a function" error aata tha — ab object-safe tarike se merge:
  const bankFms2 = {};
  Object.keys(existing.bankFms2 || {}).forEach(k => { bankFms2[k] = { ...(existing.bankFms2[k] || {}) }; });
  newBanks.forEach((_, idx) => {
    const newIndex = existingBanks.length + idx;
    bankFms2[newIndex] = initSteps(fms2Steps);
  });

  // -- FMS2 step dates merge for each matched bank --
  const fms2StepMap = [
    [9,'s9p','s9a'],[10,'s10p','s10a'],[11,'s11p','s11a'],[12,'s12p','s12a'],[13,'s13p','s13a'],
    [14,'s14p','s14a'],[15,'s15p','s15a'],[16,'s16p','s16a'],[17,'s17p','s17a'],[18,'s18p','s18a'],
  ];
  mergedBanks.forEach((b, bi) => {
    const d = proj.bankFms2Dates?.[b.bank];
    if (!d || !bankFms2[bi]) return;
    fms2StepMap.forEach(([stepId, pk, ak]) => {
      if (bankFms2[bi][stepId] === undefined) return;
      const planned = d[pk] || "";
      const rawActual = d[ak] || "";
      const isDone = rawActual === "DONE";
      const actual = isDone ? "" : rawActual;
      const isNA = !!d[`s${stepId}n`]; // sheet Status column = "NA"
      if (!planned && !actual && !isDone && !isNA) return; // sheet me kuch nahi — existing untouched
      bankFms2[bi] = {
        ...bankFms2[bi],
        [stepId]: {
          ...bankFms2[bi][stepId],
          planned: planned || bankFms2[bi][stepId].planned || "",
          actual:  actual  || bankFms2[bi][stepId].actual  || "",
          status:  isNA ? "N/A" : ((isDone || actual) ? "Completed" : (planned ? "In Progress" : (bankFms2[bi][stepId].status || "Pending"))),
        },
      };
    });
  });

  const hasBanksNow = mergedBanks.length > 0;

  return {
    ...existing,
    fms1,
    form2Submitted: existing.form2Submitted || hasBanksNow,
    form2Data: hasBanksNow ? { ...(existing.form2Data || {}), banks: mergedBanks } : existing.form2Data,
    bankFms2: hasBanksNow ? bankFms2 : existing.bankFms2,
    _newBanksAdded: newBanks.length,
  };
}

// --- DEFAULT COLUMN MAPPINGS --------------------------------------
const DEFAULT_RAW_DATA_COLS = {
  timestamp:      0,
  clientName:     1,
  projectName:    2,
  proposalType:   3,
  concernedPerson:4,
  teamLeader:     5,
  assistant:      6,
  termLoan:       7,
  cashCredit:     8,
  bankGuarantee:  9,
  letterOfCredit: 10,
  overdraft:      11,
  lap:            12,
  sublimitCC:     13,
  attachmentUrl:  14,
  clientJobCode:  15,
};

const DEFAULT_RAW_DATA2_COLS = {
  timestamp:  0,
  jobCode:    1,
  bankName:   2,
  branch:     3,
  rm:         4,
  amount:     5,
  attachment: 6,
  clientName: 7,
  projectName:8,
};

const DEFAULT_FMS1_SHEET_COLS = {
  clientName:   1,
  jobCode:      9,
  step1Planned: 13,
  step1Actual:  14,
  step2Planned: 21,
  step2Actual:  22,
  step7Planned: 47,
  step7Actual:  48,
  step8Planned: 53,
  step8Actual:  54,
};

const DEFAULT_FMS2_SHEET_COLS = {
  jobCode:       1,
  clientName:    2,
  bankName:      5,
  step9Planned:  11,
  step9Actual:   12,
  step9Status:   13,
  step10Planned: 19,
  step10Actual:  20,
  step10Status:  21,
  step11Planned: 28,
  step11Actual:  29,
  step11Status:  30,
  step12Planned: 35,
  step12Actual:  36,
  step12Status:  37,
  step13Planned: 42,
  step13Actual:  43,
  step13Status:  44,
  step14Planned: 48,
  step14Actual:  49,
  step14Status:  50,
  step15Planned: 54,
  step15Actual:  55,
  step15Status:  56,
  step16Planned: 63,
  step16Actual:  64,
  step16Status:  65,
  step17Planned: 68,
  step17Actual:  69,
  step17Status:  70,
  step18Planned: 73,
  step18Actual:  74,
  step18Status:  75,
};

// --- COLUMN LETTER HELPER -----------------------------------------
const colLetter = (idx) => {
  let s = "";
  idx++;
  while (idx > 0) {
    const rem = (idx - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    idx = Math.floor((idx - 1) / 26);
  }
  return s;
};

// --- TSV PARSER ---------------------------------------------------
function parseTSV(text) {
  const lines = text.trim().split("\n").filter(l => l.trim());
  return lines.map(line => line.split("\t").map(c => c.trim()));
}

// --- COLUMN ADJUSTER COMPONENT -----------------------------------
function ColumnAdjuster({ title, colDefs, values, onChange, color = C.primary }) {
  const [open, setOpen] = useState(false);
  return (
    <div style={{ marginTop: 12, border: "1px solid " + C.border, borderRadius: 10, overflow: "hidden" }}>
      <div
        onClick={() => setOpen(o => !o)}
        style={{ padding: "11px 16px", background: "#F8FAFC", cursor: "pointer", display: "flex", justifyContent: "space-between", alignItems: "center" }}
      >
        <span style={{ fontWeight: 700, fontSize: 13, color }}>⚙️ {title} — Adjust Column Order</span>
        <span style={{ fontSize: 18, color: C.muted }}>{open ? "▲" : "▼"}</span>
      </div>
      {open && (
        <div style={{ padding: "16px", background: "#fff" }}>
          <div style={{ fontSize: 12, color: C.muted, marginBottom: 12, lineHeight: 1.6 }}>
            Enter the column number for each field below (0 = A, 1 = B, 2 = C ...).
            The first column of the sheet is always 0.
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px 20px" }}>
            {colDefs.map(({ key, label, hint }) => (
              <div key={key}>
                <label style={{ fontSize: 12, fontWeight: 600, color: C.text, display: "block", marginBottom: 4 }}>
                  {label}
                  {hint && <span style={{ fontWeight: 400, color: C.muted }}> ({hint})</span>}
                </label>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <input
                    type="number"
                    min={0}
                    value={values[key]}
                    onChange={e => onChange({ ...values, [key]: Number(e.target.value) })}
                    style={{ width: 64, padding: "6px 10px", border: "1.5px solid " + C.border, borderRadius: 6, fontSize: 13, fontWeight: 700, color: C.primary }}
                  />
                  <span style={{ fontSize: 12, color: C.muted, background: "#EFF6FF", padding: "3px 8px", borderRadius: 12 }}>
                    = Col {colLetter(values[key])}
                  </span>
                </div>
              </div>
            ))}
          </div>
          <div style={{ marginTop: 12, background: "#FFF8E7", border: "1px solid #FCD34D", borderRadius: 7, padding: "8px 12px", fontSize: 11, color: "#92650A" }}>
            ⚠ After changing here, paste and parse again — changes apply immediately.
          </div>
        </div>
      )}
    </div>
  );
}

// --- MAIN IMPORT COMPONENT ----------------------------------------
export function ImportFromSheet({ onImport, onUpdateExisting, onBack, fms1Steps, fms2Steps, existingCases, onStatusSync, sheetSyncCfg, onSaveSheetSyncCfg }) {
  const [step, setStep] = useState(1);
  const [rawData1Text,   setRawData1Text]   = useState("");
  const [rawData2Text,   setRawData2Text]   = useState("");
  const [fms1SheetText,  setFms1SheetText]  = useState("");
  const [fms2SheetText,  setFms2SheetText]  = useState("");
  const [parsedProjects, setParsedProjects] = useState([]);
  const [errors,         setErrors]         = useState([]);
  const [importing,      setImporting]      = useState(false);
  const [importResult,   setImportResult]   = useState(null);
  const [fms2MatchLog,   setFms2MatchLog]   = useState([]);

  // Column mapping states
  const [rd1Cols,  setRd1Cols]  = useState({ ...DEFAULT_RAW_DATA_COLS });
  const [rd2Cols,  setRd2Cols]  = useState({ ...DEFAULT_RAW_DATA2_COLS });
  const [fms1Cols, setFms1Cols] = useState({ ...DEFAULT_FMS1_SHEET_COLS });
  const [fms2Cols, setFms2Cols] = useState({ ...DEFAULT_FMS2_SHEET_COLS });

  // Main tab
  const [mainTab, setMainTab] = useState("import");

  // ── AUTO-SYNC STATES ─────────────────────────────────────────────
  // ✅ FIXED: Using syncUrl1/2/3/4 consistently throughout
  const [syncUrl1,        setSyncUrl1]        = useState(() => { try { return localStorage.getItem("fms_sync_url1") || ""; } catch { return ""; } });
  const [syncUrl2,        setSyncUrl2]        = useState(() => { try { return localStorage.getItem("fms_sync_url2") || ""; } catch { return ""; } });
  const [syncUrl3,        setSyncUrl3]        = useState(() => { try { return localStorage.getItem("fms_sync_url3") || ""; } catch { return ""; } });
  const [syncUrl4,        setSyncUrl4]        = useState(() => { try { return localStorage.getItem("fms_sync_url4") || ""; } catch { return ""; } });
  const [autoSyncOn,      setAutoSyncOn]      = useState(() => { try { return localStorage.getItem("fms_auto_sync") === "true"; } catch { return false; } });
  const [syncIntervalMin, setSyncIntervalMin] = useState(() => { try { return parseInt(localStorage.getItem("fms_sync_interval") || "30"); } catch { return 30; } });
  const [syncStatus,      setSyncStatus]      = useState("idle");
  const [syncLog,         setSyncLog]         = useState([]);
  const [lastSyncTime,    setLastSyncTime]    = useState(() => { try { return localStorage.getItem("fms_last_sync") || ""; } catch { return ""; } });
  const [syncRowCounts,   setSyncRowCounts]   = useState({ s1: 0, s2: 0, s3: 0, s4: 0 });
  const [syncDone,        setSyncDone]        = useState(false);
  const syncTimerRef = useRef(null);

  // Save settings to localStorage
  useEffect(() => { try { localStorage.setItem("fms_sync_url1", syncUrl1); } catch {} }, [syncUrl1]);
  useEffect(() => { try { localStorage.setItem("fms_sync_url2", syncUrl2); } catch {} }, [syncUrl2]);
  useEffect(() => { try { localStorage.setItem("fms_sync_url3", syncUrl3); } catch {} }, [syncUrl3]);
  useEffect(() => { try { localStorage.setItem("fms_sync_url4", syncUrl4); } catch {} }, [syncUrl4]);
  useEffect(() => {
    try {
      localStorage.setItem("fms_auto_sync",     String(autoSyncOn));
      localStorage.setItem("fms_sync_interval", String(syncIntervalMin));
    } catch {}
  }, [autoSyncOn, syncIntervalMin]);

  // ← NAYA: Sheet URLs + Auto Sync setting Firestore me bhi save/load hote hain
  // (settings/sheetSyncCfg) — ek baar save karo, kisi bhi Gmail/browser me same
  // dikhega. localStorage upar wala sirf instant local fallback hai.
  const ssLoadedRef = useRef(false);
  const ssLastRemoteRef = useRef("");
  useEffect(() => {
    if (!sheetSyncCfg) return;
    const r = {
      url1: sheetSyncCfg.url1 || "", url2: sheetSyncCfg.url2 || "",
      url3: sheetSyncCfg.url3 || "", url4: sheetSyncCfg.url4 || "",
      autoSync: !!sheetSyncCfg.autoSync,
      intervalMin: parseInt(sheetSyncCfg.intervalMin) || 30,
    };
    ssLastRemoteRef.current = JSON.stringify(r);
    setSyncUrl1(r.url1); setSyncUrl2(r.url2); setSyncUrl3(r.url3); setSyncUrl4(r.url4);
    setAutoSyncOn(r.autoSync); setSyncIntervalMin(r.intervalMin);
    ssLoadedRef.current = true;
  }, [sheetSyncCfg]);
  useEffect(() => {
    if (!ssLoadedRef.current || !onSaveSheetSyncCfg) return;
    const cur = { url1: syncUrl1, url2: syncUrl2, url3: syncUrl3, url4: syncUrl4, autoSync: autoSyncOn, intervalMin: parseInt(syncIntervalMin) || 30 };
    const curStr = JSON.stringify(cur);
    if (curStr === ssLastRemoteRef.current) return;
    const t = setTimeout(() => { ssLastRemoteRef.current = curStr; onSaveSheetSyncCfg(cur); }, 800);
    return () => clearTimeout(t);
  }, [syncUrl1, syncUrl2, syncUrl3, syncUrl4, autoSyncOn, syncIntervalMin, onSaveSheetSyncCfg]);

  // Google Sheet share URL → CSV export URL, Fetch sheet text (CORS fallback),
  // CSV→TSV: ab yeh module-level hain (fetchSheetTextModule etc, upar define
  // hain).
  const sheetUrlToCsv = sheetUrlToCsvModule;
  const fetchSheetText = fetchSheetTextModule;
  const csvToTsv = csvToTsvModule;

  // ── MAIN SYNC FUNCTION
  const runSync = useCallback(async () => {
    const urlArr = [syncUrl1, syncUrl2, syncUrl3, syncUrl4];
    if (!urlArr.some(u => u.trim())) {
      setSyncStatus("error");
      setSyncLog(["❌ No URL is set. Add the sheet URLs first."]);
      return;
    }
    setSyncStatus("fetching");
    setSyncDone(false);
    const log = [];
    const counts = { s1: 0, s2: 0, s3: 0, s4: 0 };
    const keys   = ["s1", "s2", "s3", "s4"];
    const names  = ["RAW DATA (Form1)", "RAW DATA2 (Banks)", "FMS1 Dates Sheet", "FMS2 Dates Sheet"];
    const setTxt = [setRawData1Text, setRawData2Text, setFms1SheetText, setFms2SheetText];
    const fetchedTsv = [undefined, undefined, undefined, undefined];

    for (let i = 0; i < 4; i++) {
      if (!urlArr[i].trim()) continue;
      log.push(`⏳ Sheet ${i+1} (${names[i]}) is being fetched...`);
      setSyncLog([...log]);
      try {
        const text = await fetchSheetText(urlArr[i]);
        const tsv = csvToTsv(text);
        setTxt[i](tsv);
        fetchedTsv[i] = tsv;
        counts[keys[i]] = text.trim().split("\n").length;
        log.push(`✅ Sheet ${i+1} — ${counts[keys[i]]} rows fetched`);
      } catch (e) {
        log.push(`❌ Sheet ${i+1} error: ${e.message}`);
      }
      setSyncLog([...log]);
    }

    if (!Object.values(counts).some(v => v > 0)) {
      setSyncStatus("error");
      log.push("❌ No data found. Check the URLs and sheet permissions.");
      setSyncLog([...log]);
      return;
    }

    setSyncRowCounts(counts);
    setSyncDone(true);
    const now = new Date().toLocaleString("en-IN");
    setLastSyncTime(now);
    try { localStorage.setItem("fms_last_sync", now); } catch {}

    // -- AUTO-IMPORT: fetched data seedha parse + Firebase me update karo --
    // Naye projects create honge, existing projects (job code match) ke
    // Banks / FMS1 Dates / FMS2 Dates + step completion automatically update ho jayenge.
    try {
      log.push("🔄 Auto-import started — updating Banks / FMS1 / FMS2 dates...");
      setSyncLog([...log]);
      let projects = parseRawData1(fetchedTsv[0]);
      if (projects.length > 0) {
        projects = parseRawData2(fetchedTsv[1], projects);
        projects = parseFms1Sheet(fetchedTsv[2], projects);
        projects = parseFms2Sheet(fetchedTsv[3], projects);
        await doImport(projects);
        const newCount = projects.filter(p => !p._existingCaseId).length;
        const updCount = projects.filter(p => p._existingCaseId).length;
        log.push(`🎉 Auto-import complete — ${newCount} new project(s), ${updCount} existing project(s) updated (Banks/FMS1/FMS2 dates).`);
      } else {
        log.push("⚠ No valid project row found in the RAW DATA sheet — auto-import skipped.");
      }
    } catch (e) {
      log.push(`❌ Auto-import error: ${e.message}`);
    }

    setSyncStatus("success");
    setSyncLog([...log]);
  }, [syncUrl1, syncUrl2, syncUrl3, syncUrl4, existingCases, fms1Steps, fms2Steps]);

  // AUTO-SYNC TIMER
  useEffect(() => {
    if (syncTimerRef.current) clearInterval(syncTimerRef.current);
    if (autoSyncOn && (syncUrl1 || syncUrl2 || syncUrl3 || syncUrl4)) {
      syncTimerRef.current = setInterval(() => runSync(), syncIntervalMin * 60 * 1000);
    }
    return () => { if (syncTimerRef.current) clearInterval(syncTimerRef.current); };
  }, [autoSyncOn, syncIntervalMin, syncUrl1, syncUrl2, syncUrl3, syncUrl4, runSync]);

  // -- STEP 1: Parse RAW DATA (Form1) ------------------------------
  const parseRawData1 = (textOverride) => {
    const rows = parseTSV(textOverride ?? rawData1Text);
    if (!rows.length) { setErrors(["RAW DATA is empty. Copy and paste it."]); return []; }

    const errs = [];
    const projects = [];
    const existingByJobCode = {};
    (existingCases || []).forEach(c => { if (c.clientJobCode) existingByJobCode[c.clientJobCode] = c; });

    let dataRows = rows;
    const firstCell = (rows[0][0] || "").toLowerCase();
    if (firstCell.includes("timestamp") || firstCell.includes("time") || firstCell.includes("sr")) {
      dataRows = rows.slice(1);
    }

    dataRows.forEach((row, idx) => {
      const rowNum = idx + 2;
      if (row.every(c => !c)) return;

      const jobCode    = row[rd1Cols.clientJobCode] || "";
      const clientName = row[rd1Cols.clientName]    || "";
      const projectName= row[rd1Cols.projectName]   || "";
      const teamLeader = row[rd1Cols.teamLeader]    || "";

      if (!clientName)  { errs.push(`Row ${rowNum}: Client Name missing`); return; }
      if (!projectName) { errs.push(`Row ${rowNum}: Project Name missing`); return; }
      if (!teamLeader)  { errs.push(`Row ${rowNum}: Team Leader missing`); return; }

      const existingCase = jobCode ? existingByJobCode[jobCode] : null;
      if (existingCase) {
        errs.push(`Row ${rowNum}: Job Code "${jobCode}" already exists — Banks / FMS1 / FMS2 dates will be UPDATED (no new project will be created)`);
      }

      const loanAmounts = {
        termLoan:      row[rd1Cols.termLoan]      || "",
        cashCredit:    row[rd1Cols.cashCredit]    || "",
        bankGuarantee: row[rd1Cols.bankGuarantee] || "",
        letterOfCredit:row[rd1Cols.letterOfCredit]|| "",
        overdraft:     row[rd1Cols.overdraft]     || "",
        lap:           row[rd1Cols.lap]           || "",
        sublimitCC:    row[rd1Cols.sublimitCC]    || "",
      };

      projects.push({
        _tempJobCode:    jobCode,
        _existingCaseId: existingCase ? existingCase.id : null,
        clientJobCode:   jobCode,
        clientName,
        projectName,
        proposalType:    row[rd1Cols.proposalType]    || "Fresh",
        concernedPerson: row[rd1Cols.concernedPerson] || "",
        teamLeader,
        assistant:       row[rd1Cols.assistant]       || "",
        loanAmounts,
        attachmentUrl:   row[rd1Cols.attachmentUrl]   || "",
        banks: [],
        fms1Step1Planned: "", fms1Step1Actual: "",
        fms1Step2Planned: "", fms1Step2Actual: "",
        fms1Step7Planned: "", fms1Step7Actual: "",
        fms1Step8Planned: "", fms1Step8Actual: "",
        bankFms2Dates: {},
      });
    });

    setErrors(errs);
    setParsedProjects(projects);
    if (projects.length > 0) setStep(2);
    return projects;
  };

  // -- STEP 2: Parse RAW DATA2 (Form2 – Banks) ---------------------
  const parseRawData2 = (textOverride, projectsOverride) => {
    const baseProjects = projectsOverride ?? parsedProjects;
    const rows = parseTSV(textOverride ?? rawData2Text);
    if (!rows.length) { setStep(3); return baseProjects; }

    let dataRows = rows;
    const firstCell = (rows[0][0] || "").toLowerCase();
    if (firstCell.includes("timestamp") || firstCell.includes("time")) dataRows = rows.slice(1);

    const banksByJobCode = {};
    dataRows.forEach(row => {
      if (row.every(c => !c)) return;
      const jobCode = row[rd2Cols.jobCode] || "";
      if (!jobCode) return;
      if (!banksByJobCode[jobCode]) banksByJobCode[jobCode] = [];
      banksByJobCode[jobCode].push({
        bank:   row[rd2Cols.bankName] || "",
        branch: row[rd2Cols.branch]   || "",
        rm:     row[rd2Cols.rm]       || "N",
        amount: row[rd2Cols.amount]   || "",
      });
    });

    const updated = baseProjects.map(p => ({
      ...p,
      banks: banksByJobCode[p._tempJobCode] || [],
    }));

    setParsedProjects(updated);
    setStep(3);
    return updated;
  };

  // -- STEP 3: Parse FMS1 Sheet ------------------------------------
  const parseFms1Sheet = (textOverride, projectsOverride) => {
    const baseProjects = projectsOverride ?? parsedProjects;
    const fms1Text = textOverride ?? fms1SheetText;
    if (!fms1Text.trim()) { setStep(4); return baseProjects; }

    const rows = parseTSV(fms1Text);
    let dataRows = rows;
    const firstCell = (rows[0][0] || "").toLowerCase();
    if (firstCell.includes("client") || firstCell.includes("name") || firstCell.includes("sr") || firstCell.includes("timestamp")) {
      dataRows = rows.slice(1);
    }

    const byClientName = {};
    const byJobCode    = {};

    dataRows.forEach(row => {
      if (row.every(c => !c)) return;
      const cName = (row[fms1Cols.clientName] || "").trim().toLowerCase();
      const jCode = (row[fms1Cols.jobCode]    || "").trim();
      const d = {
        s1p: normalizeDate(row[fms1Cols.step1Planned] || ""),
        s1a: resolveActualCell(row[fms1Cols.step1Actual]  || ""),
        s2p: normalizeDate(row[fms1Cols.step2Planned] || ""),
        s2a: resolveActualCell(row[fms1Cols.step2Actual]  || ""),
        s7p: normalizeDate(row[fms1Cols.step7Planned] || ""),
        s7a: resolveActualCell(row[fms1Cols.step7Actual]  || ""),
        s8p: normalizeDate(row[fms1Cols.step8Planned] || ""),
        s8a: resolveActualCell(row[fms1Cols.step8Actual]  || ""),
      };
      if (cName) byClientName[cName] = d;
      if (jCode) byJobCode[jCode]    = d;
    });

    const updated = baseProjects.map(p => {
      const key = p.clientName.trim().toLowerCase();
      const d   = byClientName[key] || byJobCode[p._tempJobCode] || null;
      if (!d) return p;
      return {
        ...p,
        fms1Step1Planned: d.s1p, fms1Step1Actual: d.s1a,
        fms1Step2Planned: d.s2p, fms1Step2Actual: d.s2a,
        fms1Step7Planned: d.s7p, fms1Step7Actual: d.s7a,
        fms1Step8Planned: d.s8p, fms1Step8Actual: d.s8a,
      };
    });

    setParsedProjects(updated);
    setStep(4);
    return updated;
  };

  // -- STEP 4: Parse FMS2 Sheet ------------------------------------
  const parseFms2Sheet = (textOverride, projectsOverride) => {
    const baseProjects = projectsOverride ?? parsedProjects;
    const fms2Text = textOverride ?? fms2SheetText;
    if (!fms2Text.trim()) { setStep(5); return baseProjects; }

    const rows = parseTSV(fms2Text);
    let dataRows = rows;
    const firstRow = rows[0] || [];
    const firstCell = (firstRow[0] || "").toLowerCase();
    const isHeader = firstCell.includes("client") || firstCell.includes("name") ||
                     firstCell.includes("sr") || firstCell.includes("bank") ||
                     firstCell.includes("code") || firstCell.includes("job") ||
                     (isNaN(Date.parse(firstCell)) && !/^\d/.test(firstCell));
    if (isHeader) dataRows = rows.slice(1);

    const norm = (s) => (s || "").trim().toLowerCase().replace(/\s+/g, " ");

    const bankVariants = (raw) => {
      const full = norm(raw);
      const parts = full.split(/\s*[–\-]\s*/).map(p => p.trim()).filter(Boolean);
      const variants = [full, ...parts];
      return [...new Set(variants)];
    };

    const byJobOnly    = {};
    const byJobBank    = {};
    const byClientBank = {};
    const byClientOnly = {};

    dataRows.forEach(row => {
      if (row.every(c => !c)) return;
      const cName   = norm(row[fms2Cols.clientName]);
      const rawBank = (row[fms2Cols.bankName] || "").trim();
      const bVars   = bankVariants(rawBank);
      const jCode   = (row[fms2Cols.jobCode] || "").trim();

      const d = {
        _sheetClient: row[fms2Cols.clientName] || "",
        _sheetBank:   rawBank,
        _sheetJob:    jCode,
        s9p:  normalizeDate(row[fms2Cols.step9Planned]  || ""),
        s9a:  resolveStepCompletion(row[fms2Cols.step9Actual] || "", row[fms2Cols.step9Status] || ""),
        s9n: isNaText(row[fms2Cols.step9Status] || "") || isNaText(row[fms2Cols.step9Actual] || ""),
        s10p: normalizeDate(row[fms2Cols.step10Planned] || ""),
        s10a: resolveStepCompletion(row[fms2Cols.step10Actual] || "", row[fms2Cols.step10Status] || ""),
        s10n: isNaText(row[fms2Cols.step10Status] || "") || isNaText(row[fms2Cols.step10Actual] || ""),
        s11p: normalizeDate(row[fms2Cols.step11Planned] || ""),
        s11a: resolveStepCompletion(row[fms2Cols.step11Actual] || "", row[fms2Cols.step11Status] || ""),
        s11n: isNaText(row[fms2Cols.step11Status] || "") || isNaText(row[fms2Cols.step11Actual] || ""),
        s12p: normalizeDate(row[fms2Cols.step12Planned] || ""),
        s12a: resolveStepCompletion(row[fms2Cols.step12Actual] || "", row[fms2Cols.step12Status] || ""),
        s12n: isNaText(row[fms2Cols.step12Status] || "") || isNaText(row[fms2Cols.step12Actual] || ""),
        s13p: normalizeDate(row[fms2Cols.step13Planned] || ""),
        s13a: resolveStepCompletion(row[fms2Cols.step13Actual] || "", row[fms2Cols.step13Status] || ""),
        s13n: isNaText(row[fms2Cols.step13Status] || "") || isNaText(row[fms2Cols.step13Actual] || ""),
        s14p: normalizeDate(row[fms2Cols.step14Planned] || ""),
        s14a: resolveStepCompletion(row[fms2Cols.step14Actual] || "", row[fms2Cols.step14Status] || ""),
        s14n: isNaText(row[fms2Cols.step14Status] || "") || isNaText(row[fms2Cols.step14Actual] || ""),
        s15p: normalizeDate(row[fms2Cols.step15Planned] || ""),
        s15a: resolveStepCompletion(row[fms2Cols.step15Actual] || "", row[fms2Cols.step15Status] || ""),
        s15n: isNaText(row[fms2Cols.step15Status] || "") || isNaText(row[fms2Cols.step15Actual] || ""),
        s16p: normalizeDate(row[fms2Cols.step16Planned] || ""),
        s16a: resolveStepCompletion(row[fms2Cols.step16Actual] || "", row[fms2Cols.step16Status] || ""),
        s16n: isNaText(row[fms2Cols.step16Status] || "") || isNaText(row[fms2Cols.step16Actual] || ""),
        s17p: normalizeDate(row[fms2Cols.step17Planned] || ""),
        s17a: resolveStepCompletion(row[fms2Cols.step17Actual] || "", row[fms2Cols.step17Status] || ""),
        s17n: isNaText(row[fms2Cols.step17Status] || "") || isNaText(row[fms2Cols.step17Actual] || ""),
        s18p: normalizeDate(row[fms2Cols.step18Planned] || ""),
        s18a: resolveStepCompletion(row[fms2Cols.step18Actual] || "", row[fms2Cols.step18Status] || ""),
        s18n: isNaText(row[fms2Cols.step18Status] || "") || isNaText(row[fms2Cols.step18Actual] || ""),
      };

      if (jCode) {
        bVars.forEach(v => { byJobBank[`${jCode}|||${v}`] = d; });
        if (!byJobOnly[jCode]) byJobOnly[jCode] = [];
        byJobOnly[jCode].push({ bVars, rawBank, d });
      }
      if (cName) {
        bVars.forEach(v => { byClientBank[`${cName}|||${v}`] = d; });
        if (!byClientOnly[cName]) byClientOnly[cName] = [];
        byClientOnly[cName].push({ bVars, rawBank, d });
      }
    });

    const findMatch = (proj, bank) => {
      const jCode  = (proj._tempJobCode || "").trim();
      const cNorm  = norm(proj.clientName);
      const bVarsSys = bankVariants(bank);

      const variantMatch = (sheetBVars) =>
        bVarsSys.some(sv => sheetBVars.some(shv =>
          sv === shv || sv.includes(shv) || shv.includes(sv)
        ));

      const wordMatch = (sheetBVars) =>
        bVarsSys.some(sv =>
          sheetBVars.some(shv => {
            const swds = shv.split(" ").filter(w => w.length >= 3);
            const pwds = sv.split(" ").filter(w => w.length >= 3);
            return swds.some(w => sv.includes(w)) || pwds.some(w => shv.includes(w));
          })
        );

      if (jCode) {
        const hit = bVarsSys.map(v => byJobBank[`${jCode}|||${v}`]).find(Boolean);
        if (hit) return { d: hit, how: `JobCode+Bank (variant match)` };
      }
      {
        const hit = bVarsSys.map(v => byClientBank[`${cNorm}|||${v}`]).find(Boolean);
        if (hit) return { d: hit, how: `ClientName+Bank (variant match)` };
      }
      if (jCode && byJobOnly[jCode]) {
        const hit = byJobOnly[jCode].find(x => variantMatch(x.bVars) || wordMatch(x.bVars));
        if (hit) return { d: hit.d, how: `JobCode+Bank partial (sheet:"${hit.rawBank}")` };
      }
      if (byClientOnly[cNorm]) {
        const hit = byClientOnly[cNorm].find(x => variantMatch(x.bVars) || wordMatch(x.bVars));
        if (hit) return { d: hit.d, how: `ClientName+Bank partial (sheet:"${hit.rawBank}")` };
      }
      if (jCode && byJobOnly[jCode]?.length === 1) {
        return { d: byJobOnly[jCode][0].d, how: `JobCode only (single bank row)` };
      }
      if (byClientOnly[cNorm]?.length === 1) {
        return { d: byClientOnly[cNorm][0].d, how: `ClientName only (single bank row)` };
      }
      return null;
    };

    const matchLog = [];
    const updated = baseProjects.map(p => {
      const bankFms2Dates = { ...p.bankFms2Dates };
      (p.banks || []).forEach(b => {
        const result = findMatch(p, b.bank);
        matchLog.push({
          client: p.clientName,
          job: p._tempJobCode,
          bank: b.bank,
          matched: !!result,
          how: result?.how || "❌ No match",
          sheetClient: result?.d?._sheetClient || "",
          sheetBank:   result?.d?._sheetBank   || "",
        });
        if (result) bankFms2Dates[b.bank] = result.d;
      });
      return { ...p, bankFms2Dates };
    });

    console.log("FMS2 Match Log:", matchLog);
    setFms2MatchLog(matchLog);
    setParsedProjects(updated);
    setStep(5);
    return updated;
  };

  // -- STEP 5: Firebase Import --------------------------------------
  const doImport = async (projectsOverride) => {
    const importList = projectsOverride ?? parsedProjects;
    setImporting(true);
    let success = 0, failed = 0;
    const resultDetails = [];
    const statusUpdates = {}; // caseId -> "running" | "completed" (auto-detected from step completion)

    for (const proj of importList) {
      try {
        // -- EXISTING PROJECT: sirf UPDATE karo (Banks/FMS1/FMS2 dates), naya case mat banao --
        if (proj._existingCaseId) {
          const existing = (existingCases || []).find(c => c.id === proj._existingCaseId);
          if (!existing) {
            failed++;
            resultDetails.push({ name: proj.clientName, status: "error", error: "Existing case not found (ID mismatch)" });
            continue;
          }
          const merged = mergeSheetIntoExistingCase(existing, proj, fms1Steps, fms2Steps);
          if (onUpdateExisting) {
            await onUpdateExisting(merged);
          } else {
            await onImport(merged); // fallback — parent doesn't support update, saves as-is
          }
          success++;
          resultDetails.push({ name: proj.clientName, status: "updated", id: existing.id });
          proj._resolvedCaseId = existing.id; // status-sync ke liye track karo, existingCases prop stale ho sakta hai
          continue;
        }

        const id      = genId();
        const fms1Init = initSteps(fms1Steps);

        const applyFms1Step = (stepId, planned, actual) => {
          if (!fms1Init[stepId]) return;
          const isDone = actual === "DONE";
          const realActual = isDone ? "" : actual;
          fms1Init[stepId] = {
            ...fms1Init[stepId],
            planned: planned || (stepId === 1 ? todayStr() : ""),
            actual:  realActual || "",
            status:  (isDone || realActual) ? "Completed" : (planned ? "In Progress" : "Pending"),
          };
        };
        applyFms1Step(1, proj.fms1Step1Planned, proj.fms1Step1Actual);
        applyFms1Step(2, proj.fms1Step2Planned, proj.fms1Step2Actual);
        applyFms1Step(7, proj.fms1Step7Planned, proj.fms1Step7Actual);
        applyFms1Step(8, proj.fms1Step8Planned, proj.fms1Step8Actual);

        const hasBanks = proj.banks && proj.banks.length > 0;
        const form2Data = hasBanks ? { banks: proj.banks } : null;
        let bankFms2    = hasBanks ? initBankFms2(proj.banks, fms2Steps) : null;

        if (hasBanks && bankFms2) {
          const fms2StepMap = [
            [9,  's9p',  's9a'],
            [10, 's10p', 's10a'],
            [11, 's11p', 's11a'],
            [12, 's12p', 's12a'],
            [13, 's13p', 's13a'],
            [14, 's14p', 's14a'],
            [15, 's15p', 's15a'],
            [16, 's16p', 's16a'],
            [17, 's17p', 's17a'],
            [18, 's18p', 's18a'],
          ];
          proj.banks.forEach((b, bankIdx) => {
            const d = proj.bankFms2Dates?.[b.bank];
            if (!d || !bankFms2[bankIdx]) return;
            fms2StepMap.forEach(([stepId, pk, ak]) => {
              if (bankFms2[bankIdx][stepId] === undefined) return;
              const planned = d[pk] || "";
              const rawActual = d[ak] || "";
              const isDone = rawActual === "DONE";
              const actual = isDone ? "" : rawActual;
              const isNA = !!d[`s${stepId}n`]; // sheet Status column = "NA"
              if (planned || actual || isDone || isNA) {
                bankFms2[bankIdx][stepId] = {
                  ...bankFms2[bankIdx][stepId],
                  planned,
                  actual,
                  status: isNA ? "N/A" : ((isDone || actual) ? "Completed" : (planned ? "In Progress" : "Pending")),
                };
              }
            });
          });
        }

        const newCase = {
          id,
          clientName:      proj.clientName,
          projectName:     proj.projectName,
          proposalType:    proj.proposalType,
          concernedPerson: proj.concernedPerson,
          teamLeader:      proj.teamLeader,
          assistant:       proj.assistant,
          loanAmounts:     proj.loanAmounts,
          clientJobCode:   proj.clientJobCode || id,
          createdDate:     todayStr(),
          form1Submitted:  true,
          form2Submitted:  hasBanks,
          form2Data,
          bankFms2,
          fms1: fms1Init,
          _importedFromSheet: true,
        };

        // -- Auto-detect Project Status (Running / Completed) from step completion --
        // Har configured FMS1 step "Completed" hai, aur (agar banks hain) har bank ke
        // har FMS2 step bhi "Completed" hai — tabhi status "Completed" set hoga.
        // Warna default "Running" (Drop/Post Sanction/Withdraw hamesha manual hi rahenge).
        const fms1AllDone = fms1Steps.length > 0 && fms1Steps.every(s => fms1Init[s.id]?.status === "Completed");
        let fms2AllDone = false;
        if (hasBanks && bankFms2) {
          fms2AllDone = proj.banks.every((b, bi) =>
            fms2Steps.every(s => bankFms2[bi]?.[s.id]?.status === "Completed")
          );
        }
        statusUpdates[id] = (fms1AllDone && hasBanks && fms2AllDone) ? "completed" : "running";
        proj._resolvedCaseId = id; // status-sync ke liye track karo (existingCases prop is-run me stale hoga)

        await onImport(newCase);
        success++;
        resultDetails.push({ name: proj.clientName, status: "success", id });
      } catch (err) {
        failed++;
        resultDetails.push({ name: proj.clientName, status: "error", error: err.message });
      }
    }

    setImportResult({ success, failed, details: resultDetails });
    setImporting(false);
    setStep(6);

    // Auto-set Project Status (Running/Completed) for all imported cases in one batch
    if (onStatusSync && Object.keys(statusUpdates).length > 0) {
      try { await onStatusSync(statusUpdates); } catch (e) { console.error("Status sync failed:", e); }
    }
  };

  // -- RENDER --------------------------------------------------------
  const stepLabels = ["", "RAW DATA", "Banks (Form2)", "FMS1 Dates", "FMS2 Dates", "Preview", "Done"];

  return (
    <div style={{ maxWidth: 820, margin: "0 auto", fontFamily: "inherit" }}>

      {/* Header */}
      <div style={{ background: "linear-gradient(135deg,#1557A0,#2196F3)", borderRadius: "14px 14px 0 0", padding: "20px 28px", display: "flex", alignItems: "center", gap: 14 }}>
        <div style={{ width: 44, height: 44, background: "rgba(255,255,255,0.15)", borderRadius: 12, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/></svg>
        </div>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 18, fontWeight: 800, color: "#fff" }}>Google Sheets Import</div>
          <div style={{ fontSize: 12, color: "rgba(255,255,255,0.75)", marginTop: 2 }}>RAW DATA + Banks + FMS1 / FMS2 Dates → Firebase</div>
        </div>
        {/* Tab switcher */}
        <div style={{ display: "flex", gap: 4, background: "rgba(0,0,0,0.2)", borderRadius: 10, padding: 4 }}>
          {[
            { key: "import",   label: "📋 Copy-Paste Import" },
            { key: "autosync", label: "🔄 Auto-Sync" },
          ].map(t => (
            <button key={t.key} onClick={() => setMainTab(t.key)} style={{
              padding: "7px 14px", borderRadius: 8, border: "none", fontWeight: 700, fontSize: 12,
              cursor: "pointer", fontFamily: "inherit", transition: "all 0.2s",
              background: mainTab === t.key ? "#fff" : "transparent",
              color: mainTab === t.key ? C.primary : "rgba(255,255,255,0.8)",
              boxShadow: mainTab === t.key ? "0 2px 8px rgba(0,0,0,0.15)" : "none",
            }}>{t.label}</button>
          ))}
        </div>
      </div>

      {/* ══════════════════════════════════════════════════════════════
           AUTO-SYNC TAB  ✅ FIXED
         ══════════════════════════════════════════════════════════════ */}
      {mainTab === "autosync" && (
        <div style={{ background: "#fff", borderRadius: "0 0 14px 14px", border: "1px solid #E5E7EB", borderTop: "none", padding: "24px 28px" }}>

          {/* Instructions */}
          <div style={{ background: "#EFF6FF", border: "1px solid #BFDBFE", borderRadius: 12, padding: "14px 18px", marginBottom: 20 }}>
            <div style={{ fontSize: 13, fontWeight: 800, color: "#1E40AF", marginBottom: 8 }}>📋 How to Set Up</div>
            {[
              "1. Set your Google Sheets to File → Share → 'Anyone with the link' → Viewer",
              "2. Enter the 4 sheet URLs below once — these settings are saved in the browser",
              "3. Click 'Sync Now' — data will automatically appear in the Copy-Paste Import tab",
              "4. Go to the 'Copy-Paste Import' tab and continue from Step 1",
              "5. Turn Auto-Sync ON — it keeps syncing automatically while the page is open",
            ].map((s, i) => (
              <div key={i} style={{ fontSize: 12, color: "#1E40AF", marginBottom: 4 }}>{s}</div>
            ))}
          </div>

          {/* ✅ FIXED: 4 Sheet URL Inputs using correct state variables */}
          <div style={{ display: "flex", flexDirection: "column", gap: 12, marginBottom: 20 }}>
            {[
              { label: "Sheet 1 — RAW DATA (Form 1)", val: syncUrl1, set: setSyncUrl1, key: "url1", color: "#F59E0B", note: "Client details, loan amounts" },
              { label: "Sheet 2 — RAW DATA2 (Banks)", val: syncUrl2, set: setSyncUrl2, key: "url2", color: "#2196F3", note: "Bank name, branch, RM, amount" },
              { label: "Sheet 3 — FMS1 Sheet",        val: syncUrl3, set: setSyncUrl3, key: "url3", color: "#16A34A", note: "FMS1 step planned/actual dates" },
              { label: "Sheet 4 — FMS2 Sheet",        val: syncUrl4, set: setSyncUrl4, key: "url4", color: "#8B5CF6", note: "FMS2 step planned/actual dates per bank" },
            ].map(({ label, val, set, key, color, note }) => (
              <div key={key} style={{ padding: "12px 16px", borderRadius: 10, border: "1.5px solid " + (val.trim() ? color + "55" : "#E5E7EB"), background: val.trim() ? color + "08" : "#FAFAFA" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                  <div style={{ width: 8, height: 8, borderRadius: "50%", background: val.trim() ? color : "#D1D5DB", flexShrink: 0 }} />
                  <span style={{ fontSize: 12, fontWeight: 700, color: val.trim() ? color : C.muted }}>{label}</span>
                  <span style={{ fontSize: 10, color: C.muted, marginLeft: 4 }}>— {note}</span>
                </div>
                <input
                  value={val}
                  onChange={e => set(e.target.value)}
                  placeholder="https://docs.google.com/spreadsheets/d/YOUR_ID/edit?usp=sharing"
                  style={{ width: "100%", padding: "8px 12px", border: "1px solid " + (val.trim() ? color + "44" : "#E5E7EB"), borderRadius: 7, fontSize: 12, color: C.text, background: "#fff", outline: "none", boxSizing: "border-box", fontFamily: "inherit" }}
                />
                {val.trim() && !val.includes("spreadsheets/d/") && (
                  <div style={{ fontSize: 11, color: "#B91C1C", marginTop: 4 }}>⚠ Does not look like a valid Google Sheet URL</div>
                )}
              </div>
            ))}
          </div>

          {/* Auto-Sync Controls */}
          <div style={{ background: "#F8FAFC", border: "1px solid #E5E7EB", borderRadius: 12, padding: "16px 18px", marginBottom: 20 }}>
            <div style={{ fontSize: 13, fontWeight: 800, color: C.text, marginBottom: 12 }}>⚙️ Auto-Sync Settings</div>
            <div style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
              {/* ON/OFF Toggle */}
              <div style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer" }} onClick={() => setAutoSyncOn(p => !p)}>
                <div style={{ position: "relative", width: 44, height: 24, background: autoSyncOn ? "#22C55E" : "#D1D5DB", borderRadius: 12, transition: "background 0.2s" }}>
                  <div style={{ position: "absolute", top: 2, left: autoSyncOn ? 22 : 2, width: 20, height: 20, borderRadius: "50%", background: "#fff", transition: "left 0.2s", boxShadow: "0 1px 4px rgba(0,0,0,0.2)" }} />
                </div>
                <span style={{ fontSize: 13, fontWeight: 700, color: autoSyncOn ? "#166534" : C.muted }}>
                  Auto-Sync {autoSyncOn ? "🟢 ON" : "⚪ OFF"}
                </span>
              </div>

              {/* Interval selector */}
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ fontSize: 12, color: C.muted }}>Every</span>
                <select
                  value={syncIntervalMin}
                  onChange={e => setSyncIntervalMin(Number(e.target.value))}
                  style={{ padding: "5px 10px", border: "1px solid #E5E7EB", borderRadius: 6, fontSize: 12, color: C.text, background: "#fff", outline: "none", fontFamily: "inherit", cursor: "pointer" }}
                >
                  {[5, 10, 15, 30, 60, 120].map(v => <option key={v} value={v}>{v} min</option>)}
                </select>
                <span style={{ fontSize: 12, color: C.muted }}>auto sync</span>
              </div>

              {/* Manual sync button */}
              <button
                onClick={runSync}
                disabled={syncStatus === "fetching"}
                style={{ ...btn("primary"), padding: "8px 18px", fontSize: 12, opacity: syncStatus === "fetching" ? 0.7 : 1 }}
              >
                {syncStatus === "fetching" ? "⏳ Fetching..." : "🔄 Sync Now"}
              </button>
            </div>
            {autoSyncOn && (
              <div style={{ marginTop: 10, fontSize: 11, color: "#166534", padding: "6px 10px", background: "#F0FDF4", border: "1px solid #86EFAC", borderRadius: 6 }}>
                ✓ Auto-sync active — syncs automatically every {syncIntervalMin} min while the page is open
              </div>
            )}
            {lastSyncTime && (
              <div style={{ marginTop: 8, fontSize: 11, color: C.muted }}>⏱ Last sync: {lastSyncTime}</div>
            )}
          </div>

          {/* Sync Status Log */}
          {syncLog.length > 0 && (
            <div style={{ background: "#0D2137", borderRadius: 10, padding: "14px 16px", marginBottom: 20, maxHeight: 200, overflowY: "auto" }}>
              {syncLog.map((line, i) => (
                <div key={i} style={{
                  fontSize: 12, fontFamily: "monospace", marginBottom: 3,
                  color: line.startsWith("❌") ? "#F87171"
                       : line.startsWith("✅") || line.startsWith("🎉") ? "#4ADE80"
                       : line.startsWith("⏳") ? "#60A5FA"
                       : "#CBD5E1"
                }}>
                  {line}
                </div>
              ))}
            </div>
          )}

          {/* ✅ FIXED: Replaced showSyncPreview/syncPreview/useFetchedData with syncDone */}
          {syncDone && (
            <div style={{ background: "#F0FDF4", border: "1.5px solid #86EFAC", borderRadius: 12, padding: "18px 20px", marginBottom: 20 }}>
              <div style={{ fontSize: 14, fontWeight: 800, color: "#166534", marginBottom: 8 }}>✅ Data Successfully Fetched!</div>
              <div style={{ fontSize: 12, color: "#16A34A", marginBottom: 12 }}>
                {[
                  syncRowCounts.s1 > 0 && `Sheet 1 (RAW DATA): ${syncRowCounts.s1} rows`,
                  syncRowCounts.s2 > 0 && `Sheet 2 (Banks): ${syncRowCounts.s2} rows`,
                  syncRowCounts.s3 > 0 && `Sheet 3 (FMS1): ${syncRowCounts.s3} rows`,
                  syncRowCounts.s4 > 0 && `Sheet 4 (FMS2): ${syncRowCounts.s4} rows`,
                ].filter(Boolean).join("  •  ")}
              </div>
              <div style={{ background: "#fff", border: "1px solid #86EFAC", borderRadius: 8, padding: "12px 16px", fontSize: 13, color: "#166534" }}>
                🔄 Auto-import is also done — new projects were created and Banks / FMS1 / FMS2 dates of existing projects were updated.<br/>
                <span style={{ fontSize: 12, color: C.muted, marginTop: 4, display: "block" }}>
                  For details check the sync log below, or open the "📋 Copy-Paste Import" tab to see the Preview (Step 5).
                </span>
              </div>
              <button
                onClick={() => setMainTab("import")}
                style={{ ...btn("success"), marginTop: 14, fontSize: 13 }}
              >
                📋 Go to Copy-Paste Import Tab →
              </button>
            </div>
          )}

          {/* Empty state */}
          {syncStatus === "idle" && !syncDone && (
            <div style={{ textAlign: "center", padding: "40px 20px", background: "#F8FAFC", borderRadius: 12, border: "2px dashed #DDE3EE" }}>
              <div style={{ fontSize: 36, marginBottom: 12 }}>🔄</div>
              <div style={{ fontSize: 14, fontWeight: 700, color: C.text, marginBottom: 6 }}>Add Google Sheet URLs and Sync</div>
              <div style={{ fontSize: 12, color: C.muted }}>After setting the URLs once, turn auto-sync ON — everything becomes automatic</div>
            </div>
          )}

          {syncStatus === "error" && !syncDone && (
            <div style={{ background: "#FEF2F2", border: "1.5px solid #FECACA", borderRadius: 12, padding: "16px 20px" }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: "#B91C1C", marginBottom: 6 }}>❌ Sync Failed</div>
              <div style={{ fontSize: 12, color: "#B91C1C" }}>
                Check the URLs — the Google Sheet must have "Anyone with the link → Viewer" permission.
              </div>
            </div>
          )}
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════
           COPY-PASTE IMPORT TAB
         ══════════════════════════════════════════════════════════════ */}
      {mainTab === "import" && (
        <>
          {/* Step Indicator */}
          <div style={{ background: "#F8FAFC", borderLeft: "1px solid #E5E7EB", borderRight: "1px solid #E5E7EB", padding: "12px 20px", display: "flex", gap: 6, alignItems: "center", overflowX: "auto" }}>
            {[1,2,3,4,5,6].map(s => (
              <div key={s} style={{ display: "flex", alignItems: "center", gap: 6, whiteSpace: "nowrap" }}>
                <div style={{
                  width: 26, height: 26, borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center",
                  fontSize: 11, fontWeight: 800,
                  background: step === s ? C.primary : step > s ? "#22C55E" : "#E5E7EB",
                  color: step >= s ? "#fff" : C.muted, transition: "all 0.2s"
                }}>{step > s ? "✓" : s}</div>
                <span style={{ fontSize: 11, fontWeight: 600, color: step === s ? C.primary : step > s ? "#16A34A" : C.muted }}>{stepLabels[s]}</span>
                {s < 6 && <div style={{ width: 18, height: 2, background: step > s ? "#22C55E" : "#E5E7EB", borderRadius: 2 }} />}
              </div>
            ))}
          </div>

          {/* Body */}
          <div style={{ background: "#fff", borderRadius: "0 0 14px 14px", border: "1px solid #E5E7EB", borderTop: "none", padding: "28px" }}>

            {/* Error box */}
            {errors.length > 0 && (
              <div style={{ background: "#FEF2F2", border: "1.5px solid #FECACA", borderRadius: 10, padding: "14px 16px", marginBottom: 20 }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: "#B91C1C", marginBottom: 8 }}>⚠ {errors.length} Warning(s)</div>
                {errors.map((e, i) => <div key={i} style={{ fontSize: 12, color: "#B91C1C", marginBottom: 4 }}>• {e}</div>)}
              </div>
            )}

            {/* --- STEP 1: RAW DATA --- */}
            {step === 1 && (
              <div>
                <div style={{ fontSize: 15, fontWeight: 800, color: C.text, marginBottom: 6 }}>Step 1 — Paste RAW DATA Sheet</div>
                <div style={{ fontSize: 13, color: C.muted, marginBottom: 16, lineHeight: 1.7 }}>
                  1. Open the <b>RAW DATA</b> tab in Google Sheet &nbsp;
                  2. <b>Ctrl+A → Ctrl+C</b> (copy the whole sheet) &nbsp;
                  3. Paste into the box below with <b>Ctrl+V</b>
                </div>
                <div style={{ background: "#F0F7FF", border: "1px solid #BFDBFE", borderRadius: 10, padding: "14px 16px", marginBottom: 14, fontSize: 12 }}>
                  <div style={{ fontWeight: 700, color: C.primary, marginBottom: 8 }}>📋 Expected Columns (RAW DATA):</div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "4px 16px" }}>
                    {[
                      ["A","Timestamp"],["B","Client Name"],["C","Project Name"],
                      ["D","Proposal Type"],["E","Concerned Person"],["F","Team Leader"],
                      ["G","Team Engaged"],["H","Term Loan"],["I","CC Amt"],
                      ["J","BG Amt"],["K","LC Amt"],["L","OD Amt"],
                      ["M","LAP Amt"],["N","Sublimit CC"],["O","Attachment URL"],["P","Client Job Code"]
                    ].map(([col, name]) => (
                      <div key={col} style={{ display: "flex", gap: 6 }}>
                        <span style={{ fontWeight: 700, color: C.primary, minWidth: 18 }}>{col}:</span>
                        <span style={{ color: C.muted }}>{name}</span>
                      </div>
                    ))}
                  </div>
                </div>
                <textarea value={rawData1Text} onChange={e => setRawData1Text(e.target.value)}
                  placeholder="Paste RAW DATA sheet data here..."
                  style={{ width: "100%", height: 200, padding: "12px", border: "1.5px solid " + C.border, borderRadius: 8, fontSize: 12, fontFamily: "monospace", resize: "vertical", outline: "none", boxSizing: "border-box", color: C.text, lineHeight: 1.5 }} />
                <div style={{ fontSize: 11, color: C.muted, marginTop: 6 }}>
                  {rawData1Text ? `${rawData1Text.trim().split("\n").length} rows detected` : "No data"}
                </div>
                <ColumnAdjuster
                  title="RAW DATA Column Mapping"
                  color={C.primary}
                  values={rd1Cols}
                  onChange={setRd1Cols}
                  colDefs={[
                    {key:"clientName",     label:"Client Name",          hint:"Default: B(1)"},
                    {key:"projectName",    label:"Project Name",         hint:"Default: C(2)"},
                    {key:"proposalType",   label:"Proposal Type",        hint:"Default: D(3)"},
                    {key:"concernedPerson",label:"Concerned Person",     hint:"Default: E(4)"},
                    {key:"teamLeader",     label:"Team Leader",          hint:"Default: F(5)"},
                    {key:"assistant",      label:"Team Engaged",         hint:"Default: G(6)"},
                    {key:"termLoan",       label:"Term Loan",            hint:"Default: H(7)"},
                    {key:"cashCredit",     label:"Cash Credit (CC)",     hint:"Default: I(8)"},
                    {key:"bankGuarantee",  label:"Bank Guarantee (BG)",  hint:"Default: J(9)"},
                    {key:"letterOfCredit", label:"Letter of Credit (LC)",hint:"Default: K(10)"},
                    {key:"overdraft",      label:"Overdraft (OD)",       hint:"Default: L(11)"},
                    {key:"lap",            label:"LAP",                  hint:"Default: M(12)"},
                    {key:"sublimitCC",     label:"Sublimit CC",          hint:"Default: N(13)"},
                    {key:"attachmentUrl",  label:"Attachment URL",       hint:"Default: O(14)"},
                    {key:"clientJobCode",  label:"Client Job Code",      hint:"Default: P(15)"},
                  ]}
                />
                <div style={{ display: "flex", gap: 12, marginTop: 20 }}>
                  <button style={btn("primary")} onClick={parseRawData1}>Parse & Next →</button>
                  <button style={btn("ghost")} onClick={onBack}>Cancel</button>
                </div>
              </div>
            )}

            {/* --- STEP 2: RAW DATA2 (Banks) --- */}
            {step === 2 && (
              <div>
                <div style={{ fontSize: 15, fontWeight: 800, color: C.text, marginBottom: 6 }}>Step 2 — Paste RAW DATA2 (Banks)</div>
                <div style={{ fontSize: 13, color: C.muted, marginBottom: 14, lineHeight: 1.7 }}>
                  Bank data is optional. Click <b>"Skip"</b> to skip.
                </div>
                <div style={{ background: "#F0F7FF", border: "1px solid #BFDBFE", borderRadius: 10, padding: "14px 16px", marginBottom: 14, fontSize: 12 }}>
                  <div style={{ fontWeight: 700, color: C.primary, marginBottom: 8 }}>📋 Expected Columns (RAW DATA2):</div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "4px 16px" }}>
                    {[["A","Timestamp"],["B","Client Job Code"],["C","Bank Name"],["D","Branch"],["E","RM"],["F","Loan Amount"],["G","Attachment"],["H","Client Name (ref)"],["I","Project Name (ref)"]].map(([col, name]) => (
                      <div key={col} style={{ display: "flex", gap: 6 }}>
                        <span style={{ fontWeight: 700, color: C.primary, minWidth: 18 }}>{col}:</span>
                        <span style={{ color: C.muted }}>{name}</span>
                      </div>
                    ))}
                  </div>
                </div>
                <textarea value={rawData2Text} onChange={e => setRawData2Text(e.target.value)}
                  placeholder="Paste RAW DATA2 (Bank data) here..."
                  style={{ width: "100%", height: 180, padding: "12px", border: "1.5px solid " + C.border, borderRadius: 8, fontSize: 12, fontFamily: "monospace", resize: "vertical", outline: "none", boxSizing: "border-box", color: C.text }} />
                <ColumnAdjuster
                  title="RAW DATA2 Column Mapping"
                  color="#7C3AED"
                  values={rd2Cols}
                  onChange={setRd2Cols}
                  colDefs={[
                    {key:"jobCode",    label:"Client Job Code", hint:"Default: B(1)"},
                    {key:"bankName",   label:"Bank Name",       hint:"Default: C(2)"},
                    {key:"branch",     label:"Branch",          hint:"Default: D(3)"},
                    {key:"rm",         label:"RM",              hint:"Default: E(4)"},
                    {key:"amount",     label:"Loan Amount",     hint:"Default: F(5)"},
                    {key:"attachment", label:"Attachment",      hint:"Default: G(6)"},
                  ]}
                />
                <div style={{ background: "#F0FDF4", border: "1px solid #86EFAC", borderRadius: 8, padding: "10px 14px", marginTop: 14 }}>
                  <span style={{ fontSize: 13, fontWeight: 700, color: "#166534" }}>✅ {parsedProjects.length} projects parsed from RAW DATA</span>
                  {parsedProjects.some(p => p._existingCaseId) && (
                    <div style={{ fontSize: 11, color: "#1D4ED8", marginTop: 4, fontWeight: 600 }}>
                      🔄 {parsedProjects.filter(p => p._existingCaseId).length} already exist — their Banks/FMS1/FMS2 dates will be UPDATED (no new project will be created)
                    </div>
                  )}
                </div>
                <div style={{ display: "flex", gap: 12, marginTop: 20 }}>
                  <button style={btn("primary")} onClick={parseRawData2}>Parse Banks & Next →</button>
                  <button style={btn("outline")} onClick={() => setStep(3)}>Skip (Banks Later)</button>
                  <button style={btn("ghost")} onClick={() => setStep(1)}>← Back</button>
                </div>
              </div>
            )}

            {/* --- STEP 3: FMS1 Sheet --- */}
            {step === 3 && (
              <div>
                <div style={{ fontSize: 15, fontWeight: 800, color: C.text, marginBottom: 4 }}>Step 3 — Paste FMS1 Sheet (Step 1–8 Dates)</div>
                <div style={{ fontSize: 13, color: C.muted, marginBottom: 14, lineHeight: 1.7 }}>
                  In your Google Sheet open the tab named <b>"FMS1"</b> that has Planned and Actual dates of Steps 1,2,7,8 along with the Client name.<br/>
                  <b>Ctrl+A → Ctrl+C → Ctrl+V below</b>. Click "Skip" to skip.
                </div>
                <div style={{ background: "#FFF8E7", border: "1px solid #FCD34D", borderRadius: 10, padding: "14px 16px", marginBottom: 14, fontSize: 12 }}>
                  <div style={{ fontWeight: 700, color: "#92650A", marginBottom: 8 }}>📋 FMS1 Sheet — Matching Logic:</div>
                  <div style={{ color: "#78350F", lineHeight: 1.8 }}>
                    • Matched by <b>Client Name column</b> (compared with the RAW DATA Client Name)<br/>
                    • Col N (default) = Step 1 Planned Date &nbsp;|&nbsp; Col O = Step 1 Actual Date<br/>
                    • Col V = Step 2 Planned &nbsp;|&nbsp; Col W = Step 2 Actual<br/>
                    • Col AV = Step 7 Planned &nbsp;|&nbsp; Col AW = Step 7 Actual<br/>
                    • Col BB = Step 8 Planned &nbsp;|&nbsp; Col BC = Step 8 Actual<br/>
                    • Date format: DD/MM/YYYY ya YYYY-MM-DD dono kaam karenge
                  </div>
                </div>
                <textarea value={fms1SheetText} onChange={e => setFms1SheetText(e.target.value)}
                  placeholder="Paste FMS1 Sheet data here..."
                  style={{ width: "100%", height: 180, padding: "12px", border: "1.5px solid " + C.border, borderRadius: 8, fontSize: 12, fontFamily: "monospace", resize: "vertical", outline: "none", boxSizing: "border-box", color: C.text }} />
                <div style={{ fontSize: 11, color: C.muted, marginTop: 6 }}>
                  {fms1SheetText ? `${fms1SheetText.trim().split("\n").length} rows detected` : "No data (optional)"}
                </div>
                <ColumnAdjuster
                  title="FMS1 Sheet Column Mapping"
                  color="#16A34A"
                  values={fms1Cols}
                  onChange={setFms1Cols}
                  colDefs={[
                    {key:"clientName",   label:"Client Name (match key)",       hint:"Default: B(1)"},
                    {key:"jobCode",      label:"Client Code (alternate match)",  hint:"Default: J(9)"},
                    {key:"step1Planned", label:"Step 1 — PLANNED",              hint:"Default: N(13)"},
                    {key:"step1Actual",  label:"Step 1 — ACTUAL",               hint:"Default: O(14)"},
                    {key:"step2Planned", label:"Step 2 — PLANNED",              hint:"Default: V(21)"},
                    {key:"step2Actual",  label:"Step 2 — ACTUAL",               hint:"Default: W(22)"},
                    {key:"step7Planned", label:"Step 7 — PLANNED",              hint:"Default: AV(47)"},
                    {key:"step7Actual",  label:"Step 7 — ACTUAL",               hint:"Default: AW(48)"},
                    {key:"step8Planned", label:"Step 8 — PLANNED",              hint:"Default: BB(53)"},
                    {key:"step8Actual",  label:"Step 8 — ACTUAL",               hint:"Default: BC(54)"},
                  ]}
                />
                <div style={{ display: "flex", gap: 12, marginTop: 20 }}>
                  <button style={btn("primary")} onClick={parseFms1Sheet}>Parse FMS1 Dates & Next →</button>
                  <button style={btn("outline")} onClick={() => setStep(4)}>Skip</button>
                  <button style={btn("ghost")} onClick={() => setStep(2)}>← Back</button>
                </div>
              </div>
            )}

            {/* --- STEP 4: FMS2 Sheet --- */}
            {step === 4 && (
              <div>
                <div style={{ fontSize: 15, fontWeight: 800, color: C.text, marginBottom: 4 }}>Step 4 — Paste FMS2 Sheet (Steps 9–18 Dates per Bank)</div>
                <div style={{ fontSize: 13, color: C.muted, marginBottom: 14, lineHeight: 1.7 }}>
                  In your Google Sheet open the tab named <b>"FMS2"</b> that has Planned and Actual dates of Steps 9–18 along with Client Code + Bank Name.<br/>
                  Click "Skip" to skip.
                </div>
                <div style={{ background: "#FFF0F9", border: "1px solid #F9A8D4", borderRadius: 10, padding: "14px 16px", marginBottom: 14, fontSize: 12 }}>
                  <div style={{ fontWeight: 700, color: "#9D174D", marginBottom: 8 }}>📋 FMS2 Sheet — Matching Logic:</div>
                  <div style={{ color: "#831843", lineHeight: 1.8 }}>
                    • Matched by <b>Client Code (Col B)</b> + <b>Bank Name (Col F)</b><br/>
                    • Col L/M = Step 9 &nbsp;|&nbsp; T/U = Step 10 &nbsp;|&nbsp; AC/AD = Step 11 &nbsp;|&nbsp; AJ/AK = Step 12<br/>
                    • AQ/AR = Step 13 &nbsp;|&nbsp; AW/AX = Step 14 &nbsp;|&nbsp; BC/BD = Step 15 &nbsp;|&nbsp; BL/BM = Step 16<br/>
                    • BQ/BR = Step 17 &nbsp;|&nbsp; BV/BW = Step 18<br/>
                    • Multiple banks of one client are matched separately
                  </div>
                </div>
                <textarea value={fms2SheetText} onChange={e => setFms2SheetText(e.target.value)}
                  placeholder="Paste FMS2 Sheet data here (Client Code + Bank Name + Steps 9-18)..."
                  style={{ width: "100%", height: 180, padding: "12px", border: "1.5px solid " + C.border, borderRadius: 8, fontSize: 12, fontFamily: "monospace", resize: "vertical", outline: "none", boxSizing: "border-box", color: C.text }} />
                <div style={{ fontSize: 11, color: C.muted, marginTop: 6 }}>
                  {fms2SheetText ? `${fms2SheetText.trim().split("\n").length} rows detected` : "No data (optional)"}
                </div>
                <ColumnAdjuster
                  title="FMS2 Sheet Column Mapping"
                  color="#9D174D"
                  values={fms2Cols}
                  onChange={setFms2Cols}
                  colDefs={[
                    {key:"jobCode",       label:"Client Code (match key)",  hint:"Default: B(1)"},
                    {key:"clientName",    label:"Client Name (match key)",  hint:"Default: C(2)"},
                    {key:"bankName",      label:"Bank Name (match key)",    hint:"Default: F(5)"},
                    {key:"step9Planned", label:"Step 9 — PLANNED",         hint:"Default: L(11)"},
                    {key:"step9Actual",  label:"Step 9 — ACTUAL",          hint:"Default: M(12)"},
                    {key:"step9Status",  label:"Step 9 — STATUS (Done?)",  hint:"Default: N(13) — Completed if \"Done\" is written"},
                    {key:"step10Planned", label:"Step 10 — PLANNED",         hint:"Default: T(19)"},
                    {key:"step10Actual",  label:"Step 10 — ACTUAL",          hint:"Default: U(20)"},
                    {key:"step10Status",  label:"Step 10 — STATUS (Done?)",  hint:"Default: V(21) — Completed if \"Done\" is written"},
                    {key:"step11Planned", label:"Step 11 — PLANNED",         hint:"Default: AC(28)"},
                    {key:"step11Actual",  label:"Step 11 — ACTUAL",          hint:"Default: AD(29)"},
                    {key:"step11Status",  label:"Step 11 — STATUS (Done?)",  hint:"Default: AE(30) — Completed if \"Done\" is written"},
                    {key:"step12Planned", label:"Step 12 — PLANNED",         hint:"Default: AJ(35)"},
                    {key:"step12Actual",  label:"Step 12 — ACTUAL",          hint:"Default: AK(36)"},
                    {key:"step12Status",  label:"Step 12 — STATUS (Done?)",  hint:"Default: AL(37) — Completed if \"Done\" is written"},
                    {key:"step13Planned", label:"Step 13 — PLANNED",         hint:"Default: AQ(42)"},
                    {key:"step13Actual",  label:"Step 13 — ACTUAL",          hint:"Default: AR(43)"},
                    {key:"step13Status",  label:"Step 13 — STATUS (Done?)",  hint:"Default: AS(44) — Completed if \"Done\" is written"},
                    {key:"step14Planned", label:"Step 14 — PLANNED",         hint:"Default: AW(48)"},
                    {key:"step14Actual",  label:"Step 14 — ACTUAL",          hint:"Default: AX(49)"},
                    {key:"step14Status",  label:"Step 14 — STATUS (Done?)",  hint:"Default: AY(50) — Completed if \"Done\" is written"},
                    {key:"step15Planned", label:"Step 15 — PLANNED",         hint:"Default: BC(54)"},
                    {key:"step15Actual",  label:"Step 15 — ACTUAL",          hint:"Default: BD(55)"},
                    {key:"step15Status",  label:"Step 15 — STATUS (Done?)",  hint:"Default: BE(56) — Completed if \"Done\" is written"},
                    {key:"step16Planned", label:"Step 16 — PLANNED",         hint:"Default: BL(63)"},
                    {key:"step16Actual",  label:"Step 16 — ACTUAL",          hint:"Default: BM(64)"},
                    {key:"step16Status",  label:"Step 16 — STATUS (Done?)",  hint:"Default: BN(65) — Completed if \"Done\" is written"},
                    {key:"step17Planned", label:"Step 17 — PLANNED",         hint:"Default: BQ(68)"},
                    {key:"step17Actual",  label:"Step 17 — ACTUAL",          hint:"Default: BR(69)"},
                    {key:"step17Status",  label:"Step 17 — STATUS (Done?)",  hint:"Default: BS(70) — Completed if \"Done\" is written"},
                    {key:"step18Planned", label:"Step 18 — PLANNED",         hint:"Default: BV(73)"},
                    {key:"step18Actual",  label:"Step 18 — ACTUAL",          hint:"Default: BW(74)"},
                    {key:"step18Status",  label:"Step 18 — STATUS (Done?)",  hint:"Default: BX(75) — Completed if \"Done\" is written"},
                  ]}
                />
                <div style={{ display: "flex", gap: 12, marginTop: 20 }}>
                  <button style={btn("primary")} onClick={parseFms2Sheet}>Parse FMS2 Dates & Next →</button>
                  <button style={btn("outline")} onClick={() => setStep(5)}>Skip</button>
                  <button style={btn("ghost")} onClick={() => setStep(3)}>← Back</button>
                </div>
              </div>
            )}

            {/* --- STEP 5: Preview --- */}
            {step === 5 && (
              <div>
                <div style={{ fontSize: 15, fontWeight: 800, color: C.text, marginBottom: 4 }}>Step 5 — Preview & Confirm Import</div>
                <div style={{ fontSize: 13, color: C.muted, marginBottom: 20 }}>
                  {parsedProjects.length} projects will be imported. Review, then click "Import to Firebase".
                </div>

                {/* Summary pills */}
                <div style={{ display: "flex", gap: 12, marginBottom: 20, flexWrap: "wrap" }}>
                  <div style={{ background: "#EFF6FF", border: "1px solid #BFDBFE", borderRadius: 20, padding: "6px 16px", fontSize: 13, fontWeight: 700, color: C.primary }}>
                    📁 {parsedProjects.length} Projects
                  </div>
                  <div style={{ background: "#F0FDF4", border: "1px solid #86EFAC", borderRadius: 20, padding: "6px 16px", fontSize: 13, fontWeight: 700, color: "#16A34A" }}>
                    ✨ {parsedProjects.filter(p => !p._existingCaseId).length} New
                  </div>
                  {parsedProjects.some(p => p._existingCaseId) && (
                    <div style={{ background: "#EFF6FF", border: "1px solid #93C5FD", borderRadius: 20, padding: "6px 16px", fontSize: 13, fontWeight: 700, color: "#1D4ED8" }}>
                      🔄 {parsedProjects.filter(p => p._existingCaseId).length} Update (Existing)
                    </div>
                  )}
                  <div style={{ background: "#F0FDF4", border: "1px solid #86EFAC", borderRadius: 20, padding: "6px 16px", fontSize: 13, fontWeight: 700, color: "#16A34A" }}>
                    🏦 {parsedProjects.filter(p => p.banks.length > 0).length} with Banks
                  </div>
                  <div style={{ background: "#FFF8E7", border: "1px solid #FCD34D", borderRadius: 20, padding: "6px 16px", fontSize: 13, fontWeight: 700, color: "#92650A" }}>
                    📅 FMS1: {parsedProjects.filter(p => p.fms1Step1Planned).length} matched
                  </div>
                  <div style={{ background: "#FFF0F9", border: "1px solid #F9A8D4", borderRadius: 20, padding: "6px 16px", fontSize: 13, fontWeight: 700, color: "#9D174D" }}>
                    📅 FMS2: {parsedProjects.filter(p => Object.keys(p.bankFms2Dates || {}).length > 0).length} matched
                  </div>
                </div>

                {/* Preview table */}
                <div style={{ overflowX: "auto", borderRadius: 10, border: "1px solid " + C.border }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                    <thead>
                      <tr>
                        {["#", "Client Name", "Project", "Banks", "FMS1 Step1 Planned", "FMS1 Step1 Actual", "FMS2 Banks Matched"].map(h => (
                          <th key={h} style={{ padding: "10px 12px", textAlign: "left", fontSize: 11, fontWeight: 700, color: C.muted, textTransform: "uppercase", letterSpacing: "0.4px", background: "#F8FAFC", borderBottom: "1px solid " + C.border, whiteSpace: "nowrap" }}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {parsedProjects.map((p, i) => (
                        <tr key={i} style={{ background: i % 2 === 0 ? "#fff" : "#FAFBFF" }}>
                          <td style={{ padding: "10px 12px", borderBottom: "1px solid " + C.border, fontWeight: 700, color: C.muted }}>{i + 1}</td>
                          <td style={{ padding: "10px 12px", borderBottom: "1px solid " + C.border, fontWeight: 700, color: C.text }}>
                            {p.clientName}
                            {p._existingCaseId
                              ? <span style={{ display: "inline-block", marginLeft: 6, fontSize: 9, fontWeight: 800, color: "#1D4ED8", background: "#EFF6FF", border: "1px solid #BFDBFE", borderRadius: 10, padding: "1px 6px" }}>UPDATE</span>
                              : <span style={{ display: "inline-block", marginLeft: 6, fontSize: 9, fontWeight: 800, color: "#166534", background: "#F0FDF4", border: "1px solid #86EFAC", borderRadius: 10, padding: "1px 6px" }}>NEW</span>}
                            {p.clientJobCode && <div style={{ fontSize: 10, color: C.primary }}>{p.clientJobCode}</div>}
                          </td>
                          <td style={{ padding: "10px 12px", borderBottom: "1px solid " + C.border, color: C.muted, maxWidth: 140 }}>{p.projectName}</td>
                          <td style={{ padding: "10px 12px", borderBottom: "1px solid " + C.border }}>
                            {p.banks.length > 0
                              ? <span style={{ background: "#F0FDF4", color: "#16A34A", padding: "2px 8px", borderRadius: 12, fontSize: 11, fontWeight: 700 }}>✅ {p.banks.length}</span>
                              : <span style={{ color: C.muted, fontSize: 11 }}>—</span>}
                          </td>
                          <td style={{ padding: "10px 12px", borderBottom: "1px solid " + C.border }}>
                            {p.fms1Step1Planned
                              ? <span style={{ background: "#F0FDF4", color: "#16A34A", padding: "2px 8px", borderRadius: 10, fontSize: 11, fontWeight: 600 }}>{p.fms1Step1Planned}</span>
                              : <span style={{ color: C.muted, fontSize: 11 }}>Today (auto)</span>}
                          </td>
                          <td style={{ padding: "10px 12px", borderBottom: "1px solid " + C.border }}>
                            {p.fms1Step1Actual
                              ? <span style={{ background: "#EFF6FF", color: C.primary, padding: "2px 8px", borderRadius: 10, fontSize: 11, fontWeight: 600 }}>{p.fms1Step1Actual}</span>
                              : <span style={{ color: C.muted, fontSize: 11 }}>—</span>}
                          </td>
                          <td style={{ padding: "10px 12px", borderBottom: "1px solid " + C.border }}>
                            {Object.keys(p.bankFms2Dates || {}).length > 0
                              ? <span style={{ background: "#FFF0F9", color: "#9D174D", padding: "2px 8px", borderRadius: 12, fontSize: 11, fontWeight: 700 }}>
                                  ✅ {Object.keys(p.bankFms2Dates).length} banks
                                </span>
                              : <span style={{ color: C.muted, fontSize: 11 }}>—</span>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* FMS2 Match Debug Panel */}
                {fms2MatchLog.length > 0 && (
                  <div style={{ marginTop: 20, border: "1px solid " + C.border, borderRadius: 10, overflow: "hidden" }}>
                    <div style={{ background: "#F8FAFC", padding: "10px 16px", fontWeight: 700, fontSize: 13, color: C.text, display: "flex", justifyContent: "space-between" }}>
                      <span>🔍 FMS2 Sheet Match Result — Verify</span>
                      <span style={{ fontSize: 12, fontWeight: 400, color: C.muted }}>
                        ✅ {fms2MatchLog.filter(x=>x.matched).length} matched &nbsp;|&nbsp;
                        ❌ {fms2MatchLog.filter(x=>!x.matched).length} unmatched
                      </span>
                    </div>
                    <div style={{ maxHeight: 220, overflowY: "auto" }}>
                      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11 }}>
                        <thead>
                          <tr style={{ background: "#F0F7FF" }}>
                            {["Status", "Project Client", "Job Code", "Bank (System)", "Sheet Client", "Sheet Bank", "Match Strategy"].map(h => (
                              <th key={h} style={{ padding: "7px 10px", textAlign: "left", fontWeight: 700, color: C.muted, borderBottom: "1px solid " + C.border, whiteSpace: "nowrap" }}>{h}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {fms2MatchLog.map((row, i) => (
                            <tr key={i} style={{ background: row.matched ? (i%2===0?"#F0FDF4":"#E8FBF0") : (i%2===0?"#FEF2F2":"#FEE8E8") }}>
                              <td style={{ padding: "6px 10px", borderBottom: "1px solid " + C.border, fontSize: 14 }}>{row.matched ? "✅" : "❌"}</td>
                              <td style={{ padding: "6px 10px", borderBottom: "1px solid " + C.border, fontWeight: 600, color: C.text }}>{row.client}</td>
                              <td style={{ padding: "6px 10px", borderBottom: "1px solid " + C.border, color: C.primary, fontFamily: "monospace" }}>{row.job || "—"}</td>
                              <td style={{ padding: "6px 10px", borderBottom: "1px solid " + C.border, color: C.text }}>{row.bank}</td>
                              <td style={{ padding: "6px 10px", borderBottom: "1px solid " + C.border, color: row.matched ? "#16A34A" : C.muted }}>{row.sheetClient || "—"}</td>
                              <td style={{ padding: "6px 10px", borderBottom: "1px solid " + C.border, color: row.matched ? "#16A34A" : C.muted }}>{row.sheetBank || "—"}</td>
                              <td style={{ padding: "6px 10px", borderBottom: "1px solid " + C.border, color: row.matched ? "#7C3AED" : "#DC2626", fontSize: 10 }}>{row.how}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {fms2MatchLog.some(x => !x.matched) && (
                      <div style={{ background: "#FEF2F2", padding: "10px 16px", fontSize: 12, color: "#B91C1C", borderTop: "1px solid " + C.border }}>
                        ⚠ <b>There are unmatched rows!</b> Reason: the Client Code (Col B) or Bank Name (Col F) in the FMS2 Sheet differs from the system.
                        Set the correct column in Column Adjuster or check the client/bank name in the FMS2 Sheet.
                      </div>
                    )}
                  </div>
                )}

                <div style={{ background: "#FFF8E7", border: "1px solid #FCD34D", borderRadius: 8, padding: "12px 14px", marginTop: 16, fontSize: 12, color: "#92650A" }}>
                  ⚠ <b>Note:</b> After import, projects are saved directly to Firebase. FMS1 Step 1 planned date is taken from the sheet or set to today's date.
                </div>

                <div style={{ display: "flex", gap: 12, marginTop: 20 }}>
                  <button
                    style={{ ...btn("success"), opacity: importing ? 0.7 : 1 }}
                    onClick={doImport}
                    disabled={importing || parsedProjects.length === 0}
                  >
                    {importing ? "⏳ Importing..." : `🚀 Import ${parsedProjects.length} Projects to Firebase`}
                  </button>
                  <button style={btn("ghost")} onClick={() => setStep(4)}>← Back</button>
                </div>
              </div>
            )}

            {/* --- STEP 6: Done --- */}
            {step === 6 && importResult && (
              <div style={{ textAlign: "center", padding: "20px 0" }}>
                <div style={{ width: 64, height: 64, background: importResult.failed === 0 ? "#F0FDF4" : "#FFF8E7", borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 16px" }}>
                  <span style={{ fontSize: 32 }}>{importResult.failed === 0 ? "🎉" : "⚠"}</span>
                </div>
                <div style={{ fontSize: 18, fontWeight: 800, color: C.text, marginBottom: 6 }}>Import Complete!</div>
                <div style={{ fontSize: 14, color: C.muted, marginBottom: 24 }}>
                  <span style={{ color: "#16A34A", fontWeight: 700 }}>{importResult.success} projects</span> processed
                  {importResult.failed > 0 && <span style={{ color: "#DC2626", fontWeight: 700 }}>, {importResult.failed} failed</span>}
                </div>
                <div style={{ textAlign: "left", maxHeight: 280, overflowY: "auto", border: "1px solid " + C.border, borderRadius: 10 }}>
                  {importResult.details.map((d, i) => (
                    <div key={i} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 14px", borderBottom: i < importResult.details.length - 1 ? "1px solid " + C.border : "none", background: d.status === "error" ? "#FEF2F2" : d.status === "updated" ? "#EFF6FF" : "#F0FDF4" }}>
                      <span style={{ fontSize: 16 }}>{d.status === "error" ? "❌" : d.status === "updated" ? "🔄" : "✅"}</span>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: 13, fontWeight: 700, color: C.text }}>{d.name}</div>
                        {d.id    && <div style={{ fontSize: 11, color: C.primary }}>{d.id}</div>}
                        {d.error && <div style={{ fontSize: 11, color: "#DC2626" }}>{d.error}</div>}
                      </div>
                      <span style={{ fontSize: 12, fontWeight: 700, color: d.status === "error" ? "#DC2626" : d.status === "updated" ? "#1D4ED8" : "#16A34A" }}>
                        {d.status === "error" ? "Failed" : d.status === "updated" ? "Updated" : "Saved (New)"}
                      </span>
                    </div>
                  ))}
                </div>
                <div style={{ display: "flex", gap: 12, marginTop: 24, justifyContent: "center" }}>
                  <button style={btn("primary")} onClick={onBack}>→ View All Projects</button>
                  <button style={btn("outline")} onClick={() => {
                    setStep(1);
                    setRawData1Text(""); setRawData2Text("");
                    setFms1SheetText(""); setFms2SheetText("");
                    setParsedProjects([]); setErrors([]);
                    setImportResult(null); setFms2MatchLog([]);
                  }}>
                    ↩ Import Again
                  </button>
                </div>
              </div>
            )}

          </div>
        </>
      )}
    </div>
  );
}
