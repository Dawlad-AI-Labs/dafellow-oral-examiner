import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
// No-key source integration example: real director/tools, synthetic host and helper.
import assert from 'node:assert/strict';
import { harness, tick, plan } from '../test/source-harness.mjs';
if (!vm.SourceTextModule) {
  const child = spawnSync(process.execPath, ['--experimental-vm-modules', fileURLToPath(import.meta.url)], { stdio: 'inherit' });
  process.exit(child.status ?? 1);
}
const h = await harness();
h.d.setDirectedActivity({ studentMovesPages: true });
// Host adapters accumulate deltas into a snapshot before calling examinerSaying.
let snapshot = '';
for (const delta of ['What about ', 'alpha?']) {
  snapshot += delta;
  h.d.examinerSaying(snapshot, false, 1);
}
h.requests[0].resolve({ json: plan() });
await tick();
assert.equal(h.state.marks.length, 1);
console.log(JSON.stringify({ event: 'visible-action', page: h.state.page, kind: h.state.marks[0].kind, text: h.state.marks[0].text, box: h.state.marks[0].box }));
h.d.examinerSaying('What about beta?', true, 2);
h.d.examinerSaying('Okay', true, 3);
h.requests[1].resolve({ json: plan({ targets: ['Beta 20'] }) });
await tick();
assert.equal(h.state.marks.length, 1);
console.log(JSON.stringify({ event: 'stale-reply-ignored', marks: h.state.marks.length, requests: h.requests.length }));
