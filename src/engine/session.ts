// Runs a call end to end: picks the voice, wires its events into the call store, executes its tools,
// tells it what changed on screen, survives a dropped connection, and saves the attempt at the end.
import { invalidateScreenWork } from './call';
import { call, caption, callTime, getStageDoc, log, pause, resetCall, resume, setStageDoc, type CallMode } from './call';
import { examInstructions, teachInstructions, type Instructions } from './instructions';
import { examTools, teachTools, runVoiceTool, syncReveals, examinerActing } from './tools';
import { examinerSaying, professorSaid, studentSaid, setDirectedActivity } from './director';

/** In an exam the pen director drives the slide, the marks and the question list; the voice keeps the acts that need its judgement. */
const VOICE_EXAM_TOOLS = new Set(['board', 'back_to_slides', 'write_note', 'clear_my_ink', 'note_moment', 'look_at_their_ink', 'end_exam']);
import { pageText, type Doc } from './document';
import { boardText } from './board';
import { startLive } from './voice/live';
import { startRealtime } from './voice/realtime';
import { startPhonic } from './voice/phonic';
import { phonicProfile } from './voiceSettings';
import type { VoiceSession } from './voice/types';
import type { Activity, Attempt, Person } from './records';
import { app, saveAttempt } from './app';
import { uid } from './store';
import { slog, slogAudio, slogBegin, slogEnd } from './sessionlog';
import { getUpload } from './app';
import { recordAdd, recordPause, recordResume, recordSave, recordStart, recordDiscard } from './recorder';

type Running = {
  voice?: VoiceSession & { conversationId?: () => string | undefined };
  /** Test harnesses (the synthetic student) can replace the microphone with their own stream. */
  custom?: { inputStream?: MediaStream };
  conversation?: string;
  mode: CallMode;
  activity: Activity;
  who: Person & { role: 'student' | 'trial' };
  doc?: Doc;
  instructions: Instructions;
  attemptId: string;
  spoken: string; // the examiner's current utterance, for speech-synced ink
  spokenAt?: number;
  utterance: number;
  heardFinal: string;
  heardAt?: number;
  inkTimer?: ReturnType<typeof setTimeout>;
  unsubscribe?: () => void;
};
let running: Running | undefined;

export type StartCall = { mode: CallMode; activity: Activity; who: Person & { role: 'student' | 'trial' }; doc?: Doc; micDeviceId?: string; custom?: Running['custom']; /** The page the shared document opens on (the plan's; 1 by default). */ startPage?: number };

export async function startCall(o: StartCall) {
  await endCall('restart');
  resetCall(o.mode, o.mode === 'exam' ? o.activity.questions : []);
  setStageDoc(o.doc);
  // The plan says where the material starts (page 1 unless the professor said otherwise); never the first question's page.
  const firstPage = o.doc ? Math.min(Math.max(1, o.startPage ?? 1), o.doc.pages.length) : 1;
  call.set({ status: 'connecting', surface: o.doc && o.mode === 'exam' ? 'deck' : 'none', page: firstPage });
  const instructions = (o.mode === 'exam' ? examInstructions(o.activity, o.who, o.doc, o.who.role === 'trial') : teachInstructions(o.activity, o.who, o.doc));
  running = { mode: o.mode, activity: o.activity, who: o.who, doc: o.doc, instructions, attemptId: uid('att'), spoken: '', heardFinal: '', utterance: 0, custom: o.custom };
  setDirectedActivity(o.activity);
  slogBegin(running.attemptId, () => callTime());
  slog('start', {
    mode: o.mode, voice: app.get().voice, who: o.who, doc: o.doc ? { name: o.doc.name, pages: o.doc.pages.length } : null,
    activity: { id: o.activity.id, title: o.activity.title, defend: o.activity.defend, owner: o.activity.owner.name, outcomes: o.activity.outcomes.filter((x) => x.chosen).map((x) => x.label), howToAsk: o.activity.howToAsk.map((n) => n.text), leaveAlone: o.activity.leaveAlone.map((n) => n.text), examples: o.activity.examples.map((n) => n.text), questions: o.activity.questions },
    userAgent: navigator.userAgent,
  });
  recordStart();
  lastTeach = undefined;
  await connect(o.micDeviceId, []);
}

