// Ledger and evaluation input building: what the evaluator reads (the timestamped ledger) and how its JSON becomes
// the Evaluation a professor reviews. The evaluator never approves: `approved` is never set here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildEvaluationInput, buildPlanInput, ledgerLine, toEvaluation, toQuestions, EVALUATION_SCHEMA, PLAN_SCHEMA, EVALUATION_INSTRUCTIONS, type EvaluationJson } from '../src/engine/evaluationInput.ts';
import { activityFromJson } from '../src/engine/activityJson.ts';
import { formatClock, formatClockPadded } from '../src/engine/time.ts';
import type { Activity, LedgerEntry } from '../src/engine/records.ts';
import { sampleDoc } from './helpers.ts';

const base = { id: 'a1', kind: 'defence', courseId: 'c', appointmentId: 'p', owner: { name: 'P', short: 'P', initials: 'P' }, title: 't', defend: '', outcomes: [], brings: { kind: 'pdf' }, lengthMin: 8, tries: 1, howToAsk: [], leaveAlone: [], examples: [], noteForYou: [], questions: [], status: 'draft', updatedAt: 0 } as Activity;
const activity = activityFromJson({
  title: 'Defend your unit economics', why: undefined,
  outcomes: [{ id: 'margin', label: 'Can say what is left per bag', short: 'What is left per bag' }, { id: 'life', label: 'Understands lifetime value', short: 'Lifetime value' }, { id: 'off', label: 'Not chosen', chosen: false }],
  questions: [{ title: 'Margin', intent: 'x' }, { title: 'Churn', intent: 'y' }],
} as never, base);

const ledger: LedgerEntry[] = [
  { t: 0, kind: 'event', text: 'Call started' },
  { t: 4_000, kind: 'said', who: 'examiner', text: 'What is left of an eighteen dollar bag?' },
  { t: 12_500, kind: 'heard', who: 'student', text: 'About five fifty.' },
  { t: 13_000, kind: 'mark', who: 'examiner', text: 'Circled “$5.48”', data: { page: 4 } },
  { t: 65_000, kind: 'moment', who: 'examiner', text: 'Found the shipping cost unprompted', data: { kind: 'spotted', outcome: 'margin' } },
  { t: 3_725_000, kind: 'pause', text: 'reconnecting' },
];

test('clock formats: unpadded for the screen, padded for the ledger', () => {
  assert.equal(formatClock(65_000), '1:05');
  assert.equal(formatClockPadded(65_000), '01:05');
  assert.equal(formatClockPadded(3_725_000), '62:05');
  assert.equal(formatClockPadded(0), '00:00');
});

test('each ledger line is "mm:ss KIND (who): text [kind · outcome]"', () => {
  assert.equal(ledgerLine(ledger[1]), '00:04 SAID (examiner): What is left of an eighteen dollar bag?');
  assert.equal(ledgerLine(ledger[0]), '00:00 EVENT: Call started');
  assert.equal(ledgerLine(ledger[4]), '01:05 MOMENT (examiner): Found the shipping cost unprompted [spotted · margin]');
});

test('the evaluation input lists chosen criteria with ids, the planned questions and the whole ledger in order', () => {
  const input = buildEvaluationInput(activity, { ledger });
  assert.match(input, /^CRITERIA \(id: label\):\nmargin: Can say what is left per bag\nlife: Understands lifetime value\n\nQUESTIONS PLANNED:\n1\. Margin\n2\. Churn\n\nTHE CALL, timestamped/);
  assert.doesNotMatch(input, /Not chosen/);
  const lines = input.split('\n').filter((l) => /^\d\d:\d\d /.test(l));
  assert.equal(lines.length, ledger.length);
  assert.ok(lines[1].includes('SAID') && lines[2].includes('HEARD (student): About five fifty.'));
  assert.deepEqual(lines, [...lines].sort(), 'times ascend');
});

test('an empty ledger still builds an input (a call that never connected)', () => {
  assert.match(buildEvaluationInput(activity, { ledger: [] }), /THE CALL, timestamped[^\n]*\n$/);
});

test('the evaluator is told it never decides the mark, to cite times, and to say when it is not sure', () => {
  assert.match(EVALUATION_INSTRUCTIONS, /You never decide the mark/);
  assert.match(EVALUATION_INSTRUCTIONS, /in seconds/);
  assert.match(EVALUATION_INSTRUCTIONS, /Set sure to false/);
});

