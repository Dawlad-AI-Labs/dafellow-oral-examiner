// Reads the small Activity JSON a developer edits on the launcher (outcomes, how to ask, planned questions) into
// the full Activity record the engine uses. Pure: no DOM, no network. Throws a plain-English Error on bad input.
import type { Activity, Note, Outcome, Question } from './records.ts';

export type ActivityJson = {
  title?: string;
  defend?: string;
  lengthMin?: number;
  counts?: 'practice' | 'graded';
  studentMovesPages?: boolean;
  startPage?: number;
  outcomes?: { id?: string; label: string; short?: string; chosen?: boolean }[];
  howToAsk?: string[];
  leaveAlone?: string[];
  examples?: string[];
  listenFor?: string[];
  help?: string[];
  questions?: { title: string; intent: string; outcomeId?: string; page?: number; protect?: string[] }[];
};

const notes = (xs: unknown, prefix: string, source: Note['source'] = 'professor'): Note[] =>
  (Array.isArray(xs) ? xs : []).filter((x): x is string => typeof x === 'string' && !!x.trim()).map((text, i) => ({ id: `${prefix}${i + 1}`, text: text.trim(), source }));

const slug = (s: string, i: number) => (s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || `o${i + 1}`);

/** Turn the JSON text (or object) into an Activity, filling what is missing from `base`. */
export function activityFromJson(input: string | ActivityJson, base: Activity): Activity {
  let j: ActivityJson;
  if (typeof input === 'string') {
    try { j = JSON.parse(input); } catch (e) { throw new Error(`The Activity JSON is not valid JSON: ${(e as Error).message}`); }
  } else j = input;
  if (!j || typeof j !== 'object' || Array.isArray(j)) throw new Error('The Activity JSON must be an object.');

  const outcomes: Outcome[] | undefined = j.outcomes === undefined ? undefined : (() => {
    if (!Array.isArray(j.outcomes) || !j.outcomes.length) throw new Error('"outcomes" must be a non-empty list of { label, short? }.');
    return j.outcomes.map((o, i) => {
      if (!o || typeof o.label !== 'string' || !o.label.trim()) throw new Error(`Outcome ${i + 1} needs a "label".`);
      return { id: o.id?.trim() || slug(o.label, i), label: o.label.trim(), short: (o.short ?? o.label).trim(), chosen: o.chosen !== false };
    });
  })();
  if (outcomes && new Set(outcomes.map((o) => o.id)).size !== outcomes.length) throw new Error('Outcome ids must be unique.');

  const questions: Question[] | undefined = j.questions === undefined ? undefined : (() => {
    if (!Array.isArray(j.questions)) throw new Error('"questions" must be a list of { title, intent, page? }.');
    return j.questions.map((q, i) => {
      if (!q || typeof q.title !== 'string' || typeof q.intent !== 'string') throw new Error(`Question ${i + 1} needs a "title" and an "intent".`);
      if (q.page !== undefined && !(Number.isInteger(q.page) && q.page >= 1)) throw new Error(`Question ${i + 1}: "page" must be a whole number from 1.`);
      if (q.outcomeId && outcomes && !outcomes.some((o) => o.id === q.outcomeId)) throw new Error(`Question ${i + 1}: outcomeId "${q.outcomeId}" is not one of the outcomes.`);
      if (q.protect !== undefined && !(Array.isArray(q.protect) && q.protect.every((w) => typeof w === 'string' && w.trim()))) throw new Error(`Question ${i + 1}: "protect" must be a list of words or figures from the document.`);
      return { id: `q${i + 1}`, title: q.title.trim(), intent: q.intent.trim(), outcomeId: q.outcomeId, page: q.page, ...(q.protect?.length ? { protect: q.protect.map((w) => w.trim()) } : {}) };
    });
  })();

  if (j.lengthMin !== undefined && !(typeof j.lengthMin === 'number' && j.lengthMin >= 1 && j.lengthMin <= 120)) throw new Error('"lengthMin" must be a number of minutes from 1 to 120.');

  return {
    ...base,
    ...(typeof j.title === 'string' && j.title.trim() ? { title: j.title.trim() } : {}),
    ...(typeof j.defend === 'string' ? { defend: j.defend.trim() } : {}),
    ...(j.lengthMin !== undefined ? { lengthMin: j.lengthMin } : {}),
    ...(j.counts ? { counts: j.counts } : {}),
    ...(j.studentMovesPages !== undefined ? { studentMovesPages: !!j.studentMovesPages } : {}),
    ...(j.startPage !== undefined ? { startPage: j.startPage } : {}),
    ...(outcomes ? { outcomes } : {}),
    ...(questions ? { questions } : {}),
    ...(j.howToAsk ? { howToAsk: notes(j.howToAsk, 'ask') } : {}),
    ...(j.leaveAlone ? { leaveAlone: notes(j.leaveAlone, 'leave') } : {}),
    ...(j.examples ? { examples: notes(j.examples, 'ex') } : {}),
    ...(j.listenFor ? { listenFor: notes(j.listenFor, 'listen') } : {}),
    ...(j.help ? { help: notes(j.help, 'help') } : {}),
    updatedAt: Date.now(),
  };
}

/** The editable JSON for an activity (the inverse of activityFromJson, without ids). */
export function activityToJson(a: Activity): ActivityJson {
  return {
    title: a.title, defend: a.defend, lengthMin: a.lengthMin,
    ...(a.counts ? { counts: a.counts } : {}),
    outcomes: a.outcomes.map((o) => ({ id: o.id, label: o.label, short: o.short, ...(o.chosen ? {} : { chosen: false }) })),
    howToAsk: a.howToAsk.filter((n) => !n.removedAt).map((n) => n.text),
    leaveAlone: a.leaveAlone.map((n) => n.text),
    examples: a.examples.map((n) => n.text),
    questions: a.questions.map((q) => ({ title: q.title, intent: q.intent, ...(q.outcomeId ? { outcomeId: q.outcomeId } : {}), ...(q.page ? { page: q.page } : {}), ...(q.protect?.length ? { protect: q.protect } : {}) })),
  };
}
