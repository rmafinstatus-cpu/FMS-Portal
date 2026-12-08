// ══════════════════════════════════════════════════════════════
//  AIChatWidget.jsx — Floating Nemotron Chat Assistant
//  Purely additive: FMS_BankWise, useFirestore, App.jsx ka koi
//  bhi existing data-flow is component se touch nahi hota.
//  Conversation sirf is browser tab ki memory mein rehta hai —
//  koi Firestore write nahi hoti.
// ══════════════════════════════════════════════════════════════
import { useState, useRef, useEffect } from "react";
import { db } from "./firebase";
import { doc, onSnapshot, setDoc, runTransaction } from "firebase/firestore";

const C = { primary: "#1557A0", amber: "#F59E0B", bg: "#0D2137", border: "#E5E7EB", muted: "#6B7280", text: "#1A2B45" };
// Web Admin AI Chat (WebAdmin.html) jaisa look
const WA = { bg: "#f3f5f9", card: "#ffffff", ink: "#152033", muted: "#64708a", line: "#e3e8f0", brand: "#1f4fd1", brandInk: "#ffffff", soft: "#e8eefc",
  font: '-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif' };

// ── Live Firestore data ko compact context me convert karna ──────────
// window.__FMS_FIREBASE__ App.jsx already populate karta hai (cases,
// users, fms1Steps, fms2Steps, messages, dashboards, projectStatusCfg).
// Yahan sirf READ ho raha hai — koi save/update call nahi, isliye
// existing data-flow par koi asar nahi.
// Linked user (role "user" + clientCaseIds) ko AI me sirf apne linked projects milte hain
function scopedCases(fb) {
  const all = fb && Array.isArray(fb.cases) ? fb.cases : [];
  const u = window.__FMS_CURRENT_USER__;
  if (u && u.role === "user" && Array.isArray(u.clientCaseIds)) {
    const ids = u.clientCaseIds.filter(Boolean);
    if (ids.length) return all.filter((c) => ids.includes(c.id));
  }
  return all;
}
function calcPct(stepData, steps) {
  if (!steps || !steps.length) return 0;
  // N/A steps percent me count nahi hote
  const app = steps.filter((s) => (stepData && stepData[s.id] && stepData[s.id].status) !== "N/A");
  if (!app.length) return 0;
  const done = app.filter((s) => (stepData && stepData[s.id] && stepData[s.id].status) === "Completed").length;
  return Math.round((done / app.length) * 100);
}
function daysOverdue(planned, status) {
  if (!planned || status === "Completed" || status === "N/A") return 0;
  const d = Math.floor((new Date() - new Date(planned)) / (1000 * 60 * 60 * 24));
  return d > 0 ? d : 0;
}
// Short status code — prompt compact rakhne ke liye (C=Completed, P=Pending, N=N/A, I=In Progress/other)
function codeOf(status) {
  if (status === "Completed") return "C";
  if (status === "N/A") return "N";
  if (!status || status === "Pending") return "P";
  return "I";
}

// Har case ka poora step-by-step detail SABHI cases ke liye bhejna bahut
// bada prompt bana deta hai (550B model slow/timeout ho jata hai). Isliye:
//  - Baseline (hamesha): sirf compact %-summary, sab cases ke liye (chhota)
//  - Step Dashboard aggregate: fixed size, hamesha shamil (portfolio-wide)
//  - Detailed step-by-step (with step names): SIRF un case(s) ke liye
//    jinka client-name current message me mention hua ho
// Client-role user ke liye — sirf unke khud ke linked case ka data, kisi aur
// client ka naam poochne par bhi AI ke paas wo data hi nahi hoga (privacy).
function buildClientOwnCaseContext(myCase, fms1Steps, fms2Steps, statusMap) {
  try {
    const n1 = fms1Steps.length;
    const c = myCase;
    const fms1Codes = fms1Steps.map((s, i) => { const d1 = (c.fms1 && c.fms1[s.id]) || {}; return (i + 1) + ":" + s.name + "=" + codeOf(d1.status) + (d1.status === "Completed" && d1.actual ? " (done " + d1.actual + ")" : ""); }).join(", ");
    const banksArr = (c.form2Data && c.form2Data.banks) || [];
    let fms2Block = "FMS2 abhi start nahi hua (Form 2 / bank submission pending).";
    if (c.form2Submitted && banksArr.length) {
      fms2Block = banksArr.map((b, bi) => {
        const bd = (c.bankFms2 && c.bankFms2[bi]) || {};
        const codes = fms2Steps.map((s, i) => (n1 + i + 1) + ":" + s.name + "=" + codeOf(bd[s.id] && bd[s.id].status)).join(", ");
        return "  Bank[" + b.bank + (b.amount ? " — " + b.amount : "") + "]: " + codes;
      }).join("\n");
    }
    const loanTotal = Object.values(c.loanAmounts || {}).reduce((s, v) => s + (parseFloat(v) || 0), 0);
    const pStatus = (statusMap[c.id] && statusMap[c.id].projectStatus) || "";
    let overdueList = [];
    fms1Steps.forEach((s) => {
      const d = (c.fms1 && c.fms1[s.id]) || {};
      if (daysOverdue(d.planned, d.status) > 0) overdueList.push(s.name);
    });
    return "LIVE CASE DATA — sirf aapka apna case (as of " + new Date().toLocaleString("en-IN") + ")\n\n"
      + "Client: " + (c.clientName || "") + " | Case ID: " + (c.id || "") + " | Project: " + (c.projectName || "") + "\n"
      + "Proposal Type: " + (c.proposalType || "") + " | Team Leader: " + (c.teamLeader || "") + "\n"
      + "Total Loan Amount: " + (loanTotal || 0) + (pStatus ? " | Status: " + pStatus : "") + "\n"
      + "Created: " + (c.createdDate || "") + (overdueList.length ? " | OVERDUE STEPS: " + overdueList.join(", ") : "") + "\n\n"
      + "FMS1 (Steps 1-" + n1 + "), codes C=Completed P=Pending N=N/A I=In Progress:\n" + fms1Codes + "\n\n"
      + "FMS2 (Steps " + (n1 + 1) + "-" + (n1 + fms2Steps.length) + ", bank-wise):\n" + fms2Block
      + "\n\nNote: Aapko sirf apna hi case data dikh sakta hai. Kisi aur client/case ke baare me poochne par bata do ki wo data available nahi hai.";
  } catch (e) {
    return "";
  }
}

function buildCaseContext(currentText) {
  try {
    const fb = window.__FMS_FIREBASE__;
    if (!fb || !Array.isArray(fb.cases) || !fb.cases.length) return "";
    const fms1Steps = fb.fms1Steps || [];
    const fms2Steps = fb.fms2Steps || [];
    const statusMap = (fb.projectStatusCfg && fb.projectStatusCfg.statuses) || {};

    // Client login ho to context sirf unke khud ke case tak scoped rakho
    const loggedInUser = window.__FMS_CURRENT_USER__;
    if (loggedInUser && loggedInUser.role === "client") {
      const myCase = fb.cases.find((c) => c.id === loggedInUser.clientCaseId);
      if (!myCase) return "Client account kisi case se linked nahi hai.";
      return buildClientOwnCaseContext(myCase, fms1Steps, fms2Steps, statusMap);
    }

    const cases = scopedCases(fb).slice(0, 150);
    const n1 = fms1Steps.length;
    const fms1Legend = fms1Steps.map((s, i) => (i + 1) + ":" + s.name).join(" | ");
    const fms2Legend = fms2Steps.map((s, i) => (n1 + i + 1) + ":" + s.name).join(" | ");

    // ── Baseline: compact 1-line summary per case (no step codes) ──
    const lines = cases.map((c) => {
      const fms1Pct = calcPct(c.fms1, fms1Steps);
      let overdueCount = 0;
      fms1Steps.forEach((s) => {
        const d = (c.fms1 && c.fms1[s.id]) || {};
        if (daysOverdue(d.planned, d.status) > 0) overdueCount++;
      });
      const banksArr = (c.form2Data && c.form2Data.banks) || [];
      const banksStr = banksArr.map((b) => b.bank + (b.amount ? "(" + b.amount + ")" : "")).join(", ");
      const loanTotal = Object.values(c.loanAmounts || {}).reduce((s, v) => s + (parseFloat(v) || 0), 0);
      const pStatus = (statusMap[c.id] && statusMap[c.id].projectStatus) || "";
      const fms2Pct = (c.form2Submitted && banksArr.length) ? calcPct((c.bankFms2 && c.bankFms2[0]) || {}, fms2Steps) + "%" : "not started";
      return [
        "ID:" + (c.id || ""), "Client:" + (c.clientName || ""), "Project:" + (c.projectName || ""),
        "Type:" + (c.proposalType || ""), "TeamLeader:" + (c.teamLeader || ""), "Banks:" + (banksStr || "-"),
        "LoanAmt:" + (loanTotal || 0), "FMS1:" + fms1Pct + "%", "FMS2:" + fms2Pct, "Overdue:" + overdueCount,
        pStatus ? "Status:" + pStatus : "",
      ].filter(Boolean).join(" | ");
    });

    // ── Step Dashboard aggregate (fixed size, portfolio-wide) ──
    const dashLines = [];
    fms1Steps.forEach((s, i) => {
      let completed = 0, pending = 0, overdue = 0;
      cases.forEach((c) => {
        const d = (c.fms1 && c.fms1[s.id]) || {};
        if (d.status === "Completed") completed++; else pending++;
        if (daysOverdue(d.planned, d.status) > 0) overdue++;
      });
      dashLines.push("Step " + (i + 1) + " (" + s.name + "): Completed=" + completed + ", Pending=" + pending + ", Overdue=" + overdue + " (out of " + cases.length + " cases)");
    });
    fms2Steps.forEach((s, i) => {
      let completed = 0, pending = 0, totalBankEntries = 0;
      cases.forEach((c) => {
        if (!c.form2Submitted) return;
        const banksArr = (c.form2Data && c.form2Data.banks) || [];
        banksArr.forEach((b, bi) => {
          const bd = (c.bankFms2 && c.bankFms2[bi]) || {};
          totalBankEntries++;
          if ((bd[s.id] && bd[s.id].status) === "Completed") completed++; else pending++;
        });
      });
      dashLines.push("Step " + (n1 + i + 1) + " (" + s.name + "): Completed=" + completed + ", Pending=" + pending + " (out of " + totalBankEntries + " bank-entries across all cases)");
    });

    // ── Detailed step-by-step — SIRF matched client(s) ke liye ──
    const q = (currentText || "").toLowerCase();
    const matched = q ? cases.filter((c) => c.clientName && q.includes(c.clientName.toLowerCase())) : [];
    let detailBlock = "";
    if (matched.length) {
      detailBlock = "\n\nDETAILED STEP-WISE STATUS (for client(s) mentioned in the current question — codes: C=Completed, P=Pending, N=N/A, I=In Progress):\n"
        + matched.slice(0, 5).map((c) => {
          const fms1Codes = fms1Steps.map((s, i) => (i + 1) + ":" + codeOf((c.fms1 && c.fms1[s.id] && c.fms1[s.id].status))).join(",");
          const banksArr = (c.form2Data && c.form2Data.banks) || [];
          let fms2Block = "not started";
          if (c.form2Submitted && banksArr.length) {
            fms2Block = banksArr.map((b, bi) => {
              const bd = (c.bankFms2 && c.bankFms2[bi]) || {};
              const codes = fms2Steps.map((s, i) => (n1 + i + 1) + ":" + codeOf(bd[s.id] && bd[s.id].status)).join(",");
              return "  Bank[" + b.bank + "]: " + codes;
            }).join("\n");
          }
          return "Client: " + c.clientName + " (ID:" + c.id + ")\nFMS1 Steps: " + fms1Codes + "\nFMS2 (bank-wise):\n" + fms2Block;
        }).join("\n\n");
    }

    let out = "LIVE FMS PORTAL DATA (as of " + new Date().toLocaleString("en-IN") + ", total cases: " + fb.cases.length + (fb.cases.length > 150 ? ", showing first 150" : "") + ")\n\n"
      + "STEP LEGEND — FMS1 Steps (1-" + n1 + "): " + fms1Legend + "\n"
      + "STEP LEGEND — FMS2 Steps (" + (n1 + 1) + "-" + (n1 + fms2Steps.length) + "): " + fms2Legend + "\n\n"
      + "STEP DASHBOARD (aggregate step-completion across all cases — use this for 'Step Dashboard' style questions):\n" + dashLines.join("\n")
      + detailBlock
      + "\n\nPER-CASE SUMMARY (%-based, use for general client/case questions — for exact step-by-step, see DETAILED STEP-WISE STATUS section above if present):\n" + lines.join("\n");

    if (out.length > 16000) out = out.slice(0, 16000) + "\n...(truncated, aur data hai)";
    return out;
  } catch (e) {
    return "";
  }
}

// ══════════════════════════════════════════════════════════════
//  SMART CONTEXT (Web Admin AI Chat V11 jaisa)
//  • Sawal me jis TL / client / code / status ka zikr hai, uska POORA
//    bank-wise detail jaata hai
//  • General sawal (DSCR kya hai, email likho...) → sirf chhota summary
//  • Ready counts: status-wise, TL-wise, current-step-wise
//  • Report / Receiving links (Firestore cache) — client ko receiving nahi
// ══════════════════════════════════════════════════════════════

// Report links cache (Reports tab wala hi) — Firestore se live
const RL_CACHE = { rl: null, rc: null };
let _rlSubscribed = false;
function subscribeReportCaches(isClient) {
  if (_rlSubscribed) return;
  _rlSubscribed = true;
  try {
    onSnapshot(doc(db, "settings", "reportLinksCache"), (s) => { RL_CACHE.rl = s.exists() ? s.data() : null; }, () => {});
    onSnapshot(doc(db, "settings", "receivingLinksCache"), (s) => { RL_CACHE.rc = s.exists() ? s.data() : null; }, () => {});
  } catch (_) {}
}

