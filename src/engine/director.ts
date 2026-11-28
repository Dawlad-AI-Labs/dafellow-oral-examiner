// The pen director: makes "show before you ask" deterministic for any voice model.
// It reads the examiner's words as they stream (text arrives ahead of the audio), asks a fast model what the
// student should be looking at, and drives the screen through the same tools: the slide, a circle or numbered
// underlines on the thing being discussed, the question list, and the shared board when an assumption changes.
// Voice models proved unreliable at doing this themselves mid-conversation (both GPT-Live and Realtime asked
// good questions and drew nothing), so the screen no longer depends on their tool discipline.
import { call, getStageDoc } from './call';
import { resolveTarget } from './targets';
import { boardText } from './board';
import { runTool } from './tools';
import { api } from './look';
import { app } from './app';
import { slog } from './sessionlog';
import type { Activity } from './records';
import { helper } from './engineConfig';
import { voiceActedAt, setStudentMovesPages, studentMovesPages } from './tools';
import { answerTargets, buildPenContext, freshTargets, normalizePlan, shouldPlan, PEN_RULES, PEN_SCHEMA, type PenPlan } from './penPlan';

/** The session tells the director which activity is running. When the student moves the pages, the tools refuse
 * any mark that would turn the page (tools.ts onSlide), and the pen never asks for a page change. */
export const setDirectedActivity = (a: Activity | undefined) => { setStudentMovesPages(!!a?.studentMovesPages); };
const theyMovePages = studentMovesPages;
const nullable = (t: unknown) => ({ anyOf: [t, { type: 'null' }] });

let busy = false;
let triggeredFor = -1;

function context(spoken: string, who: 'examiner' | 'student') {
  const s = call.get();
  return buildPenContext({ spoken, who, doc: getStageDoc(), page: s.page, surface: s.surface, boardText: boardText(s.board), marks: s.marks, questions: s.questions, ledger: s.ledger, theyMovePages: theyMovePages() });
}

/** What the screen looked like when the pen was asked. A plan made for one screen is not applied to another. */
const snapshot = () => { const s = call.get(); return { page: s.page, surface: s.surface, mode: s.mode, status: s.status, doc: getStageDoc()?.id }; };
/** Why a finished plan no longer fits, or null if it still does. */
function stale(before: ReturnType<typeof snapshot>, askedAt: number): string | null {
  const now = snapshot();
  if (now.mode !== before.mode || now.status !== before.status || now.doc !== before.doc) return 'the call or document changed';
  if (now.page !== before.page || now.surface !== before.surface) return 'the screen moved while the pen was thinking';
  if (voiceActedAt() > askedAt) return 'the voice used its own screen tool meanwhile';
  return null;
}

async function plan(spoken: string, who: 'examiner' | 'student') {
  // One plan at a time: a sentence that triggers while one is in flight gets no plan of its own (one mark at a time).
  if (busy) return;
  busy = true;
  const started = performance.now(), askedAt = Date.now(), before = snapshot();
  try {
    const h = helper('notes');
    const { json: raw } = await api<{ json: PenPlan }>('/api/respond', { effort: h.effort, model: h.model, instructions: PEN_RULES, input: context(spoken, who), schema: PEN_SCHEMA });
    const json = normalizePlan(raw, getStageDoc()?.pages.length ?? 0);
    const ms = Math.round(performance.now() - started);
    const why = stale(before, askedAt);
    if (why) { slog('pen_stale', { heard: who, words: spoken, ms, plan: json, why }); return; }
    const withheld = await act(json, spoken);
    slog('pen', { heard: who, words: spoken, ms, plan: json, ...(withheld.length ? { withheld } : {}) });
    console.debug('[pen]', ms + 'ms', JSON.stringify(json));
  } catch (e) {
    slog('pen_failed', { words: spoken, error: (e as Error).message });
    console.warn('pen director failed', e);
  } finally { busy = false; }
}

