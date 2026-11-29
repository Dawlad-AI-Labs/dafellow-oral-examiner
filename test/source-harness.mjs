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
