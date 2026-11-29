// @ts-nocheck -- offline browser transports and provider events are intentionally synthetic.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {harness,voiceHarness,tick,plan} from './source-harness.mjs';

async function setup(provider) {
 const h=await harness();let spoken='',utterance=1;
 const v=await voiceHarness(provider,e=>{
  if(e.type==='heard'){h.invalidate();return;}
  if(e.type!=='said')return;
  if(e.final){if(e.replace)h.invalidate();else if(spoken.trim())h.d.examinerSaying(spoken,true,utterance);spoken='';utterance++;}
  else {spoken+=e.text;h.d.examinerSaying(spoken,false,utterance);h.t.syncReveals(spoken);}
 });
 return {...v,h,async silent(events){const n=v.events.filter(e=>e.type==='said').length,r=h.requests.length;for(const e of events)await v.emit(e);assert.equal(v.events.filter(e=>e.type==='said').length,n);assert.equal(h.requests.length,r);}};
}
const created=id=>({type:'response.created',response:{id}});
const delta=(id,text='What about alpha?')=>({type:'response.output_audio_transcript.delta',response_id:id,delta:text});
const chunk=(text='What about alpha?')=>({type:'audio_chunk',text});
const output=(start,end,text='What about alpha?')=>({type:'session.output_transcript.delta',delta:text,start_ms:start,end_ms:end});

test('Realtime binds transcripts, tool calls and completion to the current response id',async()=>{
 const v=await setup('realtime');await v.emit(created('old'));await v.emit(delta('old'));assert.equal(v.h.requests.length,1);
 await v.emit({type:'response.output_audio_transcript.done',response_id:'old'});await v.emit(created('new'));
 await v.silent([delta('old'),{type:'response.output_audio_transcript.done',response_id:'old'},{type:'response.done',response:{id:'old',status:'failed'}},{type:'response.function_call_arguments.done',response_id:'old',name:'circle'},delta(undefined)]);
 assert.equal(v.tools.length,0);await v.emit(delta('new','What about '));await v.emit(delta('new','beta?'));assert.equal(v.h.requests.length,2);
});
test('Realtime interruption and transcript completion reject trailing deltas; next response resumes',async()=>{
 const v=await setup('realtime');await v.emit(created('old'));await v.emit(delta('old'));
 await v.emit({type:'input_audio_buffer.speech_started'});await v.silent([delta('old')]);await v.emit(created('new'));
 await v.silent([delta('old')]);await v.emit(delta('new'));await v.emit({type:'response.output_audio_transcript.done',response_id:'new'});await v.silent([delta('new')]);
 assert.equal(v.h.requests.length,2);
});
for(const interrupt of ['user_started_speaking','interrupted_response'])test('Phonic '+interrupt+' closes text admission until assistant start',async()=>{
 const v=await setup('phonic');await v.silent([chunk()]);await v.emit({type:'assistant_started_speaking'});await v.emit(chunk('What about '));await v.emit(chunk('alpha?'));assert.equal(v.h.requests.length,1);
 await v.emit({type:interrupt});await v.silent([chunk(),{type:'user_finished_speaking'},chunk()]);
 await v.emit({type:'assistant_started_speaking'});await v.emit(chunk('What about beta?'));assert.equal(v.h.requests.length,2);
});
test('Phonic finish and playback completion never let trailing chunks open an utterance',async()=>{
 const v=await setup('phonic');await v.emit({type:'assistant_started_speaking'});await v.emit(chunk());await v.emit({type:'assistant_finished_speaking'});
 await v.silent([chunk(''),chunk('old question?')]);v.played(1);await v.silent([chunk(''),chunk('old question?')]);
 await v.emit({type:'assistant_started_speaking'});await v.emit(chunk('What about beta?'));assert.equal(v.h.requests.length,2);
});
test('Live timeline rejects old speech after interruption and after newer output; normal stream resumes',async()=>{
 const v=await setup('live');await v.emit(output(100,200));v.flush();assert.equal(v.h.requests.length,1);
 await v.emit({type:'session.input_transcript.delta',delta:'Wait',start_ms:300,end_ms:400});
 await v.silent([output(150,250),output(350,450),{type:'session.output_transcript.delta',delta:'unbound question?'}]);
 await v.emit(output(500,550,'What about '));await v.emit(output(550,600,'beta?'));assert.equal(v.h.requests.length,2);
 await v.silent([output(100,200),output(500,550)]);
});
test('Live delegated tools bind to backend response id and reject interrupted work',async()=>{
 const v=await setup('live');const backend=event=>v.emit({type:'response.event',event});
 await backend(created('old'));await backend(created('new'));const tool=id=>({type:'response.output_item.done',response_id:id,item:{type:'function_call',name:'circle',arguments:'{}'}});
 await backend(tool('old'));assert.equal(v.tools.length,0);await backend(tool('new'));assert.equal(v.tools.length,1);
 await v.emit({type:'session.input_transcript.delta',delta:'Wait',start_ms:0,end_ms:100});await backend(tool('new'));assert.equal(v.tools.length,1);
});
for(const provider of ['realtime','phonic','live'])test(provider+' stop suppresses even a fresh provider event',async()=>{
 const v=await setup(provider);v.session.stop();await v.silent(provider==='realtime'?[created('new'),delta('new')]:provider==='phonic'?[{type:'assistant_started_speaking'},chunk()]:[output(100,200)]);
});
test('Live missing input timing fails closed rather than guessing a new reply',async()=>{
 const v=await setup('live');await v.emit({type:'session.input_transcript.delta',delta:'Wait'});await v.silent([output(100,200)]);
});
for(const provider of ['realtime','phonic','live'])test(provider+' late output cannot restart planning or revive interrupted marks',async()=>{
 const v=await setup(provider);
 if(provider==='realtime'){await v.emit(created('old'));await v.emit(delta('old'));await v.emit({type:'input_audio_buffer.speech_started'});}
 if(provider==='phonic'){await v.emit({type:'assistant_started_speaking'});await v.emit(chunk());await v.emit({type:'user_started_speaking'});}
 if(provider==='live'){await v.emit(output(100,200));await v.emit({type:'session.input_transcript.delta',delta:'Wait',start_ms:300,end_ms:400});}
 assert.equal(v.h.requests.length,1);
 await v.silent(provider==='realtime'?[delta('old')]:provider==='phonic'?[chunk()]:[output(100,200)]);
 v.h.requests[0].resolve({json:plan()});await tick();assert.equal(v.h.state.marks.length,0);
});
test('Live timed participant input restores admission after missing timing',async()=>{
 const v=await setup('live');await v.emit({type:'session.input_transcript.delta',delta:'Wait'});
 await v.silent([output(100,200)]);await v.emit({type:'session.input_transcript.delta',delta:'Continue',start_ms:300,end_ms:400});
 await v.emit(output(500,600));assert.equal(v.h.requests.length,1);
});