/** Carries out a plan. Returns the targets withheld because they would show an answer being asked for. */
async function act(p: PenPlan, spoken: string): Promise<string[]> {
  const s = call.get();
  if (p.question && p.question.index >= 1 && p.question.index <= s.questions.length) {
    const q = s.questions[p.question.index - 1];
    if (q.status !== p.question.status) {
      if (p.question.status === 'current') await runTool('clear_my_ink', {});
      await runTool('set_question', p.question);
    }
  }
  if (p.board && (p.board.open || call.get().surface === 'board')) {
    const b = p.board;
    await runTool('board', {
      reset: b.open && call.get().surface !== 'board',
      ...(b.title ? { title: b.title } : {}), ...(b.subtitle ? { subtitle: b.subtitle } : {}),
      ...(b.bars ? { bars: b.bars } : {}), ...(b.math ? { math: [...call.get().board.math, ...b.math].filter((m, i, a) => a.indexOf(m) === i).slice(-4) } : {}),
      ...(b.flow ? { flow: b.flow.map((text) => ({ text })) } : {}), ...(b.circle ? { circle: b.circle } : {}),
    });
    return [];
  }
  if (p.slide && p.slide !== call.get().page && !theyMovePages()) await runTool('show_slide', { page: p.slide });
  const page = call.get().page;
  if (!p.targets.length || p.action === 'none') return [];
  const doc = getStageDoc();
  // Never mark the answer to the question being asked: what the question protects, or (with no list) the figures fallback.
  let withheld: string[] = [];
  if (doc) {
    const lines = p.targets.map((t) => { const r = resolveTarget(doc, /^\d+\.\d+/.test(t) ? { ref: t } : { text: t }, page); return { target: t, text: 'error' in r ? t : r.text }; });
    const current = p.question?.status === 'current' ? call.get().questions[p.question.index - 1] : call.get().questions.find((q) => q.status === 'current');
    withheld = answerTargets(p, spoken, lines, current);
    p.targets = p.targets.filter((t) => !withheld.includes(t));
    if (!p.targets.length) return withheld;
  }
  // Never mark again what is already marked on this slide.
  if (doc && p.action !== 'point') {
    const fresh = freshTargets(doc, call.get().marks, p.targets, page);
    if (!fresh.length) { await runTool('point_at', { target: p.targets[0], page }); return withheld; }
    p.targets = fresh;
  }
  if (p.action === 'circle') await runTool('circle', { target: p.targets[0], page, ...(p.note ? { note: p.note } : {}) });
  else if (p.action === 'underline') await runTool('underline', { items: p.targets, numbered: p.targets.length > 1, page });
  else if (p.action === 'point') await runTool('point_at', { target: p.targets[0], page });
  return withheld;
}

/** Called with the examiner's utterance so far (`id` numbers utterances). Plans once per utterance: a clause in, or at its end. */
export function examinerSaying(text: string, final: boolean, id: number) {
  if (call.get().mode !== 'exam' || !getStageDoc() || triggeredFor === id) return;
  // The helper table (engineConfig.ts) can switch the pen off for a situation.
  if (!helper('notes', call.get().practice ? 'practice' : 'counted').on) return;
  // Nothing to show while it is still greeting: wait until the student has spoken once.
  if (!call.get().ledger.some((l) => l.kind === 'heard')) return;
  // While the professor is directing (stepped out of a practice round), or Ellis just used its own screen tools, keep out of it.
  if (call.get().steppedOut || Date.now() - voiceActedAt() < 8000) return;
  // Decide at the question mark (text runs ahead of the audio), at the end, or once the sentence is long.
  if (shouldPlan(text, final)) {
    triggeredFor = id;
    void plan(text, 'examiner');
  }
}

/** Called with each final student line. Only matters while the board is open (their working goes on it). */
export function studentSaid(text: string) {
  if (call.get().mode !== 'exam' || call.get().surface !== 'board') return;
  if (/\d/.test(text)) void plan(text, 'student');
}


// ---- The note-taker: the same idea for teaching. In real runs neither voice wrote a single note,
// even while saying "that's in the notes", so each final line from the professor updates the notes directly.

