// Offline source harness: transpiles the tagged director/tools only; stubs app/store/network/DOM.
// No provider calls, real documents, transcripts or private strings are used.
import fs from 'node:fs';
import vm from 'node:vm';
import { stripTypeScriptTypes } from 'node:module';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const root = fileURLToPath(new URL('../', import.meta.url));
const pen = await import(root + 'src/engine/penPlan.ts');
const targets = await import(root + 'src/engine/targets.ts');
const rev = await import(root + 'src/engine/reveals.ts');
const page = (n, text) => { const b={id:`${n}.1`,page:n,text,box:{x:10,y:20,w:120,h:12},size:12,row:0}; return {n,width:500,height:500,blocks:[b],rows:[[b]]}; };
const doc={id:'synthetic',name:'Synthetic',pages:[page(1,'Alpha 10'),page(2,'Beta 20')]};
const beta = {id:'1.2',page:1,text:'Beta 20',box:{x:10,y:60,w:120,h:12},size:12,row:1};
doc.pages[0].blocks.push(beta); doc.pages[0].rows.push([beta]);
const emptyBoard=()=>({title:'',subtitle:'',math:[],flow:[],bars:[],circled:[],notes:[]});
const initial=()=>({mode:'exam',status:'live',page:1,surface:'deck',marks:[],questions:[{title:'Synthetic question',status:'current',protect:['Unaided answer']}],ledger:[{kind:'heard',text:'Synthetic response'}],board:emptyBoard()});
async function harness() {
 let state=initial(), generation=0, subs=[], uid=0, requests=[],events=[];
 const store={get:()=>state,set:(p)=>{const before=[state.page,state.status,state.pausedSince,state.steppedOut];Object.assign(state,typeof p==='function'?p(state):p);if(before.some((v,i)=>v!==[state.page,state.status,state.pausedSince,state.steppedOut][i]))generation++;subs.forEach(f=>f());},subscribe:f=>{subs.push(f);return ()=>{};}};
 const ctx=vm.createContext({Date,performance,console:{debug(){},warn(){}},setInterval(){},setTimeout,clearTimeout});
 const stubs={
  './call':{call:store,callGeneration:()=>generation,invalidateScreenWork:()=>{generation++;},getStageDoc:()=>doc,callTime:()=>0,log:()=>{},resume:()=>{},addMark:(m)=>{const r={...m,id:`m${++uid}`,at:0,seed:1};state.marks.push(r);return r;}},
  './board':{boardText:()=>'',emptyBoard,layoutBoard:()=>[],findPlaced:()=>null},
  './look':{api:()=>new Promise((resolve,reject)=>requests.push({resolve,reject})),lookAtInk:()=>''},
  './app':{app:{get:()=>({draft:{}})},addNote(){},updateDraft(){}},
  './sessionlog':{slog:(...v)=>events.push(v)},
  './engineConfig':{helper:()=>({on:true,effort:'none'})},
  './targets':targets,'./document':targets,'./penPlan':pen,'./reveals':rev,
  './ink':{placeNote:()=>({x:0,y:0})},'./store':{uid:()=>`id${++uid}`},
 };
 const modules=new Map();
 async function load(id) {
  if(modules.has(id))return modules.get(id);
  let m;
  if(id==='./director'||id==='./tools') {
   const source=fs.readFileSync(root+`src/engine/${id.slice(2)}.ts`,'utf8');
   m=new vm.SourceTextModule(stripTypeScriptTypes(source),{context:ctx,identifier:id});
  }else {const s=stubs[id];if(!s)throw Error('Unstubbed import '+id);const keys=Object.keys(s);m=new vm.SyntheticModule(keys,function(){for(const k of keys)this.setExport(k,s[k]);},{context:ctx});}
  modules.set(id,m);await m.link(load);return m;
 }
 const m=await load('./director');await m.evaluate();
 return {d:m.namespace,t:modules.get('./tools').namespace,state,requests,events,invalidate(){generation++;},reset(){generation++;state=initial();this.state=state;}};
}
const tick=()=>new Promise(r=>setImmediate(r));
const plan=(more={})=>({slide:null,action:'circle',targets:['Alpha 10'],note:null,question:null,board:null,...more});