async function connect(micDeviceId: string | undefined, recap: string[]) {
  const r = running;
  if (!r) return;
  const tools = (r.mode === 'exam' ? examTools.filter((t) => VOICE_EXAM_TOOLS.has(t.name)) : teachTools);
  const s = call.get();
  const onScreen = r.doc && s.surface === 'deck' ? `ON SCREEN NOW: slide ${s.page} of “${r.doc.name}”.\n${pageText(r.doc, s.page)}` : s.surface === 'board' ? `ON SCREEN NOW: the shared board.\n${boardText(s.board)}` : '';
  const history = [onScreen, ...recap].filter(Boolean);
  const voice = app.get().voice;
  const start = voice === 'realtime' ? startRealtime : voice === 'phonic' ? startPhonic : startLive;
  const t0 = performance.now();
  slog('connect', { voice, history, tools: tools.map((t) => t.name), instructions: voice === 'live' ? { voice: r.instructions.voice, backend: r.instructions.backend } : { single: r.instructions.single }, greeting: r.instructions.greeting, phonic: voice === 'phonic' ? { reconnectId: r.conversation } : undefined });
  try {
    r.voice = await start({
      // Phonic settings for this situation: a counted exam, a practice run or the teaching call.
      phonic: { session: r.attemptId, profile: phonicProfile(r.activity.counts === 'graded' ? 'counted' : r.mode === 'exam' ? 'practice' : 'meeting'), turnTaking: r.mode === 'exam' ? 'patient' : 'standard', ...(r.conversation ? { reconnectId: r.conversation } : {}) },
      instructions: r.instructions,
      tools,
      history,
      greet: true,
      micDeviceId,
      inputStream: r.custom?.inputStream,
      onTool: (name, args) => runVoiceTool(name, args),
      onEvent: (e) => {
        if (running !== r) return;
        switch (e.type) {
          case 'started': break;
          case 'state': call.set({ examiner: e.state }); break;
          case 'level': call.set({ micLevel: e.level }); break;
          case 'said':
            if (e.final) {
              // A cut-off turn (they interrupted) keeps only what was actually spoken.
              const full = e.replace ? e.text : r.spoken;
              if (e.replace) invalidateScreenWork();
              syncReveals(full);
              if (e.replace) call.set((st) => ({ captions: st.captions.map((c, i) => (i === st.captions.length - 1 && c.who === 'examiner' && !c.final ? { ...c, text: e.text } : c)) }));
              if (full.trim()) { if (!e.replace) examinerSaying(full, true, r.utterance); log('said', full.trim(), 'examiner', e.replace ? { cutOff: true } : undefined, r.spokenAt); caption('examiner', '', true); }
              r.spoken = ''; r.spokenAt = undefined; r.utterance++;
            }
            else { if (!r.spoken) r.spokenAt = callTime(); r.spoken += e.text; caption('examiner', e.text, false); examinerSaying(r.spoken, false, r.utterance); syncReveals(r.spoken); }
            break;
          case 'heard': {
            invalidateScreenWork();
            const who = r.who.role === 'student' ? 'student' : r.mode === 'teach' || r.mode === 'meeting' ? 'professor' : 'student';
            // Transcription invents words from silence or noise; drop lines with no letters or digits we can read.
            if (e.final && !/[A-Za-z0-9]{2}/.test(e.text)) { r.heardAt = undefined; call.set((st) => ({ captions: st.captions.filter((c, i) => !(i === st.captions.length - 1 && c.who !== 'examiner' && !c.final)) })); break; }
            if (e.final) { if (e.text.trim()) { log('heard', e.text.trim(), who, undefined, r.heardAt); replaceCaption(who, e.text.trim()); studentSaid(e.text.trim()); professorSaid(e.text.trim()); } r.heardAt = undefined; }
            else { if (r.heardAt === undefined) r.heardAt = callTime(); caption(who, e.text, false); }
            break;
          }
          case 'dropped': onDropped(e.why); break;
          case 'ended': invalidateScreenWork(); void endCall('finished'); break;
          case 'error': invalidateScreenWork(); log('error', e.message); call.set({ error: e.message }); break;
          case 'trace':
            if (e.kind === 'tool') console.debug('[tool]', e.data);
            if (e.kind === 'conversation') r.conversation = (e.data as { id?: string })?.id;
            slog(e.kind === 'tool' ? 'tool' : e.kind, { data: e.data });
            break;
        }
      },
    });
    if (running !== r) { r.voice.stop(); return; }
    // The examiner's audio track arrives a moment after the session starts.
    const voice = r.voice;
    recordAdd(voice.streams().mic);
    const addRemote = (tries: number) => { const remote = voice.streams().remote; if (remote) recordAdd(remote); else if (tries > 0) setTimeout(() => addRemote(tries - 1), 300); };
    addRemote(20);
    recordResume();
    slog('connected', { ms: Math.round(performance.now() - t0) });
    if (!call.get().startedAt) { call.set({ startedAt: Date.now() }); if (r.doc && call.get().surface === 'deck') log('slide', `Slide ${call.get().page}`, 'examiner', { page: call.get().page, opening: true }); }
    if (call.get().pausedSince) resume(); else call.set({ status: 'live', error: undefined });
    watchScreen(r);
  } catch (e) {
    slog('connect_failed', { ms: Math.round(performance.now() - t0), error: (e as Error).message });
    call.set({ status: call.get().startedAt ? 'reconnecting' : 'error', error: (e as Error).message });
  }
}

