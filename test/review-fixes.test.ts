// Regression tests for the defects an outside review found in v0.1.0 (27 November 2026). Each test names the defect.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveTarget, onBoundary, type DocData, type Block } from '../src/engine/targets.ts';
import { normalizePlan, rejectPlan } from '../src/engine/penPlan.ts';
import { saysWord, takeDueReveals, type Reveal } from '../src/engine/reveals.ts';
import { sampleDoc } from './helpers.ts';

const block = (id: string, page: number, text: string, x = 0, y = 0): Block => ({ id, page, text, box: { x, y, w: 200, h: 10 }, size: 10, row: y });
const docOf = (pages: Block[][]): DocData => ({ id: 'd', name: 'd', pages: pages.map((blocks, i) => ({ n: i + 1, width: 600, height: 800, blocks, rows: blocks.map((b) => [b]) })) });

test('page lock: with onlyPage, a target that is only on another page is refused instead of turning the page', async () => {
  const doc = await sampleDoc();
  const free = resolveTarget(doc, { text: 'Green coffee' }, 1);
  assert.ok(!('error' in free) && free.page === 4, 'unlocked, it is found on page 4');
  const locked = resolveTarget(doc, { text: 'Green coffee' }, 1, { onlyPage: 1 });
  assert.ok('error' in locked);
  assert.match(locked.error, /student moves the pages/);
  const ref = resolveTarget(doc, { ref: '4.2' }, 1, { onlyPage: 1 });
  assert.ok('error' in ref, 'a block id on another page is refused too');
  assert.ok(!('error' in resolveTarget(doc, { text: 'Green coffee' }, 4, { onlyPage: 4 })), 'on the locked page it still resolves');
});

test('numbers: "5" does not land inside "50", "$50,000" or "5.48"', () => {
  const doc = docOf([[block('1.1', 1, 'Revenue $50,000'), block('1.2', 1, 'Margin $5.48'), block('1.3', 1, 'Step 5 of 8', 0, 20)]]);
  const r = resolveTarget(doc, { text: '5' }, 1);
  assert.ok(!('error' in r));
  assert.deepEqual(r.refs, ['1.3']);
  assert.equal(onBoundary('revenue $50,000', 9, 1), false);
  assert.equal(onBoundary('margin $5.48', 8, 1), false, '"5" is the start of 5.48');
  assert.equal(onBoundary('margin $5.48', 10, 2), false, '"48" is the end of 5.48');
});

test('ambiguity: the same words twice on a page are refused, not guessed', () => {
  const doc = docOf([[block('1.1', 1, 'Revenue $50,000'), block('1.2', 1, 'Cash reserves $50,000', 0, 20)]]);
  const r = resolveTarget(doc, { text: '$50,000' }, 1);
  assert.ok('error' in r);
  assert.match(r.error, /appears 2 times/);
  assert.ok(!('error' in resolveTarget(doc, { text: 'Cash reserves $50,000' }, 1)), 'the longer words are unique');
});

test('ambiguity: a block that is exactly the words wins over the same words inside a sentence', () => {
  const doc = docOf([[block('1.1', 1, 'Left per bag'), block('1.2', 1, 'Lifetime value is left per bag over churn', 0, 20)]]);
  const r = resolveTarget(doc, { text: 'Left per bag' }, 1);
  assert.ok(!('error' in r) && r.refs[0] === '1.1');
});

test('block ids: a number that names no block ("9.18" said as a price) is read as words; a partial id list is refused', () => {
  const doc = docOf([[block('1.1', 1, 'Price per kilo 9.18')]]);
  const r = resolveTarget(doc, { ref: '9.18' }, 1);
  assert.ok(!('error' in r) && r.text === '9.18');
  const partial = resolveTarget(docOf([[block('1.1', 1, 'a'), block('1.2', 1, 'b')]]), { ref: '1.1+1.9' }, 1);
  assert.ok('error' in partial, '1.9 does not exist, so 1.1+1.9 is not drawn as 1.1');
});

test('whole plan: any malformed field rejects the whole plan, so it can never turn the page without its mark', () => {
  for (const bad of [
    { slide: 3, action: 'explode', targets: ['x'] },
    { slide: 3, action: 'circle', targets: ['x'], question: { index: 1, status: 'finished' } },
    { slide: 99, action: 'circle', targets: ['x'] },
    { slide: 3, action: 'circle', targets: ['x'], board: { open: 'yes' } },
    { slide: 3, action: 'none', targets: [], board: { open: true, title: null, subtitle: null, bars: [{ label: 'a', segments: [{ label: 'b', value: 'ten' }] }], math: null, flow: null, circle: null } },
  ]) {
    const p = normalizePlan(bad, 8);
    assert.equal(p.slide, null, JSON.stringify(bad));
    assert.equal(p.action, 'none');
    assert.equal(p.question, null);
    assert.equal(p.board, null);
    assert.ok(p.rejected, 'the reason is kept for the log');
  }
  assert.equal(rejectPlan({ slide: 2, action: 'circle', targets: ['x'], note: null, question: null, board: null }, 8), null);
});