const STOP = {};
("PRIVATE PVT LIMITED LTD LLP AND THE OF CA MOHD STEEL STEELS POWER IRON SPONGE INDUSTRIES INDUSTRY ISPAT MINERAL MINERALS " +
 "METAL METALS MILL MILLS ALLOYS ALLOY ENTERPRISES ENTERPRISE TRADE VENTURE SOLUTIONS GROUP COMPANY CO INDIA BANK KA KE KI KO ME HAI HE " +
 "KYA KITNE KAUNSE KAUN SAB SAARE SARE DO BATAO STATUS CLIENT CLIENTS PROJECT PROJECTS LOAN NEW AUR YA FOR WITH ALL " +
 "PENDING STEP STEPS REPORT REPORTS UPLOAD DONE WALE LIYE NAHI HUA HUI KITNA TOTAL AMOUNT PROGRESS SUMMARY OVERVIEW ONGOING COMPLETED COMPLETE DROP " +
 "DROPPED POST SANCTION TEV DDR SEARCH VALUATION QUERY BOARD NOTE DOCUMENTATION PDC DUE FULL PART DISBURSEMENT RECEIVING COPY CURRENT AAJ " +
 "RUNNING WITHDRAW OVERDUE LINK LINKS FMS FMS1 FMS2 CASE CASES DETAIL DETAILS").split(" ").forEach((w) => { STOP[w] = 1; });
const toks = (s) => String(s || "").toUpperCase().replace(/&/g, " AND ").split(/[^A-Z0-9]+/).filter(Boolean);
const sigToks = (s) => toks(s).filter((t) => t.length >= 3 && !STOP[t] && !/^\d+$/.test(t));
const alnum = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const codeKey = (s) => String(s || "").toUpperCase().replace(/\s+/g, "");
const amtStr = (n) => "Rs." + (Number(n) || 0).toFixed(2) + " Cr";
const STATUS_ORDER = ["running", "postSanction", "completed", "drop", "withdraw"];

function statusArr(v) { return Array.isArray(v) ? v : v ? [v] : []; }
function stepIsDone(d) { return d && (d.status === "Completed" || d.status === "N/A"); }

// Portal ke All Projects + Reports section jaisa snapshot → structured parts
// (FMS_BankWise.js ka buildAISnapshot — same formulas jo screen par dikhte hain)
function ctxParts() {
  const mk = window.__FMS_AI_SNAPSHOT__;
  if (typeof mk !== "function") return ctxPartsLegacy();
  const S = mk();
  const P = { summary: [], tls: [], rows: [], reports: [], totalCases: S.projects.length };
  const curStep = {}, tlCur = {};
  S.projects.forEach((p) => {
    const base = {
      tl: p.tl || "Unassigned", ck: alnum(p.client), ct: sigToks(p.client), code: codeKey(p.code), name: p.client, caseId: p.id,
    };
    const head = [p.tl || "-", p.client || "-", p.code || "-", "case " + p.id, "project: " + (p.project || "-") + " / " + (p.type || "-"),
      "created " + (p.created || "-"), "total loan " + amtStr(p.loan), "project status: " + (p.status.join("+") || "not set"),
      "FMS1 " + p.fms1Pct + "%", "FMS2 " + (p.fms2Pct == null ? "not started" : p.fms2Pct + "%")];
    const f1Txt = p.fms1Pending.length ? "FMS1 pending: " + p.fms1Pending.slice(0, 6).join(", ") + (p.fms1Pending.length > 6 ? " +" + (p.fms1Pending.length - 6) + " more" : "") : "FMS1 pending: none";
    const f1Ovd = p.fms1Overdue.length ? "FMS1 overdue: " + p.fms1Overdue.join(", ") : "";
    if (p.banks.length) {
      p.banks.forEach((b) => {
        const keys = b.statusKeys && b.statusKeys.length ? b.statusKeys : (p.statusKeys || []);
        const cur = p.fms1Current || b.current || "All done";
        if (!keys.length || keys.includes("running")) {
          curStep[cur] = (curStep[cur] || 0) + 1;
          const k = (p.tl || "-") + "||" + cur; tlCur[k] = (tlCur[k] || 0) + 1;
        }
        const ovd = [...p.fms1Overdue, ...b.overdue];
        P.rows.push({ ...base, g: keys, bank: b.bank + (b.branch ? " – " + b.branch : ""), ovd: ovd.length,
          txt: [...head, "bank: " + b.bank + (b.branch ? " – " + b.branch : ""), b.amount ? "bank amount " + amtStr(b.amount) : "",
            "bank status: " + (b.status.join("+") || "-"), "bank FMS2 " + b.fms2Pct + "%",
            "current step: " + cur,
            p.fms1Current ? f1Txt : "",
            "FMS2 pending: " + (b.pending.length ? b.pending.slice(0, 8).join(", ") + (b.pending.length > 8 ? " +" + (b.pending.length - 8) + " more" : "") : "none"),
            "overdue: " + (ovd.length ? ovd.join(", ") : "none")].filter(Boolean).join(" | ") });
      });
    } else {
      const keys = p.statusKeys || [];
      const cur = p.fms1Current || "All done";
      if (!keys.length || keys.includes("running")) {
        curStep[cur] = (curStep[cur] || 0) + 1;
        const k = (p.tl || "-") + "||" + cur; tlCur[k] = (tlCur[k] || 0) + 1;
      }
      P.rows.push({ ...base, g: keys, bank: "-", ovd: p.fms1Overdue.length,
        txt: [...head, "bank: - (Form 2 / bank submission pending)", "current step: " + cur, f1Txt, f1Ovd || "overdue: none"].filter(Boolean).join(" | ") });
    }
  });
  const t = S.totals;
  P.summary.push("DATA AS OF: " + S.asOf + " (FMS Portal — All Projects + Reports section)");
  P.summary.push("REPORTS SECTION — Total Projects: " + t.totalProjects + " | FMS1 only: " + t.fms1Only + " | FMS2 active: " + t.fms2Active + " | Overdue steps: " + t.overdueSteps + " | FMS2 100% complete: " + t.fms2Completed100 + " | Total loan: " + amtStr(t.totalLoan));
  P.summary.push("REPORTS SECTION — PROJECT STATUS COUNT (final numbers): " + S.statusCounts.map((x) => x.label + " " + x.count).join(" ; "));
  const fmtCnt = (o) => Object.keys(o).sort((x, y) => o[y] - o[x]).map((k) => k + ": " + o[k]).join(" ; ") || "none";
  P.summary.push("RUNNING bank projects by CURRENT STEP (ready count): " + fmtCnt(curStep));
  const byTl = {};
  Object.keys(tlCur).forEach((k) => { const [tl, st] = k.split("||"); (byTl[tl] = byTl[tl] || []).push(st + ": " + tlCur[k]); });
  Object.keys(byTl).forEach((tl) => P.summary.push("RUNNING by current step — " + tl + ": " + byTl[tl].join(" ; ")));
  P.summary.push("STEP NAMES — FMS1: " + S.stepNames.fms1.join(", ") + " | FMS2 (bank-wise): " + S.stepNames.fms2.join(", "));
  // Mahine-wise naye projects (created date se) — "is mahine kitne naye project" jaise sawal ke liye
  const ym = (d) => { const x = String(d || "").trim(); let m;
    if ((m = x.match(/^(\d{4})-(\d{1,2})/))) return m[1] + "-" + m[2].padStart(2, "0");
    if ((m = x.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/))) return m[3] + "-" + m[2].padStart(2, "0");
    const t = Date.parse(x); if (!isNaN(t)) { const dt = new Date(t); return dt.getFullYear() + "-" + String(dt.getMonth() + 1).padStart(2, "0"); }
    return ""; };
  const byMonth = {};
  S.projects.forEach((p) => { const k = ym(p.created); if (k) byMonth[k] = (byMonth[k] || 0) + 1; });
  const months = Object.keys(byMonth).sort().reverse().slice(0, 12);
  if (months.length) P.summary.push("NEW PROJECTS BY CREATED MONTH (YYYY-MM, ready count): " + months.map((k) => k + ": " + byMonth[k]).join(" ; "));
  S.caCards.forEach((c) => {
    P.tls.push({ name: c.tl, tk: sigToks(c.tl).concat(toks(c.tl).filter((w) => w.length >= 4 && !STOP[w])),
      txt: "CA CARD (Reports section) — " + c.tl + " | Projects " + c.projects + " | FMS1 " + c.fms1Avg + "% | FMS2 (" + c.fms2Active + " active) " + c.fms2Avg + "% | Overall " + c.overall + "% | overdue steps " + c.overdueSteps + " | loan " + amtStr(c.loan) + " | status: " + (c.status.join(", ") || "not set") });
  });
  // Reports tab (Report Upload Form links cache)
  const rl = (RL_CACHE.rl && RL_CACHE.rl.byCode) || {};
  const allTypes = {};
  Object.values(rl).forEach((list) => (list || []).forEach((r) => { allTypes[r.type] = 1; }));
  const typeList = Object.keys(allTypes), seen = {};
  S.projects.forEach((p) => {
    const k = codeKey(p.code); if (!k || seen[k]) return; seen[k] = 1;
    const list = rl[k] || [], have = {};
    list.forEach((r) => { have[r.type] = (have[r.type] || 0) + 1; });
    P.reports.push({ ck: alnum(p.client), code: k, tl: p.tl || "", name: p.client, list,
      txt: p.client + " (" + k + ", TL " + (p.tl || "-") + ") | uploaded: " + (Object.keys(have).map((x) => x + (have[x] > 1 ? " x" + have[x] : "")).join(", ") || "none") + " | not uploaded: " + (typeList.filter((x) => !have[x]).join(", ") || "none") });
  });
  P.reportsSynced = !!(RL_CACHE.rl && RL_CACHE.rl.lastSync);
  return P;
}

// Purana tarika (agar snapshot function na mile) — fallback
// Poora portal data → structured parts (har row ke saath TL / client / status tag)
function ctxPartsLegacy() {
  const fb = window.__FMS_FIREBASE__ || {};
  const cases = scopedCases(fb);
  const f1 = fb.fms1Steps || [], f2 = fb.fms2Steps || [];
  const psc = fb.projectStatusCfg || {};
  const statuses = psc.statuses || {};
  const labels = Object.assign({ running: "Running", completed: "Completed", drop: "Drop", postSanction: "Post Sanction", withdraw: "Withdraw" }, psc.labels || {});
  const P = { summary: [], tls: [], rows: [], reports: [], totalCases: cases.length };
  const now = new Date().toLocaleString("en-IN");

  // ── rows: ek line per case-bank ──
  const tlAgg = {}, curStepCnt = {}, tlCurStep = {};
  let overdueTotal = 0;
  cases.forEach((c) => {
    const tl = c.teamLeader || "Unassigned";
    const banks = (c.form2Data && c.form2Data.banks) || [];
    const loan = Object.values(c.loanAmounts || {}).reduce((s, v) => s + (parseFloat(v) || 0), 0);
    const pst = statusArr(statuses[c.id] && statuses[c.id].projectStatus);
    const a = (tlAgg[tl] = tlAgg[tl] || { cases: 0, banks: 0, amt: 0, st: {}, ovd: 0, pctSum: 0, pctN: 0 });
    a.cases++; a.amt += loan;
    pst.forEach((k) => { a.st[k] = (a.st[k] || 0) + 1; });
    const fms1Done = f1.filter((s) => stepIsDone(c.fms1 && c.fms1[s.id]));
    const mk = (bank, bi) => {
      const bd = (bi >= 0 && c.bankFms2 && c.bankFms2[bi]) || {};
      const steps = [...f1.map((s) => ({ s, d: (c.fms1 || {})[s.id] })), ...(bi >= 0 ? f2.map((s) => ({ s, d: bd[s.id] })) : [])];
      const applicable = steps.filter((x) => !(x.d && x.d.status === "N/A"));
      const done = applicable.filter((x) => x.d && x.d.status === "Completed").length;
      const pend = applicable.filter((x) => !(x.d && x.d.status === "Completed"));
      const ovd = pend.filter((x) => x.d && daysOverdue(x.d.planned, x.d.status) > 0);
      const pct = applicable.length ? Math.round((done / applicable.length) * 100) : 0;
      const cur = pend.length ? pend[0].s.name : "All done";
      const bst = bi >= 0 ? statusArr(statuses[c.id] && statuses[c.id].banks && statuses[c.id].banks[bi]) : [];
      const stKeys = bst.length ? bst : pst;
      overdueTotal += ovd.length; a.ovd += ovd.length; a.pctSum += pct; a.pctN++;
      if (stKeys.includes("running") || !stKeys.length) {
        curStepCnt[cur] = (curStepCnt[cur] || 0) + 1;
        const k = tl + "||" + cur; tlCurStep[k] = (tlCurStep[k] || 0) + 1;
      }
      const bankLbl = bank ? (bank.bank || "") + (bank.branch ? " – " + bank.branch : "") : "-";
      P.rows.push({
        tl, ck: alnum(c.clientName), ct: sigToks(c.clientName), code: codeKey(c.clientJobCode), g: stKeys, name: c.clientName, bank: bankLbl, caseId: c.id,
        txt: [tl, c.clientName || "-", c.clientJobCode || "-", "case " + c.id, bankLbl,
          "status: " + (stKeys.map((k) => labels[k] || k).join("+") || "not set"),
          pct + "% (" + done + "/" + applicable.length + ")",
          "current: " + cur,
          "pending: " + (pend.length ? pend.slice(0, 8).map((x) => x.s.name).join(", ") + (pend.length > 8 ? " +" + (pend.length - 8) + " more" : "") : "none"),
          "overdue: " + (ovd.length ? ovd.map((x) => x.s.name + " (" + daysOverdue(x.d.planned, x.d.status) + "d)").join(", ") : "none"),
          "project: " + (c.projectName || "-") + " / " + (c.proposalType || "-"),
          "total loan " + amtStr(loan), bank && bank.amount ? "bank amount " + amtStr(bank.amount) : "",
          "FMS1 " + fms1Done.length + "/" + f1.length,
        ].filter(Boolean).join(" | "),
      });
    };
    if (c.form2Submitted && banks.length) { banks.forEach((b, bi) => { a.banks++; mk(b, bi); }); }
    else mk(null, -1);
  });

  // ── FIRM SUMMARY (ready numbers) ──
  const ds = psc.dashSync || {};
  const sheetStats = Array.isArray(ds.lastStats) ? ds.lastStats : [];
  P.summary.push("DATA AS OF: " + now + " (portal live data)");
  P.summary.push("Total cases in portal: " + cases.length + " | bank projects: " + P.rows.filter((r) => r.bank !== "-").length);
  const caseCnt = {};
  cases.forEach((c) => statusArr(statuses[c.id] && statuses[c.id].projectStatus).forEach((k) => { caseCnt[k] = (caseCnt[k] || 0) + 1; }));
  P.summary.push("STATUS COUNT (portal cases): " + STATUS_ORDER.map((k) => labels[k] + " " + (caseCnt[k] || 0)).join(" ; "));
  if (sheetStats.length) {
    P.summary.push("STATUS COUNT (Reports section — FINAL numbers): " + sheetStats.map((p) => (labels[p.key] || p.key) + " " + (typeof p.nameCount === "number" ? p.nameCount : p.sheetCount)).join(" ; "));
    sheetStats.forEach((p) => {
      if (p.byTL && Object.keys(p.byTL).length) P.summary.push("  " + (labels[p.key] || p.key) + " by TL: " + Object.entries(p.byTL).map(([k, v]) => k + " " + v).join(", "));
    });
  }
  P.summary.push("Total loan amount (all cases): " + amtStr(cases.reduce((s, c) => s + Object.values(c.loanAmounts || {}).reduce((x, v) => x + (parseFloat(v) || 0), 0), 0)));
  P.summary.push("Total overdue steps (planned date nikal gayi, step pending): " + overdueTotal);
  const fmtCnt = (o) => Object.keys(o).sort((x, y) => o[y] - o[x]).map((k) => k + ": " + o[k]).join(" ; ") || "none";
  P.summary.push("RUNNING bank projects by CURRENT STEP (ready count): " + fmtCnt(curStepCnt));
  const byTl = {};
  Object.keys(tlCurStep).forEach((k) => { const [t, s] = k.split("||"); (byTl[t] = byTl[t] || []).push(s + ": " + tlCurStep[k]); });
  Object.keys(byTl).forEach((t) => P.summary.push("RUNNING by current step — " + t + ": " + byTl[t].join(" ; ")));
  P.summary.push("STEP NAMES — FMS1: " + f1.map((s) => s.name).join(", ") + " | FMS2 (bank-wise): " + f2.map((s) => s.name).join(", "));

  // ── TL SUMMARY ──
  Object.keys(tlAgg).forEach((tl) => {
    const a = tlAgg[tl];
    P.tls.push({ name: tl, tk: sigToks(tl).concat(toks(tl).filter((w) => w.length >= 4 && !STOP[w])),
      txt: "TL: " + tl + " | cases " + a.cases + " | bank projects " + a.banks + " | amount " + amtStr(a.amt) +
        " | avg progress " + (a.pctN ? Math.round(a.pctSum / a.pctN) : 0) + "% | overdue steps " + a.ovd +
        " | status (cases): " + (STATUS_ORDER.filter((k) => a.st[k]).map((k) => labels[k] + " " + a.st[k]).join(", ") || "not set") });
  });

  // ── REPORTS (Report Upload Form cache) ──
  const rl = (RL_CACHE.rl && RL_CACHE.rl.byCode) || {};
  const allTypes = {};
  Object.values(rl).forEach((list) => (list || []).forEach((r) => { allTypes[r.type] = 1; }));
  const typeList = Object.keys(allTypes);
  const seenCode = {};
  cases.forEach((c) => {
    const k = codeKey(c.clientJobCode); if (!k || seenCode[k]) return; seenCode[k] = 1;
    const list = rl[k] || [];
    const have = {}; list.forEach((r) => { have[r.type] = (have[r.type] || 0) + 1; });
    P.reports.push({ ck: alnum(c.clientName), code: k, tl: c.teamLeader || "", name: c.clientName, list,
      txt: c.clientName + " (" + k + ", TL " + (c.teamLeader || "-") + ") | uploaded: " + (Object.keys(have).map((t) => t + (have[t] > 1 ? " x" + have[t] : "")).join(", ") || "none") +
        " | not uploaded: " + (typeList.filter((t) => !have[t]).join(", ") || "none") });
  });
  P.reportsSynced = !!(RL_CACHE.rl && RL_CACHE.rl.lastSync);
  return P;
}

