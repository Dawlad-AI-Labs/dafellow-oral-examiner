// GPT-Live: a voice model that listens, speaks and decides when to delegate, plus a text backend
// (Responses) that holds the document map and calls the screen tools. The event protocol follows OpenAI's documented live-session
// events; it has not been re-tested since extraction (see README, known limits).
import { iceGathered, meter, microphone, record, text } from './media';
import type { VoiceSession, VoiceStart } from './types';

export async function startLive(o: VoiceStart): Promise<VoiceSession> {
  const peer = new RTCPeerConnection();
  const audio = document.createElement('audio');
  audio.autoplay = true;
  const channel = peer.createDataChannel('oai-events');
  let stream: MediaStream | undefined, stopMeter = () => {}, closed = false, closing = false, count = 0;
  let speaking = false, heard = '';
  // Live speech deltas have start_ms/end_ms, but NO response/item id or turn lifecycle
  // (https://developers.openai.com/api/reference/resources/live/primary-websocket).
  // Bind to the session timeline instead: participant input and newer output retire
  // older intervals. Missing timing fails closed until the next timed participant input.
  // This cannot distinguish an old reply whose interval lies AFTER the interruption;
  // the provider supplies no turn key. Local directives likewise wait for timed input.
  let speechFloor = 0;
  const interval = (ev: Record<string, unknown>) =>
    typeof ev.start_ms === 'number' && Number.isFinite(ev.start_ms) &&
    typeof ev.end_ms === 'number' && Number.isFinite(ev.end_ms) &&
    ev.start_ms >= 0 && ev.end_ms >= ev.start_ms;
  let backendId = '';
  let backendInterrupted = false;
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const later = (fn: () => void, ms: number) => { const t = setTimeout(() => { timers.delete(t); fn(); }, ms); timers.add(t); return t; };
  let heardTimer: ReturnType<typeof setTimeout> | undefined, speakTimer: ReturnType<typeof setTimeout> | undefined, dropTimer: ReturnType<typeof setTimeout> | undefined;
  const send = (value: Record<string, unknown>) => { if (channel.readyState === 'open') channel.send(JSON.stringify({ event_id: 'ex_' + ++count, ...value })); };
  const closePeer = () => {
    if (closed) return;
    closed = true;
    timers.forEach(clearTimeout); timers.clear(); clearTimeout(dropTimer);
    stopMeter(); stream?.getTracks().forEach((t) => t.stop());
    try { channel.close(); } catch { /* closed */ }
    peer.close(); audio.pause(); audio.srcObject = null;
  };
  const stop = () => { if (closed || closing) return; closing = true; stopMeter(); stream?.getTracks().forEach((t) => t.stop()); audio.pause(); try { send({ type: 'session.close' }); later(closePeer, 1500); } catch { closePeer(); } };
  /** The participant's words arrive in pieces with no end marker; a pause ends the utterance. */
  const flushHeard = () => { const said = heard.trim(); heard = ''; if (said) o.onEvent({ type: 'heard', text: said, final: true }); };
  const quiet = (note: string) => { audio.muted = true; later(() => { audio.muted = false; }, 2000); send({ type: 'session.instructions.append', delegation_id: null, content: note }); };

  const backend = async (ev: Record<string, unknown>) => {
    if (closed || closing) return;
    const kind = text(ev.type);
    if (kind === 'response.created') { backendId = text(record(ev.response).id); backendInterrupted = false; }
    if (kind === 'response.created' && !speaking) o.onEvent({ type: 'state', state: 'thinking' });
    if (kind === 'response.output_item.done') {
      const id = text(ev.response_id);
      if (!id || id !== backendId || backendInterrupted) return;
      const item = record(ev.item);
      if (text(item.type) !== 'function_call') return;
      const name = text(item.name);
      let result: Record<string, unknown>;
      try { result = await o.onTool(name, item.arguments); } catch (e) { result = { status: 'failed', reason: (e as Error).message }; }
      if (closed || closing || backendInterrupted || id !== backendId) return;
      o.onEvent({ type: 'trace', kind: 'tool', data: { name, args: item.arguments, result } });
      send({ type: 'response.item.create', item: { type: 'function_call_output', call_id: text(item.call_id), output: JSON.stringify(result) } });
      send({ type: 'response.create' });
    }
  };

  let begun: (() => void) | undefined;
  const begin = new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('The examiner did not join within 20 seconds.')), 20000);
    begun = () => { clearTimeout(timeout); resolve(); };
    channel.onerror = () => { clearTimeout(timeout); reject(new Error('The voice channel failed.')); };
    channel.onclose = () => { clearTimeout(timeout); reject(new Error('The voice channel closed.')); if (!closing) { o.onEvent({ type: 'dropped', why: 'the voice channel closed' }); closePeer(); } };
  });
  begin.catch(() => {});

  channel.onmessage = (e) => {
    if (closed || closing) return;
    let event: Record<string, unknown>;
    try { event = record(JSON.parse(String(e.data))); } catch { return; }
    const kind = text(event.type);
    if (kind === 'session.started') { begun?.(); o.onEvent({ type: 'started' }); }
    else if (kind === 'session.input_transcript.delta') {
      const piece = text(event.delta);
      if (!piece) return;
      if (speaking) {
        clearTimeout(speakTimer); speaking = false;
        o.onEvent({ type: 'said', text: '', final: true, replace: true });
        o.onEvent({ type: 'state', state: 'listening' });
      }
      backendInterrupted = true;
      speechFloor = interval(event) ? Math.max(Number.isFinite(speechFloor) ? speechFloor : 0, event.end_ms as number) : Infinity;
      heard += piece;
      o.onEvent({ type: 'heard', text: piece, final: false });
      if (heardTimer) clearTimeout(heardTimer);
      heardTimer = later(flushHeard, 1500); // a pause inside a sentence ("85… percent") must not split it
    } else if (kind === 'session.output_transcript.delta') {
      if (!interval(event) || (event.start_ms as number) < speechFloor) return;
      const piece = text(event.delta);
      if (!piece) return;
      speechFloor = event.end_ms as number;
      if (heard) flushHeard();
      if (!speaking) { speaking = true; o.onEvent({ type: 'state', state: 'speaking' }); }
      o.onEvent({ type: 'said', text: piece, final: false });
      if (speakTimer) clearTimeout(speakTimer);
      speakTimer = later(() => { speaking = false; o.onEvent({ type: 'said', text: '', final: true }); o.onEvent({ type: 'state', state: 'listening' }); }, 1400);
    } else if (kind === 'response.event') void backend(record(event.event));
    else if (kind === 'session.delegation.created') o.onEvent({ type: 'trace', kind: 'delegation', data: { target: text(event.target) } });
    else if (kind === 'session.usage.updated') o.onEvent({ type: 'trace', kind: 'usage', data: event.usage });
    else if (kind === 'session.closed') { if (!closing) o.onEvent({ type: 'dropped', why: `the session closed${text(event.reason) ? ` (${text(event.reason).slice(0, 80)})` : ''}` }); closePeer(); }
    else if (kind === 'error') {
      const err = record(event.error);
      const said = text(err.message).replace(/\s+/g, ' ');
      if (/no credits|insufficient[_ ]quota|billing/i.test(`${text(err.code)} ${said}`)) o.onEvent({ type: 'error', message: 'The OpenAI account has no credit left, so the examiner’s helper cannot act on screen. Add credit at platform.openai.com › Billing.' });
      else o.onEvent({ type: 'error', message: `The examiner reported a problem: ${said.slice(0, 160) || text(err.code) || 'no detail'}` });
    }
  };

  try {
    peer.ontrack = (e) => { audio.srcObject = e.streams[0]; void audio.play().catch(() => o.onEvent({ type: 'error', message: 'The browser blocked the examiner’s audio. Click anywhere on the page.' })); };
    peer.onconnectionstatechange = () => {
      const st = peer.connectionState;
      if (st === 'connected') { clearTimeout(dropTimer); return; }
      if (st === 'disconnected') { clearTimeout(dropTimer); dropTimer = setTimeout(() => { if (peer.connectionState !== 'connected' && !closing) o.onEvent({ type: 'dropped', why: 'the connection did not come back' }); }, 5000); return; }
      if ((st === 'failed' || st === 'closed') && !closing) o.onEvent({ type: 'dropped', why: `the connection ${st}` });
    };
    stream = await microphone(o.micDeviceId);
    stream.getTracks().forEach((t) => peer.addTrack(t, stream!));
    stopMeter = meter(stream, (level) => o.onEvent({ type: 'level', level }));
    const offer = await peer.createOffer();
    await peer.setLocalDescription(offer);
    await iceGathered(peer);
    const res = await fetch('/api/live/session', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sdp: peer.localDescription?.sdp ?? offer.sdp, voice: o.instructions.voice, backend: o.instructions.backend, tools: o.tools, history: [...o.history, ...(o.greet ? [o.instructions.greeting] : [])] }),
    });
    const answer = await res.json();
    if (!res.ok) throw new Error(answer.error ?? 'The examiner could not start.');
    await peer.setRemoteDescription({ type: 'answer', sdp: answer.sdp });
    await begin;
    // The voice waits for a turn before speaking; tell it the participant is here so it opens the call.
    if (o.greet) send({ type: 'session.commentary.append', delegation_id: null, content: '[Event] They have joined the call and are waiting for you to start.' });
  } catch (e) { closePeer(); throw e; }

  return {
    streams: () => ({ mic: stream, remote: (audio.srcObject as MediaStream) ?? undefined }),
    stop,
    setMuted(m) { stream?.getAudioTracks().forEach((t) => { t.enabled = !m; }); send({ type: m ? 'session.input_audio.mute' : 'session.input_audio.unmute' }); },
    context(t) { send({ type: 'session.thinking.append', delegation_id: null, content: t }); },
    event(t) { send({ type: 'session.commentary.append', delegation_id: null, content: t.startsWith('[Event]') ? t : `[Event] ${t}` }); },
    directive(t) { speechFloor = Infinity; backendInterrupted = true; clearTimeout(speakTimer); quiet(t); },
    type(t) { send({ type: 'response.item.create', item: { type: 'message', role: 'user', content: [{ type: 'input_text', text: t }] } }); send({ type: 'response.create' }); },
  };
}