/** A participant line arrives in pieces; the final text replaces them. */
function replaceCaption(who: 'student' | 'professor', text: string) {
  call.set((s) => {
    const list = [...s.captions];
    const last = list[list.length - 1];
    if (last && last.who === who && !last.final) list[list.length - 1] = { who, text, final: true, at: Date.now() };
    else list.push({ who, text, final: true, at: Date.now() });
    return { captions: list.slice(-6) };
  });
}

/** Tell the examiner when the participant changes what is on screen or draws. */
function watchScreen(r: Running) {
  r.unsubscribe?.();
  let last = call.get();
  let inside = false;
  r.unsubscribe = call.subscribe(() => {
    // Logging below changes the store, which calls this again: handle each change once, never recursively.
    if (inside) return;
    const s = call.get(), prev = last;
    last = s;
    if (running !== r || !r.voice) return;
    inside = true;
    try {
      const theirs = !examinerActing();
      if (r.doc && (s.page !== prev.page || s.surface !== prev.surface) && theirs) {
        const mover = r.who.role === 'student' ? 'student' : 'professor';
        if (s.surface === 'deck') { log('slide', `Page ${s.page}`, mover, { page: s.page }); r.voice.event(`[Event] They moved to page ${s.page}.`); }
        r.voice.context(s.surface === 'deck' ? `ON SCREEN NOW: page ${s.page}.\n${pageText(r.doc, s.page)}` : `ON SCREEN NOW: the shared board.\n${boardText(s.board)}`);
      }
      if (s.unseenInk > prev.unseenInk) {
        clearTimeout(r.inkTimer);
        r.inkTimer = setTimeout(() => {
          if (running === r && call.get().unseenInk) r.voice?.event(`[Event] ${r.mode === 'exam' ? 'The student' : 'The professor'} just wrote or drew on the ${call.get().surface === 'board' ? 'board' : 'slide'}. Read it if it matters to what they are saying.`);
        }, 2200);
      }
      if (s.hand !== prev.hand) r.voice.event(s.hand ? `[Event] They asked for a person. It is recorded in the ledger for the professor to see afterwards; nobody is paged, so no one joins by themselves. The clock is paused. Tell them exactly that in a sentence or two, and ask whether they would like to wait, carry on, or stop here and arrange another time.` : '[Event] The clock is running again. Pick up where you left off.');
    } finally { inside = false; }
  });
}

function onDropped(why: string) {
  const r = running;
  if (!r) return;
  invalidateScreenWork();
  if (!call.get().startedAt) { r.voice?.stop(); r.voice = undefined; call.set({ status: 'error', error: 'The examiner could not join. Check your connection and try again.' }); return; }
  // Keep what the examiner had said before the drop as its own line, cut off.
  if (r.spoken.trim()) { log('said', r.spoken.trim() + ' …', 'examiner', { cutOff: true }, r.spokenAt); caption('examiner', '', true); }
  r.spoken = ''; r.spokenAt = undefined; r.utterance++;
  log('event', `Connection lost: ${why}`);
  r.unsubscribe?.();
  r.voice?.stop();
  r.voice = undefined;
  pause('reconnecting');
  recordPause();
  call.set({ status: 'reconnecting', rejoinBy: Date.now() + 10 * 60_000 });
}

