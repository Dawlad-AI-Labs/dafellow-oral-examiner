// Lab aid: a synthetic student talks to the examiner by voice, so a whole exam can run without a person.
// Add `sim=<persona>` to a call route (#/prof/exam?sim=shaky, #/student/call?sim=strong); personas are in
// student-personas.ts. After each thing the examiner finishes saying, a fast model writes the student's reply from
// the persona, the slide on screen and the conversation so far; speech synthesis speaks it into the call's input,
// so the examiner hears it exactly as it would hear a microphone. Every line goes into the session log (kind
// "sim_line"). Needs OPENAI_API_KEY (reply + speech) and makes paid calls. `&tts=phonic` uses Phonic's voice instead.
import { call, getStageDoc } from '../engine/call';
import { pageText } from '../engine/document';
import { api } from '../engine/look';
import { slog } from '../engine/sessionlog';
import { PERSONAS } from './student-personas';

const MAX_TURNS = 30;

/** The persona named in the route's query, if any. */
export function simPersona(): string | undefined {
  const id = new URLSearchParams(location.hash.split('?')[1] ?? '').get('sim') ?? undefined;
  return id && PERSONAS[id] ? id : undefined;
}

let stop: (() => void) | undefined;

async function speak(text: string): Promise<ArrayBuffer> {
  const phonic = new URLSearchParams(location.hash.split('?')[1] ?? '').get('tts') === 'phonic';
  const res = await fetch(phonic ? '/api/phonic/tts' : '/api/speech', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, voice: phonic ? 'landon' : 'ash' }) });
  if (!res.ok) throw new Error('The synthetic voice could not speak.');
  return res.arrayBuffer();
}

/** Start the synthetic student; returns the stream to use as the call's microphone. */
export async function startStudentSim(personaId: string): Promise<MediaStream> {
  stop?.();
  const persona = PERSONAS[personaId];
  const ctx = new AudioContext();
  const dest = ctx.createMediaStreamDestination();
  let answered = 0, busy = false, turns = 0, closed = false;

  const reply = async () => {
    busy = true;
    try {
      await new Promise((r) => setTimeout(r, 700 + Math.random() * 600));
      const s = call.get();
      if (closed || s.status === 'ended') return;
      const lines = s.ledger.filter((l) => l.kind === 'said' || l.kind === 'heard').slice(-14).map((l) => `${l.kind === 'said' ? 'EXAMINER' : 'YOU'}: ${l.text}`).join('\n');
      const doc = getStageDoc();
      const screen = doc && s.surface === 'deck' ? `ON YOUR SCREEN: slide ${s.page} of ${doc.pages.length}:\n${pageText(doc, s.page).slice(0, 1500)}` : 'Nothing is shared on screen.';
      turns++;
      const { json } = await api<{ json: { line: string } }>('/api/respond', {
        effort: 'low',
        instructions: `You are role-playing a student sitting an oral exam about their own deck, on a voice call with an AI examiner. ${persona.brief}
Speak as a real student would: natural spoken sentences, never a list, never mention that you are role-playing. Reply only with your next words.${turns >= MAX_TURNS ? ' You have been on this call long enough: say you need to go now.' : ''}`,
        input: `${screen}\nTHE CALL SO FAR:\n${lines || '(the examiner has not spoken yet)'}`,
        schema: { name: 'line', schema: { type: 'object', additionalProperties: false, required: ['line'], properties: { line: { type: 'string' } } } },
      });
      if (closed || !json.line.trim()) return;
      slog('sim_line', { persona: personaId, line: json.line });
      const buf = await ctx.decodeAudioData(await speak(json.line));
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(dest);
      if (ctx.state === 'suspended') await ctx.resume();
      src.start();
      await new Promise((r) => { src.onended = r; });
    } catch (e) {
      slog('sim_failed', { error: (e as Error).message });
    } finally {
      answered = call.get().ledger.filter((l) => l.kind === 'said').length;
      busy = false;
    }
  };

  const unsub = call.subscribe(() => {
    const s = call.get();
    if (s.status === 'ended') { stop?.(); return; }
    const said = s.ledger.filter((l) => l.kind === 'said').length;
    if (!busy && s.examiner === 'listening' && said > answered) void reply();
  });
  stop = () => { closed = true; unsub(); stop = undefined; void ctx.close().catch(() => {}); };
  return dest.stream;
}
