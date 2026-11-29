import { test } from 'node:test';
import assert from 'node:assert/strict';
import { harness, tick, plan, page, doc, pen, targets, rev } from './source-harness.mjs';
let passed=0;
async function check(name,fn){await test(name,fn);passed++;}
await check('G01 page lock bypass: target on page 2 moves locked page 1',async()=>{const h=await harness();h.d.setDirectedActivity({studentMovesPages:true});h.d.examinerSaying('What about beta?',true,1);h.requests[0].resolve({json:plan({targets:['2.1']})});await tick();assert.equal(h.state.page,1);});
await check('G02 late reply marks after ended',async()=>{const h=await harness();h.d.examinerSaying('What about alpha?',true,1);h.state.status='ended';h.requests[0].resolve({json:plan()});await tick();assert.equal(h.state.marks.length,0);});
await check('G02 late reply marks replacement call',async()=>{const h=await harness();h.d.examinerSaying('What about alpha?',true,1);h.reset();h.requests[0].resolve({json:plan()});await tick();assert.equal(h.state.marks.length,0);});
await check('G03 in-flight reply ignores voice back-off',async()=>{const h=await harness();h.d.examinerSaying('What about alpha?',true,1);await h.t.runVoiceTool('point_at',{target:'Alpha 10'});h.requests[0].resolve({json:plan()});await tick();assert.equal(h.state.marks.length,0);});
await check('G04 busy utterance consumed, no retry when free',async()=>{const h=await harness();h.d.examinerSaying('What about alpha?',false,1);h.d.examinerSaying('What about beta?',false,2);h.requests[0].resolve({json:plan({action:'none'})});await tick();h.d.examinerSaying('What about beta?',true,2);assert.equal(h.requests.length,2);});
await check('G05 trigger id survives call reset and suppresses same next-call id',async()=>{const h=await harness();h.d.examinerSaying('What about alpha?',true,0);h.requests[0].resolve({json:plan({action:'none'})});await tick();h.reset();h.d.setDirectedActivity({});h.d.examinerSaying('What about alpha?',true,0);assert.equal(h.requests.length,2);});
await check('G06 malformed board passes normalization and throws after ink clear',async()=>{const h=await harness();h.state.questions=[{title:'Synthetic',status:'todo'}];h.state.marks=[{author:'examiner',surface:'deck:1'}];h.d.examinerSaying('What about alpha?',true,1);h.requests[0].resolve({json:plan({question:{index:1,status:'current'},board:{open:true,math:7}})});await tick();assert.equal(h.state.marks.length,1);assert.ok(!h.events.some(e=>e[0]==='pen_failed'));});
await check('G07 fractional question accepted, throws in act',async()=>{const h=await harness();h.state.questions=[{title:'One',status:'todo'},{title:'Two',status:'todo'}];h.state.marks=[{author:'examiner',surface:'deck:1'}];h.d.examinerSaying('What about alpha?',true,1);h.requests[0].resolve({json:plan({question:{index:1.5,status:'current'}})});await tick();assert.equal(h.state.marks.length,1);assert.ok(!h.events.some(e=>e[0]==='pen_failed'));});
await check('G08 repeated targets in one underline create duplicate marks',async()=>{const h=await harness();h.d.examinerSaying('What about alpha?',true,1);h.requests[0].resolve({json:plan({action:'underline',targets:['Alpha 10','Alpha 10']})});await tick();assert.equal(h.state.marks.length,1);});
await check('G09 word fragments resolve without word boundaries',()=>{assert.ok('error' in targets.resolveTarget(doc,{text:'ha 1'},1));});
await check('G10 reveal fires inside unrelated word',()=>{const p=[{id:'m',keys:['two'],deadline:999999}];assert.deepEqual(rev.takeDueReveals(p,'network',0),[]);});
await check('G11 singleton underline accepted; no 2-target minimum',()=>{assert.equal(pen.normalizePlan(plan({action:'underline',targets:['Alpha 10']}),2).action,'circle');});
await check('G12 board accepts a result absent from student speech',async()=>{const h=await harness();h.d.examinerSaying('What about alpha?',true,1);h.requests[0].resolve({json:plan({board:{open:true,math:['999 = 1000']}})});await tick();assert.deepEqual(Array.from(h.state.board.math),[]);});
await check('G13 missing joined reference silently dropped',()=>{const r=targets.resolveTarget(doc,{ref:'1.1+1.999'},1);assert.ok('error' in r);});
await check('G14 speech before helper reply is not replayed for newly pending reveals',async()=>{const h=await harness();h.d.examinerSaying('First alpha, second beta?',true,1);h.t.syncReveals('First alpha, second beta');h.requests[0].resolve({json:plan({action:'underline',targets:['Alpha 10','Beta 20']})});await tick();assert.equal(h.t.reveals.length,0);assert.ok(h.state.marks[1].revealAt===undefined);});
await check('controls: greeting and pre-existing voice back-off suppress request',async()=>{const h=await harness();h.state.ledger=[];h.d.examinerSaying('What about alpha?',true,1);assert.equal(h.requests.length,0);h.state.ledger=[{kind:'heard'}];await h.t.runVoiceTool('point_at',{target:'Alpha 10'});h.d.examinerSaying('What about alpha?',true,2);assert.equal(h.requests.length,0);});
await check('control: same-call same utterance produces one request',async()=>{const h=await harness();h.d.examinerSaying('What about alpha?',false,1);h.requests[0].resolve({json:plan({action:'none'})});await tick();h.d.examinerSaying('What about alpha?',true,1);assert.equal(h.requests.length,1);});
console.log(`${passed} source-harness checks passed; no network`);

