// The only place the OpenAI key is used. The browser never sees it: it sends a WebRTC offer or a
// job, and gets back an answer. Model ids below are defaults for the voice and the helper model; change them
// in .env.local (EXAMINER_*_MODEL) if your account has different ones. Not exercised in the offline test suite.
const API = 'https://api.openai.com/v1';
const key = () => process.env.OPENAI_API_KEY ?? '';

export const MODELS = {
  live: process.env.EXAMINER_LIVE_MODEL ?? 'gpt-live-1',
  realtime: process.env.EXAMINER_REALTIME_MODEL ?? 'gpt-realtime-2.1',
  backend: process.env.EXAMINER_BACKEND_MODEL ?? 'gpt-6-luna',
  // Every helper (pen director, note-taker, planner, evaluator, vision) uses this one model; the voice is separate.
  reasoning: process.env.EXAMINER_REASONING_MODEL ?? 'gpt-6-luna',
  // Text to speech for the synthetic student (tools: src/dev/studentSim.ts).
  speech: process.env.EXAMINER_SPEECH_MODEL ?? 'gpt-4o-mini-tts',
  transcribe: process.env.EXAMINER_TRANSCRIBE_MODEL ?? 'gpt-4o-mini-transcribe',
};
const VOICE = process.env.EXAMINER_VOICE ?? 'marin';

class ProviderError extends Error {
  constructor(status, detail) { super(detail); this.status = status; }
}

/** Strip anything key-shaped from provider text before it reaches a page or a log. */
export const clean = (v) => String(v ?? '').split(/\s+/).map((w) => (/sk-|ek_/.test(w) ? '…' : w)).join(' ').slice(0, 400);

async function call(path, init, seconds = 30) {
  if (!key()) throw new ProviderError(503, 'No OpenAI key is set. Put OPENAI_API_KEY in .env.local.');
  const res = await fetch(API + path, {
    ...init,
    redirect: 'error',
    signal: AbortSignal.timeout(seconds * 1000),
    headers: { Authorization: `Bearer ${key()}`, ...(init.headers ?? {}) },
  });
  const text = await res.text();
  let body = null;
  try { body = JSON.parse(text); } catch { body = text; }
  if (!res.ok) {
    const e = body?.error ?? {};
    const detail = [e.code, e.param, e.message].filter(Boolean).map(clean).join(' · ') || `HTTP ${res.status}`;
    throw new ProviderError(res.status, detail);
  }
  return body;
}

/** Which keys are configured, with no network call. `?deep=1` (see dev.mjs) also asks OpenAI whether each model id exists. */
export function config() {
  return {
    openai: !!key(),
    phonic: !!process.env.PHONIC_API_KEY,
    openrouter: gatewayOn(),
    models: MODELS,
  };
}

let healthCache = null;
export async function health() {
  if (healthCache && Date.now() - healthCache.at < 5 * 60_000) return healthCache.value;
  if (!key()) return { key: false, models: {} };
  const models = {};
  await Promise.all(Object.entries(MODELS).map(async ([role, id]) => {
    try { await call(`/models/${id}`, { method: 'GET' }, 10); models[role] = { id, ok: true }; }
    catch (e) { models[role] = { id, ok: false, detail: e.message }; }
  }));
  const value = { key: true, models };
  healthCache = { at: Date.now(), value };
  return value;
}

/** GPT-Live: a voice that listens and speaks, and a text backend that holds the plan and calls the tools.
 * The page sends its WebRTC offer; we start the session and hand back the provider's answer. */
export async function liveSession({ sdp, voice, backend, tools, history }) {
  if (typeof sdp !== 'string' || !sdp.startsWith('v=0') || sdp.length > 60_000) throw new ProviderError(400, 'The connection offer was malformed.');
  if (!voice || !backend) throw new ProviderError(400, 'The examiner guidance is missing.');
  const functions = (tools ?? []).map((t) => ({ type: 'function', name: t.name, description: t.description, parameters: t.parameters }));
  const session = {
    model: MODELS.live,
    instructions: voice,
    audio: { output: { voice: VOICE } },
    delegation: {
      type: 'responses',
      responses: { model: MODELS.backend, instructions: backend, tools: functions, tool_choice: 'auto', parallel_tool_calls: false, reasoning: { effort: 'low' } },
    },
  };
  if (history?.length) session.input = history.map((text) => ({ type: 'message', role: 'developer', content: [{ type: 'input_text', text }] }));
  const reply = await call('/live/sessions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ session, transport: { type: 'webrtc', sdp } }) }, 40);
  const id = reply?.session?.id, answer = reply?.transport?.sdp;
  if (!id || typeof answer !== 'string' || !answer.startsWith('v=0')) throw new ProviderError(502, 'The voice provider sent an unexpected reply.');
  return { sessionId: id, sdp: answer };
}

/** Realtime: one speech-to-speech model that calls the tools itself. We mint a one-minute browser credential. */
export async function realtimeSecret({ instructions, tools, eagerness = 'auto' }) {
  const functions = (tools ?? []).map((t) => ({ type: 'function', name: t.name, description: t.description, parameters: t.parameters }));
  const attempt = (extras) => call('/realtime/client_secrets', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      expires_after: { anchor: 'created_at', seconds: 60 },
      session: {
        type: 'realtime', model: MODELS.realtime, instructions, output_modalities: ['audio'], tools: functions, tool_choice: 'auto',
        audio: {
          input: { turn_detection: { type: 'semantic_vad', eagerness, create_response: true, interrupt_response: true }, ...(extras ? { transcription: { model: MODELS.transcribe, language: 'en' } } : {}) },
          output: { voice: VOICE },
        },
      },
    }),
  }, 15);
  let body;
  try { body = await attempt(true); } catch (e) { if (e.status !== 400) throw e; body = await attempt(false); }
  if (!body?.value) throw new ProviderError(502, 'The voice provider sent an unexpected reply.');
  return { token: body.value, expiresAt: body.expires_at, model: MODELS.realtime };
}

