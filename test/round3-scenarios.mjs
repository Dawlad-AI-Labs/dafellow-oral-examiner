import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {harness,tick,plan,page,doc,targets,rev} from './source-harness.mjs';
const source=f=>stripTypeScriptTypes(fs.readFileSync(new URL('../src/'+f,import.meta.url),'utf8'));
// Execute complete source callbacks, with transport/recording dependencies stubbed. No network or audio.
function extract(s,start){let b=s.indexOf('{',start),i=b,d=1;while(d){i++;if(s[i]==='{')d++;if(s[i]==='}')d--;}return s.slice(start,i+1);}
function fn(s,needle,env){const start=s.indexOf(needle);if(start<0)throw Error(needle);return vm.runInNewContext('('+extract(s,start)+')',env);}
export async function lifecycle(provider,kind){
 const h=await harness(); h.d.examinerSaying('What about alpha?',true,1);
 await h.t.runTool('underline',{items:['Alpha 10','Beta 20'],page:1});
 h.state.captions=[];h.state.startedAt=1;h.state.pausedMs=0;
 const r={spoken:'',utterance:2,who:{role:'student'},mode:'exam',attemptId:'synthetic',unsubscribe(){},voice:{stop(){}},activity:{id:'x'}};
 const env={running:r,r,clearTimeout,invalidateScreenWork:()=>h.invalidate(),call:{get:()=>h.state,set:p=>{const old=[h.state.status,h.state.page,h.state.pausedSince,h.state.steppedOut];Object.assign(h.state,typeof p==='function'?p(h.state):p);if(old.some((v,i)=>v!==[h.state.status,h.state.page,h.state.pausedSince,h.state.steppedOut][i]))h.invalidate();}},log(){},syncReveals:h.t.syncReveals,examinerSaying:h.d.examinerSaying,caption(){},callTime:()=>0,recordSave:async()=>undefined,slog(){},slogEnd:async()=>{},saveAttempt(){},resume(){},recordDiscard(){},lastTeach:undefined};
 env.endCall=fn(source('engine/session.ts'),'async function endCall',env);
 const s=source('engine/session.ts');const callback=fn(s.slice(s.indexOf('onEvent:')),'(e) =>',env);
 const events=[];const onEvent=e=>{events.push(e);callback(e);};
 const common={closed:false,closing:false,o:{onEvent},text:v=>typeof v==='string'?v:'',record:v=>v??{},clearTimeout,setTimeout,console};
 if(provider==='phonic')fn(source('engine/voice/phonic.ts'),'function handle',{...common, player:{port:{postMessage(){}}}, finished:false, acceptingText:false, said:(final,text)=>onEvent({type:'said',text,final,replace:true})})(kind??'assistant_ended_conversation',{});
 if(provider==='realtime'){
  const e={...common,responding:true,calledTools:false,queued:[],interrupted:false,current:()=>true,send(){},system(){},respond(){}};
  const cb=fn(source('engine/voice/realtime.ts'),'async (e) =>',e);
  await cb({data:JSON.stringify({type:kind??'input_audio_buffer.speech_started'})});

 }
 if(provider==='live'){
  const e={...common,interval:()=>true,speechFloor:0,backendInterrupted:false,speaking:true,heard:'',speakTimer:undefined,heardTimer:undefined,later:()=>0,flushHeard(){}};
  fn(source('engine/voice/live.ts'),'(e) =>',e)({data:JSON.stringify({type:'session.input_transcript.delta',delta:'Wait'})});
 }
 if(provider==='input')callback({type:'heard',text:'Wait',final:false});
 if(provider==='newturn')callback({type:'said',text:'second beta',final:false});
 if(provider==='cutoff')callback({type:'said',text:'What about beta?',final:true,replace:true});
 const requestCount=h.requests.length;
 h.t.syncReveals('second beta');
 const hidden=h.state.marks[1].revealAt!==undefined;
 h.requests[0].resolve({json:plan({slide:2,targets:['Beta 20']})});await tick();
 return {newMarks:h.state.marks.length-2,reveals:h.t.reveals.length,hidden,requests:requestCount,status:h.state.status,cutoffs:events.filter(e=>e.type==='said'&&e.replace).length};
}
export async function measurements(){
 const out={};for(const p of ['phonic','realtime','live','cutoff'])out[p]=await lifecycle(p);
 out.decimals=[];
 for(const [text,input] of [['Value 37.9','37.9'],['Value 1.1','1.1'],['Alpha','1.1'],['Value 3.14','3.14']]){
  const d={...doc,pages:[page(1,text)]};out.decimals.push('error' in targets.resolveTarget(d,targets.asTarget(input,1),1)?0:1);
 }
 out.reveals=['Shipping.','Shipping,','tax','fee','net'].map(t=>rev.takeDueReveals([{id:'m',keys:rev.revealKeys(1,t),deadline:1e9}],t.replace(/[.,]/g,'').toLowerCase(),0).length);
 out.board=[];
 for(const [speech,value,label] of [['-10',10,'Loss'],['-10',-10,'Loss'],['−10',-10,'Loss'],['-10',-10,'Loss +10'],['1,200',1200,'Loss'],['10.0',10,'Loss']]){
  const h=await harness();h.d.examinerSaying('What if loss is '+speech+'?',true,1);h.requests[0].resolve({json:plan({board:{open:true,bars:[{label,segments:[{label:'loss',value}]}]}})});await tick();out.board.push(h.state.board.bars.length);
 }
 out.overlap='error' in targets.resolveTarget({...doc,pages:[page(1,'a a a')]},{text:'a a'},1)?0:1;
 out.unicode=['𐐀cat','cat𐐀'].map(t=>targets.exactSpan(t,'cat')>=0?1:0);
 out.signedFragment=targets.exactSpan('Loss −10','10')>=0?1:0;
 out.codename=fs.readdirSync(new URL('../src/engine/voice/',import.meta.url)).filter(f=>f.endsWith('.ts')).reduce((n,f)=>n+(source('engine/voice/'+f).match(/ellis/gi)??[]).length,0)+['engine/session.ts','engine/tools.ts','fixtures.ts','engine/evaluationInput.ts'].reduce((n,f)=>n+(source(f).match(/ellis/gi)??[]).length,0);
 return out;
}
if(process.argv[1]===new URL(import.meta.url).pathname)console.log(JSON.stringify(await measurements(),null,2));
