// ============================================================
// MobileView.jsx — Option 4: FAB + Rich Cards
// Import this file and use MobileShell + mobile page components
// ============================================================

import { useState, useEffect, useRef } from "react";
import { fmsL } from "./fmsNames";
import { RMA_LOGO } from "./brandLogo";

// ── COLORS (same as main app) ────────────────────────────────
const C = {
  primary: "#1557A0", accent: "#2196F3", success: "#16A34A",
  warning: "#F59E0B", danger: "#DC2626", bg: "#F4F7FB",
  white: "#FFFFFF", border: "#DDE3EE", text: "#1A2B45",
  muted: "#6B7A99", sidebar: "#0D2137",
};

const CA_COLORS = {
  "CA Danesh Sahu":      { dot: "#6366F1", light: "#EEF2FF", text: "#3730A3", grad: "linear-gradient(135deg,#6366F1,#818CF8)" },
  "CA Mohd. Mustaqueem": { dot: "#F59E0B", light: "#FFFBEB", text: "#92650A", grad: "linear-gradient(135deg,#F59E0B,#FBBF24)" },
  "CA Anubhuti Chopda":  { dot: "#EC4899", light: "#FDF2F8", text: "#9D174D", grad: "linear-gradient(135deg,#EC4899,#F472B6)" },
  "CA Pulkit Pagaria":   { dot: "#10B981", light: "#ECFDF5", text: "#065F46", grad: "linear-gradient(135deg,#10B981,#34D399)" },
};

const STATUS_CFG = {
  "Pending":     { bg: "#FFF8E7", text: "#92650A", dot: "#F59E0B" },
  "In Progress": { bg: "#EFF6FF", text: "#1E40AF", dot: "#3B82F6" },
  "Completed":   { bg: "#F0FDF4", text: "#166534", dot: "#22C55E" },
  "N/A":         { bg: "#F3F4F6", text: "#6B7280", dot: "#9CA3AF" },
};

// ── HELPERS ──────────────────────────────────────────────────
const todayStr  = () => new Date().toISOString().split("T")[0];
const daysDiff  = (d) => { if (!d) return null; return Math.floor((new Date() - new Date(d)) / 86400000); };
// Overdue portal me show nahi hota — wapas chahiye to SHOW_OVERDUE = true
const SHOW_OVERDUE = false;
const isOverdue = (planned, status) => { if (!SHOW_OVERDUE) return false; if (!planned || status === "Completed" || status === "N/A") return false; return daysDiff(planned) > 0; };
// % = Completed / (Total - N/A) — N/A steps percent me count nahi hote
const calcPct   = (data, steps) => { if (!steps || !steps.length) return 0; const app = steps.filter(s => data?.[s.id]?.status !== "N/A"); if (!app.length) return 0; const done = app.filter(s => data[s.id]?.status === "Completed").length; return Math.round((done / app.length) * 100); };
const calcBankFms2Pct = (bankFms2, banks, fms2Steps) => {
  if (!bankFms2 || !banks?.length) return 0;
  let total = 0, done = 0;
  banks.forEach((_, i) => { const bd = bankFms2[i] || {}; fms2Steps.forEach(s => { const st = bd[s.id]?.status; if (st === "N/A") return; total++; if (st === "Completed") done++; }); });
  return total > 0 ? Math.round((done / total) * 100) : 0;
};
const fmtAmt = (n) => (parseFloat(n) || 0).toFixed(2);
const totalLoan = (la = {}) => Object.values(la).reduce((s, v) => s + (parseFloat(v) || 0), 0);

