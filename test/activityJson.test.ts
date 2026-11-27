// The launcher's Activity JSON: what a developer edits (outcomes, how to ask, planned questions) becomes the Activity.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { activityFromJson, activityToJson } from '../src/engine/activityJson.ts';
import type { Activity } from '../src/engine/records.ts';

const base = { id: 'a1', kind: 'defence', courseId: 'c', appointmentId: 'p', owner: { name: 'P', short: 'P', initials: 'P' }, title: 'Old title', defend: 'old', outcomes: [], brings: { kind: 'pdf', sample: true }, lengthMin: 8, tries: 1, howToAsk: [], leaveAlone: [], examples: [], noteForYou: [], questions: [], status: 'draft', updatedAt: 0 } as Activity;

test('the committed Northwind example is valid and yields 3 outcomes and 4 questions on real pages', () => {
  const a = activityFromJson(readFileSync(new URL('../examples/northwind-activity.json', import.meta.url), 'utf8'), base);
  assert.equal(a.outcomes.length, 3);
  assert.equal(a.questions.length, 4);
  assert.ok(a.questions.every((q) => q.page && q.page >= 1 && q.page <= 8), 'every question points at one of the 8 slides');
  assert.ok(a.questions.every((q) => a.outcomes.some((o) => o.id === q.outcomeId)));
  assert.equal(a.howToAsk[0].source, 'professor');
  assert.equal(a.brings.sample, true, 'what is not in the JSON (the document) is kept');
});

test('fields that are absent are kept from the base; present ones replace', () => {
  const a = activityFromJson({ title: 'New' }, base);
  assert.equal(a.title, 'New');
  assert.equal(a.lengthMin, 8);
  assert.equal(a.defend, 'old');
});

test('round trip: activity -> JSON -> activity keeps outcomes, notes and questions', () => {
  const a = activityFromJson({ outcomes: [{ label: 'One thing', short: 'One' }, { label: 'Other', chosen: false }], howToAsk: ['A', 'B'], questions: [{ title: 'Q', intent: 'I', page: 3 }] }, base);
  const again = activityFromJson(JSON.stringify(activityToJson(a)), base);
  assert.deepEqual(again.outcomes, a.outcomes);
  assert.deepEqual(again.howToAsk.map((n) => n.text), ['A', 'B']);
  assert.deepEqual(again.questions, a.questions);
});

test('outcome ids are made from the label when missing and must be unique', () => {
  const a = activityFromJson({ outcomes: [{ label: 'The numbers hold up!' }, { label: 'Second thing' }] }, base);
  assert.deepEqual(a.outcomes.map((o) => o.id), ['the-numbers-hold-up', 'second-thing']);
  assert.throws(() => activityFromJson({ outcomes: [{ id: 'x', label: 'a' }, { id: 'x', label: 'b' }] }, base), /unique/);
});

test('bad input gives a plain-English error, not a crash', () => {
  assert.throws(() => activityFromJson('{not json', base), /not valid JSON/);
  assert.throws(() => activityFromJson('[]', base), /must be an object/);
  assert.throws(() => activityFromJson({ outcomes: [] }, base), /non-empty list/);
  assert.throws(() => activityFromJson({ outcomes: [{ label: ' ' }] }, base), /Outcome 1 needs a "label"/);
  assert.throws(() => activityFromJson({ questions: [{ title: 'only a title' }] } as never, base), /Question 1 needs a "title" and an "intent"/);
  assert.throws(() => activityFromJson({ questions: [{ title: 't', intent: 'i', page: 0 }] }, base), /"page" must be a whole number/);
  assert.throws(() => activityFromJson({ outcomes: [{ id: 'a', label: 'a' }], questions: [{ title: 't', intent: 'i', outcomeId: 'b' }] }, base), /outcomeId "b" is not one of the outcomes/);
  assert.throws(() => activityFromJson({ lengthMin: 0 }, base), /lengthMin/);
});

test('blank notes are dropped and text is trimmed', () => {
  const a = activityFromJson({ howToAsk: ['  keep me  ', '', '   '] }, base);
  assert.deepEqual(a.howToAsk.map((n) => n.text), ['keep me']);
});
