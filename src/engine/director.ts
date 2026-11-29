// The pen director: makes "show before you ask" deterministic for any voice model.
// It reads the examiner's words as they stream (text arrives ahead of the audio in the providers we used), asks a model what the
// student should be looking at, and drives the screen through the same tools: the slide, a circle or numbered
// underlines on the thing being discussed, the question list, and the shared board when an assumption changes.
// In our spoken test runs the voice models drew nothing unless a typed request asked them to (very few runs, an
// observation, not a rate), so the screen no longer depends on their tool discipline.
import { call, callGeneration, getStageDoc, invalidateScreenWork } from './call';
import { asTarget, resolveTarget, exactSpan, numericTokens } from './targets';
import { boardText } from './board';
import { runTool, resetScreenTools, syncReveals, setStudentMovesPages } from './tools';
import { api } from './look';
import { app } from './app';
import { slog } from './sessionlog';
import type { Activity } from './records';
import { helper } from './engineConfig';
import { voiceActedAt } from './tools';
import { answerTargets, buildPenContext, freshTargets, normalizePlan, shouldPlan, PEN_RULES, PEN_SCHEMA, type PenPlan } from './penPlan';

/** The activity says the student moves the pages: the pen marks, but never changes the page. */
let directed: Activity | undefined;
/** The session tells the director which activity is running. */
export const setDirectedActivity = (a: Activity | undefined) => { directed = a; epoch++; admitted.clear(); latestId = -1; latestText = ''; resetScreenTools(); setStudentMovesPages(!!a?.studentMovesPages); };
const theyMovePages = () => !!directed?.studentMovesPages;
const nullable = (t: unknown) => ({ anyOf: [t, { type: 'null' }] });

let epoch = 0;
let latestText = '';
let latestId = -1;
const admitted = new Set<number>();

function context(spoken: string, who: 'examiner' | 'student') {
  const s = call.get();
  return buildPenContext({ spoken, who, doc: getStageDoc(), page: s.page, surface: s.surface, boardText: boardText(s.board), marks: s.marks, questions: s.questions, ledger: s.ledger, theyMovePages: theyMovePages() });
}

async function plan(spoken: string, who: 'examiner' | 'student') {
  const ticket = ++epoch, doc = getStageDoc();
  let generation = callGeneration();
  const valid = () => ticket === epoch && generation === callGeneration() && doc === getStageDoc() && call.get().status === 'live' && !call.get().pausedSince && !call.get().steppedOut && Date.now() - voiceActedAt() >= 8000;
  const started = performance.now();
  try {
    const h = helper('notes');
    const { json: raw } = await api<{ json: PenPlan }>('/api/respond', { effort: h.effort, model: h.model, instructions: PEN_RULES, input: context(spoken, who), schema: PEN_SCHEMA });
    if (!valid()) return;
    const json = normalizePlan(raw, getStageDoc()?.pages.length ?? 0);
    const ms = Math.round(performance.now() - started);
    const execute: typeof runTool = async (name, args) => {
      if (!valid()) return { status: 'refused', reason: 'Stale director work.' };
      const result = runTool(name, args);
      generation = callGeneration();
      return result;
    };
    const withheld = await act(json, spoken, execute);
    if (!valid()) return;
    syncReveals(latestText);
    slog('pen', { heard: who, words: spoken, ms, plan: json, ...(withheld.length ? { withheld } : {}) });
    console.debug('[pen]', ms + 'ms', JSON.stringify(json));
  } catch (e) {
    if (!valid()) return;
    slog('pen_failed', { words: spoken, error: (e as Error).message });
    console.warn('pen director failed', e);
  }
}