// ── MINI ICONS ───────────────────────────────────────────────
const Icon = ({ n, s = 16, c = "currentColor" }) => {
  const p = { width: s, height: s, viewBox: "0 0 24 24", fill: "none", stroke: c, strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" };
  if (n === "home")    return <svg {...p}><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>;
  if (n === "folder")  return <svg {...p}><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>;
  if (n === "chart")   return <svg {...p}><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>;
  if (n === "bell")    return <svg {...p}><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>;
  if (n === "settings")return <svg {...p}><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>;
  if (n === "shield")  return <svg {...p}><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>;
  if (n === "user")    return <svg {...p}><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>;
  if (n === "upload")  return <svg {...p}><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>;
  if (n === "chevdown") return <svg {...p} strokeWidth="2.5"><polyline points="6 9 12 15 18 9"/></svg>;
  if (n === "chevup")   return <svg {...p} strokeWidth="2.5"><polyline points="18 15 12 9 6 15"/></svg>;
  if (n === "plus")    return <svg {...p} strokeWidth="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>;
  if (n === "alert")   return <svg {...p}><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>;
  if (n === "bank")    return <svg {...p}><line x1="3" y1="22" x2="21" y2="22"/><line x1="6" y1="18" x2="6" y2="11"/><line x1="10" y1="18" x2="10" y2="11"/><line x1="14" y1="18" x2="14" y2="11"/><line x1="18" y1="18" x2="18" y2="11"/><polygon points="12 2 20 7 4 7"/></svg>;
  if (n === "back")    return <svg {...p}><polyline points="15 18 9 12 15 6"/></svg>;
  if (n === "logout")  return <svg {...p}><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>;
  if (n === "menu")    return <svg {...p}><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>;
  if (n === "close")   return <svg {...p}><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>;
  if (n === "search")  return <svg {...p}><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>;
  if (n === "timeline")return <svg {...p}><line x1="12" y1="2" x2="12" y2="22"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>;
  if (n === "chart2")  return <svg {...p}><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>;
  if (n === "check")   return <svg {...p} strokeWidth="2.5"><polyline points="20 6 9 17 4 12"/></svg>;
  if (n === "filter")  return <svg {...p}><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/></svg>;
  return null;
};

// ── STEP DOTS PROGRESS ───────────────────────────────────────
function StepDots({ steps, stepData, color = C.warning }) {
  return (
    <div style={{ display: "flex", gap: 2, flexWrap: "nowrap" }}>
      {steps.map(s => {
        const d = stepData?.[s.id] || {};
        const st = d.status || "Pending";
        const ov = isOverdue(d.planned, st);
        const bg = st === "Completed" ? "#22C55E" : st === "In Progress" ? color : ov ? "#EF4444" : "#E2E8F0";
        return (
          <div key={s.id} title={`S${s.id}: ${st}`}
            style={{ flex: 1, height: 5, borderRadius: 3, background: bg, minWidth: 4, transition: "background 0.2s" }} />
        );
      })}
    </div>
  );
}

// ── MOBILE PROJECT CARD (Rich — Option 4) ───────────────────
export function MobileProjectCard({ c, onOpen, fms1Steps, fms2Steps }) {
  const banks = (c.form2Data?.banks) || [];
  const p1 = calcPct(c.fms1, fms1Steps);
  const p2 = c.form2Submitted ? calcBankFms2Pct(c.bankFms2, banks, fms2Steps) : 0;
  const caCol = CA_COLORS[c.teamLeader] || { dot: "#6366F1", light: "#EEF2FF", text: "#3730A3", grad: "linear-gradient(135deg,#6366F1,#818CF8)" };
  const loanAmt = totalLoan(c.loanAmounts || {});

  const ovdF1 = fms1Steps.filter(s => isOverdue(c.fms1[s.id]?.planned, c.fms1[s.id]?.status)).length;
  const ovdF2 = c.form2Submitted ? banks.reduce((sum, _, bi) =>
    sum + fms2Steps.filter(s => isOverdue(c.bankFms2?.[bi]?.[s.id]?.planned, c.bankFms2?.[bi]?.[s.id]?.status)).length, 0) : 0;
  const totalOvd = ovdF1 + ovdF2;

  const stage = c.form2Submitted
    ? (p2 === 100 ? { label: "Completed", bg: "#F0FDF4", color: "#166534", border: "#86EFAC" }
                  : { label: fmsL("FMS2 Active"), bg: "#EFF6FF", color: "#1E40AF", border: "#BFDBFE" })
    : { label: fmsL("FMS1 Active"), bg: "#FFFBEB", color: "#92650A", border: "#FCD34D" };

  // Avatar initials from CA name
  const initials = c.teamLeader.replace("CA ", "").split(" ").map(w => w[0]).join("").slice(0, 2).toUpperCase();

  return (
    <div onClick={() => onOpen(c.id)} style={{
      background: "#FFFFFF",
      borderRadius: 16,
      border: `1.5px solid ${totalOvd > 0 ? "#FECACA" : C.border}`,
      overflow: "hidden",
      marginBottom: 12,
      boxShadow: totalOvd > 0
        ? "0 2px 16px rgba(239,68,68,0.08)"
        : "0 2px 16px rgba(21,87,160,0.06)",
      cursor: "pointer",
      transition: "transform 0.15s, box-shadow 0.15s",
      WebkitTapHighlightColor: "transparent",
    }}
      onTouchStart={e => e.currentTarget.style.transform = "scale(0.985)"}
      onTouchEnd={e => e.currentTarget.style.transform = "scale(1)"}
    >
      {/* Card top accent bar */}
      <div style={{ height: 3, background: caCol.grad }} />

      {/* Main content */}
      <div style={{ padding: "12px 14px" }}>

        {/* Row 1: Name + Stage badge */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 8 }}>
          <div style={{ flex: 1, minWidth: 0, marginRight: 8 }}>
            <div style={{ fontWeight: 700, fontSize: 14, color: C.text, lineHeight: 1.3 }}>{c.clientName}</div>
            <div style={{ fontFamily: "monospace", fontSize: 11, color: C.accent, marginTop: 2, fontWeight: 600 }}>{c.id}</div>
          </div>
          <div style={{
            background: stage.bg, color: stage.color,
            border: `1px solid ${stage.border}`,
            borderRadius: 20, padding: "3px 9px",
            fontSize: 10, fontWeight: 700, flexShrink: 0,
          }}>{stage.label}</div>
        </div>

        {/* Row 2: CA Badge + Proposal type + Loan */}
        <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 10, flexWrap: "wrap" }}>
          {/* CA Avatar + Name */}
          <div style={{ display: "flex", alignItems: "center", gap: 5, background: caCol.light, borderRadius: 20, padding: "3px 8px 3px 4px", border: `1px solid ${caCol.dot}33` }}>
            <div style={{
              width: 18, height: 18, borderRadius: "50%",
              background: caCol.grad,
              display: "flex", alignItems: "center", justifyContent: "center",
              fontSize: 7, fontWeight: 800, color: "#fff", flexShrink: 0,
            }}>{initials}</div>
            <span style={{ fontSize: 10, fontWeight: 700, color: caCol.text }}>{c.teamLeader.replace("CA ", "")}</span>
          </div>

          {/* Proposal type */}
          <div style={{ fontSize: 10, color: C.muted, background: "#F8FAFC", padding: "3px 8px", borderRadius: 20, border: `1px solid ${C.border}` }}>
            {c.proposalType}
          </div>

          {/* Loan amount */}
          {loanAmt > 0 && (
            <div style={{ fontSize: 10, fontWeight: 700, color: "#7C3AED", background: "#F5F3FF", padding: "3px 8px", borderRadius: 20, border: "1px solid #DDD6FE", marginLeft: "auto" }}>
              ₹{fmtAmt(loanAmt)} Cr
            </div>
          )}
        </div>

        {/* Overdue warning */}
        {totalOvd > 0 && (
          <div style={{ display: "flex", alignItems: "center", gap: 5, background: "#FEF2F2", border: "1px solid #FECACA", borderRadius: 8, padding: "5px 9px", marginBottom: 9 }}>
            <Icon n="alert" s={11} c="#B91C1C" />
            <span style={{ fontSize: 11, fontWeight: 700, color: "#B91C1C" }}>{totalOvd} overdue step{totalOvd > 1 ? "s" : ""}</span>
          </div>
        )}

        {/* FMS1 Progress */}
        <div style={{ marginBottom: 7 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: "#92650A" }}>{fmsL("FMS1 — Doc Collection")}</span>
            <span style={{ fontSize: 11, fontWeight: 800, color: p1 === 100 ? "#166534" : "#92650A" }}>{p1}%</span>
          </div>
          <StepDots steps={fms1Steps} stepData={c.fms1} color={C.warning} />
        </div>

        {/* FMS2 Progress */}
        {c.form2Submitted ? (
          <div style={{ marginBottom: 8 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
              <span style={{ fontSize: 11, fontWeight: 700, color: "#1E40AF" }}>{fmsL("FMS2 — Bank Processing")}</span>
              <span style={{ fontSize: 11, fontWeight: 800, color: p2 === 100 ? "#166534" : "#1E40AF" }}>{p2}%</span>
            </div>
            {/* Per-bank mini rings row */}
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 5 }}>
              {banks.map((bank, bi) => {
                const bp = calcPct(c.bankFms2?.[bi] || {}, fms2Steps);
                const bname = bank.bank
                  .replace(/State Bank of India/, "SBI")
                  .replace(/Punjab National Bank/, "PNB")
                  .replace(/Bank of Baroda/, "BOB")
                  .replace(/Canara Bank/, "Canara")
                  .replace(/Union Bank of India/, "Union")
                  .replace(/HDFC Bank/, "HDFC")
                  .replace(/ICICI Bank/, "ICICI")
                  .replace(/Axis Bank/, "Axis")
                  .slice(0, 8);
                const bcolor = bp === 100 ? "#22C55E" : bp >= 50 ? C.accent : "#F59E0B";
                return (
                  <div key={bi} style={{
                    display: "flex", alignItems: "center", gap: 4,
                    background: bp === 100 ? "#F0FDF4" : bp > 0 ? "#EFF6FF" : "#F8FAFC",
                    border: `1px solid ${bp === 100 ? "#86EFAC" : bp > 0 ? "#BFDBFE" : C.border}`,
                    borderRadius: 20, padding: "2px 8px",
                  }}>
                    {/* Mini ring */}
                    <svg width="20" height="20" viewBox="0 0 20 20">
                      <circle cx="10" cy="10" r="7" fill="none" stroke="#E5E7EB" strokeWidth="3" />
                      <circle cx="10" cy="10" r="7" fill="none" stroke={bcolor} strokeWidth="3"
                        strokeDasharray={2 * Math.PI * 7}
                        strokeDashoffset={2 * Math.PI * 7 * (1 - bp / 100)}
                        strokeLinecap="round" transform="rotate(-90 10 10)" />
                    </svg>
                    <div>
                      <div style={{ fontSize: 9, fontWeight: 700, color: C.text, lineHeight: 1 }}>{bname}</div>
                      <div style={{ fontSize: 8, color: bcolor, fontWeight: 700 }}>{bp}%</div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div style={{ display: "flex", alignItems: "center", gap: 6, padding: "6px 10px", background: "#F8FAFC", borderRadius: 8, border: `1px solid ${C.border}` }}>
            <Icon n="bank" s={12} c={C.muted} />
            <span style={{ fontSize: 11, color: C.muted }}>{fmsL("FMS2 not started — submit to bank to activate")}</span>
          </div>
        )}
      </div>

      {/* Card footer: tap hint */}
      <div style={{ padding: "6px 14px 8px", display: "flex", justifyContent: "flex-end", alignItems: "center", borderTop: `1px solid ${C.border}` }}>
        <span style={{ fontSize: 10, color: C.accent, fontWeight: 600 }}>Tap to open →</span>
      </div>
    </div>
  );
}

// ── MOBILE STAT PILL ─────────────────────────────────────────
function StatPill({ label, value, color, icon }) {
  return (
    <div style={{
      background: "#FFFFFF",
      borderRadius: 12,
      padding: "10px 14px",
      borderLeft: `4px solid ${color}`,
      boxShadow: "0 2px 10px rgba(21,87,160,0.06)",
      display: "flex", alignItems: "center", gap: 8,
    }}>
      <div style={{ flex: 1 }}>
        <div style={{ fontSize: 20, fontWeight: 800, color, lineHeight: 1 }}>{value}</div>
        <div style={{ fontSize: 10, fontWeight: 600, color: C.muted, marginTop: 2 }}>{label}</div>
      </div>
      <div style={{
        width: 32, height: 32, borderRadius: 8,
        background: `${color}15`,
        display: "flex", alignItems: "center", justifyContent: "center",
      }}>
        <Icon n={icon} s={15} c={color} />
      </div>
    </div>
  );
}

// ── MOBILE DASHBOARD PAGE ────────────────────────────────────
export function MobileDashboard({ cases, onNavigate, fms1Steps, fms2Steps, canEdit }) {
  const total = cases.length;
  const fms2On = cases.filter(c => c.form2Submitted).length;
  const totalLoanAmt = cases.reduce((s, c) => s + totalLoan(c.loanAmounts || {}), 0);
  const overdueTotal = cases.reduce((sum, c) => {
    const o1 = fms1Steps.filter(s => isOverdue(c.fms1[s.id]?.planned, c.fms1[s.id]?.status)).length;
    const banks = c.form2Data?.banks || [];
    const o2 = c.form2Submitted ? banks.reduce((s2, _, bi) =>
      s2 + fms2Steps.filter(s => isOverdue(c.bankFms2?.[bi]?.[s.id]?.planned, c.bankFms2?.[bi]?.[s.id]?.status)).length, 0) : 0;
    return sum + o1 + o2;
  }, 0);

  const recent = cases.slice(0, 5);

  return (
    <div>
      {/* Greeting banner */}
      <div style={{
        background: "linear-gradient(135deg,#0D2137 0%,#1557A0 60%,#2196F3 100%)",
        borderRadius: 16, padding: "16px 18px", marginBottom: 16,
        position: "relative", overflow: "hidden",
      }}>
        <div style={{ position: "absolute", top: -30, right: -30, width: 120, height: 120, borderRadius: "50%", background: "rgba(255,255,255,0.05)" }} />
        <div style={{ fontSize: 11, color: "rgba(255,255,255,0.55)", fontWeight: 600, textTransform: "uppercase", letterSpacing: "1px", marginBottom: 4 }}>FMS Portal</div>
        <div style={{ fontSize: 20, fontWeight: 900, color: "#fff", marginBottom: 2 }}>Dashboard</div>
        <div style={{ fontSize: 12, color: "rgba(255,255,255,0.65)" }}>
          {total} project{total !== 1 ? "s" : ""}{SHOW_OVERDUE ? (overdueTotal > 0 ? ` · ⚠ ${overdueTotal} overdue` : " · All on track ✓") : ""}
        </div>
      </div>

      {/* Stat grid 2x2 */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 18 }}>
        <StatPill label="Total Projects" value={total} color={C.primary} icon="folder" />
        <StatPill label={fmsL("FMS2 Active")} value={fms2On} color={C.accent} icon="bank" />
        {SHOW_OVERDUE ? <StatPill label="Overdue Steps" value={overdueTotal} color={overdueTotal > 0 ? C.danger : C.success} icon="alert" /> : <StatPill label="Completed" value={cases.filter(c => calcBankFms2Pct(c.bankFms2, c.form2Data?.banks || [], fms2Steps) === 100).length} color={C.success} icon="check" />}
        <StatPill label="Total Loan" value={`₹${(totalLoanAmt).toFixed(1)}Cr`} color="#7C3AED" icon="chart" />
      </div>

      {/* Recent projects header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
        <span style={{ fontSize: 14, fontWeight: 800, color: C.text }}>Recent Projects</span>
        <button onClick={() => onNavigate("cases")} style={{
          background: "none", border: "none", color: C.accent, fontSize: 12, fontWeight: 700, cursor: "pointer", fontFamily: "inherit",
        }}>View All →</button>
      </div>

      {/* Project cards */}
      {recent.map(c => (
        <MobileProjectCard key={c.id} c={c} onOpen={(id) => onNavigate("detail", id)} fms1Steps={fms1Steps} fms2Steps={fms2Steps} />
      ))}

      {total === 0 && (
        <div style={{ textAlign: "center", padding: "40px 20px", background: "#fff", borderRadius: 16, border: `1px solid ${C.border}` }}>
          <Icon n="folder" s={36} c={C.muted} />
          <div style={{ fontSize: 14, fontWeight: 700, color: C.text, marginTop: 12, marginBottom: 6 }}>No projects yet</div>
          <div style={{ fontSize: 12, color: C.muted }}>Tap the + button to add your first project</div>
        </div>
      )}
    </div>
  );
}

// ── MOBILE CASES LIST ────────────────────────────────────────
export function MobileCasesList({ cases, onNavigate, fms1Steps, fms2Steps }) {
  const [q, setQ] = useState("");
  const [filterLeader, setFilterLeader] = useState("");
  const [filterStage, setFilterStage] = useState("");
  const [showFilters, setShowFilters] = useState(false);

  const TEAM_LEADERS = ["CA Danesh Sahu", "CA Mohd. Mustaqueem", "CA Anubhuti Chopda", "CA Pulkit Pagaria"];

  const filtered = cases.filter(c => {
    if (q && !c.id.toLowerCase().includes(q.toLowerCase()) && !c.clientName.toLowerCase().includes(q.toLowerCase())) return false;
    if (filterLeader && c.teamLeader !== filterLeader) return false;
    if (filterStage === "fms1") return !c.form2Submitted;
    if (filterStage === "fms2") return c.form2Submitted;
    if (filterStage === "done") return calcBankFms2Pct(c.bankFms2, c.form2Data?.banks || [], fms2Steps) === 100;
    return true;
  });

  const activeFilters = (filterLeader ? 1 : 0) + (filterStage ? 1 : 0);

  return (
    <div>
      {/* Search bar */}
      <div style={{ position: "relative", marginBottom: 10 }}>
        <div style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)" }}>
          <Icon n="search" s={14} c={C.muted} />
        </div>
        <input
          value={q}
          onChange={e => setQ(e.target.value)}
          placeholder="Search by name or project ID..."
          style={{
            width: "100%", padding: "11px 44px 11px 38px", border: `1.5px solid ${C.border}`,
            borderRadius: 12, fontSize: 13, color: C.text, background: "#fff",
            outline: "none", boxSizing: "border-box", fontFamily: "inherit",
          }}
        />
        <button onClick={() => setShowFilters(p => !p)} style={{
          position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)",
          background: showFilters ? C.accent : "#F1F5F9", border: "none", borderRadius: 8,
          width: 30, height: 30, display: "flex", alignItems: "center", justifyContent: "center",
          cursor: "pointer",
        }}>
          <Icon n="filter" s={13} c={showFilters ? "#fff" : C.muted} />
          {activeFilters > 0 && !showFilters && (
            <div style={{ position: "absolute", top: -4, right: -4, width: 14, height: 14, borderRadius: "50%", background: "#EF4444", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <span style={{ fontSize: 8, color: "#fff", fontWeight: 800 }}>{activeFilters}</span>
            </div>
          )}
        </button>
      </div>

      {/* Filter chips */}
      {showFilters && (
        <div style={{ background: "#fff", borderRadius: 12, padding: "12px 14px", marginBottom: 12, border: `1px solid ${C.border}` }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: C.muted, marginBottom: 8, textTransform: "uppercase", letterSpacing: "0.5px" }}>Filter By Stage</div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 10 }}>
            {[{ v: "", l: "All" }, { v: "fms1", l: fmsL("FMS1") }, { v: "fms2", l: fmsL("FMS2") }, { v: "done", l: "Done ✓" }].map(f => (
              <button key={f.v} onClick={() => setFilterStage(f.v)} style={{
                padding: "5px 12px", borderRadius: 20, border: `1.5px solid ${filterStage === f.v ? C.accent : C.border}`,
                background: filterStage === f.v ? "#EFF6FF" : "#fff", color: filterStage === f.v ? C.accent : C.muted,
                fontSize: 11, fontWeight: 700, cursor: "pointer", fontFamily: "inherit",
              }}>{f.l}</button>
            ))}
          </div>
          <div style={{ fontSize: 11, fontWeight: 700, color: C.muted, marginBottom: 8, textTransform: "uppercase", letterSpacing: "0.5px" }}>Filter By Leader</div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <button onClick={() => setFilterLeader("")} style={{
              padding: "5px 12px", borderRadius: 20, border: `1.5px solid ${!filterLeader ? C.accent : C.border}`,
              background: !filterLeader ? "#EFF6FF" : "#fff", color: !filterLeader ? C.accent : C.muted,
              fontSize: 11, fontWeight: 700, cursor: "pointer", fontFamily: "inherit",
            }}>All</button>
            {TEAM_LEADERS.map(tl => {
              const caCol = CA_COLORS[tl] || { dot: "#6366F1" };
              const active = filterLeader === tl;
              return (
                <button key={tl} onClick={() => setFilterLeader(active ? "" : tl)} style={{
                  padding: "5px 10px", borderRadius: 20,
                  border: `1.5px solid ${active ? caCol.dot : C.border}`,
                  background: active ? caCol.light : "#fff",
                  color: active ? caCol.text : C.muted,
                  fontSize: 11, fontWeight: active ? 700 : 500, cursor: "pointer", fontFamily: "inherit",
                  display: "flex", alignItems: "center", gap: 4,
                }}>
                  <div style={{ width: 6, height: 6, borderRadius: "50%", background: caCol.dot }} />
                  {tl.replace("CA ", "")}
                </button>
              );
            })}
          </div>
          {(filterLeader || filterStage) && (
            <button onClick={() => { setFilterLeader(""); setFilterStage(""); }} style={{
              marginTop: 10, padding: "5px 12px", borderRadius: 20,
              border: "1px solid #FECACA", background: "#FEF2F2",
              color: "#B91C1C", fontSize: 11, fontWeight: 700, cursor: "pointer", fontFamily: "inherit",
            }}>Clear filters ×</button>
          )}
        </div>
      )}

      {/* Count + sort */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
        <span style={{ fontSize: 12, color: C.muted, fontWeight: 500 }}>{filtered.length} of {cases.length} projects</span>
      </div>

      {/* Cards */}
      {filtered.length === 0 ? (
        <div style={{ textAlign: "center", padding: "40px 20px", background: "#fff", borderRadius: 16, border: `1px solid ${C.border}` }}>
          <Icon n="search" s={28} c={C.muted} />
          <div style={{ fontSize: 13, fontWeight: 700, color: C.text, marginTop: 12 }}>No projects match your search</div>
        </div>
      ) : (
        filtered.map(c => (
          <MobileProjectCard key={c.id} c={c} onOpen={(id) => onNavigate("detail", id)} fms1Steps={fms1Steps} fms2Steps={fms2Steps} />
        ))
      )}
    </div>
  );
}

