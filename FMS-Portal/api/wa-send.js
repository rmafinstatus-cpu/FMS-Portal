// ══════════════════════════════════════════════════════════════
//  api/wa-send.js — Team & Doers WhatsApp (Maytapi) proxy
//  Browser se Maytapi direct call CORS me atak sakta hai, isliye
//  ye chhota server proxy. Sirf api.maytapi.com par text message.
//  Credentials portal ki "Team & Doers → WhatsApp" setting se aate hain.
// ══════════════════════════════════════════════════════════════
module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ success: false, error: 'Use POST' });
  try {
    const { productId, phoneId, token, to, message } = req.body || {};
    const safe = (v) => /^[A-Za-z0-9_-]{1,100}$/.test(String(v || ''));
    if (!safe(productId) || !safe(phoneId) || !token) return res.status(400).json({ success: false, error: 'Maytapi Product ID / Phone ID / Token set nahi hai' });
    const num = String(to || '').replace(/\D/g, '');
    if (num.length < 11 || num.length > 15) return res.status(400).json({ success: false, error: 'Invalid WhatsApp number' });
    const text = String(message || '').slice(0, 4000);
    if (!text.trim()) return res.status(400).json({ success: false, error: 'Message khaali hai' });
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 20000);
    const r = await fetch('https://api.maytapi.com/api/' + productId + '/' + phoneId + '/sendMessage', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-maytapi-key': String(token) },
      body: JSON.stringify({ to_number: num, type: 'text', message: text }),
      signal: ctl.signal,
    });
    clearTimeout(t);
    let d = null; try { d = await r.json(); } catch (_) {}
    if (!r.ok || !d || d.success === false) {
      const err = (d && (d.message || (d.data && d.data.message) || d.error)) || ('Maytapi error (HTTP ' + r.status + ')');
      return res.status(502).json({ success: false, error: String(err).slice(0, 300) });
    }
    return res.status(200).json({ success: true, data: d.data || null });
  } catch (e) {
    return res.status(500).json({ success: false, error: e.name === 'AbortError' ? 'Maytapi timeout' : e.message });
  }
};
