// The launcher: pick a PDF, edit the Activity JSON (outcomes, how to ask, planned questions), choose a voice, then
// start one of the journeys. Deliberately plain; it is a developer's entry point, not a product screen.
import { useEffect, useRef, useState } from 'react';
import { app, resetDemo, useApp } from '../engine/app';
import { activityFromJson, activityToJson } from '../engine/activityJson';
import { uploadDeck, useSampleDeck } from '../engine/docs';
import { sampleDeck } from '../fixtures';
import { PERSONAS } from '../dev/student-personas';
import northwind from '../../examples/northwind-activity.json';

type Config = { openai: boolean; phonic: boolean; openrouter: boolean; models: Record<string, string> };

const card = 'rounded-[16px] bg-[#FEFDFA] border border-[#E5E1D6] p-[20px] flex flex-col gap-[12px]';
const h2 = 'text-[13px] font-semibold uppercase tracking-[0.06em] text-[#6F695F]';
const btn = 'px-[16px] py-[9px] rounded-full text-[14px] font-semibold bg-[#1A1916] text-[#FAF9F5] hover:bg-[#33302B] disabled:opacity-40';
const btn2 = 'px-[16px] py-[9px] rounded-full text-[14px] font-semibold bg-[#EFEDE6] text-[#1A1916] hover:bg-[#E5E1D6]';
const link = 'underline underline-offset-4 decoration-[#D2CDC2] hover:decoration-[#1A1916]';

/** Make the edited activity the one every journey uses: the professor's draft and the one the student call sits. */
function commit(a: ReturnType<typeof app.get>['draft']) {
  app.set({ draft: a, published: { ...a, id: 'act-published', status: 'published' } });
}

