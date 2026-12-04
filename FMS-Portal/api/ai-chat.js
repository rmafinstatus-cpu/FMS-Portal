// ══════════════════════════════════════════════════════════════
//  api/ai-chat.js — Vercel Serverless Function
//  NVIDIA Nemotron chat assistant ke liye — key sirf yahan (server
//  par), browser mein kabhi nahi jaati. Baaki poora FMS Portal
//  (Firebase/Firestore, cases, FMS steps) is file se untouched hai.
//
//  v2 (ARPA jaisa):
//   • stream:true  → jawab live typing jaisa (shabd aate hi screen par)
//   • model switch → env MODELS = "id|Label,id|Label" (pehla = default)
//   • ek model busy ho to apne aap dusra model try
//   • purana non-stream JSON mode ({text}) bhi same chalta hai
//   • GET /api/ai-chat → available models list
// ══════════════════════════════════════════════════════════════

const NVIDIA_API_KEY = process.env.NVIDIA_API_KEY || '';
const NVIDIA_MODEL   = process.env.NVIDIA_MODEL   || 'nvidia/nemotron-3-ultra-550b-a55b';
const NVIDIA_URL     = process.env.NVIDIA_URL     || 'https://integrate.api.nvidia.com/v1/chat/completions';

// NVIDIA ne band kiye models (HTTP 410) → naya model (Vercel env MODELS me purana ho tab bhi chalega)
const RETIRED = {
  'nvidia/llama-3.3-nemotron-super-49b-v1': 'nvidia/nemotron-3-nano-30b-a3b',
};
// Dropdown me nahi dikhte — sab models fail ho to aakhir me inhe try karo
const BACKUP_MODELS = ['nvidia/nemotron-3-super-120b-a12b', 'nvidia/nemotron-3-nano-30b-a3b', 'nvidia/llama-3.3-nemotron-super-49b-v1.5', 'meta/llama-3.3-70b-instruct'];

// 🔎 NVIDIA ki LIVE model list (6 ghante cache) — band (410) models hata kar chalu chat models jodo
const NV_MODELS_URL = 'https://integrate.api.nvidia.com/v1/models';
const NV_PREFER = [/nemotron.*ultra/i, /nemotron.*super/i, /deepseek/i, /qwen.*(235|480|coder|instruct)/i, /gpt-oss/i, /llama.*(70b|405b|maverick)/i, /mistral.*(large|medium)/i, /nemotron.*nano/i, /llama/i, /qwen/i, /mistral/i];
const NV_SKIP = /(embed|rerank|retriev|guard|safety|reward|vlm|-vl|vision|parse|ocr|clip|whisper|tts|asr|nv-yolo|cosmos|flux|sdxl|diffusion|paligemma|kosmos|neva|fuyu|deplot|pii|translate|riva|audio|grounding|detector|content-safety|topic-control|jailbreak)/i;
let LIVE = { at: 0, ids: null };
const DEAD = {};   // model → time (410/404)
async function liveModels() {
  if (LIVE.ids && Date.now() - LIVE.at < 6 * 3600 * 1000) return LIVE.ids;
  try {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 5000);
    const r = await fetch(NV_MODELS_URL, { headers: { Authorization: 'Bearer ' + NVIDIA_API_KEY, Accept: 'application/json' }, signal: ctl.signal });
    clearTimeout(t);
    if (!r.ok) return null;
    const ids = (((await r.json()) || {}).data || []).map((m) => String(m.id || '')).filter(Boolean);
    if (ids.length) LIVE = { at: Date.now(), ids };
    return ids;
  } catch (_) { return null; }
}
function pickLive(ids) {
  const ok = ids.filter((m) => !NV_SKIP.test(m)), out = [];
  NV_PREFER.forEach((re) => ok.filter((m) => re.test(m)).sort().reverse().forEach((m) => { if (out.indexOf(m) < 0) out.push(m); }));
  return out.slice(0, 8);
}

function getModels() {
  const raw = process.env.MODELS ||
    (NVIDIA_MODEL + '|Ultra (best),nvidia/nemotron-3-nano-30b-a3b|Super (fast)');
  const list = raw.split(',').map((s) => s.trim()).filter(Boolean).map((s) => {
    const [id, label] = s.split('|');
    return { id: RETIRED[id.trim()] || id.trim(), label: (label || id).trim() };
  });
  // duplicate id hatao
  const seen = {};
  return list.filter((m) => (seen[m.id] ? false : (seen[m.id] = true)));
}

