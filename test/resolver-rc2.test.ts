import { test } from 'node:test';
import assert from 'node:assert/strict';
import { asTarget, resolveTarget, type DocData } from '../src/engine/targets.ts';
import { freshTargets } from '../src/engine/penPlan.ts';
import { harness, tick, plan, doc as harnessDoc } from './source-harness.mjs';

function document(...texts: string[][]): DocData {
  return { id: 'rc2', name: 'Resolver regression', pages: texts.map((lines, i) => {
    const blocks = lines.map((text, j) => ({ id: `${i+1}.${j+1}`, page: i+1, text, box: { x: 0, y: j*20, w: text.length*10, h: 10 }, size: 10, row: j, charOffsets: Array.from({ length: text.length+1 }, (_, k) => k*10) }));
    return { n: i+1, width: 800, height: 800, blocks, rows: blocks.map(b => [b]) };
  }) };
}
for (const [text, quote, expected] of [
  ['Note: Break-even at 18,500 members today', 'Break even at 18,500 members', 'Break-even at 18,500 members'],
  ['Fee $0.41 per member', '$ 0.41', '$0.41'],
  ['A 13% sales tax applies', '13 % sales tax', '13% sales tax'],
  ['Note: Break— even now', 'Break even', 'Break— even'],
]) test(`separator-only cutout: ${quote}`, () => {
  const r = resolveTarget(document([text]), asTarget(quote), 1);
  assert.ok(!('error' in r));
  assert.equal(r.text, expected);
  assert.equal(r.box.x, text.indexOf(expected)*10);
  assert.equal(r.box.w, expected.length*10);
});
for (const text of ['Break-even then Break even', 'Break-even then Break-even']) test(`relaxed repetition refuses: ${text}`, () => {
  // Ensure the exact path fails, then both relaxed occurrences must compete.
  assert.ok('error' in resolveTarget(document([text]), { text: 'Break  - even' }, 1));
});
for (const [text, quote] of [['Value 20.5', '20 . 5 extra'], ['Loss -$0.41', '$ 0.41'], ['Loss -$ 0.41', '$0 .41'], ['Loss - $0.41', '$ 0.41'], ['scatter', 'cat'], ['Value 114.5', '14 .5']]) test(`relaxed boundary/sign refusal: ${text}`, () => {
  assert.ok('error' in resolveTarget(document([text]), asTarget(quote), 1));
});
test('no named slide searches current page first then other pages; named slide and page lock restrict', () => {
  const doc = document(['Here'], ['212 students']);
  const r = resolveTarget(doc, asTarget('212 students'), 1);
  assert.ok(!('error' in r)); assert.equal(r.page, 2);
  assert.deepEqual(freshTargets(doc, [], ['212 students'], 1), ['212 students']);
  assert.ok('error' in resolveTarget(doc, asTarget('212 students', 1), 1));
  assert.ok('error' in resolveTarget(doc, asTarget('212 students'), 1, { onlyPage: 1 }));
  assert.deepEqual(freshTargets(doc, [], ['212 students'], 1, 1), []);
  const repeated = document(['212 students'], ['212 students']);
  const local = resolveTarget(repeated, asTarget('212 students'), 2);
  assert.ok(!('error' in local)); assert.equal(local.page, 2);
});
for (const mode of ['free', 'named', 'locked', 'protected']) test(`director cross-page entry: ${mode}`, async () => {
  const block = harnessDoc.pages[1].blocks[0], old = block.text;
  block.text = '212 students';
  try {
    const h = await harness();
    if (mode === 'locked') h.t.setStudentMovesPages(true);
    if (mode === 'protected') h.state.questions[0].protect = ['212 students'];
    h.d.examinerSaying('Look at 212 students.', true, 1);
    h.requests[0].resolve({ json: plan({ slide: mode === 'named' ? 1 : null, targets: ['212 students'] }) });
    await tick();
    assert.equal(h.state.marks.length, mode === 'free' ? 1 : 0);
    assert.equal(h.state.page, mode === 'free' ? 2 : 1);
  } finally { block.text = old; }
});

test('relaxed row cuts both edge blocks and detects competing occurrences', () => {
  const doc = document(['Note: Break-even', 'at 18,500 members today']);
  doc.pages[0].rows = [doc.pages[0].blocks];
  const r = resolveTarget(doc, { text: 'Break even at 18,500 members' }, 1);
  assert.ok(!('error' in r));
  assert.equal(r.text, 'Break-even at 18,500 members');
  assert.equal(r.refs.length, 2);
  doc.pages[0].blocks.push({ ...doc.pages[0].blocks[0], id: '1.3', text: 'Break-even at 18,500 members' });
  assert.ok('error' in resolveTarget(doc, { text: 'Break even at 18,500 members' }, 1));
});
test('duplicate-mark filtering uses the resolved page', () => {
  const doc = document(['Here'], ['212 students']);
  const mark = { author: 'examiner', surface: 'deck:1', box: doc.pages[1].blocks[0].box };
  assert.deepEqual(freshTargets(doc, [mark as never], ['212 students'], 1), ['212 students']);
  mark.surface = 'deck:2';
  assert.deepEqual(freshTargets(doc, [mark as never], ['212 students'], 1), []);
});
