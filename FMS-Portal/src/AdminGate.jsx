// ══════════════════════════════════════════════════════════════
//  AdminGate.jsx — Admin ke delete / edit ke liye password protection
//  Password Vercel env  ADMIN_ACTION_PASSWORD  me set hota hai,
//  check server par hota hai (/api/verify-admin-password).
//
//  • requireAdminPassword(reason) → Promise<boolean>   (popup puchta hai)
//  • <AdminPasswordModal/>  → App.jsx me ek baar mount (popup yahi dikhata hai)
//  • guardAdmin(fn, reason) → kisi bhi save/delete function ko password ke peeche karta hai
//
//  Ek baar sahi password dalne par UNLOCK_MS (10 min) tak dobara nahi puchta.
//  Page refresh / logout par lock wapas lag jaata hai.
// ══════════════════════════════════════════════════════════════
import { useState, useEffect, useRef } from "react";

const UNLOCK_MS = 10 * 60 * 1000;      // 10 minute
const CANCEL_COOLDOWN_MS = 3000;       // cancel ke baad 3 sec tak dobara popup nahi (bulk delete me loop)

let _unlockedUntil = 0;
let _lastCancel = 0;
let _pending = null;                   // {reason, resolvers:[]}
const _subs = new Set();
const _emit = () => _subs.forEach((f) => f());

export const isAdminUnlocked = () => Date.now() < _unlockedUntil;
export const lockAdmin = () => { _unlockedUntil = 0; _emit(); };

async function _verify(password) {
  try {
    const r = await fetch("/api/verify-admin-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
    });
    let j = {};
    try { j = await r.json(); } catch (_) {}
    if (r.ok && j.ok) return { ok: true };
    return { ok: false, error: j.error || ("Verify fail (" + r.status + ")") };
  } catch (_) {
    return { ok: false, error: "Server se connect nahi ho paya. Internet check karein (local me `vercel dev` chalayein)." };
  }
}

// Popup khol kar password maango. Unlocked ho to seedha true.
export function requireAdminPassword(reason) {
  if (isAdminUnlocked()) return Promise.resolve(true);
  if (Date.now() - _lastCancel < CANCEL_COOLDOWN_MS) return Promise.resolve(false);
  return new Promise((resolve) => {
    if (_pending) { _pending.resolvers.push(resolve); return; }
    _pending = { reason: reason || "Is action", resolvers: [resolve] };
    _emit();
  });
}

// Kisi function ko wrap karo: unlocked ho to seedha chalega, warna pehle password puchega.
// Password sahi → function chalta hai (jo bhi args the, wahi). Cancel → function nahi chalta.
//   throwOnCancel:true → cancel par error throw (jahan caller `await` karke success UI dikhata hai)
export function guardAdmin(fn, reason, opts) {
  const strict = !!(opts && opts.throwOnCancel);
  return (...args) => {
    if (isAdminUnlocked()) return fn(...args);
    return requireAdminPassword(reason || "Changes save karne").then((ok) => {
      if (ok) return fn(...args);
      if (strict) throw new Error("Password cancelled — change save nahi hua");
      return undefined;
    });
  };
}

function _settle(ok) {
  const p = _pending;
  _pending = null;
  if (ok) _unlockedUntil = Date.now() + UNLOCK_MS; else _lastCancel = Date.now();
  if (p) p.resolvers.forEach((r) => r(ok));
  _emit();
}

function useGateState() {
  const [, force] = useState(0);
  useEffect(() => {
    const f = () => force((n) => n + 1);
    _subs.add(f);
    return () => { _subs.delete(f); };
  }, []);
  // unlock expire hone par UI apne aap relock dikhaye
  useEffect(() => {
    if (!isAdminUnlocked()) return undefined;
    const t = setTimeout(() => force((n) => n + 1), Math.max(0, _unlockedUntil - Date.now()) + 50);
    return () => clearTimeout(t);
  });
}

