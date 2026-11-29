// @ts-nocheck -- synthetic transport closures deliberately use partial browser/provider objects.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {measurements,lifecycle} from './round3-scenarios.mjs';
import {harness,doc,page,targets,rev} from './source-harness.mjs';
const result=await measurements();
for(const provider of ['phonic','realtime','live'])test('R3 cancellation through '+provider,()=>{const r=result[provider];assert.equal(r.newMarks,0);assert.equal(r.reveals,0);assert.equal(r.hidden,true);if(provider==='phonic')assert.equal(r.status,'ended');else assert.equal(r.cutoffs,1);});
test('R3 cut-off final cannot admit a new plan',()=>assert.equal(result.cutoff.requests,1));
test('R3 decimal quote, competing id, existing id, missing id',()=>assert.deepEqual(result.decimals,[1,0,1,1]));
test('R3 numeric quotes through all voice marking entry points',async()=>{
 const b=doc.pages[0].blocks[0],old=b.text;b.text='Value 37.9';
 try{for(const name of ['circle','highlight','point_at','underline','write_note']){const h=await harness();const r=await h.t.runTool(name,name==='underline'?{items:['37.9'],page:1}:name==='write_note'?{text:'Here',near:'37.9',page:1}:{target:'37.9',page:1});assert.equal(r.status,'done',name);}}finally{b.text=old;}
});
test('R3 punctuation and short reveal words',()=>assert.deepEqual(result.reveals,[1,1,1,1,1]));
test('R3 signed board values and labels, grouped and decimal values',()=>assert.deepEqual(result.board,[0,1,1,0,1,1]));
test('R3 overlapping complete quotes refused',()=>assert.equal(result.overlap,0));
test('R3 supplementary letter boundaries',()=>assert.deepEqual(result.unicode,[0,0]));
test('R3 unsigned numeric fragments do not match signed speech or reveal',()=>{assert.equal(result.signedFragment,0);assert.equal(rev.takeDueReveals([{id:'m',keys:rev.revealKeys(1,'-10'),deadline:1e9}],'10',0).length,0);});
test('R3 retired name absent from shipped source',()=>assert.equal(result.codename,0));
test('R3 new turn cancels previous hidden reveals',async()=>{const h=await harness();await h.t.runTool('underline',{items:['Alpha 10','Beta 20'],page:1});h.d.examinerSaying('Hi',false,9);h.t.syncReveals('second beta');assert.equal(h.t.reveals.length,0);assert.ok(h.state.marks[1].revealAt);});
test('R3 board anchors preserve sign and full numeric token',async()=>{const {findPlaced}=await import('../src/engine/board.ts');const items=[{text:'Loss -10',key:'a'},{text:'Loss 100',key:'b'}];assert.equal(findPlaced(items,'10'),undefined);assert.equal(findPlaced(items,'-10')?.key,'a');});
test('R3 Realtime cleared output invalidates pending work',async()=>{const r=await lifecycle('realtime','output_audio_buffer.cleared');assert.equal(r.newMarks,0);assert.equal(r.hidden,true);assert.equal(r.cutoffs,1);});
test('R3 Realtime failed response invalidates pending work',async()=>{const r=await lifecycle('realtime','response.done');assert.equal(r.newMarks,0);assert.equal(r.hidden,true);assert.equal(r.cutoffs,1);});
test('R3 voice action permanently discards older director work',async()=>{const h=await harness();h.d.examinerSaying('What about alpha?',true,1);await h.t.runVoiceTool('point_at',{target:'Alpha 10'});const real=Date.now;Date.now=()=>real()+9000;try{h.requests[0].resolve({json:{slide:null,action:'circle',targets:['Beta 20'],note:null,question:null,board:null}});await new Promise(r=>setImmediate(r));assert.equal(h.state.marks.length,0);}finally{Date.now=real;}});
test('R3 signed currency stays signed at resolver and reveal entry',()=>{assert.equal(targets.exactSpan('-$4.20','4.20'),-1);assert.equal(targets.exactSpan('-$4.20','-4.20'),0);assert.ok(rev.revealKeys(1,'-$4.20').includes('-4.20'));});
test('R3 director resolves a printed decimal through freshTargets and tools',async()=>{const b=doc.pages[0].blocks[0],old=b.text;b.text='Value 37.9';try{const h=await harness();h.d.examinerSaying('What about that value?',true,1);h.requests[0].resolve({json:{slide:null,action:'circle',targets:['37.9'],note:null,question:null,board:null}});await new Promise(r=>setImmediate(r));assert.equal(h.state.marks.length,1);}finally{b.text=old;}});
test('R3 session invalidates new turn before its first delta can reveal old ink',async()=>{const r=await lifecycle('newturn');assert.equal(r.hidden,true);assert.equal(r.newMarks,0);});
test('R3 participant input cancels pending work after normal voice final',async()=>{const r=await lifecycle('input');assert.equal(r.hidden,true);assert.equal(r.newMarks,0);});

for (const event of ['user_started_speaking', 'interrupted_response']) test('Phonic '+event+' discards pending visuals', async () => { const r = await lifecycle('phonic', event); assert.equal(r.newMarks, 0); assert.equal(r.reveals, 0); assert.equal(r.hidden, true); });
