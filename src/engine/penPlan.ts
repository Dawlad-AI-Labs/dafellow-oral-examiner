// The pen director's pure half: what the model is asked, how its answer is checked, and when to ask at all.
// No network, no DOM, no stores, so every rule here can be tested offline. director.ts wires it to the call.
import type { Mark, LedgerEntry, Question } from './records.ts';
import { resolveTarget, type DocData } from './targets.ts';

export type PenPlan = {
  slide: number | null;
  action: 'circle' | 'underline' | 'point' | 'none';
  targets: string[];
  note: string | null;
  question: { index: number; status: 'current' | 'done' } | null;
  board: { open: boolean; title: string | null; subtitle: string | null; bars: { label: string; segments: { label: string; value: number }[] }[] | null; math: string[] | null; flow: string[] | null; circle: string | null } | null;
  /** Set when the model's answer was malformed and the whole plan was turned into "do nothing". */
  rejected?: string;
};

const nullable = (t: unknown) => ({ anyOf: [t, { type: 'null' }] });
export const PEN_SCHEMA = {
  name: 'pen',
  schema: {
    type: 'object', additionalProperties: false, required: ['slide', 'action', 'targets', 'note', 'question', 'board'],
    properties: {
      slide: nullable({ type: 'integer' }),
      action: { type: 'string', enum: ['circle', 'underline', 'point', 'none'] },
      targets: { type: 'array', items: { type: 'string' }, maxItems: 4 },
      note: nullable({ type: 'string' }),
      question: nullable({ type: 'object', additionalProperties: false, required: ['index', 'status'], properties: { index: { type: 'integer' }, status: { type: 'string', enum: ['current', 'done'] } } }),
      board: nullable({
        type: 'object', additionalProperties: false, required: ['open', 'title', 'subtitle', 'bars', 'math', 'flow', 'circle'],
        properties: {
          open: { type: 'boolean' }, title: nullable({ type: 'string' }), subtitle: nullable({ type: 'string' }),
          bars: nullable({ type: 'array', maxItems: 3, items: { type: 'object', additionalProperties: false, required: ['label', 'segments'], properties: { label: { type: 'string' }, segments: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['label', 'value'], properties: { label: { type: 'string' }, value: { type: 'number' } } } } } } }),
          math: nullable({ type: 'array', maxItems: 4, items: { type: 'string' } }),
          flow: nullable({ type: 'array', maxItems: 4, items: { type: 'string' } }),
          circle: nullable({ type: 'string' }),
        },
      }),
    },
  },
};

export const PEN_RULES = `You hold the examiner's pen in a spoken conversation about a shared document (slides, a paper, a report, code, a case, any kind of work). You see what the examiner is saying right now. Decide what should be on screen so the student's eyes are already on the thing the examiner is talking about.
- slide: the page that should be on screen for this sentence, or null to stay. Always null when MOVING PAGES says they move the pages.
- action: circle ONE number or short phrase the sentence is about: the smallest thing that carries the point, never a whole sentence. underline 2–4 separate things when the examiner goes through several in turn (they get numbered in the order given). point when it says "this one here" about something already marked. none for small talk, greetings, encouragement, a follow-up about something already marked, while the student is presenting, or anything not on the page.
- targets: the exact words of the smallest thing, copied from one block, so only that part is marked. Use a block id like "9.18" only when the whole block is the thing. Never paraphrase or join words from different blocks.
- note: at most 3 handwritten words beside the circle, only when the examiner changes an assumption, else null.
- question: when this sentence starts one of the planned points, {index, status: "current"}; when it clearly wraps one up, {index, status: "done"}; else null. Use the plan's numbering.
- board: when the examiner changes an assumption and asks them to work something out, open the shared board (open true) with the question as title, what changed as subtitle, and before/after bars only if the comparison is numerical and both sets of numbers are on the page or already said. When the student states working while the board is open, add it as math lines exactly as they said it, and a flow of boxes if they go step by step. Otherwise null.
Mark only what the examiner is asking them to look at right now. Reacting, agreeing, summarising what they said, or asking a general question is action none. Do as little as needed; if the right thing is already marked, do nothing.`;


export type PenContextInput = {
  spoken: string;
  who: 'examiner' | 'student';
  doc?: DocData;
  page: number;
  surface: 'deck' | 'board' | 'none';
  boardText: string;
  marks: Mark[];
  questions: (Question & { status: string })[];
  ledger: LedgerEntry[];
  theyMovePages: boolean;
};

/** The text the pen model reads: what is being said, the page's block map, what is already marked, the plan. */
export function buildPenContext(i: PenContextInput): string {
  const { doc, page } = i;
  const map = doc?.pages[page - 1] ? doc.pages[page - 1].rows.map((r) => r.map((b) => `[${b.id}] "${b.text}"`).join('  ')).join('\n') : '';
  const others = doc ? doc.pages.map((p) => `${p.n}: ${p.blocks.slice(0, 6).map((b) => b.text).join(' · ').slice(0, 110)}`).join('\n') : '';
  const marked = i.marks.filter((m) => m.author === 'examiner' && m.surface === `deck:${page}` && m.text).map((m) => `${m.kind} “${m.text}”`).slice(-4).join('; ') || 'nothing';
  const plan = i.questions.map((q, n) => `${n + 1}. [${q.status}] ${q.title}: ${q.intent}`).join('\n');
  const lastStudent = [...i.ledger].reverse().find((l) => l.kind === 'heard')?.text ?? '';
  return `MOVING PAGES: ${i.theyMovePages ? 'they move the pages (never change the page)' : 'either of you may'}
${i.who === 'examiner' ? 'THE EXAMINER IS SAYING' : 'THE STUDENT JUST SAID'}: «${i.spoken}»
${i.who === 'examiner' && lastStudent ? `The student had just said: «${lastStudent}»\n` : ''}ON SCREEN: ${i.surface === 'board' ? `the shared board\n${i.boardText}` : `slide ${page}`}
ALREADY MARKED on this slide: ${marked}
PLAN:\n${plan}
SLIDE ${page} MAP (rows):\n${map}
ALL SLIDES (first words):\n${others}`;
}