for (const change of ['pause', 'page', 'interruption', 'step-out']) {
 await check('G02 stale response discarded after '+change, async()=>{
  const h=await harness();h.d.examinerSaying('What about alpha?',true,1);
  h.invalidate();
  if(change==='pause')h.state.pausedSince=Date.now();
  if(change==='page')h.state.page=2;
  if(change==='step-out')h.state.steppedOut=true;
  h.requests[0].resolve({json:plan()});await tick();assert.equal(h.state.marks.length,0);
 });
}
await check('A1 repeated same-page quote requires a block id',()=>{
 const p=page(1,'Repeated 10');p.blocks.push({...p.blocks[0],id:'1.2',box:{x:10,y:50,w:120,h:12}});
 const d={...doc,pages:[p]};assert.ok('error' in targets.resolveTarget(d,{text:'Repeated 10'},1));
 assert.ok(!('error' in targets.resolveTarget(d,{ref:'1.2'},1)));
});
await check('G10 complete number boundaries reject 20 inside 200',()=>{
 const pending=[{id:'x',keys:['20'],deadline:999}];assert.deepEqual(rev.takeDueReveals(pending,'200',0),[]);assert.deepEqual(rev.takeDueReveals(pending,'20',0),['x']);
});
await check('G02 reveal work discarded after invalidation',async()=>{
 const h=await harness();await h.t.runTool('underline',{items:['Alpha 10','Beta 20'],page:1});
 assert.equal(h.t.reveals.length,1);h.invalidate();h.t.syncReveals('second');assert.equal(h.t.reveals.length,0);assert.ok(h.state.marks[1].revealAt!==undefined);
});

for(const timing of ['during','after']) await check('G14 mention '+timing+' helper request reveals the second target',async()=>{
 const h=await harness();h.d.examinerSaying('What about alpha?',false,1);
 if(timing==='during')h.d.examinerSaying('First alpha, second beta?',true,1);
 h.requests[0].resolve({json:plan({action:'underline',targets:['Alpha 10','Beta 20']})});await tick();
 if(timing==='after'){assert.equal(h.t.reveals.length,1);h.t.syncReveals('second beta');}
 assert.equal(h.t.reveals.length,0);assert.equal(h.state.marks[1].revealAt,undefined);
});
await check('G08 direct underline tool also deduplicates resolved boxes',async()=>{
 const h=await harness();await h.t.runTool('underline',{items:['Alpha 10','1.1'],page:1});assert.equal(h.state.marks.length,1);
});

await check('G05 own page effect does not admit the same utterance twice',async()=>{
 const h=await harness();h.d.examinerSaying('What about beta?',false,1);
 h.requests[0].resolve({json:plan({slide:2,targets:['Beta 20']})});await tick();assert.equal(h.state.page,2);
 h.d.examinerSaying('What about beta?',true,1);assert.equal(h.requests.length,1);
});
