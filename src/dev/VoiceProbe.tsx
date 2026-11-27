import { useEffect, useState } from 'react';
import { app } from '../engine/app';
import { call } from '../engine/call';
import { activityDoc } from '../engine/docs';
import { startCall, endCall, typeToExaminer } from '../engine/session';
import { student } from '../fixtures';

/** Dev probe: starts a real exam call on the published activity, types one turn, and reports what happened.
 * Needs a voice key and makes a paid API call. Route: #/dev/voice?voice=realtime|live|phonic&say=… */
export function VoiceProbe() {
  const [out, setOut] = useState('loading…');
  useEffect(() => {
    const q = new URLSearchParams(location.hash.split('?')[1] ?? '');
    app.set({ voice: (q.get('voice') as 'phonic' | 'live' | 'realtime') ?? app.get().voice });
    const lines: string[] = [];
    const t0 = Date.now();
    const say = (s: string) => lines.push(`${((Date.now() - t0) / 1000).toFixed(1)}s ${s}`);
    const origDebug = console.debug;
    console.debug = (...a: unknown[]) => { if (a[0] === '[tool]') say('TOOL ' + JSON.stringify(a[1]).slice(0, 300)); origDebug(...a); };
    (async () => {
      const activity = app.get().published;
      const doc = await activityDoc(activity);
      say(`doc ${doc?.pages.length} pages; voice ${app.get().voice}`);
      await startCall({ mode: 'exam', activity, who: { ...student, role: 'student' }, doc });
      say(`status ${call.get().status} ${call.get().error ?? ''}`);
      await new Promise((r) => setTimeout(r, 14000));
      say(`after greeting: page ${call.get().page}, marks ${call.get().marks.length}, questions ${call.get().questions.map((x) => x.status).join(',')}`);
      typeToExaminer(q.get('say') ?? 'Sorry, I have a question. Can you circle the shipping cost on slide four and ask me about it?');
      await new Promise((r) => setTimeout(r, 20000));
      const s = call.get();
      say(`status ${s.status} error ${s.error ?? '-'} page ${s.page} surface ${s.surface} marks ${s.marks.map((m) => m.kind + ':' + (m.text ?? '')).join(' | ')}`);
      say('LEDGER\n' + s.ledger.map((l) => `  ${Math.round(l.t / 1000)}s ${l.kind} ${l.who ?? ''}: ${l.text.slice(0, 160)}`).join('\n'));
      await endCall('left');
      setOut('done\n' + lines.join('\n'));
    })().catch((e) => setOut('ERROR ' + (e as Error).message + '\n' + lines.join('\n')));
  }, []);
  return <pre id="probe" style={{ fontSize: 11, padding: 16, whiteSpace: 'pre-wrap' }}>{out}</pre>;
}