/** A single reasoning job (plans, reading, notes, marking, vision). Returns text, or parsed JSON when a schema is given.
 *
 * By default it goes straight to OpenAI's Responses API with OPENAI_API_KEY. Optionally set
 * EXAMINER_HELPER_PROVIDER=openrouter and OPENROUTER_API_KEY to send helper jobs through OpenRouter instead, and
 * name a model as "vendor/model" (for example in EXAMINER_REASONING_MODEL). The voices are never routed this way. */
const gatewayKey = () => (process.env.EXAMINER_HELPER_PROVIDER === 'openrouter' ? process.env.OPENROUTER_API_KEY ?? '' : '');
export const gatewayOn = () => !!gatewayKey();

export async function respond({ instructions, input, schema, effort = 'low', model }) {
  const chosen = typeof model === 'string' && /^[a-z0-9][a-z0-9.:/-]{1,60}$/i.test(model) ? model : MODELS.reasoning;
  const level = ['none', 'low', 'medium', 'high'].includes(effort) ? effort : 'low';
  if (gatewayOn()) return viaGateway({ instructions, input, schema, effort: level, model: chosen });
  const body = { model: chosen, instructions, input, reasoning: { effort: level } };
  if (schema) body.text = { format: { type: 'json_schema', name: schema.name ?? 'result', schema: schema.schema, strict: true } };
  const reply = await call('/responses', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, 120);
  const parts = (reply.output ?? []).flatMap((o) => o.content ?? []).filter((c) => c.type === 'output_text').map((c) => c.text);
  const text = parts.length ? parts.join('') : reply.output_text ?? '';
  return { text, json: schema ? parseJson(parts.length ? parts : [text]) : undefined, usage: reply.usage, model: chosen };
}

/** One line of speech as a WAV file (24 kHz mono PCM16), for the synthetic student. */
export async function speech({ text, voice, instructions }) {
  if (typeof text !== 'string' || !text.trim() || text.length > 800) throw new ProviderError(400, 'Say something short.');
  if (!key()) throw new ProviderError(503, 'No OpenAI key is set. Put OPENAI_API_KEY in .env.local.');
  const res = await fetch(API + '/audio/speech', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(30_000),
    headers: { Authorization: `Bearer ${key()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: MODELS.speech, input: text.trim(), voice: typeof voice === 'string' && /^[a-z]{3,12}$/.test(voice) ? voice : 'ash', response_format: 'wav', ...(instructions ? { instructions: String(instructions).slice(0, 300) } : {}) }),
  });
  if (!res.ok) throw new ProviderError(res.status, `Speech: ${clean(await res.text())}`);
  return Buffer.from(await res.arrayBuffer());
}

/** The same job through OpenRouter's Chat Completions: Responses-style input becomes messages, images included. */
async function viaGateway({ instructions, input, schema, effort, model }) {
  const toParts = (content) => (typeof content === 'string' ? content : content.map((c) => (c.type === 'input_image' ? { type: 'image_url', image_url: { url: c.image_url, detail: c.detail ?? 'auto' } } : { type: 'text', text: c.text ?? '' })));
  const messages = [
    ...(instructions ? [{ role: 'system', content: instructions }] : []),
    ...(typeof input === 'string' ? [{ role: 'user', content: input }] : (input ?? []).map((m) => ({ role: m.role === 'developer' ? 'system' : m.role ?? 'user', content: toParts(m.content) }))),
  ];
  const body = { model, messages, ...(effort === 'none' ? { reasoning: { effort: 'minimal' } } : { reasoning: { effort } }) };
  if (schema) body.response_format = { type: 'json_schema', json_schema: { name: schema.name ?? 'result', strict: true, schema: schema.schema } };
  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(120_000),
    headers: { Authorization: `Bearer ${gatewayKey()}`, 'Content-Type': 'application/json', 'X-Title': 'Oral Examiner (reference implementation)' },
    body: JSON.stringify(body),
  });
  const reply = await res.json().catch(() => ({}));
  if (!res.ok || reply.error) throw new ProviderError(res.status >= 400 ? res.status : 502, `OpenRouter: ${clean(reply.error?.message ?? `HTTP ${res.status}`)}`);
  const text = reply.choices?.[0]?.message?.content ?? '';
  if (!text) throw new ProviderError(502, 'OpenRouter: the model returned nothing.');
  return { text, json: schema ? parseJson([text]) : undefined, usage: reply.usage, model };
}

/** Structured output is one JSON object, but a reply can occasionally carry it twice (two output items,
 * or two objects in one). Take the first complete object rather than failing the whole job. */
export function parseJson(parts) {
  for (const p of parts) { try { return JSON.parse(p); } catch { /* try the next */ } }
  const s = parts.join('');
  const start = s.indexOf('{');
  let depth = 0, inStr = false, esc = false;
  for (let i = start; i >= 0 && i < s.length; i++) {
    const c = s[i];
    if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return JSON.parse(s.slice(start, i + 1));
  }
  throw new ProviderError(502, 'The reasoning model returned unreadable JSON.');
}

export { ProviderError };