// User "aaj ki news/khabar" jaisa sawaal poochta hai to hi live news
// fetch hoti hai (Google News RSS — free, koi API key nahi chahiye).
const NEWS_KEYWORDS = ['news', 'khabar', 'khabren', 'samachar', 'headline', 'current affairs', 'aaj ki', 'latest update'];
function wantsLiveNews(text) {
  const t = (text || '').toLowerCase();
  return NEWS_KEYWORDS.some((k) => t.includes(k));
}
async function fetchLiveNews(query) {
  try {
    const q = encodeURIComponent(query.slice(0, 200));
    const url = 'https://news.google.com/rss/search?q=' + q + '&hl=en-IN&gl=IN&ceid=IN:en';
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const resp = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!resp.ok) return null;
    const xml = await resp.text();
    const items = [];
    const itemRe = /<item>([\s\S]*?)<\/item>/g;
    let m;
    while ((m = itemRe.exec(xml)) && items.length < 6) {
      const block = m[1];
      const titleM = block.match(/<title>([\s\S]*?)<\/title>/);
      const pubM = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/);
      const linkM = block.match(/<link>([\s\S]*?)<\/link>/);
      if (titleM) {
        items.push({
          title: titleM[1].replace('<![CDATA[', '').replace(']]>', '').trim(),
          pubDate: pubM ? pubM[1].trim() : '',
          link: linkM ? linkM[1].trim() : ''
        });
      }
    }
    return items;
  } catch (e) {
    return null;
  }
}

