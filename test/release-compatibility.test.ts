import { test } from 'node:test';
import assert from 'node:assert/strict';
import { harness, tick, plan } from './source-harness.mjs';

test('same utterance retains pending plan and admits only once', async () => {
  const h = await harness();
  h.d.examinerSaying('What about alpha?', false, 1);
  h.d.examinerSaying('What about alpha and beta?', true, 1);
  h.requests[0].resolve({ json: plan() });
  await tick();
  assert.equal(h.requests.length, 1);
  assert.equal(h.state.marks.length, 1);
});
for (const event of ['new utterance', 'page change', 'call end']) {
  test(`${event} discards pending plan and hidden reveals`, async () => {
    const h = await harness();
    h.d.examinerSaying('What about alpha?', true, 1);
    await h.t.runTool('underline', { items: ['Alpha 10', 'Beta 20'], page: 1 });
    if (event === 'new utterance') h.d.examinerSaying('Okay', false, 2);
    else { h.invalidate(); if (event === 'page change') h.state.page = 2; else h.state.status = 'ended'; }
    h.t.syncReveals('second beta');
    h.requests[0].resolve({ json: plan() });
    await tick();
    assert.equal(h.state.marks.length, 2);
    assert.equal(h.t.reveals.length, 0);
    assert.ok((h.state.marks[1] as { revealAt?: number }).revealAt !== undefined);
  });
}
test('voice screen tool discards pending plan and hidden reveals', async () => {
  const h = await harness();
  h.d.examinerSaying('What about alpha?', true, 1);
  await h.t.runTool('underline', { items: ['Alpha 10', 'Beta 20'], page: 1 });
  await h.t.runVoiceTool('point_at', { target: 'Alpha 10' });
  h.t.syncReveals('second beta');
  h.requests[0].resolve({ json: plan() });
  await tick();
  assert.equal(h.state.marks.length, 2);
  assert.equal(h.t.reveals.length, 0);
  assert.ok((h.state.marks[1] as { revealAt?: number }).revealAt !== undefined);
});
test('protected answers refuse voice and director marks after lifecycle port', async () => {
  const h = await harness();
  h.state.questions = [{ title: 'Find alpha', status: 'current', protect: ['Alpha 10'] }];
  assert.equal((await h.t.runTool('circle', { target: 'Alpha 10' })).status, 'refused');
  h.d.examinerSaying('Given 20, what about alpha?', true, 1);
  h.requests[0].resolve({ json: plan() });
  await tick();
  assert.equal(h.state.marks.length, 0);
});
test('answer fallback still withholds figures while asking without a spoken figure', async () => {
  const h = await harness();
  h.state.questions = [];
  h.d.examinerSaying('What about alpha?', true, 1);
  h.requests[0].resolve({ json: plan() });
  await tick();
  assert.equal(h.state.marks.length, 0);
});
