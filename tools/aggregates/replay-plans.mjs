// Aggregate-only replay of historical plans. Fabricated geometry: lexical resolution only.
// node tools/aggregates/replay-plans.mjs /path/to/logs [v0.1.0]
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {stripTypeScriptTypes} from 'node:module';
const [logs, tag] = process.argv.slice(2);
const root = new URL('../../', import.meta.url);
async function source(file) {
 if (!tag) return import(new URL(file,root));
 const src=execFileSync('git',['show',`${tag}:${file}`],{cwd:root,encoding:'utf8'});
 return import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(file.endsWith('penPlan.ts') ? src.replace(/^import .*;$/gm, '') : src)).toString('base64'));
}
const {resolveTarget,asTarget}=await source('src/engine/targets.ts');
const {normalizePlan}=await source('src/engine/penPlan.ts');
const counts={decisions:0,marking_decisions:0,targets:0,block_id_pattern_targets:0,resolved_lexically:0,refused:0,ambiguous:0,singleton_underlines:0,normalized_singleton_underlines:0};
for(const file of fs.readdirSync(logs).filter(f=>f.endsWith('.jsonl'))) {
 const events=fs.readFileSync(path.join(logs,file),'utf8').trim().split('\n').filter(Boolean).map(JSON.parse);
 let doc;
 for(const e of events) {
  if(e.kind==='connect') {
   const ins=typeof e.instructions==='object'?Object.values(e.instructions).filter(v=>typeof v==='string').join('\n'):String(e.instructions??'');
   const blocks=new Map([...ins.matchAll(/\[(\d+\.\d+)\]\s*"([^"\n]+)"/g)].map(m=>[m[1],{id:m[1],page:Number(m[1].split('.')[0]),text:m[2],box:{x:0,y:0,w:100,h:10},size:10,row:0}]));
   const max=Math.max(0,...[...blocks.values()].map(b=>b.page));
   doc={id:'replay',name:'replay',pages:Array.from({length:max},(_,i)=>{const bs=[...blocks.values()].filter(b=>b.page===i+1);return {n:i+1,width:100,height:100,blocks:bs,rows:bs.map(b=>[b])};})};
  }
  if(e.kind!=='pen')continue;
  counts.decisions++;
  const p=e.plan;if(!p||p.action==='none')continue;
  counts.marking_decisions++;
  const normalized=normalizePlan(p,doc?.pages.length??0);
  if(normalized.action==='underline'&&normalized.targets.length<2)counts.normalized_singleton_underlines++;
  if(p.action==='underline'&&p.targets.length<2)counts.singleton_underlines++;
  for(const target of p.targets??[]) {
   counts.targets++;
   if (/^\d+\.\d+([ ,+]+\d+\.\d+)*$/.test(target)) counts.block_id_pattern_targets++;
   const t=asTarget(target);
   const result=doc?resolveTarget(doc,t,p.slide??1):{error:'No map'};
   if('error' in result){counts.refused++;if(result.error.includes('Ambiguous')||result.error.includes('Repeated'))counts.ambiguous++;}else counts.resolved_lexically++;
  }
 }
}
console.log(JSON.stringify({condition:'historical prototype; fabricated boxes; lexical only; all recorded pen plans; no tag identity',resolver:tag??'working tree',counts},null,2));