const json: EvaluationJson = {
  criteria: [
    { outcomeId: 'margin', level: 'independent', sure: true, notSureWhy: null, evidence: [{ seconds: 65, text: 'Found the shipping cost unprompted', quote: 'shipping comes off' }] },
    { outcomeId: 'life', level: 'partial', sure: false, notSureWhy: 'the answer was cut off', evidence: [] },
    { outcomeId: 'unknown-id', level: 'not_shown', sure: true, notSureWhy: null, evidence: [] },
  ],
  moments: [{ seconds: 310, kind: 'audio', text: 'Audio dropped mid-answer' }],
  questionsAsked: 4, hints: 1, feedback: 'You found shipping on your own.',
};

test('toEvaluation: seconds become call milliseconds, labels come from the activity, nulls become absent, never approved', () => {
  const e = toEvaluation(json, activity);
  assert.equal(e.criteria[0].label, 'What is left per bag');
  assert.deepEqual(e.criteria[0].evidence, [{ t: 65_000, text: 'Found the shipping cost unprompted', quote: 'shipping comes off' }]);
  assert.equal(e.criteria[0].notSureWhy, undefined);
  assert.equal(e.criteria[1].sure, false);
  assert.equal(e.criteria[1].notSureWhy, 'the answer was cut off');
  assert.equal(e.criteria[2].label, 'unknown-id', 'an outcome id the activity does not have falls back to the id');
  assert.deepEqual(e.moments, [{ t: 310_000, kind: 'audio', text: 'Audio dropped mid-answer' }]);
  assert.equal(e.questionsAsked, 4);
  assert.equal(e.approved, undefined, 'only a person approves');
  assert.equal(e.criteria.every((c) => c.decision === undefined), true);
});

test('every evidence time in the JSON can be located in the ledger input (seconds are call time)', () => {
  const e = toEvaluation(json, activity);
  const input = buildEvaluationInput(activity, { ledger });
  const t = e.criteria[0].evidence[0].t;
  assert.ok(input.includes(`${String(Math.floor(t / 60000)).padStart(2, '0')}:${String(Math.floor((t % 60000) / 1000)).padStart(2, '0')} MOMENT`));
});

test('toQuestions numbers the planned points and drops null pages', () => {
  assert.deepEqual(toQuestions({ points: [{ title: 'A', intent: 'a', outcomeId: 'margin', page: 4 }, { title: 'B', intent: 'b', outcomeId: 'life', page: null }] }), [
    { id: 'q1', title: 'A', intent: 'a', outcomeId: 'margin', page: 4 }, { id: 'q2', title: 'B', intent: 'b', outcomeId: 'life', page: undefined },
  ]);
});

test('the plan input has the criteria, the professor’s notes and the document map; a spoken activity says so', async () => {
  const doc = await sampleDoc();
  const a = activityFromJson({ howToAsk: ['Friendly first'], leaveAlone: ['Jargon'] }, activity);
  const withDoc = buildPlanInput(a, doc);
  assert.match(withDoc, /CRITERIA \(id: label\):\nmargin: /);
  assert.match(withDoc, /HOW TO ASK:\n- Friendly first/);
  assert.match(withDoc, /LEAVE ALONE:\n- Jargon/);
  assert.match(withDoc, /DOCUMENT “Northwind/);
  assert.match(buildPlanInput(a, undefined), /No document: a spoken conversation\./);
});

test('both JSON schemas are strict: all properties required, no extras (what the Responses API demands)', () => {
  const strict = (s: { properties?: Record<string, unknown>; required?: string[]; additionalProperties?: boolean; items?: unknown }, path: string) => {
    if (s.properties) {
      assert.equal(s.additionalProperties, false, path);
      assert.deepEqual([...(s.required ?? [])].sort(), Object.keys(s.properties).sort(), path);
      for (const [k, v] of Object.entries(s.properties)) strict(v as never, `${path}.${k}`);
    }
    if (s.items) strict(s.items as never, `${path}[]`);
  };
  strict(EVALUATION_SCHEMA.schema as never, 'evaluation');
  strict(PLAN_SCHEMA.schema as never, 'plan');
});
