// Phonic: one speech-to-speech model that listens, speaks, decides when to call tools, and handles
// turn-taking (how long to wait, backchannels, interruptions). The page streams 24 kHz PCM through our
// server (/api/phonic/ws), which adds the key and relays to Phonic. Protocol: the `phonic` SDK's types
// (config, audio_chunk, tool_call / tool_call_output, add_system_message, generate_reply), verified live.
//
// Echo: Chrome only cancels echo for audio it plays through WebRTC. The examiner's voice is therefore played
// through a local loopback peer connection, so on laptop speakers she does not hear and answer herself.
import { meter, microphone, record, text } from './media';
import type { VoiceSession, VoiceStart } from './types';
import type { ToolSpec } from '../tools';

const RATE = 24000;

const WORKLETS = `
class Capture extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Int16Array(480); this.n = 0; }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch) for (let i = 0; i < ch.length; i++) {
      const s = Math.max(-1, Math.min(1, ch[i]));
      this.buf[this.n++] = s < 0 ? s * 0x8000 : s * 0x7fff;
      if (this.n === 480) { this.port.postMessage(this.buf.buffer, [this.buf.buffer]); this.buf = new Int16Array(480); this.n = 0; }
    }
    return true;
  }
}
class Player extends AudioWorkletProcessor {
  constructor() {
    super(); this.q = []; this.cur = null; this.pos = 0; this.playing = false; this.queued = 0; this.waited = 0;
    // Marks: "tell me when playback reaches the end of what is queued now" (the end of a turn). Room tone keeps
    // the queue busy between turns, so "the queue ran dry" cannot tell when a turn has finished playing.
    this.enq = 0; this.done = 0; this.marks = [];
    this.port.onmessage = (e) => {
      const d = e.data;
      if (d === 'flush') { this.q = []; this.cur = null; this.pos = 0; this.queued = 0; this.done = this.enq; this.settle(); }
      else if (d && d.mark !== undefined) { this.marks.push({ id: d.mark, at: this.enq }); this.settle(); }
      else { this.q.push(d); this.queued += d.length; this.enq += d.length; }
    };
  }
  settle() { while (this.marks.length && this.marks[0].at <= this.done) this.port.postMessage({ played: this.marks.shift().id }); }
  process(_, outputs) {
    const out = outputs[0][0]; let i = 0;
    // When audio arrives at speaking pace (room tone on), start a turn only once ~150 ms is queued, or after
    // ~150 ms of waiting, so small gaps between chunks don't chop the voice.
    if (!this.playing && !this.cur && this.queued > 0 && this.queued < 3600 && this.waited < 28) { this.waited++; out.fill(0); return true; }
    this.waited = 0;
    while (i < out.length) {
      if (!this.cur) { this.cur = this.q.shift() || null; this.pos = 0; if (!this.cur) break; }
      const n = Math.min(out.length - i, this.cur.length - this.pos);
      out.set(this.cur.subarray(this.pos, this.pos + n), i); i += n; this.pos += n; this.queued -= n; this.done += n;
      if (this.pos >= this.cur.length) this.cur = null;
    }
    for (; i < out.length; i++) out[i] = 0;
    const playing = !!this.cur || this.q.length > 0;
    if (playing !== this.playing) { this.playing = playing; this.port.postMessage(playing ? 'playing' : 'idle'); }
    if (this.marks.length) this.settle();
    return true;
  }
}
registerProcessor('examiner-capture', Capture);
registerProcessor('examiner-player', Player);
`;

const b64 = (buf: ArrayBuffer) => { const bytes = new Uint8Array(buf); let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s); };
const pcm = (data: string) => { const bin = atob(data); const n = bin.length >> 1; const out = new Float32Array(n); for (let i = 0; i < n; i++) { const v = bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8); out[i] = (v >= 0x8000 ? v - 0x10000 : v) / 0x8000; } return out; };