const F = "'DM Sans','Segoe UI',sans-serif";

function PasswordForm({ title, reason, onSubmitOk, onCancel, compact }) {
  const [pwd, setPwd] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);
  const ref = useRef(null);
  useEffect(() => { if (ref.current) ref.current.focus(); }, []);

  const submit = async (e) => {
    if (e) e.preventDefault();
    if (!pwd || busy) return;
    setBusy(true); setErr("");
    const r = await _verify(pwd);
    setBusy(false);
    if (r.ok) onSubmitOk();
    else { setErr(r.error); setPwd(""); if (ref.current) ref.current.focus(); }
  };

  return (
    <form onSubmit={submit} style={{ fontFamily: F, textAlign: "center" }}>
      <div style={{ width: 54, height: 54, background: "#FEF3C7", borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 14px", fontSize: 24 }}>🔒</div>
      <div style={{ fontSize: compact ? 17 : 18, fontWeight: 800, color: "#1A2B45", marginBottom: 6 }}>{title}</div>
      <div style={{ fontSize: 13, color: "#6B7A99", marginBottom: 18, lineHeight: 1.5 }}>{reason}</div>
      <div style={{ position: "relative", marginBottom: 10 }}>
        <input
          ref={ref}
          type={show ? "text" : "password"}
          value={pwd}
          onChange={(e) => setPwd(e.target.value)}
          placeholder="Admin action password"
          autoComplete="off"
          style={{ width: "100%", boxSizing: "border-box", padding: "11px 44px 11px 14px", borderRadius: 9, border: "1.5px solid " + (err ? "#FCA5A5" : "#D5DCEB"), fontSize: 14, fontFamily: F, outline: "none" }}
        />
        <button type="button" onClick={() => setShow((s) => !s)} tabIndex={-1}
          style={{ position: "absolute", right: 8, top: 7, background: "none", border: "none", cursor: "pointer", fontSize: 12, color: "#6B7A99", fontFamily: F, fontWeight: 700 }}>
          {show ? "Hide" : "Show"}
        </button>
      </div>
      {err && <div style={{ fontSize: 12, color: "#B91C1C", background: "#FEF2F2", border: "1px solid #FECACA", borderRadius: 8, padding: "7px 10px", marginBottom: 10, textAlign: "left" }}>{err}</div>}
      <div style={{ display: "flex", gap: 10, justifyContent: "center", marginTop: 6 }}>
        {onCancel && (
          <button type="button" onClick={onCancel}
            style={{ minWidth: 90, padding: "10px 16px", borderRadius: 9, border: "1.5px solid #D5DCEB", background: "#fff", color: "#1A2B45", fontWeight: 700, fontSize: 13, cursor: "pointer", fontFamily: F }}>
            Cancel
          </button>
        )}
        <button type="submit" disabled={!pwd || busy}
          style={{ minWidth: 120, padding: "10px 18px", borderRadius: 9, border: "none", background: (!pwd || busy) ? "#9DB5D6" : "#1557A0", color: "#fff", fontWeight: 800, fontSize: 13, cursor: (!pwd || busy) ? "default" : "pointer", fontFamily: F }}>
          {busy ? "Checking..." : "Unlock"}
        </button>
      </div>
    </form>
  );
}

// App.jsx me ek baar mount — requireAdminPassword() ka popup yahi dikhata hai
export function AdminPasswordModal() {
  useGateState();
  if (!_pending) return null;
  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.55)", zIndex: 100000, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <div style={{ background: "#fff", borderRadius: 16, padding: "30px 32px", maxWidth: 400, width: "100%", boxShadow: "0 20px 60px rgba(0,0,0,0.3)" }}>
        <PasswordForm
          title="Password Required"
          reason={_pending.reason + " ke liye admin password daalein."}
          onSubmitOk={() => _settle(true)}
          onCancel={() => _settle(false)}
          compact
        />
      </div>
    </div>
  );
}
