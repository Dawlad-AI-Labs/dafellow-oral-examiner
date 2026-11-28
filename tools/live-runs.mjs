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
  // When each pen mark appeared against the audio of the sentence that triggered it (Phonic only: its player events
  // are logged). Sentence audio = first playback after the student's last end-of-speech event before the plan was
  // asked, until the player next reports it has finished. Negative 'beforeEnd' = the mark appeared while it played.
  const markTiming = [];
  const penWhen = pens.map((p) => ({ asked: p.wall - (p.ms ?? 0), done: p.wall, drew: p.plan?.action && p.plan.action !== 'none' }));
  const markLines = L.filter((l) => l.kind === 'ledger' && l.entry?.kind === 'mark' && /^(Circled|Underlined)/.test(l.entry.text ?? ''));
  let penMarks = 0;
  for (const m of markLines) {
    const p = penWhen.find((x) => Math.abs(x.done - m.wall) < 1500);
    if (!p) continue;
    penMarks++;
    const lastEnd = Math.max(0, ...L.filter((l) => l.kind === 'phonic_user_finished_speaking' && l.wall <= p.asked).map((l) => l.wall));
    const a0 = L.find((l) => l.kind === 'phonic_player' && l.data?.state === 'playing' && l.wall >= lastEnd && l.wall <= p.asked)?.wall;
    const a1 = a0 && L.find((l) => l.kind === 'phonic_player' && l.data?.finished === true && l.wall > a0)?.wall;
    if (a0 && a1) markTiming.push({ afterStart: m.wall - a0, beforeEnd: m.wall - a1 });
  }
  const drawingPlans = penWhen.filter((p) => p.drew);
  const drawingPlansWithMark = drawingPlans.filter((p) => markLines.some((m) => Math.abs(p.done - m.wall) < 1500)).length;
  calls.push({
    hasEnd: !!end, markTiming, penMarks, drawingPlans: drawingPlans.length, drawingPlansWithMark,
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
  const penMs = cs.flatMap((c) => c.penMs), gaps = cs.flatMap((c) => c.replyGaps), timing = cs.flatMap((c) => c.markTiming);
  return {
    group: name, calls: cs.length, synthetic: cs.filter((c) => c.synthetic).length, minutes: +(cs.reduce((a, c) => a + c.seconds, 0) / 60).toFixed(1),
    examinerTurns: cs.reduce((a, c) => a + c.examinerTurns, 0),
    voiceToolCalls: tools, voicePointingCalls: cs.reduce((a, c) => a + c.voiceDraws, 0), voiceOtherInkCalls: cs.reduce((a, c) => a + c.voiceInk, 0),
    penPlans: cs.reduce((a, c) => a + c.penPlans, 0), penPlansThatDrew: cs.reduce((a, c) => a + c.penActs, 0),
    marksInLedger: cs.reduce((a, c) => a + c.marks, 0),
    penMsMedian: pct(penMs, 0.5), penMsP90: pct(penMs, 0.9), penN: penMs.length,
    replyGapMsMedian: pct(gaps, 0.5), replyGapMsP90: pct(gaps, 0.9), replyGapN: gaps.length,
    logsWithoutEnd: cs.filter((c) => !c.hasEnd).length,
    penMarks: cs.reduce((a, c) => a + c.penMarks, 0), drawingPlansWithMark: cs.reduce((a, c) => a + c.drawingPlansWithMark, 0),
    marksTimed: timing.length, marksWhileSentencePlayed: timing.filter((t) => t.beforeEnd < 0).length,
    markAfterSentenceStartMsMedian: pct(timing.map((t) => t.afterStart), 0.5),
  };
};

const exams = calls.filter((c) => c.mode === 'exam');
const out = {
  folder: dir,
  all: group('all calls', calls),
  examsWithDrawingTools: group('exam calls where the voice was offered pointing tools', exams.filter((c) => c.drawOffered.length)),
  examsWithoutDrawingTools: group('exam calls where only the pen could point', exams.filter((c) => !c.drawOffered.length)),
  byVoice: [...new Set(calls.map((c) => c.voice))].map((v) => group(`voice ${v}`, calls.filter((c) => c.voice === v))),
  calls: json ? calls.map(({ penMs, replyGaps, markTiming, ...c }) => c) : undefined,
};

if (json) { console.log(JSON.stringify(out, null, 2)); process.exit(0); }
const show = (g) => {
  console.log(`\n${g.group}: ${g.calls} calls (${g.synthetic} with the synthetic student), ${g.minutes} min, ${g.examinerTurns} examiner turns`);
  console.log(`  voice tool calls: ${JSON.stringify(g.voiceToolCalls)}`);
  console.log(`  voice pointing calls (circle, underline, point_at, highlight): ${g.voicePointingCalls}; other voice ink (write_note, board): ${g.voiceOtherInkCalls}`);
  console.log(`  pen director: ${g.penPlans} plans, ${g.penPlansThatDrew} drew; ${g.marksInLedger} marks in the ledger`);
  if (g.penN) console.log(`  pen latency: median ${g.penMsMedian} ms, p90 ${g.penMsP90} ms (n=${g.penN})`);
  console.log(`  ${g.drawingPlansWithMark} of ${g.penPlansThatDrew} drawing plans left a mark (${g.penMarks} pen marks); ${g.logsWithoutEnd} logs have no end event (tab closed or last write lost)`);
  if (g.marksTimed) console.log(`  pen marks timed against their sentence's audio: ${g.marksWhileSentencePlayed} of ${g.marksTimed} appeared while it played; median ${g.markAfterSentenceStartMsMedian} ms after it began`);
  if (g.replyGapN) console.log(`  reply gap after the provider's end-of-speech event: median ${g.replyGapMsMedian} ms, p90 ${g.replyGapMsP90} ms (n=${g.replyGapN})`);
};
console.log(`Call logs in ${dir}`);
[out.all, out.examsWithDrawingTools, out.examsWithoutDrawingTools, ...out.byVoice].forEach(show);