export { harness, tick, plan, page, doc, pen, targets, rev };

// Run the actual adapter entry point with synthetic transports; never opens a socket or microphone.
export async function voiceHarness(provider, onEvent = () => {}) {
 const events = [], tools = [], channels = [], sockets = [], ports = [], timers = new Map(); let timer = 0;
 const track = { stop(){}, enabled:true }, stream = { getTracks:()=>[track], getAudioTracks:()=>[track] };
 const node = () => ({ connect(){}, gain:{value:1,setTargetAtTime(){}}, stream });
 class Peer {
  connectionState = 'new'; localDescription = {sdp:'synthetic'};
  createDataChannel(){ const c={readyState:'open',send(){},close(){}};channels.push(c);return c; }
  addTrack(){} close(){} async createOffer(){return this.localDescription;} async createAnswer(){return this.localDescription;}
  async setLocalDescription(){} async setRemoteDescription(){
   for(const c of channels) {c.onopen?.();if(provider==='live')c.onmessage?.({data:JSON.stringify({type:'session.started'})});}
  }
 }
 class Socket {
  static OPEN=1;readyState=1;
  constructor(){sockets.push(this);queueMicrotask(()=>{this.onopen?.();this.onmessage?.({data:JSON.stringify({type:'ready_to_start_conversation'})});});}
  send(){} close(){}
 }
 class Context {
  audioWorklet={async addModule(){}};state='running';destination={};currentTime=0;
  createMediaStreamDestination(){return node();}createGain(){return node();}createMediaStreamSource(){return node();}async close(){}
 }
 class Worklet {port={postMessage(){},onmessage:null};constructor(){ports.push(this.port);}connect(){} }
 const ctx=vm.createContext({ console, Date, performance, queueMicrotask, URL:{createObjectURL:()=>'',revokeObjectURL(){}},URLSearchParams,
  Blob, Float32Array,Uint8Array,Int16Array,atob,btoa,
  setTimeout:(fn)=>{timers.set(++timer,fn);return timer;},clearTimeout:(id)=>timers.delete(id),setInterval:()=>0,clearInterval(){},
  RTCPeerConnection:Peer, WebSocket:Socket, AudioContext:Context,AudioWorkletNode:Worklet,
  location:{origin:'http://synthetic'},document:{body:{appendChild(){}},createElement:()=>({style:{},play:async()=>{},pause(){},remove(){}})},
  fetch:async()=>({ok:true,json:async()=>({token:'synthetic',sdp:'synthetic'}),text:async()=> 'synthetic'}) });
 const media={record:v=>v&&typeof v==='object'?v:{},text:v=>typeof v==='string'?v:'',microphone:async()=>stream,meter:()=>()=>{},iceGathered:async()=>{}};
 const stub=new vm.SyntheticModule(Object.keys(media),function(){for(const [k,v]of Object.entries(media))this.setExport(k,v);},{context:ctx});
 const source=fs.readFileSync(root+`src/engine/voice/${provider}.ts`,'utf8');
 const m=new vm.SourceTextModule(stripTypeScriptTypes(source),{context:ctx});await m.link(()=>stub);await m.evaluate();
 const start=m.namespace[{realtime:'startRealtime',phonic:'startPhonic',live:'startLive'}[provider]];
 const session=await start({instructions:{single:'Synthetic',greeting:'',voice:'',backend:''},tools:[],history:[],greet:false,
  onEvent:e=>{events.push(e);onEvent(e);},onTool:async(name,args)=>{tools.push({name,args});return {status:'done'};}});
 return {session,events,tools,async emit(event){const transport=provider==='phonic'?sockets[0]:channels[0];await transport.onmessage({data:JSON.stringify(event)});},
  played(turn){ports[0].onmessage?.({data:{played:turn}});},flush(){const pending=[...timers.values()];timers.clear();pending.forEach(fn=>fn());}};
}