/** When to ask the pen model about an utterance: at a question mark (text runs ahead of the audio), once the
 * sentence is long, or at its end if it has at least three words. */
export function shouldPlan(text: string, final: boolean): boolean {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return /[?]/.test(text) || words >= 22 || (final && words >= 3);
}

const ACTIONS = new Set(['circle', 'underline', 'point', 'none']);

const NONE: PenPlan = { slide: null, action: 'none', targets: [], note: null, question: null, board: null };
const isStr = (v: unknown): v is string => typeof v === 'string';
const strOrNull = (v: unknown) => v === null || v === undefined || isStr(v);
const strList = (v: unknown) => v === null || v === undefined || (Array.isArray(v) && v.every(isStr));

/** Why a board field is malformed, or null when it is fine. */
function badBoard(b: unknown): string | null {
  if (b === null || b === undefined) return null;
  if (typeof b !== 'object' || Array.isArray(b)) return 'board is not an object';
  const o = b as Record<string, unknown>;
  if (typeof o.open !== 'boolean') return 'board.open is not true/false';
  if (!strOrNull(o.title) || !strOrNull(o.subtitle) || !strOrNull(o.circle)) return 'a board text field is not text';
  if (!strList(o.math) || !strList(o.flow)) return 'board math or flow is not a list of text';
  if (o.bars !== null && o.bars !== undefined) {
    const ok = Array.isArray(o.bars) && o.bars.every((r) => r && typeof r === 'object' && isStr((r as { label?: unknown }).label) && Array.isArray((r as { segments?: unknown }).segments)
      && ((r as { segments: unknown[] }).segments).every((g) => g && typeof g === 'object' && isStr((g as { label?: unknown }).label) && typeof (g as { value?: unknown }).value === 'number' && Number.isFinite((g as { value: number }).value)));
    if (!ok) return 'board.bars is malformed';
  }
  return null;
}

/** Why the model's answer is malformed as a whole, or null. Any malformed field rejects the WHOLE plan, so a broken
 * answer can never half-apply (turn the page or move the question list without the mark it was meant to go with).
 * The server already asks for strict JSON-schema output; this is the second line, checked at run time. */
export function rejectPlan(raw: unknown, pageCount: number): string | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return 'not an object';
  const r = raw as Record<string, unknown>;
  if (r.action !== undefined && !(isStr(r.action) && ACTIONS.has(r.action))) return `unknown action ${JSON.stringify(r.action)}`;
  if (r.targets !== undefined && !(Array.isArray(r.targets) && r.targets.every(isStr))) return 'targets is not a list of text';
  if (r.slide !== undefined && r.slide !== null && !(typeof r.slide === 'number' && Number.isInteger(r.slide) && r.slide >= 1 && r.slide <= pageCount)) return `slide ${JSON.stringify(r.slide)} does not exist`;
  if (!strOrNull(r.note)) return 'note is not text';
  if (r.question !== undefined && r.question !== null) {
    const q = r.question as { index?: unknown; status?: unknown };
    if (typeof q !== 'object' || !(typeof q.index === 'number' && Number.isInteger(q.index)) || !(q.status === 'current' || q.status === 'done')) return 'question is malformed';
  }
  return badBoard(r.board);
}

/** Reads the model's answer. A malformed answer becomes a whole "do nothing" plan (with the reason), never a thrown
 * error mid-call and never a partial plan. A well-formed one is trimmed: blank targets dropped, at most 4, note at most 3 words. */
export function normalizePlan(raw: unknown, pageCount: number): PenPlan {
  const why = rejectPlan(raw, pageCount);
  if (why) return { ...NONE, rejected: why };
  const r = raw as Record<string, unknown>;
  const targets = Array.isArray(r.targets) ? (r.targets as string[]).filter((t) => !!t.trim()).slice(0, 4) : [];
  const action = (isStr(r.action) ? r.action : 'none') as PenPlan['action'];
  const slide = typeof r.slide === 'number' ? r.slide : null;
  const q = r.question as { index: number; status: 'current' | 'done' } | null | undefined;
  const note = isStr(r.note) && r.note.trim() ? r.note.trim().split(/\s+/).slice(0, 3).join(' ') : null;
  return { slide, action: targets.length ? action : 'none', targets, note, question: q ? { index: q.index, status: q.status } : null, board: (r.board as PenPlan['board']) ?? null };
}

/** Never mark again what is already marked on this slide: keep only targets with no examiner mark within 8 units. */
export function freshTargets(doc: DocData, marks: Mark[], targets: string[], page: number): string[] {
  const mine = marks.filter((m) => m.author === 'examiner' && m.surface === `deck:${page}` && m.box);
  return targets.filter((t) => {
    const r = resolveTarget(doc, /^\d+\.\d+/.test(t) ? { ref: t } : { text: t }, page);
    return 'error' in r || !mine.some((m) => Math.abs(m.box!.x - r.box.x) < 8 && Math.abs(m.box!.y - r.box.y) < 8);
  });
}