/** Phonic's inline tools need strict schemas: every property required, optional ones nullable, no extras. */
function strict(schema: Record<string, unknown>): Record<string, unknown> {
  if (schema.type === 'object' || schema.properties) {
    const props = (schema.properties ?? {}) as Record<string, Record<string, unknown>>;
    const req = new Set((schema.required as string[] | undefined) ?? []);
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(props)) {
      const s = strict(v);
      out[k] = req.has(k) ? s : { anyOf: [s, { type: 'null' }] };
    }
    return { type: 'object', properties: out, required: Object.keys(props), additionalProperties: false };
  }
  if (schema.type === 'array' && schema.items) { const { minItems: _a, maxItems: _b, ...rest } = schema; void _a; void _b; return { ...rest, items: strict(schema.items as Record<string, unknown>) }; }
  return schema;
}
/** Drop the nulls strict mode puts in for missing optional arguments. */
const unnull = (v: unknown): unknown => (Array.isArray(v) ? v.map(unnull) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== null).map(([k, x]) => [k, unnull(x)])) : v);

export type PhonicOptions = {
  voiceId?: string;
  /** How long the examiner waits after someone stops talking. Exams: patient (thinking time); meetings: standard. */
  turnTaking?: 'eager' | 'standard' | 'relaxed' | 'measured' | 'patient' | 'very_patient';
  backchannel?: boolean;
  speed?: number;
  /** Things to accomplish in the conversation (Phonic `tasks`): the meeting agenda, the exam questions. */
  tasks?: { name: string; description: string }[];
  /** Tools that should run without the examiner announcing them or waiting (notes, moments). */
  silentTools?: string[];
  keywords?: string[];
  reconnectId?: string;
  /** The session-log id, so the server can add Phonic's own record of the call to it. */
  session?: string;
  /** The settings for this call from voiceSettings.phonicProfile: voice, speed,
   * turn-taking, backchannel, room tone, model, intelligence, interruption, VAD, built-in tools… They override
   * the defaults below; the per-call options above (tasks, keywords, silent tools) are added to them. */
  profile?: Record<string, unknown>;
};