// Sawal ke hisaab se relevant data chuno → { text, rows, totalRows, focus, links }
// Hindi (Devanagari) sawal ke data-words → English tokens (taaki Hindi me poochne par bhi sahi data jaye)
const HI_MAP = [["क्लाइंट","CLIENT"],["ग्राहक","CLIENT"],["बैंक","BANK"],["प्रोजेक्ट","PROJECT"],["परियोजना","PROJECT"],["स्टेटस","STATUS"],["स्थिति","STATUS"],
  ["पेंडिंग","PENDING"],["लंबित","PENDING"],["बाकी","PENDING"],["रिपोर्ट","REPORT"],["ड्रॉप","DROP"],["ड्रोप","DROP"],["विथड्रॉ","WITHDRAW"],["कंप्लीट","COMPLETED"],
  ["पूर्ण","COMPLETED"],["चालू","RUNNING"],["रनिंग","RUNNING"],["सारांश","SUMMARY"],["समरी","SUMMARY"],["कुल","TOTAL"],["टोटल","TOTAL"],["कितने","KITNE"],["कितना","KITNA"],
  ["कौन","KAUNSE"],["किन","KIN"],["लोन","LOAN"],["ऋण","LOAN"],["सैंक्शन","SANCTION"],["स्वीकृति","SANCTION"],["डिस्बर्समेंट","DISBURSEMENT"],["वितरण","DISBURSEMENT"],
  ["ओवरड्यू","OVERDUE"],["देरी","DELAY"],["स्टेप","STEP"],["टीम","TEAM"],["लीडर","LEADER"],["वैल्यूएशन","VALUATION"],["लिंक","LINK"],["सीए","CA"],["महीने","MONTH"],["नए","NEW"],["नये","NEW"],
  ["पोस्ट","POST"],["रिसीविंग","RECEIVING"],["रिसिविंग","RECEIVING"],["रिसीव","RECEIVING"],["कॉपी","COPY"],["कोपी","COPY"],["प्रति","COPY"],["डॉक्यूमेंट","DOCUMENT"],["दस्तावेज","DOCUMENT"],["प्रगति","PROGRESS"],["प्रोग्रेस","PROGRESS"],["अपलोड","UPLOAD"]];
const hiToks = (q) => /[\u0900-\u097F]/.test(q || "") ? HI_MAP.filter(([h]) => q.indexOf(h) !== -1).map(([, e]) => e).join(" ") : "";

