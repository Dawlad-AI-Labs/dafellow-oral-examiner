// The pen director's pure half: when to ask, how to read the model's answer, and what not to mark twice.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shouldPlan, normalizePlan, freshTargets, buildPenContext, PEN_SCHEMA } from '../src/engine/penPlan.ts';
import type { Mark } from '../src/engine/records.ts';
import { resolveTarget } from '../src/engine/targets.ts';
import { sampleDoc } from './helpers.ts';

test('shouldPlan: at a question mark, at 22 words, or at the end of a sentence of 3+ words; not for greetings fragments', () => {
  assert.equal(shouldPlan('So what is left per bag?', false), true);
  assert.equal(shouldPlan('Hello there', true), false, 'two words, even when final');
  assert.equal(shouldPlan('Okay that is clear', true), true);
  assert.equal(shouldPlan('Okay that is clear', false), false, 'not final, no question mark, short');
  assert.equal(shouldPlan(Array(22).fill('word').join(' '), false), true);
  assert.equal(shouldPlan(Array(21).fill('word').join(' '), false), false);
  assert.equal(shouldPlan('', true), false);
  assert.equal(shouldPlan('   ', true), false);
});

test('normalizePlan keeps a good plan', () => {
  const p = normalizePlan({ slide: 4, action: 'circle', targets: ['$5.48'], note: 'enough?', question: { index: 2, status: 'current' }, board: null }, 8);
  assert.deepEqual(p, { slide: 4, action: 'circle', targets: ['$5.48'], note: 'enough?', question: { index: 2, status: 'current' }, board: null });
});

test('normalizePlan turns malformed model output into "do nothing" instead of throwing', () => {
  for (const bad of [null, undefined, 'text', 42, [], {}, { action: 'explode', targets: 'x', slide: 'four' }]) {
    const p = normalizePlan(bad, 8);
    assert.equal(p.action, 'none');
    assert.deepEqual(p.targets, []);
    assert.equal(p.slide, null);
    assert.equal(p.question, null);
  }
});

test('normalizePlan: an action without targets is none; targets are capped at 4; the slide must exist; the note is at most 3 words', () => {
  assert.equal(normalizePlan({ action: 'circle', targets: [] }, 8).action, 'none');
  assert.equal(normalizePlan({ action: 'underline', targets: ['a', 'b', 'c', 'd', 'e', 'f'] }, 8).targets.length, 4);
  assert.equal(normalizePlan({ slide: 9, action: 'none', targets: [] }, 8).slide, null);
  assert.equal(normalizePlan({ slide: 0, action: 'none', targets: [] }, 8).slide, null);
  assert.equal(normalizePlan({ slide: 2.5, action: 'none', targets: [] }, 8).slide, null);
  assert.equal(normalizePlan({ action: 'circle', targets: ['x'], note: 'why on earth is this five' }, 8).note, 'why on earth');
  assert.equal(normalizePlan({ action: 'circle', targets: ['x', '  '] }, 8).targets.length, 1, 'blanks are dropped');
  assert.deepEqual(normalizePlan({ action: 'circle', targets: ['x', 7] }, 8).targets, [], 'a non-text target rejects the whole plan');
  assert.equal(normalizePlan({ question: { index: 1, status: 'finished' } }, 8).question, null);
});

test('the pen schema is strict: every property is required and nothing extra is allowed', () => {
  const walk = (s: { type?: string; properties?: Record<string, unknown>; required?: string[]; additionalProperties?: boolean }, path: string) => {
    if (s.properties) {
      assert.equal(s.additionalProperties, false, `${path} forbids extra keys`);
      assert.deepEqual([...(s.required ?? [])].sort(), Object.keys(s.properties).sort(), `${path} requires all its keys`);
      for (const [k, v] of Object.entries(s.properties)) {
        const sub = v as { anyOf?: unknown[] } & typeof s;
        for (const alt of sub.anyOf ?? []) walk(alt as typeof s, `${path}.${k}`);
        walk(sub, `${path}.${k}`);
      }
    }
  };
  walk(PEN_SCHEMA.schema as never, 'pen');
});

const mark = (box: { x: number; y: number }, extra: Partial<Mark> = {}): Mark => ({ id: 'm', author: 'examiner', kind: 'circle', surface: 'deck:4', box: { ...box, w: 40, h: 14 }, text: 'x', at: 0, seed: 1, ...extra });

test('freshTargets drops what the examiner already marked on this slide, keeps the rest, keeps unresolvable targets', async () => {
  const doc = await sampleDoc();
  const five48 = resolveTarget(doc, { text: '$5.48', page: 4 }, 4);
  assert.ok(!('error' in five48));
  const marks = [mark({ x: five48.box.x + 3, y: five48.box.y - 2 })];
  assert.deepEqual(freshTargets(doc, marks, ['$5.48', 'Green coffee'], 4), ['Green coffee']);
  assert.deepEqual(freshTargets(doc, [], ['$5.48'], 4), ['$5.48']);
  assert.deepEqual(freshTargets(doc, marks, ['not on the page at all'], 4), ['not on the page at all'], 'the tool will refuse it with a reason');
  assert.deepEqual(freshTargets(doc, [mark({ x: five48.box.x, y: five48.box.y, }, { author: 'student' })], ['$5.48'], 4), ['$5.48'], 'the student’s ink does not count');
  assert.deepEqual(freshTargets(doc, [mark({ x: five48.box.x, y: five48.box.y }, { surface: 'deck:5' })], ['$5.48'], 4), ['$5.48'], 'a mark on another slide does not count');
});

test('buildPenContext tells the model who is speaking, what is marked, the plan and the page map', async () => {
  const doc = await sampleDoc();
  const ctx = buildPenContext({
    spoken: 'What is left per bag after shipping?', who: 'examiner', doc, page: 4, surface: 'deck', boardText: '',
    marks: [mark({ x: 0, y: 0 }, { text: '$5.48' })], questions: [{ id: 'q1', title: 'Margin', intent: 'what is left', status: 'current' }],
    ledger: [{ t: 1000, kind: 'heard', who: 'student', text: 'I think it is about five' }], theyMovePages: true,
  });
  assert.match(ctx, /MOVING PAGES: they move the pages \(never change the page\)/);
  assert.match(ctx, /THE EXAMINER IS SAYING: «What is left per bag after shipping\?»/);
  assert.match(ctx, /The student had just said: «I think it is about five»/);
  assert.match(ctx, /ON SCREEN: slide 4/);
  assert.match(ctx, /ALREADY MARKED on this slide: circle “\$5\.48”/);
  assert.match(ctx, /1\. \[current\] Margin: what is left/);
  assert.match(ctx, /\[4\.\d+\] "Green coffee"/);
  const student = buildPenContext({ spoken: '25 times 15%', who: 'student', doc, page: 4, surface: 'board', boardText: 'BOARD TEXT', marks: [], questions: [], ledger: [], theyMovePages: false });
  assert.match(student, /THE STUDENT JUST SAID: «25 times 15%»/);
  assert.match(student, /the shared board\nBOARD TEXT/);
  assert.match(student, /MOVING PAGES: either of you may/);
  assert.match(student, /ALREADY MARKED on this slide: nothing/);
});
