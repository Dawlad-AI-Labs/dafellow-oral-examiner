import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
const fixture='test/fixtures/voice-sessions';
test('T10 synthetic logs reproduce expected sweep and replay aggregates',()=>{
 const rows=JSON.parse(execFileSync('python3',['tools/aggregates/sweep.py',fixture],{encoding:'utf8'}));
 const sum=(metric: string)=>rows.filter((r: {metric: string})=>r.metric===metric).reduce((n: number,r: {value: number})=>n+r.value,0);
 assert.equal(sum('voice_log_files'),1);assert.equal(sum('sessions_with_start'),1);
 assert.equal(sum('director_decisions'),3);assert.equal(sum('director_failures'),1);
 assert.equal(sum('examiner_utterances'),1);
 const replay=JSON.parse(execFileSync(process.execPath,['tools/aggregates/replay-plans.mjs',fixture],{encoding:'utf8'}));
 assert.deepEqual(replay.counts,{decisions:3,marking_decisions:2,targets:2,block_id_pattern_targets:0,resolved_lexically:1,refused:1,ambiguous:1,singleton_underlines:1,normalized_singleton_underlines:0});
});
test('T11 no-key adapter example emits action and suppresses stale reply',()=>{
 const result=execFileSync('npm',['run','example','--silent'],{encoding:'utf8'}).trim().split('\n').map(line=>JSON.parse(line));
 assert.equal(result[0].event,'visible-action');assert.equal(result[0].kind,'circle');assert.equal(result[0].page,1);
 assert.equal(result[1].event,'stale-reply-ignored');assert.equal(result[1].marks,1);
});
