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

/** Defensive reading of the model's answer: a malformed field becomes "do nothing", never a thrown error mid-call. */
export function normalizePlan(raw: unknown, pageCount: number): PenPlan {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const targets = Array.isArray(r.targets) ? r.targets.filter((t): t is string => typeof t === 'string' && !!t.trim()).slice(0, 4) : [];
  const action = (typeof r.action === 'string' && ACTIONS.has(r.action) ? r.action : 'none') as PenPlan['action'];
  const slide = typeof r.slide === 'number' && Number.isInteger(r.slide) && r.slide >= 1 && r.slide <= pageCount ? r.slide : null;
  const q = r.question as { index?: unknown; status?: unknown } | null | undefined;
  const question: PenPlan['question'] = q && typeof q.index === 'number' && (q.status === 'current' || q.status === 'done') ? { index: q.index, status: q.status } : null;
  const note = typeof r.note === 'string' && r.note.trim() ? r.note.trim().split(/\s+/).slice(0, 3).join(' ') : null;
  return { slide, action: targets.length ? action : 'none', targets, note, question, board: (r.board as PenPlan['board']) ?? null };
}

/** Never mark again what is already marked on this slide: keep only targets with no examiner mark within 8 units. */
export function freshTargets(doc: DocData, marks: Mark[], targets: string[], page: number): string[] {
  const mine = marks.filter((m) => m.author === 'examiner' && m.surface === `deck:${page}` && m.box);
  return targets.filter((t) => {
    const r = resolveTarget(doc, /^\d+\.\d+/.test(t) ? { ref: t } : { text: t }, page);
    return 'error' in r || !mine.some((m) => Math.abs(m.box!.x - r.box.x) < 8 && Math.abs(m.box!.y - r.box.y) < 8);
  });
}