/** "Try again": a fresh voice session that picks up where the call left off. */
export async function reconnect(micDeviceId?: string) {
  const r = running;
  if (!r) return;
  call.set({ error: undefined });
  const s = call.get();
  const said = s.ledger.filter((l) => l.kind === 'said' || l.kind === 'heard').slice(-8).map((l) => `${l.who === 'examiner' ? 'You' : 'They'}: ${l.text}`).join('\n');
  const current = s.questions.findIndex((q) => q.status === 'current');
  const recap = r.mode === 'exam'
    ? `You were cut off by a dropped connection and are reconnected now. The clock was paused and nothing counts against them. Last exchange:\n${said}\n${current >= 0 ? `You were on question ${current + 1}: ${s.questions[current].title}.` : ''}`
    : `You were cut off by a dropped connection and are reconnected now. Last exchange:\n${said}\nThe notes page still holds everything noted so far.`;
  r.instructions = { ...r.instructions, greeting: 'Welcome them back in one short sentence, say where you were, and repeat your last question briefly.' };
  await connect(micDeviceId, [recap]);
}

export function setMuted(muted: boolean) { running?.voice?.setMuted(muted); call.set({ muted }); }
export function askForPerson(on: boolean) { if (on) { log('event', 'They pressed “Ask for a person”', 'student'); pause('hand'); recordPause(); } else { resume(); recordResume(); } call.set({ hand: on }); }
export function typeToExaminer(text: string) { running?.voice?.type(text); }
export function examinerStop() { invalidateScreenWork(); running?.voice?.directive('They asked you to stop talking. Stop now and wait for them.'); }
/** Tell the voice something it should take into account (not respond to). */
export function tellVoice(text: string) { running?.voice?.context(text); }
/** Ask the voice to respond now, guided by an instruction (falls back to an event for voices without it). */
export function askVoice(text: string) { const v = running?.voice; if (!v) return; if (v.reply) v.reply(text); else v.event(text); }
/** Stop the examiner mid-sentence and give it an instruction. */
export function interruptVoice(text: string) { invalidateScreenWork(); running?.voice?.directive(text); }
export const runningAttemptId = () => running?.attemptId;

/** End the call. Saves an attempt for exams; returns it. */
export async function endCall(reason: 'left' | 'finished' | 'restart' | 'teach-done' | 'wrapped-up' = 'left'): Promise<Attempt | undefined> {
  const r = running;
  if (!r) return;
  invalidateScreenWork();
  running = undefined;
  clearTimeout(r.inkTimer);
  r.unsubscribe?.();
  r.voice?.stop();
  const s = call.get();
  if (s.pausedSince) resume();
  const durationMs = callTime();
  call.set({ status: 'ended', examiner: 'listening' });
  if (reason === 'restart') { recordDiscard(); slog('end', { reason }); await slogEnd(); return; }
  log('event', reason === 'left' ? 'They left the call' : 'The call ended');
  const final = call.get(); // before any await: a screen may reuse the store as soon as the call ends
  slog('end', { reason, durationMs, marks: final.marks.length, questions: final.questions.map((q) => ({ title: q.title, status: q.status })), board: final.board });
  const recordingId = await recordSave(`rec-${r.attemptId}`);
  await slogEnd();
  if (recordingId) void getUpload(recordingId).then((data) => data && slogAudio(r.attemptId, data, localStorage.getItem(`examiner.rec.${recordingId}`) ?? 'audio/webm'));
  if (r.mode !== 'exam') { lastTeach = { callMs: durationMs, recordingId }; return; }
  const attempt: Attempt = {
    id: r.attemptId, activityId: r.activity.id, who: r.who, startedAt: final.startedAt, endedAt: Date.now(), durationMs,
    ledger: final.ledger, marks: final.marks, board: final.board, recordingId,
  };
  saveAttempt(attempt);
  return attempt;
}

export const currentDoc = () => getStageDoc();

/** The teaching call that just ended: its length and recording, for the notes page's "made from" and "listen back". */
let lastTeach: { callMs: number; recordingId?: string } | undefined;
export const lastTeachCall = () => lastTeach;

// Dev aid: simulate a dropped connection (tools/shot.mjs, or the console) to check the reconnect and rejoin path.
if (typeof window !== 'undefined') (window as unknown as { __examinerDrop: () => void }).__examinerDrop = () => onDropped('simulated drop');
