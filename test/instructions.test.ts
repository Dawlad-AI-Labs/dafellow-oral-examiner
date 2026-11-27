// Instruction composition: the examiner's brief is built from an Activity record, a person and (optionally) a document.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { examInstructions, teachInstructions, CONDUCT } from '../src/engine/instructions.ts';
import { activityFromJson } from '../src/engine/activityJson.ts';
import type { Activity } from '../src/engine/records.ts';
import { sampleDoc } from './helpers.ts';

const base: Activity = {
  id: 'a1', kind: 'defence', courseId: 'demo-101', appointmentId: 'p', owner: { name: 'Professor Example', short: 'the professor', initials: 'PE' },
  title: 'Defend your unit economics', defend: 'Their deck, and the numbers behind it', outcomes: [], brings: { kind: 'pdf', sample: true },
  lengthMin: 8, tries: 1, howToAsk: [], leaveAlone: [], examples: [], noteForYou: [], questions: [], status: 'draft', updatedAt: 0,
};
const activity = activityFromJson({
  title: 'Defend your unit economics', lengthMin: 8,
  outcomes: [{ id: 'margin', label: 'They can say what is left per bag', short: 'What is left per bag' }, { id: 'skip', label: 'Not chosen', chosen: false }],
  howToAsk: ['Friendly first, then the numbers'], leaveAlone: ['Missing jargon'], examples: ['What if shipping doubles?'],
  questions: [{ title: 'Margin', intent: 'Ask what is left per bag', outcomeId: 'margin', page: 4 }, { title: 'Churn', intent: 'Ask what 6% churn does' }],
}, base);
const student = { name: 'Sam Student', short: 'Sam', initials: 'SS' };

test('the exam brief carries the title, the chosen outcomes with ids, how to ask, leave alone and the numbered questions', async () => {
  const doc = await sampleDoc();
  const i = examInstructions(activity, student, doc, false);
  assert.match(i.single, /THE EXAM\. "Defend your unit economics"/);
  assert.match(i.single, /The student is Sam Student/);
  assert.match(i.single, /About 8 minutes, 2 questions/);
  assert.match(i.single, /- What is left per bag \[margin\]/);
  assert.doesNotMatch(i.single, /Not chosen/, 'an outcome that is not chosen is not listed');
  assert.match(i.single, /- Friendly first, then the numbers/);
  assert.match(i.single, /Leave alone[^\n]*\n- Missing jargon/);
  assert.match(i.single, /1\. Margin: Ask what is left per bag \(slide 4\)/);
  assert.match(i.single, /2\. Churn: Ask what 6% churn does\n/);
  assert.doesNotMatch(i.single, /2\. Churn[^\n]*\(slide/, 'no slide when the question has no page');
});

test('with a document the brief includes its text map and the page that opens; without one it is a spoken exam', async () => {
  const doc = await sampleDoc();
  const withDoc = examInstructions(activity, student, doc, false);
  assert.match(withDoc.single, /DOCUMENT “Northwind Roasters · unit economics\.pdf”, 8 pages/);
  assert.match(withDoc.single, /\[4\.\d+\] "Green coffee"/);
  assert.match(withDoc.page, /ON SCREEN NOW: slide 4 of/, 'opens on the first question’s page');
  assert.match(withDoc.greeting, /put slide 4 up first/);
  const spoken = examInstructions(activity, student, undefined, false);
  assert.match(spoken.single, /Nothing is shared on screen; this is a spoken exam\./);
  assert.doesNotMatch(spoken.single, /DOCUMENT “/);
  assert.equal(spoken.page, '');
  assert.doesNotMatch(spoken.greeting, /put slide/);
});

test('a trial run is announced as the professor sitting it as a student; a real student is named', () => {
  const trial = examInstructions(activity, { name: 'Professor Example', short: 'the professor', initials: 'PE' }, undefined, true);
  assert.match(trial.single, /This is a trial run: Professor Example \(the professor\) is sitting it as a student would/);
  assert.doesNotMatch(trial.single, /The student is/);
});

test('the owner placeholder is always filled and the conduct rules are in every variant', () => {
  const i = examInstructions(activity, student, undefined, false);
  for (const text of [i.voice, i.backend, i.single]) {
    assert.doesNotMatch(text, /\$\{OWNER\}/);
    assert.match(text, /the professor will look at it and decide/);
    assert.match(text, /HOW YOU RUN IT/);
  }
  assert.match(CONDUCT, /\$\{OWNER\}/, 'the template itself still has the placeholder');
  assert.match(i.voice, /YOUR OWN ACTS/);
  assert.match(i.backend, /^BACKEND\./);
});

test('the examiner never gives marks and is told not to narrate its drawing', () => {
  const i = examInstructions(activity, student, undefined, false);
  assert.match(i.single, /Never give marks/);
  assert.match(i.single, /Never narrate the drawing/);
});

test('removed notes are not passed to the examiner', () => {
  const a = { ...activity, howToAsk: [{ id: 'x', text: 'Keep this', source: 'professor' as const }, { id: 'y', text: 'Struck out', source: 'professor' as const, removedAt: 1 }] };
  const i = examInstructions(a, student, undefined, false);
  assert.match(i.single, /Keep this/);
  assert.doesNotMatch(i.single, /Struck out/);
});

test('teaching instructions name the professor, what is known, and tell the examiner to write notes', async () => {
  const doc = await sampleDoc();
  const t = teachInstructions({ ...activity, howToAsk: [{ id: 'h1', text: 'One question at a time', source: 'default' }, { id: 'h2', text: 'Not default', source: 'professor' }] }, { name: 'Professor Example', short: 'the professor', initials: 'PE' }, doc);
  assert.match(t.single, /The professor is Professor Example/);
  assert.match(t.single, /A good answer shows: What is left per bag/);
  assert.match(t.single, /Your house style, already on the notes page: One question at a time\./, 'only default notes are the house style');
  assert.match(t.single, /8 slides/);
  assert.match(t.greeting, /greet the professor/);
});