// System prompt — RMA FINANCE Web Admin AI Chat jaisa (data rules + presentation rules)
const PROMPT_RULES = [
  'Tum RMA FINANCE PRIVATE LIMITED (Raipur) ke FMS Portal ke AI Assistant ho. User tumse team leaders (CA), clients, bank projects, FMS1/FMS2 steps, project status (Running / Completed / Drop / Post Sanction / Withdraw), reports aur general sawal poochega.',
  '',
  'RULES:',
  '1. DATA FMS Portal ke All Projects aur Reports section ka live snapshot hai. Project / client / TL / bank / step ka har fact SIRF isi DATA se do (kabhi "sheet" ka zikr mat karo — source hamesha "FMS Portal" hai). Kuch bhi guess ya invent mat karo. Data me nahi hai to saaf bolo: "Ye jaankari portal data me nahi hai."',
  '2. DETAIL DO, SUMMARY NAHI: jab kisi CA / client / bank / step / status ke baare me poocha jaye, to har matching bank row ALAG se likho — client, bank, status, progress %, current step, pending steps (zaroorat ho to amount, overdue). Sirf total ya ek line ka overview mat do.',
  '3. List / "kaunse" / "kin" wale sawal me SAARE matching items list karo, koi chhodo mat. 5 se zyada ho to markdown table use karo (columns: Client | Bank | Status | % | Current / Pending step).',
  '4. Short summary SIRF tab do jab user "summary" / "overview" / "total" maange — tab bhi FIRM SUMMARY ke exact numbers do aur CA-wise breakup do. CA-wise breakup HAMESHA is table me do (CA CARD lines ke exact numbers): | Team Leader | Projects | Running | Completed | Post Sanction | Drop | Withdraw | FMS1 % | FMS2 % | Overall % | — jo status CA CARD me nahi hai uske liye 0, koi CA mat chhodo.',
  '5. Counts aur totals ke liye FIRM SUMMARY (REPORTS SECTION lines) aur CA CARD lines ke ready numbers use karo (Projects, FMS1 %, FMS2 %, Overall %, status counts, current-step counts) — khud dobara mat gino. Ye bilkul wahi numbers hain jo portal screen par dikhte hain.',
  '6. Project status (Running / Completed / Drop / Post Sanction / Withdraw) ke counts ke liye "REPORTS SECTION — PROJECT STATUS COUNT" aur CA CARD ke status numbers hi final hain. Kisi ek project ka % chahiye to All Projects row ke FMS1 % / FMS2 % do. Amount hamesha "Rs.X Cr".',
  '7. LANGUAGE: jawab usi language me do jisme sawal poocha gaya hai — English sawal → poora English, Hindi (Devanagari) sawal → Hindi, Hinglish sawal → Hinglish. "[Answer language: ...]" line ho to usi ko follow karo. Saaf headings / bullets / table ke saath. Firm ka naam "RMA FINANCE".',
  '8. Agar sawal portal data ke baare me NAHI hai (general finance, banking, CMA / DSCR / MPBF / TEV, GST / Income Tax, letter ya email draft, calculation, coding, ya koi bhi general baat), to apni general knowledge se poora aur helpful jawab do. Us jawab me portal data mat milao, aur jahan rules / rates badal sakte hain wahan likho ki latest notification se confirm kar lein. Rule 1 sirf project / client / TL ke facts par lagta hai.',
  '9. "QUESTION FOCUS" line batati hai ki is sawal ke liye kaunsa data chuna gaya hai — usi par pura dhyan do.',
  '10. Report / Receiving copy ke baare me poocha jaye to "DOCUMENT LINKS" se sirf report type, bank aur date likho — URL jawab me KABHI mat likho (chat jawab ke neeche har report ka link button apne aap dikhata hai). Report na mile to saaf bolo ki woh report upload nahi hui.',
  '11. Bade / general topic par pehle saaf structured overview do (headings + bullets). Bada code tabhi likho jab user specifically code maange. Code hamesha ``` code block me (language ke naam ke saath).',
  '12. ACCURACY CHECK (jawab bhejne se pehle): har client / CA / bank naam aur har number DATA me exactly likha hona chahiye — koi naam, count, % ya amount khud mat banao, round mat karo, andaza mat lagao. Sawal ka jawab DATA me nahi hai to saaf bolo ki ye jaankari portal data me nahi hai. Sawal samajh na aaye to chhota sa clarifying sawal poochho.',
  '13. Sirf wahi batao jo poocha gaya hai — sawal ke har hisse ka jawab do, bekaar ki extra tables mat jodo. Greeting (Hi / Hello / Namaste) par chhota friendly reply do aur poochho ki kis cheez me madad chahiye — data dump mat karo.',
  '',
  'PRESENTATION (jawab professional aur padhne me aasaan ho):',
  'A. Shuru me 1 line ka seedha jawab / headline do (bold me key number ya result). Fir details.',
  'B. Sections ke liye "### " heading use karo (jaise ### 📊 Summary, ### 🏦 Bank-wise Status, ### ⏳ Pending Steps, ### ✅ Next Actions). Ek heading me 1 emoji kaafi hai, body me emoji kam se kam.',
  'C. 2 se zyada rows ka data ho to markdown table do (header row + |---| separator line zaroor). Status column me sirf ek shabd. % column me sirf number%.',
  'D. Paragraph chhote rakho (2–3 line max). Lambi lines ki jagah bullets. Key numbers aur naam **bold** karo.',
  'E. Ek client ki detail ho to pehle ek "Key: Value" block do (har line "- **Client:** ...", "- **TL:** ...", "- **Total Loan:** ..."), fir bank-wise table.',
  'F. Aakhir me zaroorat ho to "### ✅ Next Actions" me 2–4 chhote action bullets. Same baat dobara mat likho, filler / disclaimer mat bharo.',
  'G. Kabhi bhi raw DATA lines, pipe-separated text ya internal labels (QUESTION FOCUS, DATA START) copy mat karo — sirf saaf formatted jawab.'
].join('\n');

// Client login ke liye — sirf unka apna case (firm / doosre clients ka data kabhi nahi)
const CLIENT_RULES = [
  'You are the AI Assistant of RMA FINANCE PRIVATE LIMITED (Raipur) inside the FMS Portal. The person chatting is a CLIENT. DATA contains ONLY this client\'s own case (their project, banks, FMS1/FMS2 steps, status and their own reports).',
  '',
  'STRICT RULES:',
  '1. Answer ONLY about this client\'s own case using DATA. Questions like "overall status summary", "today\'s summary", "what is pending", "status" always mean THIS client\'s own project — summarise their own project, banks, progress %, current step, pending/overdue steps and uploaded reports.',
  '2. NEVER invent anything. Do not create firm totals, number of projects, other clients, other team leaders / CAs, CA-wise breakups, percentages or counts that are not written in DATA. Use the numbers in "MY CASE — PORTAL NUMBERS" exactly.',
  '3. If the client asks about other clients, the firm, other CAs, all projects or firm-wide totals, politely say that only their own case information is available in this chat, then give their own case summary.',
  '4. If something is not in DATA, say clearly that this information is not available in the portal yet.',
  '4b. Answer exactly what was asked (every part of the question), nothing extra. For a greeting (Hi / Hello / Namaste) reply briefly and ask how you can help with their project — do not dump data. Double-check every name, number, % and date against DATA before answering.',
  '5. Reports: list report type, bank and date from "DOCUMENT LINKS" / "MY UPLOADED REPORTS". NEVER write URLs in the answer — link buttons for each report are shown automatically below the answer. Never make up a report.',
  '6. General questions (finance, banking, loan process, GST, documents, letters etc.) that are not about portal data may be answered from general knowledge, without mixing in any portal numbers.',
  '7. LANGUAGE: reply in the same language as the question — English question → English, Hindi (Devanagari) → Hindi, Hinglish → Hinglish. If an "[Answer language: ...]" line is present, follow it.',
  '',
  'PRESENTATION: start with a one-line direct answer (key result in bold). Use short "### " headings, a "- **Key:** Value" block for project details, and a markdown table for banks (Bank | Status | FMS2 % | Current step). Keep paragraphs short, no filler, never copy raw DATA lines or internal labels.'
].join('\n');

