// What the evaluator reads and what it returns, with no network and no DOM: the planning prompt (before the call),
// the evaluation prompt built from the timestamped ledger (after it), and the mapping of the model's JSON onto an
// Evaluation. Kept pure so it can be tested offline. Nothing here decides a mark: the professor approves.
import type { Activity, Attempt, Evaluation, LedgerEntry, Question } from './records.ts';
import { documentMap, type DocData } from './targets.ts';
import { formatClockPadded } from './time.ts';

const nullable = (t: string) => ({ type: [t, 'null'] });

export const PLAN_SCHEMA = {
  name: 'points',
  schema: {
    type: 'object', additionalProperties: false, required: ['points'],
    properties: { points: { type: 'array', minItems: 2, maxItems: 5, items: { type: 'object', additionalProperties: false, required: ['title', 'intent', 'outcomeId', 'page'], properties: { title: { type: 'string' }, intent: { type: 'string' }, outcomeId: { type: 'string' }, page: nullable('integer') } } } },
  },
};

export const PLAN_INSTRUCTIONS = `You plan the points an AI (The examiner) might cover in one spoken conversation with a student about their own work. The examiner asks, the student leads with their own explanation; the points are what to understand or push on. Two to five points that together would let The examiner hear evidence on each criterion. title: two to five plain words. intent: one or two sentences on what The examiner wants to understand and why it matters, pointing to the student's own material where that helps. Not a script and not a quiz: The examiner words it in the moment, and may skip it. page: the page it is about, or null. Never invent what the work says.`;

const live = (xs?: { text: string; removedAt?: number }[]) => (xs ?? []).filter((n) => !n.removedAt).map((n) => '- ' + n.text).join('\n') || '-';

/** The input for planning the questions: criteria, the activity, the professor's notes and the document map. */
export function buildPlanInput(a: Activity, doc?: DocData): string {
  const chosen = a.outcomes.filter((o) => o.chosen);
  return `CRITERIA (id: label):\n${chosen.map((o) => `${o.id}: ${o.label}`).join('\n') || '- none yet'}\n\nTHE ACTIVITY: ${a.label ?? a.title}. ${a.why ?? ''} ${a.defend ? `Students talk about: ${a.defend}` : ''}\n\nHOW TO ASK:\n${live(a.howToAsk)}\nLISTEN FOR:\n${live(a.listenFor)}\nLEAVE ALONE:\n${live(a.leaveAlone)}\n\n${doc ? documentMap(doc, 12000) : 'No document: a spoken conversation.'}`;
}

export function toQuestions(json: { points: { title: string; intent: string; outcomeId: string; page: number | null }[] }): Question[] {
  return json.points.map((q, i) => ({ id: `q${i + 1}`, title: q.title, intent: q.intent, outcomeId: q.outcomeId, page: q.page ?? undefined }));
}

export const EVALUATION_SCHEMA = {
  name: 'evaluation',
  schema: {
    type: 'object', additionalProperties: false, required: ['criteria', 'moments', 'questionsAsked', 'hints', 'feedback'],
    properties: {
      criteria: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['outcomeId', 'level', 'sure', 'notSureWhy', 'evidence'], properties: {
        outcomeId: { type: 'string' }, level: { type: 'string', enum: ['independent', 'partial', 'not_shown'] }, sure: { type: 'boolean' }, notSureWhy: nullable('string'),
        evidence: { type: 'array', maxItems: 3, items: { type: 'object', additionalProperties: false, required: ['seconds', 'text', 'quote'], properties: { seconds: { type: 'integer' }, text: { type: 'string' }, quote: nullable('string') } } },
      } } },
      moments: { type: 'array', maxItems: 6, items: { type: 'object', additionalProperties: false, required: ['seconds', 'kind', 'text'], properties: { seconds: { type: 'integer' }, kind: { type: 'string', enum: ['independent', 'prompted', 'hint', 'stuck', 'unclear', 'spotted', 'audio', 'said', 'drew'] }, text: { type: 'string' } } } },
      questionsAsked: { type: 'integer' }, hints: { type: 'integer' }, feedback: { type: 'string' },
    },
  },
};

export const EVALUATION_INSTRUCTIONS = 'You prepare an oral conversation for the professor’s review. You never decide the mark. For each criterion, suggest a level: independent (they showed it without help), partial (after a prompt or hint, or only in part), not_shown. Cite the moments that show it with their time in seconds, a short plain description of at most 40 characters (e.g. "Spotted the gap without a prompt", "Worked the change through alone") and, when useful, their exact words as the quote. Set sure to false and say why in one sentence when the evidence is thin or the audio was cut off. Moments: the 3 to 6 most worth a listen, each one line of at most 60 characters. Feedback: two plain sentences to the student, what they did well and one thing to do next time, in the professor’s voice. Count the questions actually asked and the hints actually given.';

/** One ledger line as the evaluator reads it: "00:42 HEARD (student): ... [kind · outcome]". */
export const ledgerLine = (l: LedgerEntry) => `${formatClockPadded(l.t)} ${l.kind.toUpperCase()}${l.who ? ` (${l.who})` : ''}: ${l.text}${l.data?.kind ? ` [${l.data.kind}${l.data.outcome ? ` · ${l.data.outcome}` : ''}]` : ''}`;

/** The input for the evaluation: the criteria, the planned questions and the whole timestamped ledger. */
export function buildEvaluationInput(a: Activity, at: Pick<Attempt, 'ledger'>): string {
  const chosen = a.outcomes.filter((o) => o.chosen);
  return `CRITERIA (id: label):\n${chosen.map((o) => `${o.id}: ${o.label}`).join('\n')}\n\nQUESTIONS PLANNED:\n${a.questions.map((q, i) => `${i + 1}. ${q.title}`).join('\n')}\n\nTHE CALL, timestamped (SAID is the examiner, HEARD is the student, MARK is ink, MOMENT is the examiner's own note):\n${at.ledger.map(ledgerLine).join('\n')}`;
}

export type EvaluationJson = {
  criteria: { outcomeId: string; level: 'independent' | 'partial' | 'not_shown'; sure: boolean; notSureWhy: string | null; evidence: { seconds: number; text: string; quote: string | null }[] }[];
  moments: { seconds: number; kind: Evaluation['moments'][number]['kind']; text: string }[];
  questionsAsked: number; hints: number; feedback: string;
};

/** Model JSON to the Evaluation the professor reviews: seconds become call milliseconds, nulls become absent. Never approved here. */
export function toEvaluation(json: EvaluationJson, a: Activity): Evaluation {
  const chosen = a.outcomes.filter((o) => o.chosen);
  return {
    criteria: json.criteria.map((c) => ({ outcomeId: c.outcomeId, label: chosen.find((o) => o.id === c.outcomeId)?.short ?? c.outcomeId, level: c.level, sure: c.sure, notSureWhy: c.notSureWhy ?? undefined, evidence: c.evidence.map((e) => ({ t: e.seconds * 1000, text: e.text, quote: e.quote ?? undefined })) })),
    moments: json.moments.map((m) => ({ t: m.seconds * 1000, kind: m.kind, text: m.text })),
    questionsAsked: json.questionsAsked, hints: json.hints, feedback: json.feedback,
  };
}
