// Phonic: one of the examiner's speech-to-speech voices (optional; needs PHONIC_API_KEY). The key stays here. The browser opens a WebSocket to this
// server (/api/phonic/ws) and this server relays every message to Phonic's STS socket with the key in
// the header. Phonic's browser tokens can read any live conversation in the organisation, so they never
// go to a page. The relay is also the server's seat in every call.
import WebSocket, { WebSocketServer } from 'ws';

const API = 'https://api.phonic.ai/v1';
const STS = 'wss://api.phonic.ai/v1/sts/ws';
const key = () => process.env.PHONIC_API_KEY ?? '';
const clean = (v) => String(v ?? '').split(/\s+/).map((w) => (/ph_|sk-/.test(w) ? '…' : w)).join(' ').slice(0, 400);
const fail = (status, msg) => Object.assign(new Error(msg), { status });

let voicesCache;
export async function voices() {
  if (!key()) throw fail(503, 'No Phonic key is set. Put PHONIC_API_KEY in .env.local.');
  if (voicesCache && Date.now() - voicesCache.at < 3600_000) return voicesCache.list;
  const res = await fetch(`${API}/voices`, { headers: { Authorization: `Bearer ${key()}` }, signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw fail(res.status, `Phonic voices: ${clean(await res.text())}`);
  const body = await res.json();
  const list = (Array.isArray(body) ? body : body.voices ?? []).map((v) => ({ id: v.id, name: v.name, gender: v.gender, label: `${v.name} · ${v.accent ?? v.description ?? 'English'}` }));
  voicesCache = { at: Date.now(), list };
  return list;
}

const call = async (path, init = {}) => {
  if (!key()) throw fail(503, 'No Phonic key is set.');
  const res = await fetch(`${API}${path}`, { ...init, headers: { Authorization: `Bearer ${key()}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) }, signal: AbortSignal.timeout(20_000) });
  const text = await res.text();
  let body; try { body = JSON.parse(text); } catch { body = text; }
  if (!res.ok) {
    const params = body?.param_errors ? Object.entries(body.param_errors).map(([k, v]) => `${k}: ${v}`).join('; ') : '';
    throw fail(res.status, `Phonic: ${clean(typeof body === 'string' ? body : body?.error?.message ?? JSON.stringify(body?.error ?? body))}${params ? ` (${clean(params)})` : ''}`);
  }
  return body;
};

/** One line in the examiner's voice, as a WAV file (Phonic streams raw 24 kHz PCM). */
export async function tts({ text, voice, speed }) {
  if (!key()) throw fail(503, 'No Phonic key is set.');
  if (typeof text !== 'string' || !text.trim() || text.length > 600) throw fail(400, 'Say something short.');
  const res = await fetch(`${API}/tts/stream`, {
    method: 'POST', headers: { Authorization: `Bearer ${key()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: text.trim(), voice_id: voice || 'sabrina', output_format: 'pcm_24000', ...(speed ? { speed } : {}) }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw fail(res.status, `Phonic speech: ${clean(await res.text())}`);
  const pcm = Buffer.from(await res.arrayBuffer());
  const header = Buffer.alloc(44);
  header.write('RIFF', 0); header.writeUInt32LE(36 + pcm.length, 4); header.write('WAVE', 8); header.write('fmt ', 12);
  header.writeUInt32LE(16, 16); header.writeUInt16LE(1, 20); header.writeUInt16LE(1, 22); header.writeUInt32LE(24000, 24);
  header.writeUInt32LE(48000, 28); header.writeUInt16LE(2, 32); header.writeUInt16LE(16, 34); header.write('data', 36); header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

/** Attach the relay to the HTTP server: ws://localhost:5310/api/phonic/ws. `allowed` is the Host/Origin guard. */
export function attachRelay(server, allowed = () => true) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 2_000_000 });
  server.on('upgrade', (req, socket, head) => {
    if (!req.url.startsWith('/api/phonic/ws')) return; // other upgrades (none today) are left alone
    if (!allowed(req)) { socket.destroy(); return; }
    wss.handleUpgrade(req, socket, head, (client) => relay(client, req));
  });
}

function relay(client, req) {
  if (!key()) { client.close(4401, 'No Phonic key is set on the server.'); return; }
  const reconnectId = new URL(req.url, 'http://x').searchParams.get('reconnect');
  // The page's session-log id: once the call closes, Phonic's own record of it is added to that log.
  const session = new URL(req.url, 'http://x').searchParams.get('session');
  const url = reconnectId && /^conv_[a-z0-9-]{8,64}$/i.test(reconnectId) ? `${STS}?reconnect_conv_id=${reconnectId}` : STS;
  const upstream = new WebSocket(url, { headers: { Authorization: `Bearer ${key()}` }, handshakeTimeout: 15_000 });
  const pending = [];
  let conv = '', inMsgs = 0, outMsgs = 0;
  const started = Date.now();
  upstream.on('open', () => { for (const m of pending.splice(0)) upstream.send(m.data, { binary: m.isBinary }); });
  upstream.on('message', (data, isBinary) => {
    outMsgs++;
    if (!isBinary && !conv) { try { const m = JSON.parse(data.toString()); if (m.type === 'conversation_created') conv = m.conversation_id; } catch { /* audio */ } }
    if (client.readyState === WebSocket.OPEN) client.send(data, { binary: isBinary });
  });
  client.on('message', (data, isBinary) => {
    inMsgs++;
    if (upstream.readyState === WebSocket.OPEN) upstream.send(data, { binary: isBinary });
    else if (upstream.readyState === WebSocket.CONNECTING && pending.length < 400) pending.push({ data, isBinary });
  });
  let ended = false;
  const end = (who, code, reason) => {
    if (ended) return;
    ended = true;
    const r = clean(reason?.toString?.() ?? '');
    const safe = code === 1000 || (code >= 3000 && code <= 4999) ? code : 4000 + (code % 1000);
    if (client.readyState === WebSocket.OPEN) client.close(safe, r.slice(0, 120));
    if (upstream.readyState === WebSocket.OPEN || upstream.readyState === WebSocket.CONNECTING) upstream.close(1000);
    console.log(`phonic ${conv || '(no conversation)'} closed by ${who} ${code} ${r} · ${Math.round((Date.now() - started) / 1000)} s · ${inMsgs} in / ${outMsgs} out`);
    if (conv && session) setTimeout(() => void keepRecord(conv, session), 6000);
  };
  upstream.on('close', (code, reason) => end('phonic', code, reason));
  upstream.on('error', (e) => { console.warn('phonic upstream error', clean(e.message)); if (client.readyState === WebSocket.OPEN) client.close(4502, 'Could not reach Phonic.'); });
  client.on('close', (code, reason) => end('page', code, reason));
  client.on('error', () => {});
}

/** Phonic's own record of a call (what each side said, task results, summary, the settings it ran with), added to
 * the page's session log. It is the reference transcript: it survives a tab that stopped logging. */
async function keepRecord(conv, session) {
  try {
    const { appendLines } = await import('./sessions.mjs');
    const j = await call(`/conversations/${encodeURIComponent(conv)}`);
    const c = j.conversation ?? j;
    const items = (c.items ?? []).map((it) => ({ role: it.role, at: it.started_at, text: it.live_transcript ?? it.post_call_transcript ?? it.text ?? '', tools: (it.tool_calls ?? []).map((x) => x.tool?.name ?? x.name).filter(Boolean) }));
    await appendLines(session, [{ kind: 'phonic_record', wall: Date.now(), data: { id: conv, duration_ms: c.duration_ms, ended_by: c.ended_by, background_noise: c.background_noise, background_noise_level: c.background_noise_level, turn_taking: c.turn_taking, summary: c.summary, task_results: c.task_results, items } }]);
  } catch (e) { console.warn('phonic record not kept', clean(e.message)); }
}