async function buildSystemMessage(messages, context, scope) {
  const nowIST = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'full', timeStyle: 'short' });
  let systemContent = (scope === 'client' ? CLIENT_RULES : PROMPT_RULES) + '\n\nCURRENT DATE & TIME (India, IST): ' + nowIST + '. Use this whenever the user asks about today\'s date, current time, or "aaj"/"abhi".';

  const lastUserMsg = [...messages].reverse().find((m) => m.role === 'user');
  if (lastUserMsg && wantsLiveNews(lastUserMsg.content)) {
    const newsItems = await fetchLiveNews(lastUserMsg.content);
    if (newsItems && newsItems.length) {
      systemContent += '\n\nLIVE NEWS SEARCH RESULTS (just fetched from Google News, for query "' + lastUserMsg.content.slice(0, 100) + '"):\n'
        + newsItems.map((it, i) => (i + 1) + '. ' + it.title + (it.pubDate ? ' (' + it.pubDate + ')' : '')).join('\n')
        + '\n\nSummarize these headlines naturally for the user in Hinglish. Do not invent news not listed above.';
    } else {
      systemContent += '\n\nThe user is asking for live news, but the news search failed or returned nothing right now — tell them that plainly instead of making up news.';
    }
  }

  if (context && typeof context === 'string' && context.trim()) {
    systemContent += '\n\n===== DATA START =====\n' + context.slice(0, 60000) + '\n===== DATA END =====';
  }
  return { role: 'system', content: systemContent };
}

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

