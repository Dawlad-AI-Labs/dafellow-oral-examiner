// The voice-session log: every call writes one JSONL file on this machine (.local/voice-sessions/<id>.jsonl)
// with what was said and heard, every mark and slide, every tool call, every pen/notes decision with its
// latency, the instructions the model got, drops and rejoins, and later its evaluation. Open #/sessions to read them.
let current: string | undefined;
let buffer: Record<string, unknown>[] = [];
let timer: ReturnType<typeof setTimeout> | undefined;
let clock: () => number = () => 0;

/** Send lines; true when the server kept them. No keepalive here: the browser caps keepalive bodies in flight
 * (about 64 KB), and a refused send used to drop the lines silently. Leaving the page uses sendBeacon below. */
const post = (id: string, lines: Record<string, unknown>[]) =>
  fetch('/api/sessions/log', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, lines }) }).then((r) => r.ok, () => false);

let failures = 0;
function flush(): Promise<void> {
  clearTimeout(timer); timer = undefined;
  if (!current || !buffer.length) return Promise.resolve();
  const id = current, lines = buffer; buffer = [];
  return post(id, lines).then((ok) => {
    if (ok) { if (failures) { failures = 0; } return; }
    // Keep what failed, in order, and try again shortly; note the gap so a reader knows lines were late.
    failures++;
    if (current === id) { buffer = [...lines, { kind: 'log_retry', wall: Date.now(), t: clock(), attempt: failures }, ...buffer].slice(-4000); if (!timer) timer = setTimeout(() => void flush(), Math.min(10_000, 1000 * failures)); }
    else void post(id, lines);
  });
}

/** Start a new log for a call. `callClock` gives call time (ms, excluding pauses) for each line. */
export function slogBegin(id: string, callClock: () => number) { void flush(); current = id; clock = callClock; }

export function slog(kind: string, data: Record<string, unknown> = {}) {
  if (!current) return;
  buffer.push({ kind, wall: Date.now(), t: clock(), ...data });
  if (!timer) timer = setTimeout(() => void flush(), 1000);
}

/** End the log for this call; later lines (the evaluation) use slogTo. */
export async function slogEnd() { await flush(); current = undefined; }

/** Append to a call's log after it ended (its evaluation, the professor's decisions). */
export function slogTo(id: string, kind: string, data: Record<string, unknown> = {}) { void post(id, [{ kind, wall: Date.now(), ...data }]); }

export async function slogAudio(id: string, data: ArrayBuffer, type: string) {
  await fetch(`/api/sessions/audio?id=${encodeURIComponent(id)}`, { method: 'POST', headers: { 'Content-Type': type }, body: data }).catch(() => {});
}

if (typeof window !== 'undefined') {
  // A tab closed or reloaded mid-call: say so, so an unfinished session is never a mystery.
  addEventListener('pagehide', () => {
    if (current) buffer.push({ kind: 'page_closed', wall: Date.now(), t: clock(), note: 'The tab was closed or reloaded before the call ended; the audio of this call is lost.' });
    if (current && buffer.length) navigator.sendBeacon?.('/api/sessions/log', new Blob([JSON.stringify({ id: current, lines: buffer })], { type: 'application/json' }));
    buffer = [];
  });
  // Every uncaught error during a call goes into its log.
  addEventListener('error', (e) => slog('crash', { message: e.message, source: `${e.filename}:${e.lineno}:${e.colno}`, stack: String(e.error?.stack ?? '').slice(0, 1500) }));
  addEventListener('unhandledrejection', (e) => slog('crash', { message: String((e.reason as Error)?.message ?? e.reason), stack: String((e.reason as Error)?.stack ?? '').slice(0, 1500) }));
}
