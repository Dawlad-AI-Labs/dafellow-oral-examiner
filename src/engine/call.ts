// The live call: one store for what everyone sees (captions, the stage, the ink, the questions, the clock)
// and the ledger that becomes the evidence afterwards. Voice adapters write into it; screens read it.
import { createStore, useSlice, uid } from './store';
import type { Author, LedgerEntry, LedgerKind, Mark, Question } from './records';
import { emptyBoard, type BoardState } from './board';
import type { Doc } from './document';
import { slog } from './sessionlog';
import { formatClock } from './time';

export type CallMode = 'teach' | 'exam' | 'meeting';
export type CallStatus = 'idle' | 'connecting' | 'live' | 'paused' | 'reconnecting' | 'ended' | 'error';
export type Caption = { who: Author; text: string; final: boolean; at: number };
export type PenTool = 'off' | 'pointer' | 'pen' | 'highlighter' | 'text';

export type CallState = {
  mode: CallMode;
  status: CallStatus;
  error?: string;
  /** Wall-clock ms when the call started, and ms spent paused (reconnecting, a person asked for). */
  startedAt: number;
  pausedMs: number;
  pausedSince?: number;
  examiner: 'listening' | 'thinking' | 'speaking';
  micLevel: number;
  muted: boolean;
  captionsOn: boolean;
  captions: Caption[];
  surface: 'deck' | 'board' | 'none';
  page: number;
  marks: Mark[];
  board: BoardState;
  cursor?: { surface: string; x: number; y: number; at: number };
  questions: (Question & { status: 'todo' | 'current' | 'done' })[];
  hand: boolean;
  pen: PenTool;
  penColor: string;
  ledger: LedgerEntry[];
  /** Ink the student added that the examiner has not been told about yet. */
  unseenInk: number;
  /** Practice round: the professor is playing a student; steppedOut while they speak as the professor. */
  practice?: boolean;
  steppedOut?: boolean;
  rejoinBy?: number;
};

const initial = (): CallState => ({
  mode: 'exam', status: 'idle', startedAt: 0, pausedMs: 0, examiner: 'listening', micLevel: 0, muted: false, captionsOn: true,
  captions: [], surface: 'none', page: 1, marks: [], board: emptyBoard(), questions: [], hand: false, pen: 'off', penColor: '', ledger: [], unseenInk: 0,
});

export const call = createStore<CallState>(initial());
let generation = 0;
export const invalidateScreenWork = () => { generation++; };
export const callGeneration = () => generation;
let previous = call.get();
call.subscribe(() => {
  const next = call.get();
  if (next.status !== previous.status || next.pausedSince !== previous.pausedSince || next.page !== previous.page || next.steppedOut !== previous.steppedOut) generation++;
  previous = next;
});
export const useCall = <R,>(select: (s: CallState) => R) => useSlice(call, select);

/** The document on stage. Kept outside the store: it holds a live pdf.js object. */
let stageDoc: Doc | undefined;
export const setStageDoc = (doc: Doc | undefined) => { generation++; stageDoc = doc; };
export const getStageDoc = () => stageDoc;

export function resetCall(mode: CallMode, questions: Question[]) {
  generation++;
  call.set({ ...initial(), mode, questions: questions.map((q, i) => ({ ...q, status: i === 0 ? 'current' : 'todo' })) });
}

/** Call time: ms since start, not counting pauses. Stops while paused. */
export function callTime(s: CallState = call.get(), now = Date.now()): number {
  if (!s.startedAt) return 0;
  const paused = s.pausedMs + (s.pausedSince ? now - s.pausedSince : 0);
  return Math.max(0, now - s.startedAt - paused);
}

export function log(kind: LedgerKind, text: string, who?: Author, data?: Record<string, unknown>, t = callTime()) {
  const entry: LedgerEntry = { t, kind, who, text, data };
  call.set((s) => ({ ledger: [...s.ledger, entry].sort((a, b) => a.t - b.t) }));
  slog('ledger', { entry });
  return entry;
}

/** Captions: the latest line per speaker; a partial line is replaced until it is final. */
export function caption(who: Author, text: string, final: boolean) {
  call.set((s) => {
    const list = [...s.captions];
    const last = list[list.length - 1];
    if (last && last.who === who && !last.final) list[list.length - 1] = { who, text: final ? last.text + text : last.text + text, final, at: last.at };
    else if (text) list.push({ who, text, final, at: Date.now() });
    else return {};
    return { captions: list.slice(-6) };
  });
}

export function addMark(mark: Omit<Mark, 'id' | 'at' | 'seed'> & { id?: string }): Mark {
  const full: Mark = { id: mark.id ?? uid('m'), at: callTime(), seed: Math.floor(Math.random() * 1e9), ...mark };
  call.set((s) => ({ marks: [...s.marks, full], unseenInk: full.author === 'examiner' ? s.unseenInk : s.unseenInk + 1 }));
  return full;
}

export function revealMark(id: string) {
  call.set((s) => ({ marks: s.marks.map((m) => (m.id === id && m.revealAt !== undefined ? { ...m, revealAt: undefined, at: callTime() } : m)) }));
}

export function pause(reason: 'reconnecting' | 'hand' | 'paused') {
  call.set((s) => (s.pausedSince ? {} : { pausedSince: Date.now(), status: reason === 'reconnecting' ? 'reconnecting' : s.status, hand: reason === 'hand' ? true : s.hand }));
  log('pause', reason);
}

export function resume() {
  call.set((s) => (s.pausedSince ? { pausedMs: s.pausedMs + (Date.now() - s.pausedSince), pausedSince: undefined, status: 'live', hand: false } : { status: 'live', hand: false }));
  log('resume', 'resumed');
}

export const useClock = () => {
  // Re-render every second while a call is running.
  return useSlice(call, (s) => s.status) && formatClock(callTime());
};

export { formatClock, formatClockPadded } from './time';

// Dev aid: the ledger as text, for headless checks (tools/shot.mjs).
if (typeof window !== 'undefined') (window as unknown as { __ledger: () => string }).__ledger = () => call.get().ledger.map((l) => `${formatClock(l.t)} ${l.kind} ${l.who ?? ''}: ${l.text.slice(0, 140)}`).join('\n');
if (typeof window !== 'undefined') (window as unknown as { __callState: () => unknown }).__callState = () => { const s = call.get(); return { status: s.status, error: s.error, examiner: s.examiner, captions: s.captions.slice(-2), marks: s.marks.length, page: s.page, startedAt: !!s.startedAt }; };