async function act(p: PenPlan, spoken: string, execute: typeof runTool): Promise<string[]> {
  const s = call.get();
  if (p.question && p.question.index >= 1 && p.question.index <= s.questions.length) {
    const q = s.questions[p.question.index - 1];
    if (q.status !== p.question.status) {
      if (p.question.status === 'current') await execute('clear_my_ink', {});
      await execute('set_question', p.question);
    }
  }
  // Numeric working is extractive: never let a helper invent a result.
  if (p.board) {
    const source = spoken.toLowerCase();
    p.board.math = p.board.math?.filter(line => exactSpan(source, line) >= 0) ?? null;
    for (const key of ['title', 'subtitle', 'circle'] as const) {
      const text = p.board[key];
      if (text && /\d/.test(text) && exactSpan(source, text) < 0) p.board[key] = null;
    }
    const allowed = new Set(numericTokens(source));
    const numbersAllowed = (text: string) => numericTokens(text).every(n => allowed.has(n));
    p.board.bars = p.board.bars?.filter(row => numbersAllowed(row.label) && row.segments.every(seg => numbersAllowed(seg.label) && allowed.has(String(seg.value)))) ?? null;
    p.board.flow = p.board.flow?.filter(line => exactSpan(source, line) >= 0) ?? null;
  }
  if (p.board && (p.board.open || call.get().surface === 'board')) {
    const b = p.board;
    await execute('board', {
      reset: b.open && call.get().surface !== 'board',
      ...(b.title ? { title: b.title } : {}), ...(b.subtitle ? { subtitle: b.subtitle } : {}),
      ...(b.bars ? { bars: b.bars } : {}), ...(b.math ? { math: [...call.get().board.math, ...b.math].filter((m, i, a) => a.indexOf(m) === i).slice(-4) } : {}),
      ...(b.flow ? { flow: b.flow.map((text) => ({ text })) } : {}), ...(b.circle ? { circle: b.circle } : {}),
    });
    return [];
  }
  if (p.slide && p.slide !== call.get().page && !theyMovePages()) await execute('show_slide', { page: p.slide });
  const page = call.get().page;
  if (!p.targets.length || p.action === 'none') return [];
  const doc = getStageDoc();
  // Never mark the answer to the question being asked: what the question protects, or (with no list) the figures fallback.
  let withheld: string[] = [];
  if (doc) {
    const lines = p.targets.map((t) => { const r = resolveTarget(doc, asTarget(t, p.slide ?? undefined), page); return { target: t, text: 'error' in r ? t : r.text }; });
    const current = p.question?.status === 'current' ? call.get().questions[p.question.index - 1] : call.get().questions.find((q) => q.status === 'current');
    withheld = answerTargets(p, spoken, lines, current);
    p.targets = p.targets.filter((t) => !withheld.includes(t));
    if (!p.targets.length) return withheld;
  }
  // Never mark again what is already marked on this slide.
  if (doc && p.action !== 'point') {
    const fresh = freshTargets(doc, call.get().marks, p.targets, page, p.slide ?? undefined);
    if (!fresh.length) { await execute('point_at', { target: p.targets[0], ...(p.slide == null ? {} : { page: p.slide }) }); return withheld; }
    p.targets = fresh;
    if (p.action === 'underline' && fresh.length === 1) p.action = 'circle';
  }
  const targetPage = p.slide == null ? {} : { page: p.slide };
  if (p.action === 'circle') await execute('circle', { target: p.targets[0], ...targetPage, ...(p.note ? { note: p.note } : {}) });
  else if (p.action === 'underline') await execute('underline', { items: p.targets, numbered: p.targets.length > 1, ...targetPage });
  else if (p.action === 'point') await execute('point_at', { target: p.targets[0], ...targetPage });
  return withheld;
}

/** Called with the examiner's utterance so far (`id` numbers utterances). Plans once per utterance: a clause in, or at its end. */
export function examinerSaying(text: string, final: boolean, id: number) {
  if (latestId !== id) { epoch++; invalidateScreenWork(); latestId = id; }
  latestText = text;
  if (call.get().status !== 'live' || call.get().pausedSince || call.get().mode !== 'exam' || !getStageDoc() || admitted.has(id)) return;
  // The helper table (engineConfig.ts) can switch the pen off for a situation.
  if (!helper('notes', call.get().practice ? 'practice' : 'counted').on) return;
  // Nothing to show while it is still greeting: wait until the student has spoken once.
  if (!call.get().ledger.some((l) => l.kind === 'heard')) return;
  // While the professor is directing (stepped out of a practice round), or the examiner voice just used its own screen tools, keep out of it.
  if (call.get().steppedOut || Date.now() - voiceActedAt() < 8000) return;
  // Decide at the question mark (text runs ahead of the audio), at the end, or once the sentence is long.
  if (shouldPlan(text, final)) {
    admitted.add(id);
    void plan(text, 'examiner');
  }
}

/** Called with each final student line. Only matters while the board is open (their working goes on it). */
export function studentSaid(text: string) {
  if (call.get().status !== 'live' || call.get().pausedSince || call.get().mode !== 'exam' || call.get().surface !== 'board') return;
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