function selectContext(question, isClient) {
  const P = ctxParts();
  const qT = toks(question + " " + hiToks(question)), qt = {};
  qT.forEach((t) => { qt[t] = 1; });
  const q = " " + qT.join(" ") + " ";
  const has = (re) => re.test(q);

  const cats = {};
  if (has(/ (POST|DISBURSEMENT|DISB|DISBURSE|DISBURSED|DOCUMENTATION|PDC|DUE) /)) cats.postSanction = 1;
  if (has(/ (DROP|DROPPED|DROPS) /)) cats.drop = 1;
  if (has(/ (WITHDRAW|WITHDRAWN|WITHDRAWAL) /)) cats.withdraw = 1;
  if (has(/ (COMPLETED|COMPLETE|COMPLETION) /) && !cats.postSanction) cats.completed = 1;
  if (has(/ (ONGOING|CHALU|RUNNING|CHAL|ACTIVE) /)) cats.running = 1;
  const wantReports = has(/ (REPORT|REPORTS|UPLOAD|UPLOADED|SEARCH|VALUATION|TEV|DDR|LETTER) /);
  const wantOverdue = has(/ (OVERDUE|DELAY|DELAYED|LATE|ATKA|ATKE|ATKI|STUCK) /);

  // TL match
  const tlHit = {};
  P.tls.forEach((t) => t.tk.forEach((w) => { if (w.length >= 4 && qt[w]) tlHit[t.name] = 1; }));
  // Client match score: code = 100, poora naam = 50, warna naam ke kitne shabd sawal me → sirf BEST score
  const clScore = {}, qNo = alnum(question);
  P.rows.forEach((r) => {
    let sc = (r.code && r.code.length >= 5 && qNo.indexOf(alnum(r.code)) !== -1) ? 100 : 0;
    if (!sc && r.ck && r.ck.length >= 6 && qNo.indexOf(r.ck) !== -1) sc = 50;
    const seen = {}; let hit = 0;
    r.ct.forEach((w) => { if (qt[w] && !seen[w]) { seen[w] = 1; hit++; } });
    sc = Math.max(sc, hit);
    if (sc > 0) clScore[r.ck] = Math.max(clScore[r.ck] || 0, sc);
  });
  let best = 0; Object.values(clScore).forEach((v) => { best = Math.max(best, v); });
  const clHit = {}; Object.keys(clScore).forEach((k) => { if (clScore[k] === best) clHit[k] = 1; });
  const tlNames = Object.keys(tlHit), clKeys = Object.keys(clHit), catKeys = Object.keys(cats);

  // 🧠 General sawal → portal rows nahi bhejte (fast)
  const dataWords = / (CLIENT|CLIENTS|BANK|BANKS|PROJECT|PROJECTS|LOAN|LOANS|SANCTION|SANCTIONED|DISBURSED|DETAIL|DETAILS|WHICH|MANY|NEW|MONTH|WEEK|TODAY|RECENT|LATEST|CREATED|ADDED|CA|TL|TEAM|LEADER|LEADERS|STATUS|PENDING|STEP|STEPS|SUMMARY|OVERVIEW|TOTAL|KITNE|KITNA|COUNT|AMOUNT|PROGRESS|RECEIVING|FIRM|PIPELINE|STUCK|ATKA|ATKE|ATKI|LIST|SABHI|SAARE|SARE|KAUNSE|KIN|KISKA|KISKE|KISKI|OVERDUE|CASE|CASES|FMS|FMS1|FMS2) /;
  const explainWords = / (KYA HOTA|KYA HOTI|KYA HAI|KYA H|MEANING|MATLAB|EXPLAIN|SAMJHAO|SAMJHA|DEFINE|DEFINITION|FORMULA|HOW TO|KAISE|LIKHO|LIKH|LIKHNA|DRAFT|EMAIL|MAIL|WRITE|BANAO|TRANSLATE) /;
  const isData = clKeys.length || tlNames.length || catKeys.length || wantOverdue || (wantReports && !explainWords.test(q)) || (dataWords.test(q) && !explainWords.test(q));
  if (!isData) {
    return { text: ["== QUESTION FOCUS: general (portal data ka sawal nahi) ==",
      "Ye general sawal hai — apni general knowledge se poora jawab do. Portal ka sirf short summary neeche hai (zaroorat ho to hi use karo).",
      "== FIRM SUMMARY ==", P.summary.slice(0, 6).join("\n")].join("\n"), rows: 0, totalRows: P.rows.length, focus: "general", links: [] };
  }

  const catOk = (g) => !catKeys.length || g.some((k) => cats[k]);
  const pick = (x) => clKeys.length ? !!clHit[x.ck] : tlNames.length ? tlNames.indexOf(x.tl) !== -1 : true;
  let rows = P.rows.filter((r) => pick(r) && catOk(r.g));
  if (!rows.length) rows = P.rows.filter(pick);
  if (!rows.length) rows = P.rows.slice();
  if (wantOverdue && !clKeys.length) { const o = rows.filter((r) => !/overdue: none/.test(r.txt)); if (o.length) rows = o; }
  const reports = (wantReports || clKeys.length) ? P.reports.filter(pick) : [];

  // 🔗 Document links — sirf focused client(s) ke liye
  const wantLinks = has(/ (LINK|LINKS|URL|DOWNLOAD|PDF|FILE|FILES|COPY|COPIES|OPEN|BHEJO|DIKHAO) /);
  const rptType = {};
  ["SEARCH", "VALUATION", "TEV", "DDR"].forEach((t) => { if (has(new RegExp(" " + t + " "))) rptType[t] = 1; });
  if (has(/ SANCTION /) && has(/ (LETTER|REPORT|LINK|LINKS|COPY|PDF|FILE) /)) rptType.SANCTION = 1;
  if (has(/ RECEIVING /)) rptType.RECEIVING = 1;
  let links = [], linkNote = "";
  if (clKeys.length && (wantLinks || wantReports || Object.keys(rptType).length)) {
    const types = Object.keys(rptType).filter((t) => t !== "RECEIVING"), allTypes = !Object.keys(rptType).length;
    P.reports.forEach((r) => {
      if (!clHit[r.ck]) return;
      (r.list || []).forEach((it) => {
        const tu = String(it.type || "").toUpperCase();
        if (!allTypes && !types.some((t) => tu.indexOf(t) !== -1)) return;
        links.push({ client: r.name, label: it.type || "Report", bank: it.bank || "", date: it.date || "", url: it.url });
      });
    });
    if (!isClient && (allTypes || rptType.RECEIVING)) {
      const rc = (RL_CACHE.rc && RL_CACHE.rc.byCode) || {};
      const codes = {}; P.rows.forEach((r) => { if (clHit[r.ck] && r.code) codes[r.code] = r.name; });
      Object.keys(codes).forEach((k) => (rc[k] || []).forEach((it) => links.push({ client: codes[k], label: "📎 Receiving Copy", bank: it.bank || "", date: "", url: it.url })));
    }
    links = links.filter((l) => /^https?:\/\//i.test(l.url || "")).slice(0, 25);
    linkNote = "\n== DOCUMENT LINKS (exact URLs — link maanga jaye to BILKUL ISI URL ko copy karo, kuch mat badlo) ==\n" +
      (links.length ? links.map((l) => l.client + " | " + l.label + " | " + (l.bank || "-") + " | " + (l.date || "-") + " | " + l.url).join("\n")
        : (P.reportsSynced ? "Requested type ki koi link upload nahi hui." : "Report links abhi sync nahi hue (Dashboard Builder → Project Status → Sync Now)."));
  }

  let focus = clKeys.length ? "client(s): " + clKeys.length : tlNames.length ? "TL: " + tlNames.join(", ") : "all";
  if (catKeys.length) focus += " | status: " + catKeys.join(",");
  if (wantOverdue) focus += " | overdue";

  const build = (rws, reps, note) => [
    "== FIRM SUMMARY (ready numbers — inhi ko use karo) ==", P.summary.join("\n"), "",
    "== TEAM LEADER SUMMARY ==", P.tls.map((t) => t.txt).join("\n"), "",
    "== QUESTION FOCUS: " + focus + " ==", note || "",
    "== BANK PROJECTS (one line per case-bank) ==",
    "Format (All Projects section): TL | Client | Code | Case | project | total loan | project status | FMS1% | FMS2% | bank | bank amount | bank status | bank FMS2% | current step | pending | overdue",
    rws.map((r) => r.txt).join("\n") || "(none)",
    reps.length ? "\n== REPORTS UPLOADED (Report Upload Form) ==\n" + reps.map((r) => r.txt).join("\n") : "",
    linkNote,
  ].join("\n");
  const MAX = 55000;
  let text = build(rows, reports);
  let repsUsed = reports;
  if (text.length > MAX && repsUsed.length) { repsUsed = []; text = build(rows, repsUsed); }
  if (text.length > MAX) {
    const ord = (r) => (r.g.includes("running") ? 0 : r.g.includes("postSanction") ? 1 : r.g.includes("completed") ? 2 : 3);
    const sorted = rows.slice().sort((a, b) => ord(a) - ord(b)), keep = [];
    let used = build([], repsUsed).length;
    for (const r of sorted) { if (used + r.txt.length + 1 > MAX) break; keep.push(r); used += r.txt.length + 1; }
    text = build(keep, repsUsed, "NOTE: data bada tha — " + keep.length + "/" + rows.length + " bank rows bheje gaye (Running pehle). Specific TL / client ka naam likh kar poochho to poora detail milega.");
    rows = keep;
  }
  return { text, rows: rows.length, totalRows: P.rows.length, focus, links };
}

// Client login — sirf apna case (privacy) + apni report links + apni Receiving Copy
function selectClientContext(question) {
  const fb = window.__FMS_FIREBASE__ || {};
  const u = window.__FMS_CURRENT_USER__ || {};
  const myCase = (fb.cases || []).find((c) => c.id === u.clientCaseId);
  if (!myCase) return { text: "Client account kisi case se linked nahi hai.", rows: 0, totalRows: 0, focus: "client", links: [] };
  let text = buildClientOwnCaseContext(myCase, fb.fms1Steps || [], fb.fms2Steps || [], (fb.projectStatusCfg && fb.projectStatusCfg.statuses) || {});
  const rl = (RL_CACHE.rl && RL_CACHE.rl.byCode) || {};
  const list = (rl[codeKey(myCase.clientJobCode)] || []).filter((it) => /^https?:\/\//i.test(it.url || ""));
  // Hindi (रिसीविंग / कॉपी / रिपोर्ट) bhi + galat spelling (receving / reciving / recieving)
  const q = " " + toks(question + " " + hiToks(question)).join(" ") + " ";
  const rawQ = String(question || "");
  const askRep = / (REPORT|REPORTS|PDF|FILE|SEARCH|VALUATION|TEV|DDR|SANCTION|LETTER|UPLOAD|UPLOADED) /.test(q);
  const askAll = / (LINK|LINKS|URL|DOCUMENT|DOCUMENTS|DOCS) /.test(q);
  const askRC = / (RECEIVING|RECEIVED|ACKNOWLEDGEMENT|ACKNOWLEDGMENT|ACK|SUBMISSION|SUBMITTED|SUBMIT) /.test(q) || /re?c[ei]{1,2}e?v/i.test(rawQ) || (/ COPY /.test(q) && !askRep);
  const want = askRep || askAll || askRC;
  // Apne project ki Receiving Copy (sirf isi client ka job code)
  const rcList = (((RL_CACHE.rc && RL_CACHE.rc.byCode) || {})[codeKey(myCase.clientJobCode)] || []).filter((it) => /^https?:\/\//i.test(it.url || ""));
  let links = [];
  if (want) {
    // Sirf Receiving Copy poochi → sirf wahi; sirf report poocha → sirf report; "link / documents" → dono
    if (askRep || askAll || !askRC) links = list.map((it) => ({ client: myCase.clientName, label: it.type || "Report", bank: it.bank || "", date: it.date || "", url: it.url })).slice(0, 25);
    if (askRC || (askAll && !askRep)) rcList.forEach((it) => links.push({ client: myCase.clientName, label: "📎 Receiving Copy", bank: it.bank || "", date: "", url: it.url }));
    text += "\n\n== DOCUMENT LINKS (exact URLs) ==\n" + (links.length ? links.map((l) => l.label + " | " + (l.bank || "-") + " | " + (l.date || "-") + " | " + l.url).join("\n") : "Abhi koi report upload nahi hui.");
  }
  // Portal screen wale exact numbers (FMS1 % / FMS2 % / bank-wise status) — AI ko guess na karna pade
  try {
    const snap = typeof window.__FMS_AI_SNAPSHOT__ === "function" ? window.__FMS_AI_SNAPSHOT__() : null;
    const p = snap && (snap.projects || []).find((x) => x.id === myCase.id);
    if (p) {
      const lines = ["== MY CASE — PORTAL NUMBERS (exact, use these only) ==",
        "Client: " + p.client + " | Job Code: " + (p.code || "-") + " | Project: " + (p.project || "-") + " | Type: " + (p.type || "-") + " | Team Leader: " + (p.tl || "-"),
        "Project Status: " + ((p.status || []).join(", ") || "-") + " | FMS1 Progress: " + p.fms1Pct + "%" + (p.form2 ? " | FMS2 Progress: " + p.fms2Pct + "%" : " | FMS2: not started"),
        "FMS1 current step: " + (p.fms1Current || "All completed") + (p.fms1Overdue.length ? " | FMS1 overdue: " + p.fms1Overdue.join(", ") : ""),
        "FMS1 pending steps: " + (p.fms1Pending.join(", ") || "None")];
      (p.banks || []).forEach((b) => lines.push("Bank: " + b.bank + (b.branch ? " (" + b.branch + ")" : "") + " | Amount: " + (b.amount || "-") + " | Status: " + ((b.status || []).join(", ") || "-") + " | FMS2 Progress: " + b.fms2Pct + "% | Current step: " + (b.current || "All completed") + " | Pending: " + (b.pending.join(", ") || "None") + (b.overdue.length ? " | Overdue: " + b.overdue.join(", ") : "")));
      text = lines.join("\n") + "\n\n" + text;
    }
  } catch (_) {}
  if (!want) {
    const byType = {};
    list.forEach((it) => { const t = it.type || "Report"; (byType[t] = byType[t] || []).push((it.bank ? it.bank + " " : "") + (it.date || "")); });
    text += "\n\n== MY UPLOADED REPORTS ==\n" + (Object.keys(byType).length ? Object.keys(byType).map((t) => t + " (" + byType[t].length + "): " + byType[t].join("; ")).join("\n") : (RL_CACHE.rl ? "No report uploaded yet." : "Report list not synced yet."));
  }
  // Receiving Copy availability hamesha (taaki AI sahi bataye — link button sirf poochne par)
  text += "\n\n== MY RECEIVING COPY (bank submission acknowledgement) ==\n" + (rcList.length ? rcList.length + " available — banks: " + rcList.map((it) => it.bank || "-").join("; ") + (want && (askRC || (askAll && !askRep)) ? " (link buttons are shown below the answer)" : " (ask for 'receiving copy' to get the link)") : (RL_CACHE.rc ? "Not available yet for this project." : "Not loaded yet — please ask again in a moment."));
  return { text, rows: 1, totalRows: 1, focus: "own case", links };
}

function buildSmartContext(question) {
  const u = window.__FMS_CURRENT_USER__;
  const isClient = !!(u && u.role === "client");
  subscribeReportCaches(isClient);
  try {
    if (!window.__FMS_FIREBASE__ || !Array.isArray(window.__FMS_FIREBASE__.cases)) return { text: "", rows: 0, totalRows: 0, focus: "-", links: [] };
    return isClient ? selectClientContext(question) : selectContext(question, false);
  } catch (e) {
    return { text: buildCaseContext(question), rows: 0, totalRows: 0, focus: "fallback", links: [] };
  }
}

// ── Raasta 1(a): Admin/staff ka sawaal → Apps Script (Web Admin AI Chat ka wapAsk) ──
// Apps Script me PortalChat.gs + doPost me portalChatRoute(e) hona chahiye.
async function gasAsk(url, key, question, history, signal) {
  // Workspace domain URL (/a/<domain>/macros/) login maangta hai → normal /macros/ URL
  const cleanUrl = String(url || "").trim().replace(/\/a\/[^/]+\/macros\//, "/macros/");
  // Har sawal ki apni ID — lamba jawab banne par Google ka response-page kho jaye (404 / "Running... OK"),
  // to bhi Apps Script ne jo jawab banaya wo cache se mil jaata hai (sawal dobara nahi chalta)
  const reqId = "q" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const wait = (ms) => new Promise((res, rej) => {
    if (signal && signal.aborted) { const e = new Error("aborted"); e.name = "AbortError"; rej(e); return; }
    const t = setTimeout(res, ms);
    if (signal) signal.addEventListener("abort", () => { clearTimeout(t); const e = new Error("aborted"); e.name = "AbortError"; rej(e); }, { once: true });
  });
  const post = async (payload) => {
    const resp = await fetch(cleanUrl, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" }, // CORS preflight avoid
      body: JSON.stringify(payload),
      signal,
    });
    const txt = await resp.text();
    let d = null;
    try { d = JSON.parse(txt); } catch (_) {}
    return { resp, txt, d };
  };
  const plainOf = (txt) => String(txt || "").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
  const fatal = (msg) => { const e = new Error(msg); e.fatal = true; return e; };
  const ask = () => post({ type: "PORTAL_AI_CHAT", key, question, history, reqId });

  let lastErr = "";
  // 1) Sawal bhejo
  try {
    const r = await ask();
    if (r.d) {
      if (r.d.ok === false) throw fatal(r.d.error || "Apps Script error");
      if (r.d.ok === true && !r.d.pending) return r.d;
      if (r.d.ok === undefined) throw fatal("Apps Script did not route the request to PortalChat — check that  var _pc = portalChatRoute(e); if (_pc) return _pc;  is the first line of doPost and deploy a New version");
    } else {
      const echo = /googleusercontent\.com/i.test(r.resp.url || "");
      if (r.resp.status === 404 && !echo) {
        throw fatal("Apps Script Web App URL not found (HTTP 404) — the deployment was deleted or the URL changed. Copy the current /exec URL from Deploy → Manage deployments and save it in ⚙️ AI Chat Settings");
      }
      const p = plainOf(r.txt);
      lastErr = "Apps Script response was lost (HTTP " + r.resp.status + (p ? ": " + p.slice(0, 80) : "") + ")";
    }
  } catch (e) {
    if (e.name === "AbortError" || e.fatal) throw e;
    lastErr = "Request did not reach Apps Script — check the URL / deployment (Who has access: Anyone)";
  }

  // 2) Jawab Apps Script par ban raha ho sakta hai → cache se lo (har 5 sec, max ~4.5 min)
  const t0 = Date.now();
  let notFound = 0, resent = false;
  while (Date.now() - t0 < 270000) {
    await wait(5000);
    let r;
    try { r = await post({ type: "PORTAL_AI_RESULT", key, reqId }); }
    catch (e) { if (e.name === "AbortError") throw e; continue; }
    if (!r.d) continue;
    if (r.d.ok === undefined) {
      throw new Error(lastErr + " — update PortalChat.gs to v2 (it saves the answer so the portal can fetch it) and deploy a New version");
    }
    if (r.d.notFound) {
      notFound++;
      if (notFound >= 3) {
        if (resent) break;
        resent = true; notFound = 0;            // sawal pahuncha hi nahi tha → ek baar dobara bhejo
        try {
          const r2 = await ask();
          if (r2.d && r2.d.ok === true && !r2.d.pending) return r2.d;
          if (r2.d && r2.d.ok === false) throw fatal(r2.d.error || "Apps Script error");
        } catch (e) { if (e.name === "AbortError" || e.fatal) throw e; }
      }
      continue;
    }
    if (r.d.ok === false) throw new Error(r.d.error || "Apps Script error");
    if (r.d.pending) continue;
    return r.d;
  }
  throw new Error((lastErr ? lastErr + " — " : "") + "Web Admin AI did not return the answer in time. Click ↻ Regenerate");
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// NVIDIA ka free/shared endpoint kabhi-kabhi "overloaded" bolta hai —
// aisi transient errors par khud-ba-khud 2 baar retry karta hai
// (1.5s, phir 3s baad) before user ko error dikhaye.
function isRetryable(errMsg) {
  if (!errMsg) return false;
  const m = String(errMsg).toLowerCase();
  return m.includes("overload") || m.includes("rate limit") || m.includes("503") || m.includes("429") || m.includes("timeout") || m.includes("temporarily");
}

// ══════════════════════════════════════════════════════════════
//  v2 — ARPA jaisa ChatGPT-style UI
//  • Live streaming jawab + ■ Stop
//  • Chat history (New chat, search, rename, delete) — is browser me,
//    har login user ki alag history (koi Firestore write nahi)
//  • Markdown: headings, lists, tables, **bold**, `code`, code block + Copy
//  • Har jawab par Copy / ↻ Regenerate / ▶ Continue
//  • Model switch (Ultra / Super) — server par env MODELS se
//  • Chhota floating panel ya ⛶ full-screen (sidebar ke saath)
// ══════════════════════════════════════════════════════════════

// ── Streaming call (fallback: purana JSON mode) ──────────────────
async function streamAI(apiMsgs, context, model, signal, onDelta, onStatus) {
  let lastErr = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const resp = await fetch("/api/ai-chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: apiMsgs, context, stream: true, model, scope: (window.__FMS_CURRENT_USER__ && window.__FMS_CURRENT_USER__.role === "client") ? "client" : "staff" }),
        signal,
      });
      const ct = resp.headers.get("content-type") || "";
      if (ct.includes("application/json")) {
        const data = await resp.json();
        if (data.text) { onDelta(data.text); return { finish: "stop" }; }
        lastErr = data.error || "no response received";
        if (isRetryable(lastErr) && attempt < 3) {
          if (onStatus) onStatus("Server is busy, retrying (" + attempt + "/2)...");
          await sleep(attempt === 1 ? 1500 : 3000);
          continue;
        }
        throw new Error(lastErr);
      }
      if (!resp.body) throw new Error("Streaming not supported");
      const reader = resp.body.getReader();
      const dec = new TextDecoder();
      let trailer = "";
      let inTrailer = false;
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        let chunk = dec.decode(value, { stream: true });
        if (inTrailer) { trailer += chunk; continue; }
        const rs = chunk.indexOf("\u001e");
        if (rs >= 0) { trailer += chunk.slice(rs + 1); chunk = chunk.slice(0, rs); inTrailer = true; }
        if (chunk) onDelta(chunk);
      }
      let meta = { finish: "stop" };
      try { if (trailer) meta = JSON.parse(trailer); } catch (_) {}
      return meta;
    } catch (e) {
      if (e.name === "AbortError") return { finish: "stopped" };
      lastErr = e.message;
      if (attempt < 3 && isRetryable(lastErr)) {
        if (onStatus) onStatus("Server is busy, retrying (" + attempt + "/2)...");
        await sleep(attempt === 1 ? 1500 : 3000);
        continue;
      }
      throw new Error(lastErr);
    }
  }
  throw new Error(lastErr || "no response received");
}

