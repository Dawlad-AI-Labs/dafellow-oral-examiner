// Audit character-share boxes against embedded sample-PDF glyph advances; no visual accuracy claim.
import fs from 'node:fs';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import {resolveTarget} from '../src/engine/targets.ts';
import {mapPdf} from '../src/engine/pdfmap.ts';
const pdf=await pdfjs.getDocument({data:new Uint8Array(fs.readFileSync(new URL('../public/samples/northwind-deck.pdf',import.meta.url))),useSystemFonts:false,verbosity:0}).promise;
const pages=await mapPdf(pdf);let tokens=0,maxX=0,maxWidth=0,covered=0;
for(const p of pages){
 const page=await pdf.getPage(p.n),ops=await page.getOperatorList();
 const runs=ops.fnArray.flatMap((op,i)=>op===pdfjs.OPS.showText?[ops.argsArray[i][0]]:[]).filter(Array.isArray).map(g=>g.filter(x=>x&&typeof x==='object'&&typeof x.unicode==='string'));
 for(const b of p.blocks){
  const gs=runs.find(g=>g.map(x=>x.unicode).join('')===b.text);if(!gs)continue;
  covered++;const total=gs.reduce((a,g)=>a+g.width,0);if(!total)continue;
  for(const m of b.text.matchAll(/\S+/g)){
   const start=m.index,end=start+m[0].length;
   const expectedX=gs.slice(0,start).reduce((a,g)=>a+g.width,0)/total*b.box.w;
   const expectedW=gs.slice(start,end).reduce((a,g)=>a+g.width,0)/total*b.box.w;
   const offsets=process.argv.includes('--proportional')?undefined:b.charOffsets;
   const left=offsets?.[start] ?? start/b.text.length*b.box.w;
   const right=offsets?.[end] ?? end/b.text.length*b.box.w;
   maxX=Math.max(maxX,Math.abs(left-expectedX));
   maxWidth=Math.max(maxWidth,Math.abs(right-left-expectedW));tokens++;
  }
 }
}
console.log(JSON.stringify({condition:'synthetic PDF; tokens in single glyph-run blocks; embedded advances reference',covered_blocks:covered,tokens,max_start_error_page_units:maxX,max_width_error_page_units:maxWidth},null,2));
if(!tokens)process.exitCode=1;
