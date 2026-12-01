// ══════════════════════════════════════════════════════════════
//  api/verify-admin-password.js — Vercel Serverless Function
//  Admin ke sensitive actions (delete / settings edit) ke liye password check.
//  Password sirf Vercel env me rehta hai:  ADMIN_ACTION_PASSWORD
//  (browser bundle me kabhi nahi jaata — isliye REACT_APP_ prefix MAT lagana)
// ══════════════════════════════════════════════════════════════
const crypto = require('crypto');

// Best-effort brute-force roak: ek IP se 5 galat try ke baad 60 sec lock
// (serverless instance memory me — poori guarantee nahi, par kaafi hai)
const FAILS = {};
const MAX_FAILS = 5;
const LOCK_MS = 60 * 1000;

function clientIp(req) {
  const xf = String((req.headers && req.headers['x-forwarded-for']) || '');
  return xf.split(',')[0].trim() || (req.socket && req.socket.remoteAddress) || 'unknown';
}

// timing-safe compare (length leak bhi nahi hota — dono ka hash compare)
function safeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'Use POST' });

  const expected = process.env.ADMIN_ACTION_PASSWORD || '';
  if (!expected) {
    return res.status(503).json({
      ok: false,
      error: 'ADMIN_ACTION_PASSWORD Vercel env me set nahi hai (Project → Settings → Environment Variables), phir Redeploy karein.',
    });
  }

  const ip = clientIp(req);
  const rec = FAILS[ip];
  if (rec && rec.count >= MAX_FAILS && Date.now() - rec.last < LOCK_MS) {
    const wait = Math.ceil((LOCK_MS - (Date.now() - rec.last)) / 1000);
    return res.status(429).json({ ok: false, error: 'Bahut zyada galat try. ' + wait + ' second baad dobara try karein.' });
  }

  let password = '';
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    password = String(body.password || '');
  } catch (_) { /* galat body → empty password */ }

  if (password && safeEqual(password, expected)) {
    delete FAILS[ip];
    return res.status(200).json({ ok: true });
  }

  FAILS[ip] = { count: ((rec && Date.now() - rec.last < LOCK_MS * 5) ? rec.count : 0) + 1, last: Date.now() };
  return res.status(401).json({ ok: false, error: 'Galat password' });
};