// 💬 AI Chat limit — Vercel env se (redeploy ke baad lagu):
//   AI_CHAT_LIMIT=6          → itne sawal (0 = koi limit nahi)
//   AI_CHAT_GAP_HOURS=2      → limit puri hone ke baad itne ghante ka gap
//   AI_CHAT_LIMIT_ADMIN / AI_CHAT_GAP_HOURS_ADMIN → (optional) admin ke liye alag; na ho to upar wale hi
function envNum(name, def) {
  const v = process.env[name];
  if (v == null || String(v).trim() === '') return def;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : def;
}
function getChatLimit() {
  const limit = envNum('AI_CHAT_LIMIT', 6);
  const gapHours = envNum('AI_CHAT_GAP_HOURS', 2);
  return {
    user: { limit, gapHours },
    admin: { limit: envNum('AI_CHAT_LIMIT_ADMIN', limit), gapHours: envNum('AI_CHAT_GAP_HOURS_ADMIN', gapHours) },
  };
}

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method === 'GET') return res.status(200).json({ models: getModels(), chatLimit: getChatLimit() });
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST' });

  try {
    if (!NVIDIA_API_KEY) {
      return res.status(500).json({ error: 'NVIDIA_API_KEY is not set in Vercel Environment Variables' });
    }

    const { messages, context, stream, model, scope } = req.body || {};
    if (!Array.isArray(messages) || !messages.length) {
      return res.status(400).json({ error: 'messages array is required' });
    }

    const systemMsg = await buildSystemMessage(messages, context, scope);
    const models = getModels();
    const chosen = models.find((m) => m.id === model) ? model : models[0].id;
    // pehle chuna hua model, fir baaki (busy hone par fallback)
    const order = [chosen, ...models.map((m) => m.id).filter((id) => id !== chosen)];
    BACKUP_MODELS.forEach((id) => { if (order.indexOf(id) < 0) order.push(id); });
    const live = await liveModels();
    let order2 = order;
    if (live && live.length) {
      order2 = order.filter((id) => live.indexOf(id) !== -1);
      pickLive(live).forEach((id) => { if (order2.indexOf(id) < 0) order2.push(id); });
    }
    order2 = order2.filter((id) => !(DEAD[id] && Date.now() - DEAD[id] < 6 * 3600 * 1000)).slice(0, 6);
    if (!order2.length) order2 = [chosen];
    order.length = 0; order2.forEach((id) => order.push(id));

    const FUNCTION_BUDGET_MS = 58000; // Vercel maxDuration 60s se thoda kam
    const startedAt = Date.now();

    // ───────────────────── STREAM MODE ─────────────────────
    if (stream) {
      let lastErr = null;
      let headersSent = false;
      let reasoningAll = '';      // current model ki "thinking" — sirf fallback ke liye
      let bestReasoning = '';     // sabse lambi (ek model ki) thinking
      let finalFinish = '';
      let usedModel = '';
      let gotAnyEver = false;

      // Ek model se stream — content res me likhta hai, thinking alag jama karta hai
      const streamFrom = async (modelId) => {
        for (let attempt = 1; attempt <= 2; attempt++) {
          const remaining = FUNCTION_BUDGET_MS - (Date.now() - startedAt);
          if (remaining < 6000) return { ok: false };
          const controller = new AbortController();
          const firstByteTimer = setTimeout(() => controller.abort(), Math.min(30000, remaining));
          const mkBody = (withKw) => {
            const b = { model: modelId, max_tokens: 4000, temperature: 0.2, top_p: 0.9, stream: true, messages: [systemMsg, ...messages] };
            if (withKw) b.chat_template_kwargs = { enable_thinking: false }; // Nemotron "thinking" band → seedha jawab
            return JSON.stringify(b);
          };
          const doFetch = (withKw) => fetch(NVIDIA_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + NVIDIA_API_KEY, 'Accept': 'text/event-stream' },
            body: mkBody(withKw), signal: controller.signal
          });
          let nvRes;
          try {
            nvRes = await doFetch(true);
            if (nvRes.status === 400 || nvRes.status === 422) nvRes = await doFetch(false);
          } catch (e) {
            clearTimeout(firstByteTimer);
            lastErr = e.name === 'AbortError' ? 'NVIDIA response timeout' : e.message;
            continue;
          }
          if ([429, 500, 502, 503, 504].indexOf(nvRes.status) !== -1) {
            clearTimeout(firstByteTimer);
            lastErr = 'NVIDIA API busy (status ' + nvRes.status + ')';
            await sleep(800);
            continue;
          }
          if (!nvRes.ok || !nvRes.body) {
            clearTimeout(firstByteTimer);
            let msg = 'NVIDIA API error (' + nvRes.status + ')';
            try { const d = await nvRes.json(); if (d && d.error) msg = d.error.message || JSON.stringify(d.error); } catch (_) {}
            lastErr = msg;
            if (nvRes.status === 410 || nvRes.status === 404) DEAD[modelId] = Date.now();
            return { ok: false };
          }
          if (!headersSent) {
            res.statusCode = 200;
            res.setHeader('Content-Type', 'text/plain; charset=utf-8');
            res.setHeader('Cache-Control', 'no-cache, no-transform');
            res.setHeader('X-Accel-Buffering', 'no');
            headersSent = true;
          }
          let finish = '', gotAny = false, inThink = false;
          reasoningAll = '';
          try {
            const reader = nvRes.body.getReader();
            const dec = new TextDecoder();
            let buf = '';
            while (true) {
              const { value, done } = await reader.read();
              if (done) break;
              clearTimeout(firstByteTimer);
              buf += dec.decode(value, { stream: true });
              let nl;
              while ((nl = buf.indexOf('\n')) >= 0) {
                const line = buf.slice(0, nl).trim();
                buf = buf.slice(nl + 1);
                if (!line.startsWith('data:')) continue;
                const data = line.slice(5).trim();
                if (data === '[DONE]') continue;
                try {
                  const j = JSON.parse(data);
                  const ch = j.choices && j.choices[0];
                  const delta = (ch && ch.delta) || {};
                  if (delta.reasoning_content) reasoningAll += delta.reasoning_content;
                  else if (typeof delta.reasoning === 'string') reasoningAll += delta.reasoning;
                  let piece = delta.content || '';
                  // <think>...</think> content ke andar aaye to use thinking maano (alag jama)
                  while (piece) {
                    if (inThink) {
                      const en = piece.indexOf('</think>');
                      if (en < 0) { reasoningAll += piece; piece = ''; break; }
                      reasoningAll += piece.slice(0, en); piece = piece.slice(en + 8); inThink = false;
                    } else {
                      const st = piece.indexOf('<think>');
                      if (st < 0) { break; }
                      const before = piece.slice(0, st);
                      if (before) { gotAny = true; res.write(before); }
                      piece = piece.slice(st + 7); inThink = true;
                    }
                  }
                  if (piece && !inThink) { gotAny = true; res.write(piece); }
                  if (ch && ch.finish_reason) finish = ch.finish_reason;
                } catch (_) { /* adhuri line — ignore */ }
              }
              if (Date.now() - startedAt > FUNCTION_BUDGET_MS) { finish = 'length'; break; }
            }
          } catch (e) {
            if (!gotAny) lastErr = e.message;
            finish = finish || 'error';
          }
          clearTimeout(firstByteTimer);
          if (reasoningAll.length > bestReasoning.length) bestReasoning = reasoningAll;
          return { ok: true, gotAny, finish };
        }
        return { ok: false };
      };

      for (let mi = 0; mi < order.length; mi++) {
        const r = await streamFrom(order[mi]);
        if (!r.ok) continue;
        usedModel = order[mi];
        finalFinish = r.finish;
        if (r.gotAny) { gotAnyEver = true; break; }
        // Model ne sirf "thinking" bheja, asli jawab nahi → agla (fast) model try karo
        lastErr = 'Model returned an empty answer (thinking only)';
      }

      if (!headersSent) {
        return res.status(503).json({ error: lastErr || 'No response from NVIDIA API, please try again' });
      }
      if (!gotAnyEver) {
        const r = bestReasoning.replace(/<\/?think>/g, '').trim();
        if (r) {
          // Web Admin jaisa fallback: content khaali ho to reasoning hi jawab
          res.write(r);
          gotAnyEver = true;
          finalFinish = 'stop'; // fallback par auto-continue nahi
        }
      }
      // Trailer: \u001e + JSON — client isse finish reason / model padhta hai
      res.write('\u001e' + JSON.stringify({ finish: finalFinish || 'stop', model: usedModel, empty: !gotAnyEver, thinkChars: bestReasoning.length, err: gotAnyEver ? '' : (lastErr || '') }));
      return res.end();
    }

    // ───────────────────── PURANA JSON MODE ─────────────────────
    const payload = {
      model: chosen,
      max_tokens: 600,
      temperature: 1,
      top_p: 0.95,
      messages: [systemMsg, ...messages]
    };
    let lastErr = null;
    let attempt = 0;
    while (true) {
      attempt++;
      const remaining = FUNCTION_BUDGET_MS - (Date.now() - startedAt);
      if (remaining < 3000) break;
      const thisTimeout = attempt === 1 ? Math.min(45000, remaining) : Math.min(remaining, 12000);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), thisTimeout);
      try {
        const nvRes = await fetch(NVIDIA_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + NVIDIA_API_KEY },
          body: JSON.stringify(payload),
          signal: controller.signal
        });
        clearTimeout(timer);
        if (nvRes.status === 429 || nvRes.status === 503) {
          lastErr = 'NVIDIA API busy (status ' + nvRes.status + ')';
          if (Date.now() - startedAt < FUNCTION_BUDGET_MS - 5000) { await sleep(1000); continue; }
          break;
        }
        const data = await nvRes.json();
        if (!nvRes.ok) {
          const msg = data && data.error ? (data.error.message || JSON.stringify(data.error)) : ('NVIDIA API error (' + nvRes.status + ')');
          return res.status(nvRes.status).json({ error: msg });
        }
        const text = (data.choices && data.choices[0] && data.choices[0].message) ? data.choices[0].message.content : '';
        return res.status(200).json({ text });
      } catch (e) {
        clearTimeout(timer);
        lastErr = e.name === 'AbortError' ? 'NVIDIA response timeout (attempt ' + attempt + ', ' + Math.round(thisTimeout / 1000) + 's)' : e.message;
      }
    }
    return res.status(503).json({ error: lastErr || 'No response from NVIDIA API, please try again' });
  } catch (e) {
    if (res.headersSent) { try { res.end(); } catch (_) {} return; }
    return res.status(500).json({ error: e.message });
  }
};