export function Home() {
  const voice = useApp((s) => s.voice);
  const draft = useApp((s) => s.draft);
  const [cfg, setCfg] = useState<Config | 'unreachable'>();
  const [text, setText] = useState(() => JSON.stringify(activityToJson(app.get().draft), null, 2));
  const [msg, setMsg] = useState<{ ok: boolean; text: string }>();
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetch('/api/config').then((r) => r.json()).then(setCfg).catch(() => setCfg('unreachable'));
  }, []);

  const apply = () => {
    try {
      const a = activityFromJson(text, app.get().draft);
      commit(a);
      setText(JSON.stringify(activityToJson(a), null, 2));
      setMsg({ ok: true, text: `Applied: ${a.outcomes.filter((o) => o.chosen).length} outcomes, ${a.questions.length} planned questions.` });
    } catch (e) { setMsg({ ok: false, text: (e as Error).message }); }
  };
  const loadExample = () => {
    const j = JSON.stringify(northwind, null, 2);
    setText(j);
    try { commit(activityFromJson(j, app.get().draft)); setMsg({ ok: true, text: 'Loaded and applied the Northwind example.' }); } catch (e) { setMsg({ ok: false, text: (e as Error).message }); }
  };
  const pickFile = async (f?: File) => {
    if (!f) return;
    setBusy(true);
    try { const pages = await uploadDeck(f); app.set((s) => ({ published: { ...s.published, brings: s.draft.brings } })); setMsg({ ok: true, text: `Using “${f.name}” (${pages} pages). Update the planned questions’ page numbers to match.` }); }
    catch (e) { setMsg({ ok: false, text: (e as Error).message }); }
    finally { setBusy(false); }
  };
  const sample = async () => {
    setBusy(true);
    try { const pages = await useSampleDeck(); app.set((s) => ({ published: { ...s.published, brings: s.draft.brings } })); setMsg({ ok: true, text: `Using the sample deck (${pages} pages).` }); }
    finally { setBusy(false); }
  };

  const keys = cfg && cfg !== 'unreachable' ? cfg : undefined;
  const need = (ok: boolean | undefined) => (ok ? 'key found' : 'key missing');
  const voiceOk = !keys ? undefined : voice === 'phonic' ? keys.phonic : keys.openai;

  return (
    <div id="screen" className="min-h-screen bg-[#FAF9F5] p-[40px_24px] font-[Inter,system-ui,sans-serif] text-[#1A1916]">
      <div className="max-w-[880px] mx-auto flex flex-col gap-[20px]">
        <div className="flex flex-col gap-[6px]">
          <div className="text-[36px]/[1.1] font-[Newsreader,system-ui,serif]">DaFellow Oral Examiner</div>
          <div className="text-[15px]/[23px] text-[#4D4943]">
            A live speech-to-speech examiner that talks about a student’s own document, points at exact content on it, shares a board, takes the student’s ink,
            keeps a timestamped ledger, and drafts an evidence-linked evaluation that a person approves. <b>Experimental reference implementation</b>:
            not validated for teaching or assessment, not production ready.
          </div>
        </div>

        <div className={card}>
          <div className={h2}>1 · The document</div>
          <div className="text-[14px] text-[#4D4943]">
            Now: <b>{draft.brings.sample || !draft.brings.documentId ? sampleDeck.label : draft.brings.documentName}</b>{draft.brings.pages ? `, ${draft.brings.pages} pages` : ''}. The PDF must have a text layer (slides exported from a deck tool do; scans do not).
          </div>
          <div className="flex flex-row gap-[10px] items-center">
            <button className={btn2} disabled={busy} onClick={() => file.current?.click()}>Choose a PDF…</button>
            <button className={btn2} disabled={busy} onClick={sample}>Use the sample deck</button>
            <input ref={file} type="file" accept="application/pdf,.pdf" className="hidden" onChange={(e) => void pickFile(e.target.files?.[0])} />
            <a className={`${link} text-[14px] ml-auto`} href="#/dev/doc">See its text map and target checks (no key needed)</a>
          </div>
        </div>

        <div className={card}>
          <div className={h2}>2 · The activity (JSON)</div>
          <div className="text-[14px] text-[#4D4943]">What students defend, what a good answer shows (outcomes), how to ask, what to leave alone, and the planned questions with the page each is about.</div>
          <textarea value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} rows={18}
            className="w-full rounded-[10px] border border-[#E5E1D6] bg-white p-[12px] font-[JetBrains_Mono,ui-monospace,monospace] text-[12.5px]/[18px]" />
          <div className="flex flex-row gap-[10px] items-center">
            <button className={btn} onClick={apply}>Apply</button>
            <button className={btn2} onClick={loadExample}>Load the Northwind example</button>
            {msg && <span className={`text-[13px] ${msg.ok ? 'text-[#2C6B57]' : 'text-[#B4432A]'}`}>{msg.text}</span>}
          </div>
        </div>

        <div className={card}>
          <div className={h2}>3 · The voice</div>
          <div className="flex flex-row gap-[10px] flex-wrap items-center">
            {(['realtime', 'live', 'phonic'] as const).map((v) => (
              <button key={v} onClick={() => app.set({ voice: v })} className={`px-[14px] py-[7px] rounded-full text-[14px] ${voice === v ? 'bg-[#1A1916] text-[#FAF9F5]' : 'bg-[#EFEDE6]'}`}>
                {v === 'realtime' ? 'OpenAI Realtime' : v === 'live' ? 'OpenAI GPT-Live' : 'Phonic'}
              </button>
            ))}
          </div>
          <div className="text-[13px]/[20px] text-[#6F695F]">
            {cfg === undefined ? 'Checking the server…' : cfg === 'unreachable' ? 'The server did not answer; start it with npm run dev.'
              : `OpenAI ${need(keys?.openai)} · Phonic ${need(keys?.phonic)}. ${voiceOk === false ? `The ${voice === 'phonic' ? 'Phonic' : 'OpenAI'} voice will not start without its key in .env.local.` : ''}`}
            {' '}The pen director, note-taker and evaluator always need OPENAI_API_KEY. Use Chrome, allow the microphone, and wear headphones.
          </div>
        </div>

        <div className={card}>
          <div className={h2}>4 · The journeys (each needs a voice key and makes paid calls)</div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-[10px]">
            <a className={`${btn} text-center`} href="#/student/call">Sit it as the student</a>
            <a className={`${btn} text-center`} href="#/prof/exam">Sit it as the professor (with the board)</a>
            <a className={`${btn2} text-center`} href="#/prof/teach">Teach the examiner by talking</a>
            <a className={`${btn2} text-center`} href="#/prof/review">Review the evidence and approve</a>
          </div>
          <div className="text-[13px]/[20px] text-[#6F695F]">
            Add <code>?sim=</code> to a call route to have a synthetic student answer for you ({Object.keys(PERSONAS).join(', ')}), for example <code>#/prof/exam?sim=shaky</code>.
            Every call is written to <code>.local/voice-sessions/</code> on this machine; read them in <a className={link} href="#/sessions">Sessions</a>.
          </div>
        </div>

        <div className={card}>
          <div className={h2}>Checks that need no key</div>
          <div className="flex flex-row gap-[18px] flex-wrap text-[14px]">
            <a className={link} href="#/dev/doc">Document text map and target resolution</a>
            <a className={link} href="#/dev/ink">The examiner’s ink on the sample slides</a>
            <a className={link} href="#/dev/board">The shared board</a>
            <a className={link} href="#/sessions">Sessions viewer</a>
            <button className={`${link} ml-auto`} onClick={() => { if (confirm('Clear the activity you set up and all saved attempts in this browser?')) { resetDemo(); location.reload(); } }}>Start over</button>
          </div>
        </div>
      </div>
    </div>
  );
}
