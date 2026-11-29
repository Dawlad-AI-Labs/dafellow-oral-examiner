import { test } from 'node:test';
import assert from 'node:assert/strict';
import { asTarget, resolveTarget, type DocData } from '../src/engine/targets.ts';

test('decimal 5.48 refuses a competing block id instead of silently marking it', () => {
  const block = (id: string, page: number, text: string) => ({ id, page, text, box: { x: 0, y: 0, w: 100, h: 10 }, size: 10, row: 0 });
  const doc: DocData = { id: 'decimal', name: 'Decimal ambiguity', pages: Array.from({ length: 5 }, (_, i) => {
    const blocks = i === 0 ? [block('1.1', 1, 'Price 5.48')] : i === 4 ? [block('5.48', 5, 'Unrelated heading')] : [];
    return { n: i + 1, width: 600, height: 800, blocks, rows: blocks.map(b => [b]) };
  }) };
  const result = resolveTarget(doc, asTarget('5.48'), 1);
  assert.ok('error' in result, 'a decimal and a different block id compete: refuse rather than guess');
  assert.match(result.error, /Ambiguous/);
  assert.equal('error' in resolveTarget(doc, { ref: '5.48' }, 1), false, 'explicit ref remains available');
  assert.equal('error' in resolveTarget(doc, { text: 'Price 5.48' }, 1), false, 'a longer quote remains available');
});
