// Not a designed screen: a research tool for reading voice-session logs (.local/voice-sessions/).
// #/sessions lists every call; #/sessions/<id> shows its timeline next to its audio.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useRoute } from '../router';

type Row = { id: string; at: number; mode?: string; voice?: string; who?: string; title?: string; durationMs?: number; ended?: string; crashes?: number; problem?: string; turns: number; audio?: string };
type Line = Record<string, any> & { kind: string; wall: number; t?: number };

const mmss = (ms?: number) => (ms === undefined ? '' : `${String(Math.floor(ms / 60000)).padStart(2, '0')}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, '0')}`);
const wrap = 'min-h-screen bg-[#FAF9F5] p-[40px_56px] font-[Inter,system-ui,sans-serif] text-[#1A1916]';

export function Sessions() {
  const { path } = useRoute();
  const id = path.split('/')[2];
  return id ? <Session id={id} /> : <List />;
}

function List() {
  const [rows, setRows] = useState<Row[] | null>(null);
  useEffect(() => { fetch('/api/sessions').then((r) => r.json()).then(setRows).catch(() => setRows([])); }, []);
  return (
    <div id="screen" className={wrap}>
      <div className="max-w-[1080px] flex flex-col gap-[20px]">
        <a href="#/" className="text-[13px] text-[#6F695F]">← Launcher</a>
        <div className="text-[34px] font-[Newsreader,system-ui,serif]">Voice sessions</div>
        <div className="text-[14px]/[21px] text-[#4D4943]">Every call with the examiner, kept on this machine in <code>.local/voice-sessions/</code>: what was said and heard, everything drawn, every tool call and pen decision with its timing, the instructions the model had, and the audio.</div>
        {rows === null ? <div className="text-[14px] text-[#6F695F]">Loading…</div> : rows.length === 0 ? <div className="text-[14px] text-[#6F695F]">No sessions yet. Start a call and it appears here.</div> : (
          <table className="w-full text-[13.5px] border-collapse">
            <thead><tr className="text-left text-[12px] text-[#6F695F]">{['When', 'Call', 'Voice', 'Who', 'Length', 'Turns', 'Ended', 'Problems', 'Audio'].map((h) => <th key={h} className="font-medium p-[8px_10px] border-b border-[#E7E3DA]">{h}</th>)}</tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="hover:bg-[#F2F0EA] cursor-pointer" onClick={() => { location.hash = `/sessions/${r.id}`; }}>
                  <td className="p-[8px_10px] border-b border-[#EFEDE6] whitespace-nowrap">{new Date(r.at).toLocaleString()}</td>
                  <td className="p-[8px_10px] border-b border-[#EFEDE6]">{r.mode === 'teach' ? 'Teaching' : r.mode === 'meeting' ? 'Meeting' : 'Exam'} · {r.title ?? ''}</td>
                  <td className="p-[8px_10px] border-b border-[#EFEDE6]">{r.voice === 'realtime' ? 'Realtime 2.1' : r.voice === 'phonic' ? 'Phonic' : 'GPT-Live 1'}</td>
                  <td className="p-[8px_10px] border-b border-[#EFEDE6]">{r.who ?? ''}</td>
                  <td className="p-[8px_10px] border-b border-[#EFEDE6] font-['JetBrains_Mono',monospace] text-[12.5px]">{mmss(r.durationMs)}</td>
                  <td className="p-[8px_10px] border-b border-[#EFEDE6]">{r.turns}</td>
                  <td className="p-[8px_10px] border-b border-[#EFEDE6] text-[#6F695F]">{r.ended ?? 'no end recorded'}</td>
                  <td className="p-[8px_10px] border-b border-[#EFEDE6] text-[#B4432A] text-[12.5px]">{[r.crashes ? `${r.crashes} crash${r.crashes > 1 ? 'es' : ''}` : '', r.problem ?? ''].filter(Boolean).join(' · ')}</td>
                  <td className="p-[8px_10px] border-b border-[#EFEDE6]">{r.audio ? '▶' : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

const GROUPS: Record<string, string[]> = {
  Conversation: ['said', 'heard'],
  Screen: ['mark', 'slide', 'board', 'question'],
  Decisions: ['pen', 'pen_failed', 'notes', 'tool', 'moment'],
  System: ['crash', 'page_closed', 'start', 'connect', 'connected', 'connect_failed', 'end', 'pause', 'resume', 'event', 'error', 'usage', 'delegation', 'evaluation', 'review'],
};
const kindOf = (l: Line) => (l.kind === 'ledger' ? l.entry?.kind : l.kind) as string;
const groupOf = (k: string) => Object.entries(GROUPS).find(([, ks]) => ks.includes(k))?.[0] ?? 'System';

function Session({ id }: { id: string }) {
  const [lines, setLines] = useState<Line[] | null>(null);
  const [show, setShow] = useState<Record<string, boolean>>({ Conversation: true, Screen: true, Decisions: true, System: false });
  const audio = useRef<HTMLAudioElement>(null);
  useEffect(() => { fetch(`/api/sessions/one?id=${id}`).then((r) => r.json()).then(setLines).catch(() => setLines([])); }, [id]);
  const start = lines?.find((l) => l.kind === 'start');
  const end = lines?.find((l) => l.kind === 'end');
  const after = (l: Line) => (l.kind === 'evaluation' || l.kind === 'review' ? 1 : 0);
  // In call order: a line's time is when it started (speech) or happened, so decisions sit under what caused them.
  const ordered = useMemo(() => (lines ?? []).map((l) => ({ ...l, at: l.kind === 'ledger' ? l.entry?.t : l.t })).sort((a, b) => after(a) - after(b) || (a.at ?? 0) - (b.at ?? 0) || a.wall - b.wall), [lines]);
  const seek = (ms?: number) => { if (audio.current && ms !== undefined) { audio.current.currentTime = ms / 1000; void audio.current.play(); } };
  if (!lines) return <div className={wrap}>Loading…</div>;
  return (
    <div id="screen" className={wrap}>
      <div className="max-w-[1080px] flex flex-col gap-[16px]">
        <a href="#/sessions" className="text-[13px] text-[#6F695F]">← All sessions</a>
        <div className="text-[30px] font-[Newsreader,system-ui,serif]">{start?.mode === 'teach' ? 'Teaching call' : start?.mode === 'meeting' ? 'Meeting' : start?.practice ? 'Practice round' : 'Exam'} · {start?.activity?.title}</div>
        <div className="text-[13.5px] text-[#4D4943] flex flex-wrap gap-x-[18px] gap-y-[4px]">
          <span>{start ? new Date(start.wall).toLocaleString() : ''}</span>
          <span>{start?.voice === 'realtime' ? 'Realtime 2.1' : start?.voice === 'phonic' ? 'Phonic + gpt-6-luna helpers' : 'GPT-Live 1 + gpt-6-luna'}</span>
          <span>{start?.who?.name} ({start?.who?.role})</span>
          <span>{start?.doc ? `${start.doc.name}, ${start.doc.pages} slides` : 'no document'}</span>
          <span>{end ? `${mmss(end.durationMs)} · ${end.reason}` : 'not ended'}</span>
          <span className="font-['JetBrains_Mono',monospace] text-[12px] text-[#6F695F]">{id}</span>
        </div>
        <audio ref={audio} controls src={`/api/sessions/audio?id=${id}`} className="w-full" onError={(e) => { (e.target as HTMLAudioElement).style.display = 'none'; }} />
        <div className="flex gap-[8px] text-[13px]">
          {Object.keys(GROUPS).map((g) => <button key={g} onClick={() => setShow({ ...show, [g]: !show[g] })} className={`px-[12px] py-[5px] rounded-[999px] ${show[g] ? 'bg-[#1A1916] text-[#FAF9F5]' : 'bg-[#EFEDE6] text-[#4D4943]'}`}>{g}</button>)}
        </div>
        <div className="flex flex-col">
          {ordered.filter((l) => show[groupOf(kindOf(l))] || kindOf(l) === 'crash' || kindOf(l) === 'page_closed').map((l, i) => <LineView key={i} l={l} onSeek={seek} />)}
        </div>
      </div>
    </div>
  );
}

function LineView({ l, onSeek }: { l: Line & { at?: number }; onSeek: (ms?: number) => void }) {
  const k = kindOf(l);
  const e = l.entry ?? {};
  let body: ReactNode;
  if (k === 'said' || k === 'heard') body = <span className={k === 'said' ? 'text-[#1A1916] font-[Newsreader,system-ui,serif] text-[17px]/[24px]' : 'text-[#2F4F5E] text-[15px]/[22px]'}><b className="font-semibold text-[12px] text-[#6F695F] mr-[8px] font-[Inter]">{k === 'said' ? 'EXAMINER' : (e.who ?? 'THEM').toUpperCase()}</b>{e.text}</span>;
  else if (l.kind === 'ledger') body = <span className="text-[13.5px] text-[#4D4943]">{e.text}{e.data?.kind ? ` · ${e.data.kind}` : ''}</span>;
  else if (k === 'pen') body = <span className="text-[13px] text-[#4D4943]">pen ({l.ms} ms) on «{String(l.words).slice(0, 120)}» → <code className="text-[12px]">{JSON.stringify(l.plan)}</code></span>;
  else if (k === 'notes') body = <span className="text-[13px] text-[#4D4943]">notes ({l.ms} ms) on «{l.line}» → <code className="text-[12px]">{JSON.stringify(l.changes)}</code></span>;
  else if (k === 'tool') body = <span className="text-[13px] text-[#4D4943]">voice tool <b>{l.data?.name}</b> <code className="text-[12px]">{String(l.data?.args ?? '').slice(0, 200)}</code> → <code className="text-[12px]">{JSON.stringify(l.data?.result).slice(0, 240)}</code></span>;
  else if (k === 'crash' || k === 'page_closed') body = <details className="text-[13px] text-[#B4432A]"><summary className="cursor-pointer">{k === 'crash' ? `crash${l.where ? ` in the ${l.where}` : ''}: ${l.message}` : l.note}</summary><pre className="whitespace-pre-wrap text-[11.5px] bg-[#F6E3E0] p-[12px] rounded-[10px] mt-[6px]">{l.stack}{l.component ? `\n\nIn:${l.component}` : ''}</pre></details>;
  else if (k === 'connect') body = <details className="text-[13px] text-[#4D4943]"><summary className="cursor-pointer">connecting · {l.voice} · tools: {(l.tools ?? []).join(', ')}</summary><pre className="whitespace-pre-wrap text-[11.5px] bg-[#F2F0EA] p-[12px] rounded-[10px] mt-[6px]">{JSON.stringify({ history: l.history, greeting: l.greeting, instructions: l.instructions }, null, 2)}</pre></details>;
  else body = <details className="text-[13px] text-[#4D4943]"><summary className="cursor-pointer">{k}{l.ms ? ` · ${l.ms} ms` : ''}{l.error ? ` · ${l.error}` : ''}{l.reason ? ` · ${l.reason}` : ''}</summary><pre className="whitespace-pre-wrap text-[11.5px] bg-[#F2F0EA] p-[12px] rounded-[10px] mt-[6px]">{JSON.stringify(l, null, 2)}</pre></details>;
  return (
    <div className="flex gap-[14px] py-[7px] border-b border-[#EFEDE6] items-baseline">
      <button onClick={() => onSeek(l.at)} className="w-[48px] shrink-0 text-left font-['JetBrains_Mono',monospace] text-[12px] text-[#6F695F] hover:text-[#1A1916]">{mmss(l.at)}</button>
      <span className="w-[86px] shrink-0 text-[11px] uppercase tracking-[0.04em] text-[#8C867C]">{groupOf(k)}</span>
      <div className="min-w-0 flex-1">{body}</div>
    </div>
  );
}