// Jawab ke andar aaye URL bhi lambe text ki jagah button (Links section jaisa)
const LINK_BTN = { display: "inline-flex", alignItems: "center", gap: 4, margin: "2px 4px 2px 0", borderRadius: 10, padding: "4px 10px", background: WA.soft, color: WA.brand, fontWeight: 600, textDecoration: "none", fontSize: 12.5, verticalAlign: "middle" };

// ── Mini Markdown renderer (bina dangerouslySetInnerHTML — safe) ──
function renderInline(text, keyBase) {
  const out = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\((https?:\/\/[^)\s]+)\)|https?:\/\/[^\s)]+|\*[^*\s][^*]*\*|(?<![A-Za-z0-9])_[^_\n]+_(?![A-Za-z0-9]))/g;
  let last = 0, m, i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const t = m[0];
    const k = keyBase + "-" + (i++);
    if (t.startsWith("**")) out.push(<strong key={k}>{t.slice(2, -2)}</strong>);
    else if (t.startsWith("`")) out.push(<code key={k} style={{ background: "#EEF2F7", padding: "1px 5px", borderRadius: 4, fontSize: "0.92em", fontFamily: "Consolas,monospace" }}>{t.slice(1, -1)}</code>);
    else if (t.startsWith("[")) {
      const lm = t.match(/^\[([^\]]+)\]\((.+)\)$/);
      out.push(<a key={k} href={lm[2]} target="_blank" rel="noopener noreferrer" style={LINK_BTN}>🔗 {lm[1]}</a>);
    } else if (t.startsWith("http")) out.push(<a key={k} href={t} target="_blank" rel="noopener noreferrer" style={LINK_BTN}>🔗 Open</a>);
    else out.push(<em key={k}>{t.slice(1, -1)}</em>);
    last = m.index + t.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

