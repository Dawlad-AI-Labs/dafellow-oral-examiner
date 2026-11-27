import { useEffect } from 'react';
import { call } from '../engine/call';
import { runTool } from '../engine/tools';
import { Board } from '../ui/Board';
import { lightInk } from '../ui/ink-theme';
import { ExaminerCursor } from '../screens/professor/Exam';

/** Dev probe: the shared board drawn through the real tool with a worked example (no voice, no keys). */
export function BoardProbe() {
  useEffect(() => {
    call.set({ mode: 'exam', status: 'live', marks: [] });
    void runTool('board', {
      reset: true, title: 'What is left of a bag at $5.00 shipping?', subtitle: 'shipping rises from $4.20 to $5.00',
      bars: [
        { label: 'before', segments: [{ label: 'costs $8.32', value: 8.32 }, { label: 'ship $4.20', value: 4.2 }, { label: 'left $5.48', value: 5.48 }] },
        { label: 'now', segments: [{ label: 'costs $8.32', value: 8.32 }, { label: 'ship $5.00', value: 5 }, { label: 'left $4.68', value: 4.68 }] },
      ],
      math: ['18.00 − 5.40 − 2.10 − 5.00 − 0.82', '= 4.68'],
      flow: [{ text: 'Price $18.00' }, { text: '− costs $13.32' }, { text: '= $4.68 left' }],
    }).then(() => runTool('board', { circle: '$4.68', note: { text: 'was 5.48', near: '$4.68' } }));
  }, []);
  return (
    <div style={{ width: 1000, height: 640, padding: 12, background: '#EFEDE6', borderRadius: 28, display: 'flex' }}>
      <Board theme={lightInk} author="professor" cursorLabel={<ExaminerCursor />} />
    </div>
  );
}
