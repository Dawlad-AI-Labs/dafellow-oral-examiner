import { useEffect, useState } from 'react';
import { call, setStageDoc } from '../engine/call';
import { loadDocument, type Doc } from '../engine/document';
import { runTool } from '../engine/tools';
import { DeckStage } from '../ui/DeckStage';
import { lightInk, darkInk } from '../ui/ink-theme';
import { ExaminerCursor } from '../screens/professor/Exam';
import { sampleDeck } from '../fixtures';

/** Dev probe: the examiner's ink on the sample slides, drawn through the real tools (no voice, no keys). ?page=4|8 &dark */
export function InkProbe() {
  const [doc, setDoc] = useState<Doc>();
  const q = new URLSearchParams(location.hash.split('?')[1] ?? '');
  const page = Number(q.get('page') ?? 8);
  useEffect(() => {
    (async () => {
      const d = await loadDocument({ id: 'sample', url: sampleDeck.url, name: sampleDeck.name });
      setStageDoc(d);
      call.set({ mode: 'exam', status: 'live', surface: 'deck', page, marks: [], cursor: undefined });
      setDoc(d);
      if (page === 4) {
        await runTool('circle', { target: '$5.48', page: 4, note: 'enough?' });
        await runTool('underline', { items: ['Green coffee', 'Shipping', 'Card fees'], numbered: true, page: 4 });
        await runTool('highlight', { target: 'what each bag adds towards fixed costs', page: 4 });
      } else {
        await runTool('underline', { items: ['Shipping today', 'Carrier has warned', 'Left per bag at that price'], numbered: true, page: 8 });
        await runTool('circle', { target: '$4.68', page: 8, note: 'still ok?' });
        await runTool('highlight', { target: 'What could change this', page: 8 });
      }
      call.set((s) => ({ marks: s.marks.map((m) => ({ ...m, revealAt: undefined })) }));
    })();
  }, [page]);
  return (
    <div style={{ width: 1200, height: 700, padding: 24, background: q.has('dark') ? '#1F2521' : '#EFEDE6' }}>
      {doc && <DeckStage doc={doc} theme={q.has('dark') ? darkInk : lightInk} author="student" slideClass="bg-white rounded-[12px] overflow-hidden" cursorLabel={<ExaminerCursor />} />}
    </div>
  );
}