// ── MOBILE TOPBAR ────────────────────────────────────────────
export function MobileTopBar({ title, onMenuToggle, onNotif, unreadCount, overdueCount }) {
  return (
    <div style={{
      position: "fixed", top: 0, left: 0, right: 0, height: 56, zIndex: 300,
      background: "#0D2137",
      display: "flex", alignItems: "center", padding: "0 14px", gap: 10,
      boxShadow: "0 2px 16px rgba(0,0,0,0.25)",
    }}>
      {/* Hamburger */}
      <button onClick={onMenuToggle} style={{
        width: 36, height: 36, borderRadius: 10,
        background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.1)",
        display: "flex", alignItems: "center", justifyContent: "center",
        cursor: "pointer", flexShrink: 0,
      }}>
        <Icon n="menu" s={16} c="rgba(255,255,255,0.8)" />
      </button>

      {/* Logo + title */}
      <div style={{ display: "flex", alignItems: "center", gap: 8, flex: 1, minWidth: 0 }}>
        <img src={RMA_LOGO} alt="RMA FINANCE" style={{ height: 20, width: "auto", flexShrink: 0, filter: "brightness(0) invert(1)", paddingRight: 8, borderRight: "1px solid rgba(255,255,255,0.18)" }} />
        <span style={{ fontSize: 15, fontWeight: 800, color: "#fff", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{title}</span>
      </div>

      {/* Overdue pill */}
      {overdueCount > 0 && (
        <div style={{ display: "flex", alignItems: "center", gap: 4, background: "rgba(239,68,68,0.2)", border: "1px solid rgba(239,68,68,0.3)", borderRadius: 20, padding: "3px 8px", flexShrink: 0 }}>
          <Icon n="alert" s={11} c="#FCA5A5" />
          <span style={{ fontSize: 10, fontWeight: 700, color: "#FCA5A5" }}>{overdueCount}</span>
        </div>
      )}

      {/* Bell */}
      <button onClick={onNotif} style={{
        width: 36, height: 36, borderRadius: 10,
        background: unreadCount > 0 ? "rgba(245,158,11,0.2)" : "rgba(255,255,255,0.06)",
        border: `1px solid ${unreadCount > 0 ? "rgba(245,158,11,0.4)" : "rgba(255,255,255,0.1)"}`,
        display: "flex", alignItems: "center", justifyContent: "center",
        cursor: "pointer", flexShrink: 0, position: "relative",
      }}>
        <Icon n="bell" s={16} c={unreadCount > 0 ? "#F59E0B" : "rgba(255,255,255,0.6)"} />
        {unreadCount > 0 && (
          <div style={{
            position: "absolute", top: -4, right: -4,
            width: 16, height: 16, borderRadius: "50%",
            background: "#EF4444", border: "2px solid #0D2137",
            display: "flex", alignItems: "center", justifyContent: "center",
          }}>
            <span style={{ fontSize: 8, color: "#fff", fontWeight: 800 }}>{unreadCount > 9 ? "9+" : unreadCount}</span>
          </div>
        )}
      </button>
    </div>
  );
}

// ── MOBILE SLIDE-OUT DRAWER ──────────────────────────────────
export function MobileDrawer({ open, onClose, currentUser, page, onNavigate, dashboards, isAdmin, cases }) {
  const navItems = [
    { key: "dashboard", label: "Dashboard", icon: "home" },
    { key: "cases",     label: "All Projects", icon: "folder" },
    { key: "reports",   label: "Reports & Analytics", icon: "chart" },
    ...dashboards.filter(d => d.showInNav !== false).map(d => ({ key: "dash_" + d.id, label: d.name, icon: "timeline", isDash: true })),
    ...(isAdmin ? [
      { key: "admin",      label: "User Management", icon: "shield" },
      { key: "settings",  label: "Step Settings",    icon: "settings" },
      { key: "dashbuilder", label: "Dashboard Builder", icon: "chart2" },
      { key: "docupload",  label: "Document Upload",  icon: "upload" },
      { key: "teamdoers",  label: "Team & Doers",     icon: "user" },
    ] : []),
  ];

  const caCol = CA_COLORS[currentUser?.name] || { dot: "#6366F1", grad: "linear-gradient(135deg,#6366F1,#818CF8)" };
  const initials = (currentUser?.name || currentUser?.username || "U").split(" ").map(w => w[0]).join("").toUpperCase().slice(0, 2);

  const totalProj = cases.length;
  const fms2Active = cases.filter(c => c.form2Submitted).length;

  return (
    <>
      {/* Backdrop */}
      {open && (
        <div onClick={onClose} style={{
          position: "fixed", inset: 0, zIndex: 400,
          background: "rgba(0,0,0,0.55)",
          backdropFilter: "blur(3px)",
          WebkitBackdropFilter: "blur(3px)",
          animation: "fadeIn 0.2s ease",
        }} />
      )}

      {/* Drawer panel */}
      <div style={{
        position: "fixed", top: 0, left: 0, bottom: 0, zIndex: 500,
        width: 280,
        background: "#0D2137",
        transform: open ? "translateX(0)" : "translateX(-100%)",
        transition: "transform 0.28s cubic-bezier(0.4,0,0.2,1)",
        display: "flex", flexDirection: "column",
        overflowY: "auto",
      }}>
        {/* Drawer header */}
        <div style={{ padding: "52px 18px 16px", borderBottom: "1px solid rgba(255,255,255,0.07)" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
            <div style={{
              width: 42, height: 42, borderRadius: "50%",
              background: caCol.grad || "linear-gradient(135deg,#6366F1,#818CF8)",
              display: "flex", alignItems: "center", justifyContent: "center",
              fontSize: 14, fontWeight: 800, color: "#fff", flexShrink: 0,
              boxShadow: "0 3px 12px rgba(0,0,0,0.3)",
            }}>{initials}</div>
            <div>
              <div style={{ fontSize: 14, fontWeight: 700, color: "#fff" }}>{currentUser?.name || currentUser?.username}</div>
              <div style={{ fontSize: 10, color: "rgba(255,255,255,0.45)", marginTop: 2 }}>
                {currentUser?.role === "admin" ? "Administrator" : currentUser?.canEdit ? "Editor" : "Viewer"}
              </div>
            </div>
          </div>
          {/* Mini stats */}
          <div style={{ display: "flex", gap: 8 }}>
            <div style={{ flex: 1, background: "rgba(255,255,255,0.06)", borderRadius: 8, padding: "6px 10px", textAlign: "center" }}>
              <div style={{ fontSize: 16, fontWeight: 800, color: "#fff" }}>{totalProj}</div>
              <div style={{ fontSize: 9, color: "rgba(255,255,255,0.4)", fontWeight: 600 }}>Projects</div>
            </div>
            <div style={{ flex: 1, background: "rgba(255,255,255,0.06)", borderRadius: 8, padding: "6px 10px", textAlign: "center" }}>
              <div style={{ fontSize: 16, fontWeight: 800, color: "#2196F3" }}>{fms2Active}</div>
              <div style={{ fontSize: 9, color: "rgba(255,255,255,0.4)", fontWeight: 600 }}>{fmsL("FMS2")}</div>
            </div>
          </div>
        </div>

        {/* Nav items */}
        <div style={{ flex: 1, padding: "10px 10px" }}>
          {navItems.map((n, idx) => {
            const active = page === n.key || (n.key === "cases" && page === "detail");
            const isDashSep = n.isDash && (idx === 0 || !navItems[idx - 1]?.isDash);
            return (
              <div key={n.key}>
                {isDashSep && (
                  <div style={{ padding: "8px 10px 4px", fontSize: 9, fontWeight: 700, color: "rgba(255,255,255,0.25)", textTransform: "uppercase", letterSpacing: "1px" }}>
                    Custom Dashboards
                  </div>
                )}
                <button onClick={() => { onNavigate(n.key); onClose(); }} style={{
                  display: "flex", alignItems: "center", gap: 10, width: "100%",
                  padding: "10px 12px", borderRadius: 10, border: "none",
                  background: active ? "rgba(255,255,255,0.12)" : "transparent",
                  cursor: "pointer", fontFamily: "inherit", textAlign: "left",
                  fontSize: 13, fontWeight: active ? 700 : 400,
                  color: active ? "#fff" : "rgba(255,255,255,0.6)",
                  marginBottom: 2, position: "relative",
                  transition: "all 0.15s",
                }}>
                  {active && <span style={{ position: "absolute", left: 0, top: "20%", bottom: "20%", width: 3, background: "linear-gradient(180deg,#F59E0B,#F97316)", borderRadius: "0 3px 3px 0" }} />}
                  <div style={{
                    width: 30, height: 30, borderRadius: 8, flexShrink: 0,
                    background: active ? "rgba(255,255,255,0.15)" : "rgba(255,255,255,0.05)",
                    display: "flex", alignItems: "center", justifyContent: "center",
                  }}>
                    <Icon n={n.icon} s={14} c={active ? "#fff" : "rgba(255,255,255,0.5)"} />
                  </div>
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{n.label}</span>
                </button>
              </div>
            );
          })}
        </div>

        {/* Change Password + Logout */}
        <div style={{ padding: "10px 10px 24px", borderTop: "1px solid rgba(255,255,255,0.06)" }}>
          <button onClick={() => { onNavigate("__changepwd__"); onClose(); }} style={{
            display: "flex", alignItems: "center", gap: 10, width: "100%", marginBottom: 8,
            padding: "10px 12px", borderRadius: 10, border: "1px solid rgba(255,255,255,0.08)",
            background: "rgba(255,255,255,0.04)", cursor: "pointer", fontFamily: "inherit",
            fontSize: 13, fontWeight: 500, color: "rgba(255,255,255,0.7)",
          }}>
            <Icon n="shield" s={15} c="rgba(255,255,255,0.6)" />
            Change Password
          </button>
          <button onClick={() => { /* logout handled in parent */ onNavigate("__logout__"); }} style={{
            display: "flex", alignItems: "center", gap: 10, width: "100%",
            padding: "10px 12px", borderRadius: 10, border: "1px solid rgba(255,255,255,0.08)",
            background: "rgba(255,255,255,0.04)", cursor: "pointer", fontFamily: "inherit",
            fontSize: 13, fontWeight: 500, color: "rgba(255,255,255,0.5)",
          }}>
            <Icon n="logout" s={15} c="rgba(255,255,255,0.5)" />
            Sign out
          </button>
        </div>
      </div>

      <style>{`
        @keyframes fadeIn { from { opacity: 0 } to { opacity: 1 } }
      `}</style>
    </>
  );
}

// ── FAB (Floating Action Button) ─────────────────────────────
export function MobileFAB({ onPress, visible = true, bottom = 24, right = 20 }) {
  if (!visible) return null;
  return (
    <button
      onClick={onPress}
      style={{
        position: "fixed", bottom, right, zIndex: 200,
        width: 56, height: 56, borderRadius: "50%", border: "none",
        background: "linear-gradient(135deg,#1557A0,#2196F3)",
        boxShadow: "0 6px 20px rgba(33,150,243,0.45)",
        display: "flex", alignItems: "center", justifyContent: "center",
        cursor: "pointer",
        transition: "transform 0.15s, box-shadow 0.15s",
        WebkitTapHighlightColor: "transparent",
      }}
      onTouchStart={e => { e.currentTarget.style.transform = "scale(0.92)"; e.currentTarget.style.boxShadow = "0 3px 12px rgba(33,150,243,0.35)"; }}
      onTouchEnd={e => { e.currentTarget.style.transform = "scale(1)"; e.currentTarget.style.boxShadow = "0 6px 20px rgba(33,150,243,0.45)"; }}
    >
      <Icon n="plus" s={24} c="#fff" />
    </button>
  );
}

// ── MOBILE SHELL (wrapper — use this in App) ─────────────────
// This wraps all mobile pages with topbar, drawer, FAB, scroll area
export function MobileShell({
  page, cases, currentUser, onNavigate, onLogout, onChangePassword,
  fms1Steps, fms2Steps, dashboards, isAdmin, canEdit,
  messages, children,
}) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  // Floating buttons (New Project + AI Chat) — upar-neeche stack, hide/unhide (default hidden)
  // Default: hidden — ⌃ tab dabane par dikhenge (har baar app khulne par hidden se shuru)
  const [fabsHidden, setFabsHidden] = useState(() => { window.__FMS_FABS_HIDDEN__ = true; return true; });
  useEffect(() => {
    window.__FMS_FABS_HIDDEN__ = fabsHidden;
    window.dispatchEvent(new CustomEvent("fms:fabs", { detail: { hidden: fabsHidden } }));
  }, [fabsHidden]);
  useEffect(() => () => { window.__FMS_FABS_HIDDEN__ = false; window.dispatchEvent(new CustomEvent("fms:fabs", { detail: { hidden: false } })); }, []);

  const PAGE_TITLES = {
    dashboard: "Dashboard",
    cases: "All Projects",
    reports: "Reports",
    admin: "User Management",
    settings: "Step Settings",
    dashbuilder: "Dashboard Builder",
    form1: "New Project",
    docupload: "Document Upload",
    teamdoers: "Team & Doers",
    detail: "Project Detail",
    inbox: "My Messages",
  };
  const title = PAGE_TITLES[page] || (page.startsWith("dash_") ? (dashboards.find(d => "dash_" + d.id === page)?.name || "Dashboard") : "FMS Portal");

  const unreadCount = (messages || []).filter(m => m.toId === currentUser?.id && !m.read).length;
  const overdueCount = cases.reduce((sum, c) => {
    const o1 = fms1Steps.filter(s => isOverdue(c.fms1[s.id]?.planned, c.fms1[s.id]?.status)).length;
    const banks = c.form2Data?.banks || [];
    const o2 = c.form2Submitted ? banks.reduce((s2, _, bi) =>
      s2 + fms2Steps.filter(s => isOverdue(c.bankFms2?.[bi]?.[s.id]?.planned, c.bankFms2?.[bi]?.[s.id]?.status)).length, 0) : 0;
    return sum + o1 + o2;
  }, 0);

  const showFAB = canEdit && (page === "dashboard" || page === "cases");

  const handleNav = (key) => {
    if (key === "__logout__") { onLogout(); return; }
    if (key === "__changepwd__") { if (onChangePassword) onChangePassword(); return; }
    onNavigate(key);
  };

  return (
    <div style={{ background: C.bg, minHeight: "100vh", fontFamily: "'DM Sans','Segoe UI',sans-serif" }}>
      {/* Top bar */}
      <MobileTopBar
        title={title}
        onMenuToggle={() => setDrawerOpen(p => !p)}
        onNotif={() => onNavigate("inbox")}
        unreadCount={unreadCount}
        overdueCount={overdueCount}
      />

      {/* Drawer */}
      <MobileDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        currentUser={currentUser}
        page={page}
        onNavigate={handleNav}
        dashboards={dashboards}
        isAdmin={isAdmin}
        cases={cases}
      />

      {/* Page content */}
      <div style={{ paddingTop: 64, paddingBottom: fabsHidden ? 40 : (showFAB ? 160 : 90), paddingLeft: 14, paddingRight: 14 }}>
        {children}
      </div>

      {/* FAB — AI Chat (neeche, bottom 22) ke theek upar */}
      {showFAB && !fabsHidden && <MobileFAB onPress={() => onNavigate("form1")} bottom={90} right={22} />}

      {/* Hide / Unhide toggle — dono floating buttons ke liye */}
      <button
        type="button"
        onClick={() => setFabsHidden(h => !h)}
        aria-label={fabsHidden ? "Show buttons" : "Hide buttons"}
        title={fabsHidden ? "Buttons dikhao" : "Buttons chhupao"}
        style={fabsHidden ? {
          position: "fixed", bottom: 22, right: 0, zIndex: 300,
          width: 26, height: 48, border: "none", borderRadius: "10px 0 0 10px",
          background: "linear-gradient(135deg,#1557A0,#2196F3)", boxShadow: "0 4px 14px rgba(13,33,55,0.3)",
          display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", padding: 0,
          WebkitTapHighlightColor: "transparent",
        } : {
          position: "fixed", bottom: showFAB ? 154 : 86, right: 36, zIndex: 300,
          width: 28, height: 28, border: "1px solid #E2E8F0", borderRadius: "50%",
          background: "#fff", boxShadow: "0 3px 10px rgba(13,33,55,0.18)",
          display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", padding: 0,
          WebkitTapHighlightColor: "transparent",
        }}
      >
        <Icon n={fabsHidden ? "chevup" : "chevdown"} s={fabsHidden ? 16 : 14} c={fabsHidden ? "#fff" : "#475569"} />
      </button>
    </div>
  );
}

export default MobileShell;