test('reveals: keys match whole words only ("one" is not in "money", "5" not in "50")', () => {
  assert.equal(saysWord('that is a lot of money', 'one'), false);
  assert.equal(saysWord('is someone there', 'one'), false);
  assert.equal(saysWord('and one more thing', 'one'), true);
  assert.equal(saysWord('about 50 dollars', '5'), false);
  assert.equal(saysWord('margin is 5.48 now', '5.48'), true);
  assert.equal(saysWord('margin is 5.48 now', '5'), false);
  const pending: Reveal[] = [{ id: 'a', keys: ['two', 'second'], deadline: 10_000 }];
  assert.deepEqual(takeDueReveals(pending, 'between the network and the money', 0), []);
});

test('answer guard: while asking, figures stay unmarked until the examiner names one', async () => {
  const { answerTargets, figures } = await import('../src/engine/penPlan.ts');
  assert.deepEqual(figures('$550k a month, 20,000 rides, 40%'), [550000, 20000, 40]);
  assert.deepEqual(figures('a hundred billion dollar market, five cities, twenty-five dollars'), [100e9, 5, 25]);
  const asking = { question: { index: 2, status: 'current' as const } };
  const lines = [{ target: '4.6', text: 'Left per bag $5.48' }, { target: 'Costs come off one by one', text: 'Costs come off one by one' }];
  // The examiner asks for the number before naming any: the line with the figure is the student's to find.
  assert.deepEqual(answerTargets(asking, 'So walk me through it: what is left per bag once the costs come off', lines), ['4.6']);
  // Once the examiner names a figure, it is talking about the numbers, so the pen may show them.
  assert.deepEqual(answerTargets(asking, 'You have eighteen dollars a bag; what is left once the costs come off', lines), []);
  // Not asking (no current question, no question mark): the guard stays out of it.
  assert.deepEqual(answerTargets({ question: null }, 'Here the costs come off one by one', lines), []);
  assert.deepEqual(answerTargets({ question: null }, 'What is left per bag?', lines), ['4.6']);
});

test('protect list: the current question names what the student must find, and only that stays unmarked', async () => {
  const { answerTargets, isProtected } = await import('../src/engine/penPlan.ts');
  const lines = [{ target: 'Revenue $100,000', text: 'Revenue $100,000' }, { target: 'Net profit $28,000', text: 'Net profit $28,000' }];
  const netProfit = { protect: ['Net profit'] };
  const asking = { question: { index: 1, status: 'current' as const } };
  // An outside reviewer's two cases. A: a figure was said, but not the one asked for.
  assert.deepEqual(answerTargets(asking, 'Given that your revenue is $100,000, what is your net profit?', lines, netProfit), ['Net profit $28,000']);
  // B: the question is about a figure, not asking for it; pointing at revenue is fine.
  assert.ok(!answerTargets(asking, 'Looking at your revenue, why did it increase?', lines, netProfit).includes('Revenue $100,000'));
  // Without a list, the figures fallback gets both cases wrong, which is why the list is the rule.
  assert.deepEqual(answerTargets(asking, 'Given that your revenue is $100,000, what is your net profit?', lines), []);
  assert.deepEqual(answerTargets(asking, 'Looking at your revenue, why did it increase?', lines), ['Revenue $100,000', 'Net profit $28,000']);
  // Figures protect by value, phrases by whole words.
  assert.ok(isProtected('Profit: $28k', ['$28,000']));
  assert.ok(!isProtected('Net profit margin', ['profit m']));
  assert.ok(!isProtected('Revenue $100,000', ['Net profit']));
});

test('protect list is enforced where marks are made: the tool refuses it for the voice and the pen alike', async () => {
  const src = (await import('node:fs')).readFileSync(new URL('../src/engine/tools.ts', import.meta.url), 'utf8');
  assert.match(src, /isProtected\(r\.text, current\?\.protect\)/, 'onSlide checks the current question before anything is drawn or the page turns');
});

test('protect list round-trips through the Activity JSON; the Northwind example protects the lifetime on slide 5', async () => {
  const { activityFromJson, activityToJson } = await import('../src/engine/activityJson.ts');
  const { readFileSync } = await import('node:fs');
  const base = { id: 'a1', kind: 'defence', courseId: 'c', appointmentId: 'p', owner: { name: 'P', short: 'P', initials: 'P' }, title: 't', defend: 'd', outcomes: [], brings: { kind: 'pdf', sample: true }, lengthMin: 8, tries: 1, howToAsk: [], leaveAlone: [], examples: [], noteForYou: [], questions: [], status: 'draft', updatedAt: 0 } as never;
  const a = activityFromJson(readFileSync(new URL('../examples/northwind-activity.json', import.meta.url), 'utf8'), base);
  assert.deepEqual(a.questions[1].protect, ['Average lifetime', 'Lifetime value per subscriber']);
  assert.deepEqual(activityToJson(a).questions?.[1].protect, ['Average lifetime', 'Lifetime value per subscriber']);
  assert.throws(() => activityFromJson({ questions: [{ title: 't', intent: 'i', protect: [3] }] } as never, base), /protect/);
  const doc = await sampleDoc();
  const { isProtected } = await import('../src/engine/penPlan.ts');
  const slide5 = doc.pages[4].blocks.filter((b) => isProtected(b.text, a.questions[1].protect)).map((b) => b.text);
  assert.ok(slide5.length >= 2 && slide5.every((t) => /lifetime/i.test(t)), 'only the lifetime lines on slide 5 are protected: ' + slide5.join(' | '));
});
