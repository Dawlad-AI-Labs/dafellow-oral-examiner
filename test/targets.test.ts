// Document target resolution: what the examiner names ("$5.48", "Shipping -$4.20", block "4.1") becomes a box on the
// right page, using the text map of the real sample deck. No network, no browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveTarget, documentMap, pageText, asTarget, union, type DocData } from '../src/engine/targets.ts';
import { SAMPLE_PROBES } from '../src/dev/sample-probes.ts';
import { sampleDoc } from './helpers.ts';

test('the sample deck has 8 pages and a text layer with stable block ids', async () => {
  const doc = await sampleDoc();
  assert.equal(doc.pages.length, 8);
  for (const p of doc.pages) assert.ok(p.blocks.length > 3, `page ${p.n} has text blocks`);
  const ids = doc.pages.flatMap((p) => p.blocks.map((b) => b.id));
  assert.equal(new Set(ids).size, ids.length, 'block ids are unique');
  assert.match(ids[0], /^1\.1$/);
});

for (const probe of SAMPLE_PROBES) {
  test(`resolves ${probe.name}: ${JSON.stringify(probe.target)}`, async () => {
    const doc = await sampleDoc();
    const r = resolveTarget(doc, probe.target, probe.currentPage);
    assert.ok(!('error' in r), 'error' in r ? r.error : '');
    assert.equal(r.page, probe.page);
    assert.ok(r.text.includes(probe.expect), `"${r.text}" should include "${probe.expect}"`);
    assert.ok(r.box.w > 0 && r.box.h > 0 && r.box.x >= 0 && r.box.y >= 0, 'a real box on the page');
  });
}

test('a figure inside a block is cut out by character share, narrower than the block', async () => {
  const doc = await sampleDoc();
  const whole = resolveTarget(doc, { text: 'Payment fees are 2.9% plus 30 cents on every charge.', page: 3 }, 3);
  const part = resolveTarget(doc, { text: '2.9%', page: 3 }, 3);
  assert.ok(!('error' in whole) && !('error' in part));
  assert.ok(part.box.w < whole.box.w / 2, 'the cut-out box is a fraction of the block');
  assert.ok(part.box.x >= whole.box.x);
});

test('a row target spans both columns of a table line', async () => {
  const doc = await sampleDoc();
  const r = resolveTarget(doc, { text: 'Card fees -$0.82' }, 4);
  assert.ok(!('error' in r));
  assert.equal(r.refs.length, 2, 'label and value are two blocks');
  const label = resolveTarget(doc, { text: 'Card fees', page: 4 }, 4);
  assert.ok(!('error' in label));
  assert.ok(r.box.w > label.box.w, 'the row box is wider than its label');
});

test('block ids resolve, join with + or spaces, and must share a page', async () => {
  const doc = await sampleDoc();
  const a = resolveTarget(doc, { ref: '4.2' }, 1);
  assert.ok(!('error' in a) && a.page === 4);
  const joined = resolveTarget(doc, { ref: '4.2+4.3' }, 1);
  assert.ok(!('error' in joined) && joined.refs.length === 2);
  assert.ok(joined.box.w >= a.box.w);
  const cross = resolveTarget(doc, { ref: '4.2+5.2' }, 1);
  assert.ok('error' in cross, 'blocks from two pages are not one target');
});

test('punctuation and case differences still match (loose match), and unknown text is an error that says so', async () => {
  const doc = await sampleDoc();
  assert.ok(!('error' in resolveTarget(doc, { text: 'WHAT IS LEFT PER BAG', page: 4 }, 4)));
  assert.ok(!('error' in resolveTarget(doc, { text: 'card fees -$0.82' }, 4)));
  const miss = resolveTarget(doc, { text: 'monthly recurring revenue' }, 1);
  assert.ok('error' in miss);
  assert.match(miss.error, /not on the slides/);
  assert.ok('error' in resolveTarget(doc, {}, 1));
});

test('the current page is searched first, so a repeated phrase lands on the page being discussed', async () => {
  const doc = await sampleDoc();
  const on5 = resolveTarget(doc, { text: 'Left per bag' }, 5);
  const on4 = resolveTarget(doc, { text: 'Left per bag', page: 4 }, 1);
  assert.ok(!('error' in on5) && on5.page === 5);
  assert.ok(!('error' in on4) && on4.page === 4);
});

test('asTarget tells block ids from quotes', () => {
  assert.deepEqual(asTarget('9.18'), { ref: '9.18', text: '9.18', page: undefined });
  assert.deepEqual(asTarget('9.3+9.4', 9), { ref: '9.3+9.4', page: 9 });
  assert.deepEqual(asTarget('$5.48', 4), { text: '$5.48', page: 4 });
  assert.deepEqual(asTarget('4.5 percent'), { text: '4.5 percent', page: undefined });
});

test('documentMap lists every page and truncates long maps; pageText reads rows left to right', async () => {
  const doc = await sampleDoc();
  const map = documentMap(doc);
  assert.match(map, /--- Page 8/);
  assert.match(map, /\[4\.\d+\] "Green coffee"/);
  assert.ok(documentMap(doc, 200).endsWith('…(truncated)'));
  const text = pageText(doc, 4);
  assert.match(text, /Green coffee {3}-\$5\.40/);
  assert.equal(pageText(doc, 99), '');
});

test('union covers all boxes', () => {
  assert.deepEqual(union([{ x: 10, y: 10, w: 5, h: 5 }, { x: 20, y: 30, w: 10, h: 2 }]), { x: 10, y: 10, w: 20, h: 22 });
});

test('a hand-built document works too (the resolver needs no pdf.js)', () => {
  const box = { x: 0, y: 0, w: 100, h: 10 };
  const doc: DocData = { id: 'x', name: 'x', pages: [{ n: 1, width: 100, height: 100, blocks: [{ id: '1.1', page: 1, text: 'Driver keeps 80%', box, size: 10, row: 0 }], rows: [[{ id: '1.1', page: 1, text: 'Driver keeps 80%', box, size: 10, row: 0 }]] }] };
  const r = resolveTarget(doc, { text: '80%' }, 1);
  assert.ok(!('error' in r));
  assert.equal(r.text, '80%');
  assert.ok(r.box.x > 50, 'the figure sits at the end of the line');
});


test('A2 sample glyph advances reduce proportional token-box errors', async () => {
  const { execFileSync } = await import('node:child_process');
  const raw = execFileSync(process.execPath, ['tools/measure-boxes.mjs'], { encoding: 'utf8' });
  const result = JSON.parse(raw.slice(raw.indexOf('{')));
  assert.equal(result.covered_blocks, 95);
  assert.equal(result.tokens, 428);
  assert.ok(result.max_start_error_page_units < 1e-8);
  assert.ok(result.max_width_error_page_units < 1e-8);
});