function CodeBlock({ code, lang }) {
  const [copied, setCopied] = useState(false);
  return (
    <div style={{ margin: "8px 0", borderRadius: 8, overflow: "hidden", border: "1px solid #1E293B" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", background: "#1E293B", color: "#94A3B8", fontSize: 11, padding: "4px 10px" }}>
        <span>{lang || "code"}</span>
        <button onClick={() => { copyText(code); setCopied(true); setTimeout(() => setCopied(false), 1500); }}
          style={{ background: "transparent", border: "none", color: "#CBD5E1", cursor: "pointer", fontSize: 11, fontFamily: "inherit" }}>
          {copied ? "✓ Copied" : "Copy"}
        </button>
      </div>
      <pre style={{ margin: 0, padding: 10, background: "#0F172A", color: "#E2E8F0", fontSize: 12, overflowX: "auto", lineHeight: 1.5, fontFamily: "Consolas,monospace" }}><code>{code}</code></pre>
    </div>
  );
}

function Markdown({ text }) {
  const blocks = [];
  const src = String(text || "").replace(/\r/g, "");
  const parts = src.split(/```/);
  parts.forEach((part, pi) => {
    if (pi % 2 === 1) {
      const nl = part.indexOf("\n");
      const lang = nl >= 0 ? part.slice(0, nl).trim() : "";
      const code = nl >= 0 ? part.slice(nl + 1) : part;
      blocks.push(<CodeBlock key={"cb" + pi} code={code.replace(/\n$/, "")} lang={lang} />);
      return;
    }
    const lines = part.split("\n");
    let i = 0;
    while (i < lines.length) {
      const line = lines[i];
      const k = pi + "-" + i;
      if (!line.trim()) { i++; continue; }
      // Table
      if (/^\s*\|/.test(line) && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1])) {
        const row = (l) => l.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
        const head = row(line);
        const body = [];
        i += 2;
        while (i < lines.length && /^\s*\|/.test(lines[i])) { body.push(row(lines[i])); i++; }
        blocks.push(
          <div key={"t" + k} style={{ overflowX: "auto", margin: "6px 0", maxWidth: "100%", overflowWrap: "normal", wordBreak: "normal" }}>
            <table style={{ borderCollapse: "collapse", fontSize: 13, width: "100%", minWidth: head.length > 4 ? head.length * 95 : undefined }}>
              <thead><tr>{head.map((h, hi) => <th key={hi} style={{ borderBottom: "1px solid " + WA.line, padding: "7px 6px", textAlign: "left", verticalAlign: "top", color: WA.muted, fontWeight: 600, fontSize: 12, whiteSpace: "nowrap", wordBreak: "normal", overflowWrap: "normal" }}>{renderInline(h, k + "h" + hi)}</th>)}</tr></thead>
              <tbody>{body.map((r, ri) => <tr key={ri}>{head.map((_, ci) => <td key={ci} style={{ borderBottom: "1px solid " + WA.line, padding: "7px 6px", textAlign: "left", verticalAlign: "top", wordBreak: "normal", overflowWrap: "normal", whiteSpace: ci === 0 || String(r[ci] || "").length <= 18 ? "nowrap" : "normal", minWidth: ci === 0 ? 120 : 60 }}>{renderInline(r[ci] || "", k + "r" + ri + "c" + ci)}</td>)}</tr>)}</tbody>
            </table>
          </div>
        );
        continue;
      }
      // Heading
      const hm = line.match(/^(#{1,4})\s+(.*)$/);
      if (hm) {
        blocks.push(<p key={"h" + k} style={{ margin: "8px 0 6px" }}><b>{renderInline(hm[2], k)}</b></p>);
        i++; continue;
      }
      // Lists
      if (/^\s*([-*•]|\d+[.)])\s+/.test(line)) {
        const ordered = /^\s*\d+[.)]\s+/.test(line);
        const items = [];
        while (i < lines.length && /^\s*([-*•]|\d+[.)])\s+/.test(lines[i])) {
          const indent = (lines[i].match(/^\s*/)[0] || "").length;
          items.push({ indent, txt: lines[i].replace(/^\s*([-*•]|\d+[.)])\s+/, "") });
          i++;
        }
        const Tag = ordered ? "ol" : "ul";
        blocks.push(<Tag key={"l" + k} style={{ margin: "4px 0", paddingLeft: 20 }}>{items.map((it, ii) => <li key={ii} style={{ marginLeft: it.indent > 1 ? 14 : 0, margin: "2px 0" }}>{renderInline(it.txt, k + "i" + ii)}</li>)}</Tag>);
        continue;
      }
      // Blockquote
      if (/^\s*>/.test(line)) {
        blocks.push(<div key={"q" + k} style={{ borderLeft: "3px solid #CBD5E1", paddingLeft: 10, color: C.muted, margin: "6px 0" }}>{renderInline(line.replace(/^\s*>\s?/, ""), k)}</div>);
        i++; continue;
      }
      if (/^\s*(-{3,}|_{3,})\s*$/.test(line)) { blocks.push(<hr key={"hr" + k} style={{ border: "none", borderTop: "1px solid #E5E7EB", margin: "8px 0" }} />); i++; continue; }
      // Paragraph (lagatar lines)
      const para = [];
      while (i < lines.length && lines[i].trim() && !/^\s*(\||#{1,4}\s|[-*•]\s|\d+[.)]\s|>)/.test(lines[i])) { para.push(lines[i]); i++; }
      if (!para.length) { para.push(line); i++; }
      blocks.push(<p key={"p" + k} style={{ margin: "4px 0" }}>{para.map((pl, li) => <span key={li}>{renderInline(pl, k + "p" + li)}{li < para.length - 1 && <br />}</span>)}</p>);
    }
  });
  return <div>{blocks}</div>;
}

function copyText(t) {
  try { navigator.clipboard.writeText(t); } catch (_) {
    const ta = document.createElement("textarea"); ta.value = t; document.body.appendChild(ta); ta.select();
    try { document.execCommand("copy"); } catch (__) {} document.body.removeChild(ta);
  }
}

// ── History (is browser me, har user ki alag) ────────────────────
// ── Jawab ki language = sawal ki language (Hindi → Hindi, English → English, Hinglish → Hinglish) ──
const HINGLISH_WORDS = new Set("hai hain ho hoga kya kaun kaunse kaunsa kitne kitna kis kin kinka kiska kab kaise kyun karo karein kare kar batao bata dikhao do de dena chahiye nahi nahin hua hui hue ka ki ke ko me mein se par aur bhi sab saare sabhi wale wala wali abhi aaj kal pehle baad liye sirf koi kuch ye yeh wo woh mera meri mere apna apne hamara hum tum aap".split(" "));
function detectLang(text) {
  const t = String(text || "");
  if (/[\u0900-\u097F]/.test(t)) return "hi";
  const words = t.toLowerCase().replace(/[^a-z\s]/g, " ").split(/\s+/).filter(Boolean);
  const hits = words.filter((w) => HINGLISH_WORDS.has(w)).length;
  return hits >= 1 && (hits >= 2 || words.length <= 4) ? "hinglish" : "en";
}
function langNote(text) {
  const l = detectLang(text);
  if (l === "hi") return "[Answer language: Reply in Hindi (Devanagari script), because the user asked in Hindi. Keep names, numbers, bank names and technical terms as they are.]";
  if (l === "hinglish") return "[Answer language: Reply in Hinglish (Hindi written in Roman/English letters), because the user asked in Hinglish.]";
  return "[Answer language: Reply in English only, because the user asked in English. Do not use Hindi or Hinglish words.]";
}

const WELCOME = "Hello! 🙏 I am the RMA FINANCE Admin Assistant. Type your question below.";
const WELCOME_CLIENT = "Hello! 🙏 I am the RMA FINANCE AI Assistant. Tap a button below — Project Overview (status, bank-wise details and pending steps) or Reports & Receiving Copy.";
// Client ke liye sirf ye 4 buttons (typing nahi) — har prompt us hisse ki poori jaankari maangta hai
const CLIENT_QUICK = [
  { icon: "📋", label: "Project Overview", sub: "Status · Banks · Progress", c1: "#1557A0", c2: "#2196F3", tint: "#EFF6FF",
    prompt: "Give me the complete overview of my project: project name, client job code, proposal type, team leader, total loan amount, current project status, FMS1 progress %, FMS2 progress % and the current stage of my file. Then show the bank-wise details in a table — for every bank: bank name, branch, loan amount, bank status, FMS2 progress %, current step and pending steps. If bank processing has not started yet (no bank in my project), instead of the bank table show my FMS1 document-collection steps in a table — step, status and completed date. Finally, list what is pending right now and what will happen next." },
  { icon: "📄", label: "Reports & Receiving Copy", sub: "All documents with links", c1: "#D97706", c2: "#F59E0B", tint: "#FFFBEB",
    prompt: "Share all my documents: every uploaded report (report type, bank and date) and the Receiving Copy for each bank, with links." },
];
function userKey() {
  const u = window.__FMS_CURRENT_USER__;
  return "fms_ai_chats_" + (u ? (u.id || u.username || u.email || u.name || "user") : "guest");
}
// ── 💬 AI CHAT LIMIT (admin + user; client par nahi) ──────────────────
// Limit / gap Vercel env se aata hai (GET /api/ai-chat → chatLimit). Har bheja gaya
// sawal (Send / quick button / Regenerate) = 1 chat. "Continue" (aage likho) free hai.
// Usage Firestore settings/aiChatUsage me user-wise save — browser/device badalne par bhi same.
const CHAT_LIMIT_DEFAULT = { user: { limit: 6, gapHours: 2 }, admin: { limit: 6, gapHours: 2 } };
const USAGE_DOC = ["settings", "aiChatUsage"];
function usageKey(u) { return String((u && (u.id || u.username || u.email || u.name)) || "guest").replace(/[^A-Za-z0-9_-]/g, "_"); }
function quotaFor(u, cfg) {
  if (!u || u.role === "client") return null;
  const q = (cfg || CHAT_LIMIT_DEFAULT)[u.role === "admin" ? "admin" : "user"] || CHAT_LIMIT_DEFAULT.user;
  return q.limit > 0 ? q : null; // 0 = koi limit nahi
}
// usage {count, blockedUntil} → abhi ki halat
function usageState(us, q, now) {
  if (!q) return { limited: false };
  const u = us || {};
  const expired = u.blockedUntil && now >= u.blockedUntil;
  const count = expired ? 0 : (u.count || 0);
  const blockedUntil = expired ? 0 : (u.blockedUntil || 0);
  return { limited: true, limit: q.limit, gapHours: q.gapHours, count, left: Math.max(0, q.limit - count), blockedUntil, blocked: !!blockedUntil && now < blockedUntil };
}
function nextUsage(us, q, now) {
  const st = usageState(us, q, now);
  if (st.blocked) return null;
  const count = st.count + 1;
  return { count, lastAt: now, blockedUntil: count >= q.limit ? now + q.gapHours * 3600 * 1000 : 0 };
}
function fmtWait(ms) {
  const m = Math.max(1, Math.ceil(ms / 60000));
  const h = Math.floor(m / 60), mm = m % 60;
  return h ? h + "h " + (mm ? mm + "m" : "") : mm + "m";
}
const LS_USAGE = "fms_ai_usage_";
function loadLocalUsage(k) { try { return JSON.parse(localStorage.getItem(LS_USAGE + k) || "null"); } catch (_) { return null; } }
function saveLocalUsage(k, v) { try { localStorage.setItem(LS_USAGE + k, JSON.stringify(v)); } catch (_) {} }
// Do usage me se jo zyada "sakht" ho (block ya zyada count) — Firestore offline ho to bhi bypass na ho
function stricter(a, b) {
  if (!a) return b; if (!b) return a;
  if ((a.blockedUntil || 0) !== (b.blockedUntil || 0)) return (a.blockedUntil || 0) > (b.blockedUntil || 0) ? a : b;
  return (a.count || 0) >= (b.count || 0) ? a : b;
}

function loadChats(key) {
  try { const v = JSON.parse(localStorage.getItem(key) || "[]"); return Array.isArray(v) ? v : []; } catch (_) { return []; }
}
function saveChats(key, chats) {
  try { localStorage.setItem(key, JSON.stringify(chats.slice(0, 50))); } catch (_) {}
}
const newId = () => "c" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

const ICON = {
  plus: <path d="M12 5v14M5 12h14" />,
  hist: <><path d="M3 12a9 9 0 1 0 3-6.7" /><path d="M3 4v5h5" /><path d="M12 7v5l3 2" /></>,
  full: <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />,
  small: <path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7" />,
  close: <path d="M18 6 6 18M6 6l12 12" />,
  copy: <><rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15V5a2 2 0 0 1 2-2h10" /></>,
  redo: <><path d="M21 12a9 9 0 1 1-3-6.7" /><path d="M21 4v5h-5" /></>,
  play: <path d="M6 4l14 8-14 8z" />,
  trash: <><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14" /></>,
  edit: <path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" />,
  send: <path d="M22 2 11 13M22 2l-7 20-4-9-9-4z" />,
};
const Ico = ({ n, s = 15, c = "currentColor" }) => (
  <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{ICON[n]}</svg>
);
const hdrBtn = { background: "rgba(255,255,255,0.15)", border: "none", borderRadius: 7, width: 28, height: 28, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", flexShrink: 0, color: "#fff" };
const actBtn = { background: "transparent", border: "none", color: C.muted, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11, padding: "2px 6px", borderRadius: 6, fontFamily: "inherit" };

export default function AIChatWidget() {
  const [open, setOpen] = useState(false);
  const [signedIn, setSignedIn] = useState(() => !!window.__FMS_CURRENT_USER__);
  const [full, setFull] = useState(false);
  const [showSide, setShowSide] = useState(false);
  const [key, setKey] = useState(userKey());
  const [chats, setChats] = useState(() => loadChats(userKey()));
  const [activeId, setActiveId] = useState(null);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [models, setModels] = useState([]);
  const [model, setModel] = useState(() => { try { return localStorage.getItem("fms_ai_model") || ""; } catch (_) { return ""; } });
  const [search, setSearch] = useState("");
  const [aiCfg, setAiCfg] = useState({});        // Firestore settings/aiChatCfg — {mode, gasUrl, gasKey}
  const [showCfg, setShowCfg] = useState(false);
  const [cfgDraft, setCfgDraft] = useState({ mode: "gas", gasUrl: "", gasKey: "" });
  const [cfgMsg, setCfgMsg] = useState("");
  const [isMobile, setIsMobile] = useState(() => window.innerWidth < 640);
  // Mobile shell ka hide/unhide toggle — floating chat button bhi chhupe
  const [fabsHidden, setFabsHidden] = useState(() => !!window.__FMS_FABS_HIDDEN__);
  useEffect(() => { setFabsHidden(!!window.__FMS_FABS_HIDDEN__); const h = (e) => setFabsHidden(!!(e.detail && e.detail.hidden)); window.addEventListener("fms:fabs", h); return () => window.removeEventListener("fms:fabs", h); }, []);
  const [limCfg, setLimCfg] = useState(null);       // Vercel env: {user:{limit,gapHours}, admin:{...}}
  const [usageAll, setUsageAll] = useState({});     // Firestore settings/aiChatUsage
  const [limMsg, setLimMsg] = useState("");
  const [, setNowTick] = useState(0);
  const scrollRef = useRef(null);
  const abortRef = useRef(null);
  const taRef = useRef(null);

  // Login user badle to uski apni history load karo
  useEffect(() => {
    // Chat sirf sign in ke baad dikhe — logout par band ho jaye
    const syncUser = () => {
      const ok = !!window.__FMS_CURRENT_USER__;
      setSignedIn(ok);
      if (!ok) { setOpen(false); setFull(false); setShowSide(false); }
    };
    window.addEventListener("fms-user-change", syncUser);
    const t = setInterval(() => {
      syncUser();
      const k = userKey();
      setKey((prev) => {
        if (prev !== k) { setChats(loadChats(k)); setActiveId(null); }
        return k;
      });
    }, 1500);
    const onR = () => setIsMobile(window.innerWidth < 640);
    window.addEventListener("resize", onR);
    return () => { clearInterval(t); window.removeEventListener("resize", onR); window.removeEventListener("fms-user-change", syncUser); };
  }, []);
  useEffect(() => { saveChats(key, chats); }, [chats, key]);
  // AI Chat settings (Apps Script URL / key) — sab Gmail/browser me same
  useEffect(() => {
    let un = () => {};
    try { un = onSnapshot(doc(db, "settings", "aiChatCfg"), (snap) => setAiCfg(snap.exists() ? snap.data() : {}), () => {}); } catch (_) {}
    return () => un();
  }, []);
  // Report links cache chat khulte hi load ho jaye (pehle sawal me hi links mil sake)
  useEffect(() => {
    if (!open) return;
    const u = window.__FMS_CURRENT_USER__;
    subscribeReportCaches(!!(u && u.role === "client"));
  }, [open]);
  useEffect(() => {
    if (!open || (models.length && limCfg)) return;
    fetch("/api/ai-chat").then((r) => r.json()).then((d) => {
      if (d && Array.isArray(d.models)) setModels(d.models);
      setLimCfg((d && d.chatLimit) || CHAT_LIMIT_DEFAULT);
    }).catch(() => { setLimCfg((p) => p || CHAT_LIMIT_DEFAULT); });
  }, [open, models.length, limCfg]);
  // 💬 Chat usage (user-wise) — live
  useEffect(() => {
    if (!signedIn) return;
    let un = () => {};
    try { un = onSnapshot(doc(db, USAGE_DOC[0], USAGE_DOC[1]), (snap) => setUsageAll(snap.exists() ? snap.data() : {}), () => {}); } catch (_) {}
    return () => un();
  }, [signedIn]);
  // Countdown refresh (har 30s) jab chat khula ho
  useEffect(() => {
    if (!open) return;
    const t = setInterval(() => setNowTick((n) => n + 1), 30000);
    return () => clearInterval(t);
  }, [open]);
  useEffect(() => { try { localStorage.setItem("fms_ai_model", model || ""); } catch (_) {} }, [model]);

  const active = chats.find((c) => c.id === activeId) || null;
  const msgs = active ? active.msgs : [];

  // Scroll: sawal bhejne / "Thinking…" par neeche; jawab aate hi jawab ki SHURUAAT dikhe (last par nahi)
  const anchoredRef = useRef("");
  useEffect(() => { anchoredRef.current = ""; }, [activeId, open]);
  useEffect(() => {
    const box = scrollRef.current;
    if (!box) return;
    const i = msgs.length - 1, last = msgs[i];
    if (!last || last.role !== "assistant" || !last.content) { box.scrollTop = box.scrollHeight; return; }
    const key = (activeId || "") + ":" + i;
    if (anchoredRef.current === key) return;          // ek baar anchor ho gaya → padhte waqt jump nahi
    const el = box.querySelector('[data-ai-idx="' + i + '"]');
    if (!el) { box.scrollTop = box.scrollHeight; return; }
    anchoredRef.current = key;
    box.scrollTop = Math.max(0, el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop - 8);
  }, [msgs, open, busy, activeId]);

  const updateChat = (id, fn) => setChats((prev) => {
    const idx = prev.findIndex((c) => c.id === id);
    if (idx < 0) return prev;
    const upd = fn(prev[idx]);
    const rest = prev.filter((_, i) => i !== idx);
    return [{ ...upd, updated: Date.now() }, ...rest];
  });

  const curUser = () => window.__FMS_CURRENT_USER__ || null;
  const isClientUser = () => { const u = curUser(); return !!(u && u.role === "client"); };
  const useGas = () => !isClientUser() && aiCfg && aiCfg.mode !== "vercel" && !!(aiCfg.gasUrl || "").trim() && !!(aiCfg.gasKey || "").trim();
  // 💬 Limit state + consume (1 sawal = 1 chat)
  const myUsage = () => { const u = curUser(); const k = usageKey(u); return stricter(usageAll[k], loadLocalUsage(k)); };
  const limState = () => usageState(myUsage(), quotaFor(curUser(), limCfg || CHAT_LIMIT_DEFAULT), Date.now());
  const limitText = (st) => "⏳ Aapki " + st.limit + " chat ki limit puri ho gayi. " + fmtWait(st.blockedUntil - Date.now()) + " baad dobara chat kar sakte hain.";
  async function consumeChat() {
    const u = curUser();
    const q = quotaFor(u, limCfg || CHAT_LIMIT_DEFAULT);
    if (!q) return true;
    const k = usageKey(u);
    const now = Date.now();
    const local = loadLocalUsage(k);
    try {
      const next = await runTransaction(db, async (tx) => {
        const ref = doc(db, USAGE_DOC[0], USAGE_DOC[1]);
        const snap = await tx.get(ref);
        const cur = stricter(((snap.exists() ? snap.data() : {}) || {})[k], local);
        const n = nextUsage(cur, q, now);
        if (!n) return null;
        tx.set(ref, { [k]: { ...n, name: (u && (u.name || u.username)) || "", role: (u && u.role) || "" } }, { merge: true });
        return n;
      });
      if (!next) return false;
      saveLocalUsage(k, next);
      return true;
    } catch (_) {
      // Firestore na mile (offline) → local usage se hi check
      const n = nextUsage(stricter(usageAll[k], local), q, now);
      if (!n) return false;
      saveLocalUsage(k, n);
      return true;
    }
  }

  const CONT_PROMPT = "Tumhara jawab beech me kat gaya. Bilkul wahin se aage likho jahan ruka tha — kuch repeat mat karo, koi intro mat do. Code block khula tha to usi ko continue karo.";
  const isContText = (t) => /^\s*(continue|cont|aage|aage likho|age likho|aur likho|next|baaki|baki|▶ continue)\s*\.?\s*$/i.test(t || "");

  // mode: "new" (naya jawab) | "append" (pichhle assistant jawab me hi aage jodo)
  async function runAssistant(chatId, history, userText, mode) {
    setBusy(true);
    setStatus("Thinking...");
    const controller = new AbortController();
    abortRef.current = controller;
    const appendMode = mode === "append";
    let acc = "";
    let prevText = "";
    let sel = { text: "", rows: 0, totalRows: 0, focus: "-", links: [] };
    if (appendMode) {
      const last = history[history.length - 1];
      prevText = (last && last.content) || "";
      updateChat(chatId, (c) => { const ms = c.msgs.slice(); ms[ms.length - 1] = { ...ms[ms.length - 1], streaming: true }; return { ...c, msgs: ms }; });
    } else {
      updateChat(chatId, (c) => ({ ...c, msgs: [...history, { role: "assistant", content: "", streaming: true }] }));
    }
    const write = (extra) => updateChat(chatId, (c) => {
      const ms = c.msgs.slice();
      ms[ms.length - 1] = { ...ms[ms.length - 1], role: "assistant", content: prevText + acc, streaming: true, ...(extra || {}) };
      return { ...c, msgs: ms };
    });
    let gasDone = false;
    try {
      // ── Admin/staff + Apps Script set hai → Web Admin AI (wapAsk) se jawab ──
      if (useGas()) {
        const t0 = Date.now();
        setStatus("Preparing answer from portal data...");
        const tick = setInterval(() => setStatus("Preparing answer from portal data... " + Math.round((Date.now() - t0) / 1000) + "s"), 1000);
        try {
          const clean = history.filter((m) => (m.role === "user" || m.role === "assistant") && m.content).map((m) => ({ role: m.role, content: String(m.content) }));
          const q0 = appendMode ? "continue" : (userText || (clean.length ? clean[clean.length - 1].content : ""));
          const lastQ = [...clean].reverse().find((m) => m.role === "user" && !isContText(m.content));
          const q = q0 + "\n\n" + langNote(appendMode || isContText(q0) ? (lastQ ? lastQ.content : q0) : q0);
          const hist = (appendMode ? clean : clean.slice(0, -1)).slice(-6);
          const d = await gasAsk(aiCfg.gasUrl.trim(), aiCfg.gasKey.trim(), q, hist, controller.signal);
          acc = String(d.answer || "");
          const links = (d.links || []).filter((l) => /^https?:\/\//i.test(l.url || "")).map((l) => ({ label: l.label || l.type || "Link", bank: l.bank || "", date: l.date || "", url: l.url }));
          updateChat(chatId, (c) => {
            const ms = c.msgs.slice();
            const old = ms[ms.length - 1] || {};
            ms[ms.length - 1] = {
              role: "assistant",
              content: (prevText + acc) || "⚠️ No answer received — click ↻ Regenerate.",
              finish: d.truncated ? "length" : "stop",
              info: appendMode ? (old.info || "") : (d.info || ""),
              links: appendMode ? (old.links || []) : links,
              error: !(prevText + acc),
            };
            return { ...c, msgs: ms };
          });
          gasDone = true;
        } catch (ge) {
          // Web Admin AI fail → portal data (alag numbers) se jawab NAHI — saaf error dikhao (pehle jaisa)
          if (ge && ge.name === "AbortError") throw ge;
          throw new Error("Web Admin AI (Apps Script): " + String((ge && ge.message) || ge).slice(0, 300));
        } finally { clearInterval(tick); }
      }
      if (!gasDone) {
      // Context: continue ho to sirf "continue" focus (fast), warna sawal ke hisaab se smart data
      sel = (appendMode || isContText(userText))
        ? { text: "== QUESTION FOCUS: continue previous answer ==", rows: 0, totalRows: 0, focus: "continue", links: [] }
        : buildSmartContext(userText);
      const trimMsg = (m) => ({ role: m.role, content: m.role === "assistant" ? (m.content.length > 6000 ? "…" + m.content.slice(-6000) : m.content) : m.content.slice(0, 3000) });
      { const lastU = [...history].reverse().find((m) => m.role === "user" && m.content && !isContText(m.content));
        sel = { ...sel, text: (sel.text || "") + "\n\n" + langNote(lastU ? lastU.content : userText) }; }
      let apiMsgs = history.filter((m) => (m.role === "user" || m.role === "assistant") && m.content).slice(-7).map(trimMsg);
      if (appendMode) apiMsgs = [...apiMsgs, { role: "user", content: CONT_PROMPT }];
      let meta = await streamAI(apiMsgs, sel.text, model || undefined, controller.signal, (d) => { acc += d; setStatus(""); write(); }, setStatus);
      // ⏩ Auto-continue: jawab max_tokens par kata to khud 2 baar tak aage likhwao
      let conts = 0;
      while (meta.finish === "length" && !meta.empty && acc && conts < 2 && !controller.signal.aborted) {
        conts++;
        setStatus("Answer is long — continuing (" + conts + "/2)...");
        const soFar = prevText + acc;
        const msgs2 = [...history.filter((m) => (m.role === "user" || m.role === "assistant") && m.content).slice(-6).map(trimMsg)];
        if (!appendMode) msgs2.push({ role: "assistant", content: soFar.length > 6000 ? "…" + soFar.slice(-6000) : soFar });
        else msgs2[msgs2.length - 1] = { role: "assistant", content: soFar.length > 6000 ? "…" + soFar.slice(-6000) : soFar };
        msgs2.push({ role: "user", content: CONT_PROMPT });
        meta = await streamAI(msgs2, "== QUESTION FOCUS: continue previous answer ==", model || undefined, controller.signal, (d) => { acc += d; setStatus(""); write(); }, setStatus);
      }
      const finalText = prevText + acc;
      const info0 = sel.focus && sel.focus !== "continue" && sel.focus !== "-"
        ? "📊 " + (sel.focus === "general" ? "general question" : sel.rows + "/" + sel.totalRows + " bank rows · " + sel.focus) + (conts ? " · ⏩ " + conts + "x auto-continue" : "")
        : (conts ? "⏩ " + conts + "x auto-continue" : "");
      const info = info0;
      updateChat(chatId, (c) => {
        const ms = c.msgs.slice();
        const old = ms[ms.length - 1] || {};
        ms[ms.length - 1] = {
          role: "assistant",
          content: finalText || (meta.finish === "stopped" ? "⏹ Stopped."
            : "⚠️ AI returned an empty answer" + (meta.err ? " (" + meta.err + ")" : "") + (meta.thinkChars ? " — the model was only thinking (" + meta.thinkChars + " chars)" : "") + ". Select the **Super (fast)** model above and click ↻ Regenerate."),
          error: !finalText && meta.finish !== "stopped",
          finish: meta.finish, model: meta.model,
          info: appendMode ? (old.info || "") : info,
          links: appendMode ? (old.links || []) : (sel.links || []),
        };
        return { ...c, msgs: ms };
      });
      } // !gasDone
    } catch (e) {
      if (e && e.name === "AbortError") {
        updateChat(chatId, (c) => { const ms = c.msgs.slice(); ms[ms.length - 1] = { role: "assistant", content: (prevText + acc) || "⏹ Stopped.", finish: "stopped" }; return { ...c, msgs: ms }; });
        abortRef.current = null; setBusy(false); setStatus(""); return;
      }
      updateChat(chatId, (c) => {
        const ms = c.msgs.slice();
        ms[ms.length - 1] = { role: "assistant", content: (prevText + acc ? prevText + acc + "\n\n" : "") + "⚠️ Error: " + e.message + " — click ↻ Regenerate.", error: true };
        return { ...c, msgs: ms };
      });
    }
    abortRef.current = null;
    setBusy(false);
    setStatus("");
  }

  function send(textArg, displayLabel) {
    const text = (textArg != null ? textArg : input).trim();
    if (!text || busy) return;
    // "continue" / "aage likho" → pichhla jawab usi bubble me aage
    if (isContText(text) && active && active.msgs.length && active.msgs[active.msgs.length - 1].role === "assistant") {
      setInput(""); cont(); return;
    }
    if (limState().blocked) { setLimMsg(limitText(limState())); return; }
    setInput("");
    if (taRef.current) taRef.current.style.height = "44px";
    setBusy(true); setLimMsg("");
    consumeChat().then((ok) => {
      if (!ok) { setBusy(false); setInput(text); setLimMsg(limitText(limState())); return; }
      startSend(text, displayLabel);
    });
  }
  function startSend(text, displayLabel) {
    let chatId = activeId;
    let base = msgs;
    if (!active) {
      chatId = newId();
      base = [];
      setChats((prev) => [{ id: chatId, title: (displayLabel || text).slice(0, 48), msgs: [], updated: Date.now() }, ...prev]);
      setActiveId(chatId);
    }
    const history = [...base, displayLabel ? { role: "user", content: text, display: displayLabel } : { role: "user", content: text }];
    // naye chat ke state set hone ka wait — microtask
    setTimeout(() => runAssistant(chatId, history, text), 0);
  }

  function regenerate() {
    if (busy || !active) return;
    const ms = active.msgs.slice();
    while (ms.length && ms[ms.length - 1].role === "assistant") ms.pop();
    const lastUser = [...ms].reverse().find((m) => m.role === "user");
    if (!lastUser) return;
    if (limState().blocked) { setLimMsg(limitText(limState())); return; }
    const id = active.id;
    setBusy(true); setLimMsg("");
    consumeChat().then((ok) => {
      if (!ok) { setBusy(false); setLimMsg(limitText(limState())); return; }
      runAssistant(id, ms, lastUser.content);
    });
  }
  function cont() {
    if (busy || !active) return;
    runAssistant(active.id, active.msgs.slice(), "", "append");
  }
  function stop() { if (abortRef.current) abortRef.current.abort(); }
  function newChat() { if (busy) return; setActiveId(null); setInput(""); if (isMobile || !full) setShowSide(false); }
  function renameChat(id) {
    const c = chats.find((x) => x.id === id); if (!c) return;
    const t = window.prompt("New chat name:", c.title || "");
    if (t != null && t.trim()) setChats((prev) => prev.map((x) => x.id === id ? { ...x, title: t.trim().slice(0, 60) } : x));
  }
  function deleteChat(id) {
    if (!window.confirm("Delete this chat?")) return;
    setChats((prev) => prev.filter((x) => x.id !== id));
    if (activeId === id) setActiveId(null);
  }
  function onKeyDown(e) {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); }
  }
  function autoGrow(e) {
    setInput(e.target.value);
    e.target.style.height = "auto";
    e.target.style.height = Math.max(44, Math.min(e.target.scrollHeight, 120)) + "px";
  }

  const isFull = full || isMobile;
  const sideVisible = isFull ? (isMobile ? showSide : (showSide || full)) : showSide;
  const filtered = chats.filter((c) => !search || (c.title || "").toLowerCase().includes(search.toLowerCase()));
  const lastIdx = msgs.length - 1;

  const panelStyle = isFull
    ? { position: "fixed", inset: isMobile ? 0 : 20, zIndex: 9999, borderRadius: isMobile ? 0 : 16 }
    : { position: "fixed", bottom: 90, right: 22, zIndex: 9999, width: 400, maxWidth: "calc(100vw - 32px)", height: 600, maxHeight: "78vh", borderRadius: 16 };

  const Sidebar = (
    <div style={{
      width: 240, flexShrink: 0, background: "#0F1E33", color: "#CBD5E1", display: "flex", flexDirection: "column",
      ...(isFull && !isMobile ? {} : { position: "absolute", top: 0, bottom: 0, left: 0, zIndex: 3, boxShadow: "4px 0 20px rgba(0,0,0,0.3)" }),
    }}>
      <div style={{ padding: 10, display: "flex", gap: 6 }}>
        <button onClick={newChat} style={{ flex: 1, display: "flex", alignItems: "center", gap: 6, justifyContent: "center", background: "#1557A0", color: "#fff", border: "none", borderRadius: 8, padding: "8px 10px", fontWeight: 700, fontSize: 12, cursor: "pointer", fontFamily: "inherit" }}>
          <Ico n="plus" s={14} c="#fff" /> New chat
        </button>
        {!(isFull && !isMobile) && <button onClick={() => setShowSide(false)} style={{ ...hdrBtn, background: "rgba(255,255,255,0.08)" }}><Ico n="close" s={14} c="#fff" /></button>}
      </div>
      <div style={{ padding: "0 10px 8px" }}>
        <input value={search} onChange={(e) => setSearch(e.target.value)} style={{ width: "100%", boxSizing: "border-box", background: "#16294A", border: "1px solid #24406B", color: "#E2E8F0", borderRadius: 7, padding: "6px 9px", fontSize: 12, outline: "none", fontFamily: "inherit" }} />
      </div>
      <div style={{ flex: 1, overflowY: "auto", padding: "0 6px 10px" }}>
        {filtered.length === 0 && <div style={{ fontSize: 11, color: "#64748B", padding: "8px 10px" }}>No previous chats</div>}
        {filtered.map((c) => (
          <div key={c.id} onClick={() => { if (!busy) { setActiveId(c.id); if (!(isFull && !isMobile)) setShowSide(false); } }}
            style={{ display: "flex", alignItems: "center", gap: 4, padding: "7px 8px", borderRadius: 7, cursor: "pointer", background: c.id === activeId ? "#1E3A63" : "transparent", marginBottom: 2 }}>
            <div style={{ flex: 1, minWidth: 0, fontSize: 12, color: c.id === activeId ? "#fff" : "#CBD5E1", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{c.title || "New chat"}</div>
            <button title="Rename" onClick={(e) => { e.stopPropagation(); renameChat(c.id); }} style={{ background: "transparent", border: "none", cursor: "pointer", padding: 2, opacity: 0.7 }}><Ico n="edit" s={12} c="#94A3B8" /></button>
            <button title="Delete" onClick={(e) => { e.stopPropagation(); deleteChat(c.id); }} style={{ background: "transparent", border: "none", cursor: "pointer", padding: 2, opacity: 0.7 }}><Ico n="trash" s={12} c="#94A3B8" /></button>
          </div>
        ))}
      </div>
      <div style={{ padding: "8px 12px", fontSize: 10, color: "#64748B", borderTop: "1px solid #1E3A63" }}>History is saved only in this browser</div>
    </div>
  );

  if (!signedIn) return null;   // Sign in page par chat nahi dikhega

  return (
    <>
      {/* Floating toggle button */}
      {!(open && isFull) && !(fabsHidden && !open) && (
        <button
          onClick={() => setOpen((v) => !v)}
          aria-label="AI Chat Assistant"
          style={{
            position: "fixed", bottom: 22, right: 22, zIndex: 9999,
            width: 56, height: 56, borderRadius: "50%", border: "none", cursor: "pointer",
            background: `linear-gradient(135deg, ${C.amber}, #F97316)`,
            boxShadow: "0 8px 24px rgba(245,158,11,0.45)",
            display: "flex", alignItems: "center", justifyContent: "center",
          }}
        >
          {open ? (
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.5"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
          ) : (
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" /></svg>
          )}
        </button>
      )}

      {open && (
        <>
          {isFull && !isMobile && <div onClick={() => setFull(false)} style={{ position: "fixed", inset: 0, background: "rgba(13,33,55,0.45)", zIndex: 9998 }} />}
          <div style={{
            ...panelStyle, background: "#fff", boxShadow: "0 12px 40px rgba(0,0,0,0.25)",
            display: "flex", overflow: "hidden", fontFamily: "'DM Sans','Segoe UI',sans-serif",
          }}>
            {sideVisible && Sidebar}
            <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", position: "relative" }}>
              {/* Header */}
              <div style={{ background: WA.brand, padding: "10px 12px", color: "#fff", display: "flex", alignItems: "center", gap: 8 }}>
                {!(isFull && !isMobile) && <button title="Chat history" onClick={() => setShowSide((v) => !v)} style={hdrBtn}><Ico n="hist" c="#fff" /></button>}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 800, fontSize: 14, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>🤖 AI Assistant</div>
                  <div style={{ fontSize: 10.5, opacity: 0.75, marginTop: 1 }}>Powered by RMA Finance</div>
                </div>
                {(() => { const u = curUser(); return u && u.role === "admin"; })() && (
                  <button title="AI Chat settings" onClick={() => { setCfgDraft({ mode: aiCfg.mode || "gas", gasUrl: aiCfg.gasUrl || "", gasKey: aiCfg.gasKey || "" }); setCfgMsg(""); setShowCfg((v) => !v); }} style={hdrBtn}>⚙️</button>
                )}
                {useGas() && <span title="Answer from Apps Script (Web Admin AI)" style={{ fontSize: 10.5, background: "rgba(255,255,255,0.15)", border: "1px solid rgba(255,255,255,0.25)", borderRadius: 7, padding: "4px 7px", whiteSpace: "nowrap" }}>⚡ Web Admin AI</span>}
                {!useGas() && models.length > 1 && (
                  <select value={model || models[0].id} onChange={(e) => setModel(e.target.value)} disabled={busy} title="AI model"
                    style={{ background: "rgba(255,255,255,0.15)", color: "#fff", border: "1px solid rgba(255,255,255,0.25)", borderRadius: 7, fontSize: 11, padding: "4px 6px", maxWidth: 140, fontFamily: "inherit", cursor: "pointer" }}>
                    {models.map((m) => <option key={m.id} value={m.id} style={{ color: "#000" }}>{m.label}</option>)}
                  </select>
                )}
                <button title="New chat" onClick={newChat} style={hdrBtn}><Ico n="plus" c="#fff" /></button>
                {!isMobile && <button title={full ? "Minimize" : "Full screen"} onClick={() => setFull((v) => !v)} style={hdrBtn}><Ico n={full ? "small" : "full"} c="#fff" /></button>}
                {isFull && <button title="Close" onClick={() => { setOpen(false); setFull(false); }} style={hdrBtn}><Ico n="close" c="#fff" /></button>}
              </div>

              {showCfg && (
                <div style={{ background: "#FFFBEB", borderBottom: "1px solid #FDE68A", padding: "12px 14px", fontSize: 12, color: C.text }}>
                  <div style={{ fontWeight: 800, marginBottom: 6 }}>⚙️ AI Chat Settings (Admin only)</div>
                  <label style={{ display: "block", marginBottom: 6 }}>
                    <span style={{ fontSize: 11, color: C.muted }}>Answer source</span>
                    <select value={cfgDraft.mode} onChange={(e) => setCfgDraft((p) => ({ ...p, mode: e.target.value }))} style={{ width: "100%", padding: "6px 8px", borderRadius: 7, border: "1px solid #E5E7EB", fontFamily: "inherit", fontSize: 12 }}>
                      <option value="gas">Apps Script — Web Admin AI (recommended)</option>
                      <option value="vercel">Vercel (old method)</option>
                    </select>
                  </label>
                  <label style={{ display: "block", marginBottom: 6 }}>
                    <span style={{ fontSize: 11, color: C.muted }}>Apps Script Web App URL (…/exec)</span>
                    <input value={cfgDraft.gasUrl} onChange={(e) => setCfgDraft((p) => ({ ...p, gasUrl: e.target.value }))} style={{ width: "100%", boxSizing: "border-box", padding: "6px 8px", borderRadius: 7, border: "1px solid #E5E7EB", fontFamily: "inherit", fontSize: 12 }} />
                  </label>
                  <label style={{ display: "block", marginBottom: 8 }}>
                    <span style={{ fontSize: 11, color: C.muted }}>Portal Chat Key (from the setPortalChatKey() log in Apps Script)</span>
                    <input value={cfgDraft.gasKey} onChange={(e) => setCfgDraft((p) => ({ ...p, gasKey: e.target.value }))} style={{ width: "100%", boxSizing: "border-box", padding: "6px 8px", borderRadius: 7, border: "1px solid #E5E7EB", fontFamily: "inherit", fontSize: 12 }} />
                  </label>
                  <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                    <button onClick={async () => {
                      try { await setDoc(doc(db, "settings", "aiChatCfg"), { mode: cfgDraft.mode, gasUrl: cfgDraft.gasUrl.trim(), gasKey: cfgDraft.gasKey.trim() }); setCfgMsg("✅ Saved"); }
                      catch (e) { setCfgMsg("❌ " + e.message); }
                    }} style={{ background: C.primary, color: "#fff", border: "none", borderRadius: 7, padding: "6px 14px", fontWeight: 700, fontSize: 12, cursor: "pointer", fontFamily: "inherit" }}>Save</button>
                    <button onClick={async () => {
                      setCfgMsg("⏳ Testing...");
                      try { const d = await gasAsk(cfgDraft.gasUrl.trim(), cfgDraft.gasKey.trim(), "Give today's overall status summary", []); setCfgMsg("✅ Connected — " + (d.info || "answer received")); }
                      catch (e) { setCfgMsg("❌ " + e.message); }
                    }} style={{ background: "#fff", color: C.primary, border: "1px solid " + C.primary, borderRadius: 7, padding: "6px 14px", fontWeight: 700, fontSize: 12, cursor: "pointer", fontFamily: "inherit" }}>Test</button>
                    <button onClick={() => setShowCfg(false)} style={{ background: "transparent", border: "none", color: C.muted, cursor: "pointer", fontSize: 12, fontFamily: "inherit" }}>Close</button>
                    {cfgMsg && <span style={{ fontSize: 11.5 }}>{cfgMsg}</span>}
                  </div>
                  <div style={{ fontSize: 10.5, color: C.muted, marginTop: 6 }}>Client login chat is always limited to their own case (via Vercel) — this setting does not apply to them.</div>
                </div>
              )}

              {/* Messages — Web Admin AI Chat jaisa */}
              <div ref={scrollRef} style={{ flex: 1, overflowY: "auto", background: WA.bg, fontFamily: WA.font, color: WA.ink }}>
                <div style={{ maxWidth: isFull ? 900 : "none", margin: "0 auto", padding: isFull ? "12px 16px 16px" : "10px 12px 14px" }}>
                  <div style={{ fontSize: 12, color: WA.muted, margin: "6px 2px" }}>{isClientUser() ? "Tap a button below to get your project details. Answers come from your live case data." : "Ask about TL, client, bank, pending steps, reports. Answers come from live portal data."}</div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 12 }}>
                    {msgs.length === 0 && (
                      <div style={{ alignSelf: "flex-start", maxWidth: "88%", padding: "10px 12px", borderRadius: 14, borderBottomLeftRadius: 4, background: WA.card, border: "1px solid " + WA.line, fontSize: 14, lineHeight: 1.45 }}>
                        <p style={{ margin: 0 }}>{isClientUser() ? WELCOME_CLIENT : WELCOME}</p>
                      </div>
                    )}
                    {msgs.map((m, i) => m.role === "user" ? (
                      <div key={i} style={{ alignSelf: "flex-end", maxWidth: "88%", padding: "10px 12px", borderRadius: 14, borderBottomRightRadius: 4, background: WA.brand, color: WA.brandInk, fontSize: 14, lineHeight: 1.45, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{m.display || m.content}</div>
                    ) : (
                      <div key={i} data-ai-idx={i} style={{ alignSelf: "flex-start", maxWidth: isFull ? "100%" : "88%", minWidth: 0 }}>
                        <div style={{ padding: "10px 12px", borderRadius: 14, borderBottomLeftRadius: 4, background: WA.card, border: "1px solid " + (m.error ? "#f3c4bd" : WA.line), fontSize: 14, lineHeight: 1.45, overflowWrap: "anywhere" }}>
                          {m.content ? <Markdown text={m.content} /> : (
                            <span style={{ color: WA.muted }}><span style={{ display: "inline-block", width: 18, height: 18, border: "2px solid " + WA.line, borderTopColor: WA.brand, borderRadius: "50%", animation: "fmsAiSpin 1s linear infinite", verticalAlign: "middle", marginRight: 6 }} />{status && /\d+s$/.test(status) ? "Thinking… " + status.replace(/^.*?(\d+s)$/, "$1") : "Thinking…"}</span>
                          )}
                          {m.streaming && m.content && <span style={{ display: "inline-block", width: 7, height: 14, background: WA.brand, marginLeft: 2, verticalAlign: "text-bottom", animation: "fmsAiBlink 1s steps(2) infinite" }} />}
                          {!m.streaming && Array.isArray(m.links) && m.links.length > 0 && (
                            <div style={{ marginTop: 8, borderTop: "1px solid " + WA.line, paddingTop: 8 }}>
                              <div style={{ fontSize: 12, color: WA.muted, margin: "0 0 6px" }}>🔗 Links (from the project's Reports tab)</div>
                              {m.links.map((l, li) => (
                                <a key={li} href={l.url} target="_blank" rel="noopener noreferrer"
                                  style={{ display: "inline-flex", alignItems: "center", gap: 6, margin: "0 6px 6px 0", border: 0, borderRadius: 10, padding: "6px 10px", background: WA.soft, color: WA.brand, fontWeight: 600, textDecoration: "none", fontSize: 12.5 }}>
                                  {l.label}{l.bank ? " · " + l.bank : ""}{l.date ? " · " + l.date : ""}
                                </a>
                              ))}
                            </div>
                          )}
                          {!m.streaming && m.info && <div style={{ fontSize: 12, color: WA.muted, margin: "6px 0 0" }}>{m.info}</div>}
                        </div>
                        {!m.streaming && m.content && (
                          <div style={{ display: "flex", gap: 2, marginTop: 3, flexWrap: "wrap" }}>
                            <CopyBtn text={m.content} />
                            {i === lastIdx && !busy && <button onClick={regenerate} style={actBtn}><Ico n="redo" s={12} /> Regenerate</button>}
                            {i === lastIdx && !busy && !m.error && <button onClick={cont} style={{ ...actBtn, color: m.finish === "length" ? WA.brand : C.muted, fontWeight: m.finish === "length" ? 700 : 400 }}><Ico n="play" s={11} /> Continue</button>}
                          </div>
                        )}
                      </div>
                    ))}
                    {busy && status && msgs.length > 0 && msgs[lastIdx] && msgs[lastIdx].content && <div style={{ fontSize: 12, color: WA.muted }}>{status}</div>}
                  </div>
                </div>
              </div>

              {/* Composer — Web Admin jaisa (chips + textarea + ➤) */}
              <div style={{ background: WA.bg, borderTop: "1px solid " + WA.line, padding: isFull ? "8px 16px 10px" : "8px 12px", fontFamily: WA.font }}>
                <div style={{ maxWidth: isFull ? 900 : "none", margin: "0 auto", display: "flex", flexDirection: "column" }}>
                  {(() => {
                    const st = limState();
                    if (!st.limited) return null;
                    return (
                      <div style={{ fontSize: 12, margin: "2px 2px 4px", color: st.blocked ? "#B45309" : WA.muted, fontWeight: st.blocked ? 700 : 500 }}>
                        {st.blocked ? limitText(st) : "💬 " + st.left + "/" + st.limit + " chats left" + (st.left === 0 ? "" : " · limit ke baad " + st.gapHours + " ghante ka gap")}
                        {limMsg && !st.blocked ? <span style={{ color: "#B45309", fontWeight: 700 }}> · {limMsg}</span> : null}
                      </div>
                    );
                  })()}
                  {isClientUser() ? (
                    // Client: sirf 4 buttons — typing ka option nahi
                    <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 4 }}>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr", gap: 8 }}>
                        {CLIENT_QUICK.map((qb) => (
                          <button key={qb.label} className="fms-qbtn" onClick={() => send(qb.prompt, qb.icon + " " + qb.label)} disabled={busy} title={qb.label}
                            style={{ "--qc": qb.c2, position: "relative", overflow: "hidden", display: "flex", alignItems: "center", gap: 10, textAlign: "left", padding: "11px 12px", borderRadius: 14, border: "1px solid " + qb.c2 + "55", background: "linear-gradient(135deg,#ffffff 0%," + qb.tint + " 100%)", boxShadow: "0 2px 8px " + qb.c2 + "22", cursor: busy ? "not-allowed" : "pointer", opacity: busy ? 0.55 : 1, fontFamily: "inherit", minWidth: 0 }}>
                            <span style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: 4, background: "linear-gradient(180deg," + qb.c1 + "," + qb.c2 + ")" }} />
                            <span style={{ width: 38, height: 38, borderRadius: 11, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 19, background: "linear-gradient(135deg," + qb.c1 + "," + qb.c2 + ")", boxShadow: "0 4px 10px " + qb.c2 + "55" }}>
                              <span style={{ filter: "drop-shadow(0 1px 1px rgba(0,0,0,0.15))" }}>{qb.icon}</span>
                            </span>
                            <span style={{ minWidth: 0, flex: 1 }}>
                              <span style={{ display: "block", fontSize: 13, fontWeight: 800, color: qb.c1, lineHeight: 1.2 }}>{qb.label}</span>
                              <span style={{ display: "block", fontSize: 11, color: WA.muted, marginTop: 3, lineHeight: 1.25 }}>{qb.sub}</span>
                            </span>
                            <span className="fms-qarrow" style={{ flexShrink: 0, width: 24, height: 24, borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", background: qb.c2 + "1F", color: qb.c1, fontSize: 14, fontWeight: 800 }}>→</span>
                          </button>
                        ))}
                      </div>
                      {busy && (
                        <button onClick={stop} title="Stop" style={{ alignSelf: "center", display: "inline-flex", alignItems: "center", gap: 6, border: 0, borderRadius: 10, padding: "7px 16px", background: "#c0392b", color: "#fff", fontWeight: 600, fontSize: 13, cursor: "pointer", fontFamily: "inherit" }}>⏹ Stop</button>
                      )}
                    </div>
                  ) : (
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 4 }}>
                    <textarea
                      ref={taRef}
                      value={input}
                      placeholder={limState().blocked ? "Chat limit reached — please wait…" : "Provide the overall status summary for today."}
                      disabled={limState().blocked}
                      onChange={autoGrow}
                      onKeyDown={onKeyDown}
                      rows={1}
                      style={{ flex: 1, minWidth: 0, resize: "none", height: 44, maxHeight: 120, font: "inherit", fontSize: 15, padding: "11px 12px", borderRadius: 10, border: "1px solid " + WA.line, background: WA.card, color: WA.ink, outline: "none", boxSizing: "border-box" }}
                    />
                    {busy ? (
                      <button onClick={stop} title="Stop" style={{ display: "inline-flex", alignItems: "center", gap: 6, border: 0, borderRadius: 10, padding: "9px 14px", background: "#c0392b", color: "#fff", fontWeight: 600, fontSize: 14, cursor: "pointer", fontFamily: "inherit" }}>■</button>
                    ) : (
                      <button onClick={() => send()} disabled={!input.trim() || limState().blocked} title="Send" style={{ display: "inline-flex", alignItems: "center", gap: 6, border: 0, borderRadius: 10, padding: "9px 14px", background: WA.brand, color: WA.brandInk, fontWeight: 600, fontSize: 14, cursor: input.trim() ? "pointer" : "not-allowed", opacity: input.trim() ? 1 : 0.6, fontFamily: "inherit" }}>➤</button>
                    )}
                  </div>
                  )}
                </div>
              </div>
            </div>
          </div>
          <style>{"@keyframes fmsAiBlink{0%{opacity:1}100%{opacity:0}}@keyframes fmsAiSpin{to{transform:rotate(360deg)}}.fms-qbtn{transition:transform .15s ease,box-shadow .15s ease}.fms-qbtn:not(:disabled):hover{transform:translateY(-2px);box-shadow:0 8px 18px rgba(13,33,55,.14)!important}.fms-qbtn:not(:disabled):active{transform:translateY(0) scale(.98)}.fms-qbtn .fms-qarrow{transition:transform .15s ease}.fms-qbtn:not(:disabled):hover .fms-qarrow{transform:translateX(3px)}"}</style>
        </>
      )}
    </>
  );
}

function CopyBtn({ text }) {
  const [ok, setOk] = useState(false);
  return (
    <button onClick={() => { copyText(text); setOk(true); setTimeout(() => setOk(false), 1500); }} style={actBtn}>
      <Ico n="copy" s={12} /> {ok ? "Copied" : "Copy"}
    </button>
  );
}