export async function startPhonic(o: VoiceStart & { phonic?: PhonicOptions }): Promise<VoiceSession & { conversationId: () => string | undefined }> {
  const opts = o.phonic ?? {};
  const ctx = new AudioContext({ sampleRate: RATE });
  const url = URL.createObjectURL(new Blob([WORKLETS], { type: 'text/javascript' }));
  await ctx.audioWorklet.addModule(url);
  URL.revokeObjectURL(url);
  let stream: MediaStream | undefined, stopMeter = () => {}, closed = false, closing = false, muted = false, ready = false;
  // audio_chunk has no response id: only assistant_started_speaking opens text admission.
  // Playback completion is separate: trailing room-tone chunks must not reopen a turn.
  let acceptingText = false;
  let conversation = opts.reconnectId;
  let speaking = false, finished = false, playing = false, turnText = '', lastHeard = { text: '', at: 0 };
  const peers: RTCPeerConnection[] = [];
  const audioEl = document.createElement('audio');
  audioEl.autoplay = true;

  // The examiner's voice: player worklet → speakers directly (always audible), → a stream for the recording, and
  // → a local loopback peer connection → <audio>. Chrome only cancels echo for audio played through WebRTC,
  // so once the loopback is confirmed playing, the direct path is muted and the loopback carries the voice;
  // if the loopback never connects or drops, the direct path comes back. The examiner is never silent.
  const player = new AudioWorkletNode(ctx, 'examiner-player', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [1] });
  const out = ctx.createMediaStreamDestination();
  player.connect(out);
  const direct = ctx.createGain();
  direct.gain.value = 1;
  player.connect(direct);
  direct.connect(ctx.destination);
  audioEl.style.display = 'none';
  document.body.appendChild(audioEl);
  let viaLoopback = false;
  const useLoopback = (on: boolean) => {
    if (on === viaLoopback || closed) return;
    viaLoopback = on;
    direct.gain.setTargetAtTime(on ? 0 : 1, ctx.currentTime, 0.02);
    audioEl.muted = !on;
    o.onEvent({ type: 'trace', kind: 'audio_path', data: { path: on ? 'loopback (echo cancelled)' : 'direct' } });
  };
  try {
    const a = new RTCPeerConnection(), b = new RTCPeerConnection();
    peers.push(a, b);
    a.onicecandidate = (e) => { if (e.candidate) void b.addIceCandidate(e.candidate).catch(() => {}); };
    b.onicecandidate = (e) => { if (e.candidate) void a.addIceCandidate(e.candidate).catch(() => {}); };
    audioEl.muted = true;
    b.ontrack = (e) => {
      audioEl.srcObject = e.streams[0];
      void audioEl.play().then(() => { if (b.connectionState === 'connected') useLoopback(true); }).catch(() => useLoopback(false));
    };
    b.onconnectionstatechange = () => {
      if (b.connectionState === 'connected' && audioEl.srcObject && !audioEl.paused) useLoopback(true);
      if (['failed', 'disconnected', 'closed'].includes(b.connectionState)) useLoopback(false);
    };
    out.stream.getTracks().forEach((t) => a.addTrack(t, out.stream));
    const offer = await a.createOffer(); await a.setLocalDescription(offer); await b.setRemoteDescription(offer);
    const answer = await b.createAnswer(); await b.setLocalDescription(answer); await a.setRemoteDescription(answer);
    // "Connected" is not "carrying sound". While the examiner is speaking, the loopback's received energy must rise;
    // if it stays flat for ~1.5 s, the loopback is silent on this machine and the direct path takes over for good.
    let lastEnergy = -1, flat = 0;
    const watch = setInterval(async () => {
      if (closed || !viaLoopback) { if (closed || peers.length === 0) clearInterval(watch); return; }
      if (!playing) { flat = 0; return; }
      const stats = await b.getStats().catch(() => undefined);
      let energy = 0;
      stats?.forEach((s) => { if (s.type === 'inbound-rtp' && s.kind === 'audio') energy = s.totalAudioEnergy ?? 0; });
      flat = energy > lastEnergy + 1e-9 ? 0 : flat + 1;
      lastEnergy = energy;
      if (flat >= 3) {
        clearInterval(watch);
        useLoopback(false);
        peers.forEach((p) => p.close()); peers.length = 0;
        o.onEvent({ type: 'trace', kind: 'audio_path', data: { path: 'direct', why: 'loopback silent while speaking' } });
      }
    }, 500);
  } catch {
    peers.forEach((p) => p.close()); peers.length = 0; // the direct path carries the voice
  }

  const said = (final: boolean, replace?: string) => {
    if (final) { if (speaking || turnText || replace !== undefined) o.onEvent({ type: 'said', text: replace ?? '', final: true, ...(replace !== undefined ? { replace: true } : {}) }); speaking = false; finished = false; turnText = ''; o.onEvent({ type: 'state', state: 'listening' }); }
  };
  // A turn is "speaking" from Phonic's assistant_started_speaking until the audio queued
  // when it said assistant_finished_speaking has played (the player's mark). The player's own playing/idle
  // only matters without room tone; with room tone it plays all the time.
  let turn = 0;
  player.port.onmessage = (e) => {
    if (closed || closing) return;
    if (e.data && typeof e.data === 'object' && 'played' in e.data) {
      if (e.data.played === turn && finished) { o.onEvent({ type: 'trace', kind: 'phonic_turn', data: { played: turn } }); said(true); }
      return;
    }
    playing = e.data === 'playing';
    o.onEvent({ type: 'trace', kind: 'phonic_player', data: { state: e.data, finished } });
  };
  const startTurn = () => { if (!speaking) { speaking = true; o.onEvent({ type: 'state', state: 'speaking' }); } };

  const qs = new URLSearchParams({ ...(conversation ? { reconnect: conversation } : {}), ...(opts.session ? { session: opts.session } : {}) }).toString();
  const ws = new WebSocket(`${location.origin.replace(/^http/, 'ws')}/api/phonic/ws${qs ? `?${qs}` : ''}`);
  const send = (m: Record<string, unknown>) => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m)); };

  const tools = (o.tools as ToolSpec[]).map((t) => ({
    type: 'custom_websocket',
    tool_schema: { type: 'function', function: { name: t.name, description: t.description, parameters: strict(t.parameters), strict: true } },
    execution_mode: opts.silentTools?.includes(t.name) ? 'async' : 'sync',
    require_speech_before_tool_call: false,
    wait_for_speech_before_tool_call: false,
    tool_call_output_timeout_ms: 15000,
    ...(opts.silentTools?.includes(t.name) ? { forbid_speech_after_tool_call: true } : {}),
  }));

  const begin = new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('The examiner did not join within 20 seconds.')), 20000);
    ws.onopen = () => {
      const history = o.history.filter(Boolean).join('\n\n');
      const { __builtInTools = [], __keywords = [], ...profile } = (opts.profile ?? {}) as Record<string, unknown> & { __builtInTools?: unknown[]; __keywords?: string[] };
      // Phonic takes up to 50 keywords of at most 50 characters: long names (an activity's full title) are split
      // into their words, which is what the recogniser needs anyway.
      const keywords = [...(opts.keywords ?? []), ...__keywords].filter(Boolean)
        .flatMap((k) => (k.length <= 50 ? [k.trim()] : k.split(/[\s·,:;]+/).filter((w) => w.length > 3 && w.length <= 50)))
        .filter((k, i, a) => k && a.indexOf(k) === i).slice(0, 50);
      send({
        type: 'config',
        // Defaults, then this call's voice settings, then what this call needs.
        voice_id: opts.voiceId ?? 'sabrina',
        turn_taking: opts.turnTaking ?? 'standard',
        enable_assistant_backchannel: !!opts.backchannel,
        ...(opts.backchannel ? { assistant_backchannel_aggressiveness: 0.15 } : {}),
        min_words_to_interrupt: 1,
        no_input_poke_sec: null,
        ...(opts.speed ? { audio_speed: opts.speed } : {}),
        ...profile,
        system_prompt: `${o.instructions.single}${history ? `\n\nBEFORE THE CALL:\n${history}` : ''}`,
        input_format: 'pcm_24000',
        output_format: 'pcm_24000',
        default_language: 'en',
        // Ahead-of-time audio lets the pen show things before the examiner says them, but Phonic refuses it with
        // room tone on; with background sound the audio (and its words) arrive at speaking pace instead.
        stream_ahead_of_real_time: !profile.background_noise,
        max_conversation_duration_sec: 3600,
        ...(opts.tasks?.length ? { tasks: opts.tasks } : {}),
        ...(keywords.length ? { boosted_keywords: keywords } : {}),
        tools: [...(__builtInTools as unknown[]), ...tools],
      });
    };
    ws.onmessage = (ev) => {
      let m: Record<string, unknown>;
      try { m = record(JSON.parse(String(ev.data))); } catch { return; }
      const kind = text(m.type);
      if (kind === 'ready_to_start_conversation') { ready = true; clearTimeout(timeout); resolve(); o.onEvent({ type: 'started' }); return; }
      // A refused config arrives as an error before the conversation is ready: fail the start with Phonic's reason.
      if (kind === 'error' && !ready) { const err = record(m.error); clearTimeout(timeout); reject(new Error(`The examiner’s voice refused the call setup: ${text(err.message)}${m.param_errors ? ` ${JSON.stringify(m.param_errors)}` : ''}`)); return; }
      handle(kind, m);
    };
    ws.onerror = () => { clearTimeout(timeout); reject(new Error('Could not reach the examiner’s voice.')); };
    ws.onclose = (e) => {
      clearTimeout(timeout);
      reject(new Error(e.reason || 'The examiner’s voice closed the connection.'));
      if (!closing && !closed) { o.onEvent({ type: 'dropped', why: e.reason ? `the voice connection closed (${e.reason})` : `the voice connection closed (${e.code})` }); shutdown(); }
    };
  });
  begin.catch(() => {});

  function handle(kind: string, m: Record<string, unknown>) {
    if (closed || closing) return;
    switch (kind) {
      case 'conversation_created': conversation = text(m.conversation_id); o.onEvent({ type: 'trace', kind: 'conversation', data: { id: conversation } }); break;
      case 'audio_chunk': {
        const audio = text(m.audio);
        if (audio) { const f = pcm(audio); player.port.postMessage(f, [f.buffer]); }
        const piece = text(m.text);
        if (piece && acceptingText) { startTurn(); turnText += piece; o.onEvent({ type: 'said', text: piece, final: false }); }
        if (m.timings) o.onEvent({ type: 'trace', kind: 'timings', data: m.timings });
        break;
      }
      case 'assistant_started_speaking': acceptingText = true; finished = false; turn++; startTurn(); o.onEvent({ type: 'trace', kind: 'phonic_turn', data: { started: turn } }); break;
      // The turn closes when the audio queued up to now has played: the player answers this mark when it gets there.
      case 'assistant_finished_speaking': acceptingText = false; finished = true; o.onEvent({ type: 'trace', kind: 'phonic_turn', data: { finished: turn } }); player.port.postMessage({ mark: turn }); break;
      case 'interrupted_response': acceptingText = false; player.port.postMessage('flush'); finished = false; said(true, text(m.text) ? `${text(m.text)} …` : ''); break;
      case 'user_started_speaking': acceptingText = false; player.port.postMessage('flush'); said(true, ''); o.onEvent({ type: 'heard', text: '', final: false }); break;
      case 'input_text': {
        const t = text(m.text).trim();
        // Phonic can report the same line twice (typed lines especially); keep one.
        if (t && !(t === lastHeard.text && Date.now() - lastHeard.at < 4000)) { lastHeard = { text: t, at: Date.now() }; o.onEvent({ type: 'heard', text: t, final: true }); }
        break;
      }
      case 'tool_call': void runTool(text(m.tool_call_id), text(m.tool_name), m.parameters); break;
      case 'tool_call_interrupted': o.onEvent({ type: 'trace', kind: 'tool_interrupted', data: { name: text(m.tool_name) } }); break;
      case 'assistant_ended_conversation': acceptingText = false; o.onEvent({ type: 'ended' }); break;
      case 'assistant_chose_not_to_respond': o.onEvent({ type: 'trace', kind: 'chose_silence' }); break;
      case 'error': { const err = record(m.error); o.onEvent({ type: 'error', message: `The examiner’s voice reported a problem: ${text(err.message).slice(0, 180) || text(err.code) || 'no detail'}` }); o.onEvent({ type: 'trace', kind: 'phonic_error', data: m }); break; }
      case 'warning': o.onEvent({ type: 'trace', kind: 'phonic_warning', data: m.warning }); break;
      default: if (kind && kind !== 'tool_call_output_processed') o.onEvent({ type: 'trace', kind: `phonic_${kind}` });
    }
  }

  async function runTool(id: string, name: string, params: unknown) {
    let result: Record<string, unknown>;
    const args = unnull(params);
    try { result = await o.onTool(name, args); } catch (e) { result = { status: 'failed', reason: (e as Error).message }; }
    o.onEvent({ type: 'trace', kind: 'tool', data: { name, args: JSON.stringify(args), result } });
    send({ type: 'tool_call_output', tool_call_id: id, output: result });
  }

  function shutdown() {
    if (closed) return;
    closed = true;
    stopMeter(); stream?.getTracks().forEach((t) => t.stop());
    try { ws.close(1000); } catch { /* closed */ }
    peers.forEach((p) => p.close());
    audioEl.pause(); audioEl.srcObject = null; audioEl.remove();
    void ctx.close().catch(() => {});
  }

  try {
    stream = o.inputStream ?? await microphone(o.micDeviceId);
    stopMeter = meter(stream, (level) => o.onEvent({ type: 'level', level }));
    const src = ctx.createMediaStreamSource(stream);
    const cap = new AudioWorkletNode(ctx, 'examiner-capture', { numberOfInputs: 1, numberOfOutputs: 0 });
    src.connect(cap);
    // Audio only after Phonic has accepted the config, or every chunk is refused.
    cap.port.onmessage = (e) => { if (ready && !muted && ws.readyState === WebSocket.OPEN) send({ type: 'audio_chunk', audio: b64(e.data as ArrayBuffer) }); };
    if (ctx.state === 'suspended') await ctx.resume();
    await begin;
    // The examiner opens the call: the greeting is an instruction for this one reply, not a script.
    if (o.greet && o.instructions.greeting) send({ type: 'generate_reply', system_message: o.instructions.greeting });
  } catch (e) { shutdown(); throw e; }

  return {
    conversationId: () => conversation,
    streams: () => ({ mic: stream, remote: out.stream }),
    stop() { if (closed || closing) return; closing = true; player.port.postMessage('flush'); if (o.inputStream) stream = undefined; shutdown(); },
    setMuted(m) { muted = m; stream?.getAudioTracks().forEach((t) => { t.enabled = !m; }); },
    context(t) { send({ type: 'add_system_message', system_message: t }); },
    event(t) { send({ type: 'add_system_message', system_message: t.startsWith('[Event]') ? t : `[Event] ${t}` }); },
    reply(t) { send({ type: 'generate_reply', system_message: t }); },
    directive(t) { acceptingText = false; player.port.postMessage('flush'); said(true, turnText ? `${turnText} …` : undefined); send({ type: 'add_system_message', system_message: t }); },
    type(t) { acceptingText = false; send({ type: 'generate_reply', user_message: t }); },
  };
}
