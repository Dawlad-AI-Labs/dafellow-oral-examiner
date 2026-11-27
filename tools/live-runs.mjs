// Summarises your own call logs: did the voice draw when it had drawing tools, what the pen director drew, and how
// long each step took. Reads .local/voice-sessions/*.jsonl (written by every call). No network, no key.
//   npm run runs                      all calls in .local/voice-sessions
//   npm run runs -- <folder> --json   another folder, machine-readable
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const json = args.includes('--json');
const dir = args.find((a) => !a.startsWith('--')) ?? '.local/voice-sessions';
const DRAW = ['circle', 'underline', 'point_at', 'highlight']; // pointing at something on the page
const INK = ['write_note', 'board']; // other ink the voice can choose to make

if (!existsSync(dir)) { console.error(`No call logs at ${dir}. Make a call first (npm run dev), or pass a folder.`); process.exit(1); }
const read = (f) => readFileSync(join(dir, f), 'utf8').split('\n').filter(Boolean).flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } });
const pct = (xs, p) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * p))] : null; };

const calls = [];
for (const f of readdirSync(dir).filter((f) => f.endsWith('.jsonl'))) {
  const L = read(f);
  const start = L.find((l) => l.kind === 'start');
  const connect = L.find((l) => l.kind === 'connect');
  if (!start || !connect) continue;
  const end = L.find((l) => l.kind === 'end');
  const seconds = ((end?.durationMs ?? (L.at(-1).wall - start.wall)) || 0) / 1000;
  const offered = connect.tools ?? [];
  const voiceTools = L.filter((l) => l.kind === 'tool').map((l) => l.data?.name ?? '?');
  const pens = L.filter((l) => l.kind === 'pen');
  const ledger = L.filter((l) => l.kind === 'ledger').map((l) => l.entry ?? {});
  // Time from the provider's "user finished speaking" event to the first audio the page plays (Phonic only).
  const replyGaps = [];
  L.forEach((l, i) => {
    if (l.kind !== 'phonic_user_finished_speaking') return;
    const next = L.slice(i + 1).find((x) => x.kind === 'phonic_player' && x.data?.state === 'playing');
    if (next && next.wall - l.wall < 10_000) replyGaps.push(next.wall - l.wall);
  });
  calls.push({
    id: f.slice(0, -6), synthetic: L.some((l) => String(l.kind).startsWith('sim_')), at: new Date(start.wall).toISOString(), mode: start.mode, voice: start.voice, seconds,
    drawOffered: DRAW.filter((d) => offered.includes(d)),
    voiceTools, voiceDraws: voiceTools.filter((t) => DRAW.includes(t)).length, voiceInk: voiceTools.filter((t) => INK.includes(t)).length,
    penPlans: pens.length, penActs: pens.filter((p) => p.plan?.action && p.plan.action !== 'none').length,
    penMs: pens.map((p) => p.ms).filter(Number.isFinite),
    marks: ledger.filter((e) => e.kind === 'mark').length,
    examinerTurns: ledger.filter((e) => e.kind === 'said').length,
    replyGaps,
  });
}

const group = (name, cs) => {
  const tools = {};
  for (const c of cs) for (const t of c.voiceTools) tools[t] = (tools[t] ?? 0) + 1;
  const penMs = cs.flatMap((c) => c.penMs), gaps = cs.flatMap((c) => c.replyGaps);
  return {
    group: name, calls: cs.length, synthetic: cs.filter((c) => c.synthetic).length, minutes: +(cs.reduce((a, c) => a + c.seconds, 0) / 60).toFixed(1),
    examinerTurns: cs.reduce((a, c) => a + c.examinerTurns, 0),
    voiceToolCalls: tools, voicePointingCalls: cs.reduce((a, c) => a + c.voiceDraws, 0), voiceOtherInkCalls: cs.reduce((a, c) => a + c.voiceInk, 0),
    penPlans: cs.reduce((a, c) => a + c.penPlans, 0), penPlansThatDrew: cs.reduce((a, c) => a + c.penActs, 0),
    marksInLedger: cs.reduce((a, c) => a + c.marks, 0),
    penMsMedian: pct(penMs, 0.5), penMsP90: pct(penMs, 0.9), penN: penMs.length,
    replyGapMsMedian: pct(gaps, 0.5), replyGapMsP90: pct(gaps, 0.9), replyGapN: gaps.length,
  };
};

const exams = calls.filter((c) => c.mode === 'exam');
const out = {
  folder: dir,
  all: group('all calls', calls),
  examsWithDrawingTools: group('exam calls where the voice was offered pointing tools', exams.filter((c) => c.drawOffered.length)),
  examsWithoutDrawingTools: group('exam calls where only the pen could point', exams.filter((c) => !c.drawOffered.length)),
  byVoice: [...new Set(calls.map((c) => c.voice))].map((v) => group(`voice ${v}`, calls.filter((c) => c.voice === v))),
  calls: json ? calls.map(({ penMs, replyGaps, ...c }) => c) : undefined,
};

if (json) { console.log(JSON.stringify(out, null, 2)); process.exit(0); }
const show = (g) => {
  console.log(`\n${g.group}: ${g.calls} calls (${g.synthetic} with the synthetic student), ${g.minutes} min, ${g.examinerTurns} examiner turns`);
  console.log(`  voice tool calls: ${JSON.stringify(g.voiceToolCalls)}`);
  console.log(`  voice pointing calls (circle, underline, point_at, highlight): ${g.voicePointingCalls}; other voice ink (write_note, board): ${g.voiceOtherInkCalls}`);
  console.log(`  pen director: ${g.penPlans} plans, ${g.penPlansThatDrew} drew; ${g.marksInLedger} marks in the ledger`);
  if (g.penN) console.log(`  pen latency: median ${g.penMsMedian} ms, p90 ${g.penMsP90} ms (n=${g.penN})`);
  if (g.replyGapN) console.log(`  reply gap after the provider's end-of-speech event: median ${g.replyGapMsMedian} ms, p90 ${g.replyGapMsP90} ms (n=${g.replyGapN})`);
};
console.log(`Call logs in ${dir}`);
[out.all, out.examsWithDrawingTools, out.examsWithoutDrawingTools, ...out.byVoice].forEach(show);
