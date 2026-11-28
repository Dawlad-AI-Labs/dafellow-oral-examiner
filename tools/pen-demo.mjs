// Pen demo: the planner and the resolver on your own PDF and your own words, with no examiner, voice, browser or app.
// It runs the same functions the app runs (penPlan.ts, targets.ts, pdfmap.ts) and prints each step.
//
//   npm run pen -- my.pdf "So what is left of each bag once the costs come off?"            plan with a model, then resolve
//   npm run pen -- my.pdf "..." --page 4 --protect "Left per bag"                            on page 4; protect the answer
//   npm run pen -- my.pdf "..." --plan '{"action":"circle","targets":["$5.48"]}'             resolve a plan you wrote (no key)
//   npm run pen -- my.pdf "..." --exam                                                        add the exam fallback (no list: hold back figures)
//   npm run pen -- my.pdf "..." --dry                                                         print what the model would read
//
// Planning needs OPENAI_API_KEY in .env.local (one helper call, about $0.0002). --plan and --dry need no key.
import { readFileSync } from 'node:fs';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { mapPdf } from '../src/engine/pdfmap.ts';
import { resolveTarget } from '../src/engine/targets.ts';
import { buildPenContext, normalizePlan, shouldPlan, answerTargets, PEN_RULES, PEN_SCHEMA } from '../src/engine/penPlan.ts';

const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); if (i < 0) return undefined; const v = args[i + 1]; args.splice(i, 2); return v; };
const flag = (name) => { const i = args.indexOf(name); if (i < 0) return false; args.splice(i, 1); return true; };
const page = Number(opt('--page') ?? 1), planText = opt('--plan'), protect = opt('--protect'), dry = flag('--dry'), exam = flag('--exam');
const [file, spoken] = args;
if (!file || !spoken) { console.error('Usage: npm run pen -- <file.pdf> "<what the voice is saying>" [--page N] [--protect "words; more words"] [--exam] [--plan JSON | --dry]'); process.exit(2); }

const pdf = await pdfjs.getDocument({ data: new Uint8Array(readFileSync(file)), useSystemFonts: false, verbosity: 0 }).promise;
const doc = { id: 'demo', name: file.split('/').pop(), pages: await mapPdf(pdf) };
if (!doc.pages[page - 1]?.blocks.length) { console.error(`Page ${page} has no text layer, so nothing on it can be marked.`); process.exit(2); }

// One current question, only when you pass --protect: it carries what the student must find unaided.
const questions = protect ? [{ id: 'q1', title: 'Current question', intent: 'Given on the command line', status: 'current', protect: protect.split(';').map((w) => w.trim()).filter(Boolean) }] : [];
const input = buildPenContext({ who: 'examiner', spoken, doc, page, surface: 'deck', boardText: '', marks: [], questions, ledger: [], theyMovePages: false });

console.log(`1. Trigger: ${shouldPlan(spoken, true) ? 'the director would plan on these words' : 'too short; the app would not plan on these words'}`);
if (dry) { console.log(`\n2. What the planner model reads\n--- instructions ---\n${PEN_RULES}\n--- input ---\n${input}`); process.exit(0); }

let raw, ms = 0;
if (planText) raw = JSON.parse(planText);
else {
  const { respond } = await import('../server/openai.mjs');
  const t0 = performance.now();
  ({ json: raw } = await respond({ instructions: PEN_RULES, input, schema: PEN_SCHEMA, effort: 'none' }));
  ms = Math.round(performance.now() - t0);
}
const plan = normalizePlan(raw, doc.pages.length);
console.log(`2. Plan${ms ? ` (model, ${ms} ms)` : ' (yours)'}: ${JSON.stringify(plan)}`);
if (plan.rejected) console.log(`   Rejected as a whole: ${plan.rejected}. Nothing is drawn.`);

const at = plan.slide ?? page;
const lines = plan.targets.map((t) => {
  const r = resolveTarget(doc, /^\d+\.\d+$/.test(t) ? { ref: t } : { text: t }, at);
  return { target: t, r, text: 'error' in r ? t : r.text };
});
// --exam adds the examiner's fallback for questions without a list: while asking, figures stay unmarked until one is said.
const withheld = answerTargets(plan, spoken, lines, questions[0], exam);
console.log(`3. Targets on page ${at}${plan.action === 'none' ? ' (none: the plan draws nothing)' : `, drawn as ${plan.action}`}`);
for (const l of lines) {
  if (withheld.includes(l.target)) console.log(`   "${l.target}" -> withheld: it would show what the student is asked to find`);
  else if ('error' in l.r) console.log(`   "${l.target}" -> refused: ${l.r.error}`);
  else console.log(`   "${l.target}" -> page ${l.r.page}, box x ${Math.round(l.r.box.x)} y ${Math.round(l.r.box.y)} w ${Math.round(l.r.box.w)} h ${Math.round(l.r.box.h)} (page units), "${l.r.text}"`);
}