const NOTE_SCHEMA = {
  name: 'notes',
  schema: {
    type: 'object', additionalProperties: false, required: ['ops', 'should_show', 'length_min', 'title'],
    properties: {
      ops: { type: 'array', maxItems: 4, items: { type: 'object', additionalProperties: false, required: ['op', 'section', 'text'], properties: { op: { type: 'string', enum: ['add', 'remove'] }, section: { type: 'string', enum: ['how_to_ask', 'leave_alone', 'examples', 'note_for_you'] }, text: { type: 'string' } } } },
      should_show: nullable({ type: 'array', maxItems: 6, items: { type: 'string' } }),
      length_min: nullable({ type: 'integer' }),
      title: nullable({ type: 'string' }),
    },
  },
};

const NOTE_RULES = `You keep the exam notes page while a professor briefs an AI examiner by talking. You get the professor's latest words, what the examiner said just before, and the notes as they stand. Return only the changes.
- how_to_ask: how the examiner should question (tone, order, what to push on, how much help). leave_alone: what not to probe or count against students. examples: a question or answer the professor gives as an example. note_for_you: what the professor wants noted for them afterwards.
- Each line is short (at most 9 words), in the professor's own words, starting with a capital, no full stop. "Be friendly first, then go into the numbers" becomes "Friendly first, then the numbers".
- A correction ("no, less aggressive", "actually, don't…") removes the line it corrects (give its exact text) and adds the new one.
- should_show: only when they change what a good answer shows; the full new list, a few words each. length_min and title: only when they say them.
- Nothing for small talk, thanks, questions back to the examiner, or anything already on the page. When in doubt, return no changes.`;

let noting = Promise.resolve();
/** Called with each final line from the professor while teaching. Lines are handled in order. */
export function professorSaid(text: string) {
  if (call.get().mode !== 'teach' || text.trim().split(/\s+/).length < 3) return;
  noting = noting.then(() => takeNotes(text)).catch((e) => console.warn('note-taker failed', e));
}

async function takeNotes(text: string) {
  const a = app.get().draft;
  const lastExaminer = [...call.get().ledger].reverse().find((l) => l.kind === 'said')?.text ?? '';
  const page = [
    `Title: ${a.title}`, `Length: ${a.lengthMin} min`, `A good answer shows: ${a.outcomes.filter((o) => o.chosen).map((o) => o.short).join('; ')}`,
    `how_to_ask:\n${a.howToAsk.map((n) => '- ' + n.text).join('\n') || '-'}`, `leave_alone:\n${a.leaveAlone.map((n) => '- ' + n.text).join('\n') || '-'}`,
    `examples:\n${a.examples.map((n) => '- ' + n.text).join('\n') || '-'}`, `note_for_you:\n${a.noteForYou.map((n) => '- ' + n.text).join('\n') || '-'}`,
  ].join('\n');
  const started = performance.now();
  const { json } = await api<{ json: { ops: { op: 'add' | 'remove'; section: string; text: string }[]; should_show: string[] | null; length_min: number | null; title: string | null } }>('/api/respond', {
    effort: 'none', instructions: NOTE_RULES, schema: NOTE_SCHEMA,
    input: `THE EXAMINER HAD SAID: «${lastExaminer}»\nTHE PROFESSOR SAYS: «${text}»\n\nTHE NOTES NOW:\n${page}`,
  });
  for (const op of json.ops) await runTool(op.op === 'add' ? 'add_note' : 'remove_note', { section: op.section, text: op.text });
  if (json.should_show?.length) await runTool('should_show', { items: json.should_show });
  if (json.length_min || json.title) await runTool('set_exam', { ...(json.length_min ? { length_min: json.length_min } : {}), ...(json.title ? { title: json.title } : {}) });
  slog('notes', { line: text, ms: Math.round(performance.now() - started), changes: json });
  console.debug('[notes]', Math.round(performance.now() - started) + 'ms', JSON.stringify(json));
}
