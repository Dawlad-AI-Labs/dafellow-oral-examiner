// Server pieces that need no network: reading a model's JSON out of a messy reply, scrubbing key-shaped words from
// provider errors, and the Host/Origin guard that keeps other websites from using your keys.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseJson, clean, config } from '../server/openai.mjs';
import { makeGuard } from '../server/guard.mjs';

test('parseJson reads one clean object', () => {
  assert.deepEqual(parseJson(['{"a":1}']), { a: 1 });
});

test('parseJson takes the first complete object when a reply carries two, or has text around it', () => {
  assert.deepEqual(parseJson(['{"a":1}{"b":2}']), { a: 1 });
  assert.deepEqual(parseJson(['Here you go: {"a":{"b":"}"}} thanks']), { a: { b: '}' } });
  assert.deepEqual(parseJson(['not json', '{"ok":true}']), { ok: true }, 'the first part that parses wins');
  assert.deepEqual(parseJson(['{"s":"a \\" quote }"}']), { s: 'a " quote }' }, 'braces and quotes inside strings do not end the object');
});

test('parseJson fails clearly when there is no object', () => {
  assert.throws(() => parseJson(['nothing here']), /unreadable JSON/);
  assert.throws(() => parseJson(['{"a":']), /unreadable JSON/);
  assert.throws(() => parseJson([]), /unreadable JSON/);
});

test('clean strips key-shaped words and caps the length', () => {
  assert.equal(clean('The credential sk-abc was rejected for you'), 'The credential … was rejected for you');
  assert.equal(clean('A short-lived ek_12345 expired'), 'A short-lived … expired');
  assert.equal(clean(undefined), '');
  assert.equal(clean('x'.repeat(1000)).length, 400);
});

test('config reports which keys exist as booleans and never returns a secret', () => {
  const saved = { ...process.env };
  process.env.OPENAI_API_KEY = 'sk-test-secret'; process.env.PHONIC_API_KEY = '';
  const c = config();
  assert.equal(c.openai, true);
  assert.equal(c.phonic, false);
  assert.equal(JSON.stringify(c).includes('sk-test-secret'), false);
  process.env.OPENAI_API_KEY = saved.OPENAI_API_KEY ?? ''; if (saved.OPENAI_API_KEY === undefined) delete process.env.OPENAI_API_KEY;
  if (saved.PHONIC_API_KEY === undefined) delete process.env.PHONIC_API_KEY; else process.env.PHONIC_API_KEY = saved.PHONIC_API_KEY;
});

test('the guard accepts this machine’s own host and origin and refuses everything else', () => {
  const ok = makeGuard(5310);
  assert.equal(ok({ headers: { host: 'localhost:5310' } }), true);
  assert.equal(ok({ headers: { host: '127.0.0.1:5310', origin: 'http://127.0.0.1:5310' } }), true);
  assert.equal(ok({ headers: { host: 'localhost:5310', origin: 'http://localhost:5310' } }), true);
  assert.equal(ok({ headers: { host: 'localhost:5310', origin: 'https://evil.example' } }), false, 'another site calling localhost');
  assert.equal(ok({ headers: { host: 'evil.example:5310' } }), false, 'DNS rebinding');
  assert.equal(ok({ headers: { host: 'localhost:9999' } }), false, 'another port');
  assert.equal(ok({ headers: {} }), false);
  assert.equal(ok({ headers: { host: 'localhost:5310', origin: 'not a url' } }), false);
});
