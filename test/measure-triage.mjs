// Copy into test/ of the chosen source tree; outputs synthetic aggregate counts only.
import { harness, tick, plan, page, doc, targets, rev } from './source-harness.mjs';
const counts={};
let h=await harness();for(const id of [1,2,1])h.d.examinerSaying('What about alpha?',true,id);counts.interleavedRequests=h.requests.length;
h=await harness();h.d.examinerSaying('What about alpha?',true,1);h.d.examinerSaying('Okay',true,2);h.requests[0].resolve({json:plan()});await tick();counts.staleMarks=h.state.marks.length;
counts.singletonUnderlines=0;
for(const already of [false,true]){h=await harness();if(already)await h.t.runTool('circle',{target:'Alpha 10',page:1});h.d.examinerSaying('What about alpha and beta?',true,1);h.requests[0].resolve({json:plan({action:'underline',targets:already?['Alpha 10','Beta 20']:['Alpha 10','1.1']})});await tick();counts.singletonUnderlines+=Number(h.state.marks.at(-1).kind==='underline');}
const p=page(1,'Alpha 10'),a={...p.blocks[0],id:'1.2',text:'Alpha'},b={...a,id:'1.3',text:'10'};p.blocks.push(a,b);p.rows.push([a,b]);counts.mixedOccurrenceAccepted=Number(!('error' in targets.resolveTarget({...doc,pages:[p]},{text:'Alpha 10'},1)));
counts.numericFragmentsAccepted=0;counts.numericFragmentReveals=0;
for(const [whole,part] of [['20.5','20'],['1,200','200']]){counts.numericFragmentsAccepted+=Number(!('error' in targets.resolveTarget({...doc,pages:[page(1,whole)]},{text:part},1)));counts.numericFragmentReveals+=rev.takeDueReveals([{id:'m',keys:[part],deadline:999}],whole,0).length;}
counts.catScatterAccepted=Number(!('error' in targets.resolveTarget({...doc,pages:[page(1,'cat scatter')]},{text:'cat'},1)));
const lig=targets.resolveTarget({...doc,pages:[page(1,'ﬁ 20')]},{text:'20'},1);counts.correctNormalizedText=Number(!('error' in lig)&&lig.text==='20');
counts.inventedNumberRows=0;
for(const [row,segment] of [['Invented 999','valid'],['valid','Invented 888']]){h=await harness();h.d.examinerSaying('What about alpha 10?',true,1);h.requests[0].resolve({json:plan({board:{open:true,bars:[{label:row,segments:[{label:segment,value:10}]}]}})});await tick();counts.inventedNumberRows+=h.state.board.bars.length;}
h=await harness();h.d.setDirectedActivity({studentMovesPages:true});await h.t.runVoiceTool('show_slide',{page:2});counts.lockedPage=h.state.page;
console.log(JSON.stringify(counts,null,2));
