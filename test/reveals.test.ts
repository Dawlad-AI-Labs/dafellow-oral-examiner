// Speech-synced ink: numbered underlines appear as the examiner says them, or by their deadline.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { revealKeys, takeDueReveals, type Reveal } from '../src/engine/reveals.ts';

test('revealKeys: number word, ordinal, figures and the longest word of the target', () => {
  assert.deepEqual(revealKeys(1, 'Shipping -$4.20'), ['two', 'second', '-4.20', 'shipping']);
  assert.deepEqual(revealKeys(0, 'Card fees'), ['one', 'first', 'card'], 'on a tie the first of the longest words wins');
  assert.ok(revealKeys(4, 'x').includes('five'));
  assert.ok(!revealKeys(7, 'x').includes('undefined'), 'past five there is no number word, and no "undefined" key');
});

test('a reveal is taken when its key is spoken, and only then', () => {
  const pending: Reveal[] = [{ id: 'a', keys: ['second', '4.20'], deadline: 10_000 }, { id: 'b', keys: ['third'], deadline: 10_000 }];
  assert.deepEqual(takeDueReveals(pending, 'First, the green coffee', 1000), []);
  assert.equal(pending.length, 2);
  assert.deepEqual(takeDueReveals(pending, 'First, the green coffee. Second, shipping', 1500), ['a']);
  assert.deepEqual(pending.map((p) => p.id), ['b']);
});

test('matching is case-insensitive and a figure counts', () => {
  const pending: Reveal[] = [{ id: 'a', keys: ['Shipping', '4.20'], deadline: 10_000 }];
  assert.deepEqual(takeDueReveals(pending, 'then SHIPPING comes off', 0), ['a']);
  const p2: Reveal[] = [{ id: 'z', keys: ['4.20'], deadline: 10_000 }];
  assert.deepEqual(takeDueReveals(p2, 'it is four dollars and 4.20 cents', 0), ['z']);
});

test('the deadline reveals everything that is late, even with silence', () => {
  const pending: Reveal[] = [{ id: 'a', keys: ['never said'], deadline: 1000 }, { id: 'b', keys: ['never said'], deadline: 5000 }];
  assert.deepEqual(takeDueReveals(pending, '', 2000), ['a']);
  assert.deepEqual(takeDueReveals(pending, '', 6000), ['b']);
  assert.equal(pending.length, 0);
});
