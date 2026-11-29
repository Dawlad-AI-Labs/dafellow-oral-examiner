// Realtime (gpt-realtime-2.1): one speech-to-speech model that calls the screen tools itself, so a circle
// can land in the same breath as the question. The server mints a one-minute browser credential.
import { iceGathered, meter, microphone, record, text } from './media';
import type { VoiceSession, VoiceStart } from './types';

export async function startRealtime(o: VoiceStart): Promise<VoiceSession> {
  const minted = await fetch('/api/realtime/secret', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ instructions: o.instructions.single, tools: o.tools }) });
  const grant = await minted.json();
  if (!minted.ok) throw new Error(grant.error ?? 'The examiner could not start.');

  const peer = new RTCPeerConnection();
  const audio = document.createElement('audio');
  audio.autoplay = true;
  const channel = peer.createDataChannel('oai-events');
  let stream: MediaStream | undefined, stopMeter = () => {}, closed = false, closing = false;
  let interrupted = false;
  let responseId = '', transcriptDone = false;
  const current = (id: unknown) => !!responseId && text(id) === responseId;
  let responding = false, calledTools = false, queued: string[] = [];
  let dropTimer: ReturnType<typeof setTimeout> | undefined;
  const send = (v: Record<string, unknown>) => { if (channel.readyState === 'open') channel.send(JSON.stringify(v)); };
  const system = (t: string) => send({ type: 'conversation.item.create', item: { type: 'message', role: 'system', content: [{ type: 'input_text', text: t }] } });
  const respond = () => { if (responding) return; responding = true; send({ type: 'response.create' }); };
  const closePeer = () => {
    if (closed) return;
    closed = true; clearTimeout(dropTimer);
    stopMeter(); stream?.getTracks().forEach((t) => t.stop());
    try { channel.close(); } catch { /* closed */ }
    peer.close(); audio.pause(); audio.srcObject = null;
  };

  let opened: (() => void) | undefined;
  const ready = new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('The examiner did not join within 20 seconds.')), 20000);
    opened = () => { clearTimeout(timeout); resolve(); };
    channel.onerror = () => { clearTimeout(timeout); reject(new Error('The voice channel failed.')); };
  });
  ready.catch(() => {});
  channel.onopen = () => opened?.();
  channel.onclose = () => { if (!closing) o.onEvent({ type: 'dropped', why: 'the voice channel closed' }); closePeer(); };

  channel.onmessage = async (e) => {
    if (closed || closing) return;
    let ev: Record<string, unknown>;
    try { ev = record(JSON.parse(String(e.data))); } catch { return; }
    const kind = text(ev.type);
    switch (kind) {
      case 'session.created': o.onEvent({ type: 'started' }); break;
      case 'input_audio_buffer.speech_started':
        interrupted = true;
        o.onEvent({ type: 'said', text: '', final: true, replace: true });
        o.onEvent({ type: 'state', state: 'listening' }); break;
      case 'conversation.item.input_audio_transcription.delta': o.onEvent({ type: 'heard', text: text(ev.delta), final: false }); break;
      case 'conversation.item.input_audio_transcription.completed': o.onEvent({ type: 'heard', text: text(ev.transcript), final: true }); break;
      case 'response.created': responseId = text(record(ev.response).id); transcriptDone = false; interrupted = false; responding = true; calledTools = false; o.onEvent({ type: 'state', state: 'thinking' }); break;
      case 'response.output_audio_transcript.delta': if (transcriptDone || interrupted || !current(ev.response_id)) break; o.onEvent({ type: 'said', text: text(ev.delta), final: false }); break;
      case 'response.output_audio_transcript.done': if (transcriptDone || interrupted || !current(ev.response_id)) break; transcriptDone = true; o.onEvent({ type: 'said', text: '', final: true }); break;
      case 'output_audio_buffer.started': if (interrupted || !current(ev.response_id)) break; o.onEvent({ type: 'state', state: 'speaking' }); break;
      case 'output_audio_buffer.stopped': if (!current(ev.response_id)) break; o.onEvent({ type: 'state', state: 'listening' }); break;
      case 'output_audio_buffer.cleared':
        interrupted = true; o.onEvent({ type: 'said', text: '', final: true, replace: true }); break;
      case 'response.function_call_arguments.done': {
        if (interrupted || !current(ev.response_id)) break;
        const name = text(ev.name);
        calledTools = true;
        let result: Record<string, unknown>;
        try { result = await o.onTool(name, ev.arguments); } catch (err) { result = { status: 'failed', reason: (err as Error).message }; }
        if (closed || closing || interrupted || !current(ev.response_id)) break;
        o.onEvent({ type: 'trace', kind: 'tool', data: { name, args: ev.arguments, result } });
        send({ type: 'conversation.item.create', item: { type: 'function_call_output', call_id: text(ev.call_id), output: JSON.stringify(result) } });
        break;
      }
      case 'response.done': {
        if (!current(record(ev.response).id)) break;
        responding = false;
        const status = text(record(ev.response).status);
        if (status !== 'completed' && !interrupted) { interrupted = true; o.onEvent({ type: 'said', text: '', final: true, replace: true }); }
        if (queued.length) { queued.forEach(system); queued = []; respond(); }
        else if (calledTools && status === 'completed') respond(); // let it carry on speaking after its own tool calls
        break;
      }
      case 'error': {
        const err = record(ev.error);
        if (text(err.code) === 'conversation_already_has_active_response') break;
        o.onEvent({ type: 'error', message: `The examiner reported a problem: ${text(err.message).slice(0, 160) || text(err.code)}` });
        break;
      }
    }
  };

  try {
    peer.ontrack = (ev) => { audio.srcObject = ev.streams[0]; void audio.play().catch(() => o.onEvent({ type: 'error', message: 'The browser blocked the examiner’s audio. Click anywhere on the page.' })); };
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
    const res = await fetch('https://api.openai.com/v1/realtime/calls', { method: 'POST', headers: { Authorization: `Bearer ${grant.token}`, 'Content-Type': 'application/sdp' }, body: peer.localDescription?.sdp ?? offer.sdp });
    const answer = await res.text();
    if (!res.ok) throw new Error(`The examiner could not connect (${res.status}).`);
    await peer.setRemoteDescription({ type: 'answer', sdp: answer });
    await ready;
    o.history.forEach(system);
    if (o.greet) { system(o.instructions.greeting); respond(); }
  } catch (e) { closePeer(); throw e; }

  return {
    streams: () => ({ mic: stream, remote: (audio.srcObject as MediaStream) ?? undefined }),
    stop() { if (closed || closing) return; closing = true; closePeer(); },
    setMuted(m) { stream?.getAudioTracks().forEach((t) => { t.enabled = !m; }); },
    context(t) { system(t); },
    event(t) { const line = t.startsWith('[Event]') ? t : `[Event] ${t}`; if (responding) queued.push(line); else { system(line); respond(); } },
    directive(t) { interrupted = true; send({ type: 'response.cancel' }); send({ type: 'output_audio_buffer.clear' }); system(t); },
    type(t) { interrupted = true; send({ type: 'conversation.item.create', item: { type: 'message', role: 'user', content: [{ type: 'input_text', text: t }] } }); respond(); },
  };
}
