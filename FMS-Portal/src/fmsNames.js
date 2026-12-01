// ══════════════════════════════════════════════════════════════
//  fmsNames.js — FMS1 / FMS2 ka DISPLAY NAME (Step Settings se rename)
//  Sirf screen par dikhne wala naam badalta hai. Andar ke keys
//  ("fms1"/"fms2"), sheet webhook types (FMS1_UPDATE / FMS2_UPDATE),
//  Firestore data, dashboards, reports — sab pehle jaise hi rehte hain.
// ══════════════════════════════════════════════════════════════

const DEF = { fms1: "FMS1", fms2: "FMS2" };
let _names = { ...DEF };
let _ranges = { fms1: "", fms2: "" };
let _hideBankBar = false; // moved bank-wise steps ka Bank list + bank header chhupana (sirf display)
let _showRange = true; // Step Settings toggle: "Steps 1-8" jaisa range label dikhana hai ya nahi

export const setFmsNames = (n) => {
  const src = n || {};
  _names = {
    fms1: (typeof src.fms1 === "string" && src.fms1.trim()) || DEF.fms1,
    fms2: (typeof src.fms2 === "string" && src.fms2.trim()) || DEF.fms2,
  };
  _showRange = src.showRange !== false; // default ON (pehle jaisa)
  _hideBankBar = src.hideBankBar === true; // default OFF (pehle jaisa)
};
export const hideBankBar = () => _hideBankBar;
export const showRange = () => _showRange;
// rng("Steps 1-8", " — ") → " — Steps 1-8"  (toggle OFF ho to "")
export const rng = (r, prefix) => (_showRange && r ? (prefix || "") + r : "");
export const getFmsNames = () => ({ ..._names });

// Group-wise step range ("Steps 1-8") — steps move hone par auto update
export const setFmsRanges = (r) => { _ranges = { ..._ranges, ...(r || {}) }; };

// FN("fms1") → user ka rakha hua naam
export const FN = (k) => _names[k] || DEF[k] || k;

// Kisi bhi display text me "FMS1"/"FMS2" ko naye naam se replace karo.
// "FMS1_UPDATE" jaise internal keys match nahi hote (\b + _ check).
export const fmsL = (txt) => {
  if (txt === null || txt === undefined) return txt;
  if (typeof txt !== "string") return txt;
  let out = txt;
  // Custom naam rakha ho to purana description ("— Document Collection") hata do,
  // taaki "Legal — Document Collection" jaisa ulta-pulta label na bane
  if (_names.fms1 !== DEF.fms1) out = out.replace(/FMS1 — (Document|Doc) Collection/g, _names.fms1);
  if (_names.fms2 !== DEF.fms2) out = out.replace(/FMS2 — Bank Processing/g, _names.fms2);
  out = out
    .replace(/FMS1(?![\w])/g, _names.fms1)
    .replace(/FMS2(?![\w])/g, _names.fms2);
  if (_ranges.fms1) out = out.replace(/Steps 1-8\b/g, _ranges.fms1);
  if (_ranges.fms2) out = out.replace(/Steps 9-18\b/g, _ranges.fms2);
  if (!_showRange) {
    // "(Steps 1-8)" / " — Steps 1-8" / "· Steps 1-8" jaisa range text hata do
    out = out
      .replace(/\s*\(\s*(No Steps|Steps? \d+(-\d+)?)\s*\)/g, "")
      .replace(/\s*[—·-]\s*(No Steps|Steps? \d+(-\d+)?)\b/g, "");
  }
  return out;
};
