// The shared board: a white sheet on a 28px grid. The examiner's structured diagram is laid out by
// engine/board.ts; either side can draw on top. Units: 1000 × 560.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { addMark, useCall } from '../engine/call';
import { BOARD, layoutBoard, findPlaced } from '../engine/board';
import { handEllipse } from '../engine/ink';
import { registerCapture } from '../engine/look';
import { InkMarks } from './InkLayer';
import { Guard } from './Guard';
import { BOX_STROKE, TONE_FILL, type InkTheme } from './ink-theme';
import type { Author } from '../engine/records';
import { useSize } from './DeckStage';

export function Board(props: Parameters<typeof BoardInner>[0]) {
  return <Guard where="board"><BoardInner {...props} /></Guard>;
}

function BoardInner({ theme, author, cursorLabel, toolbar }: { theme: InkTheme; author: Author; cursorLabel: ReactNode; toolbar?: ReactNode }) {
  const board = useCall((s) => s.board);
  const marks = useCall((s) => s.marks);
  const cursor = useCall((s) => s.cursor);
  const pen = useCall((s) => s.pen);
  const [ref, size] = useSize<HTMLDivElement>();
  const svgRef = useRef<SVGSVGElement>(null);
  const [live, setLive] = useState<[number, number, number?][]>([]);
  const drawing = useRef(false);
  const { items, arrows } = layoutBoard(board);
  const k = Math.min(size.w / BOARD.w, size.h / BOARD.h) || 1;
  const ox = (size.w - BOARD.w * k) / 2, oy = (size.h - BOARD.h * k) / 2;
  const here = marks.filter((m) => m.surface === 'board');
  const hand = theme.hand;

  useEffect(() => {
    registerCapture(async () => {
      const svg = svgRef.current;
      if (!svg) return undefined;
      const out = document.createElement('canvas');
      out.width = 1400; out.height = Math.round((1400 * BOARD.h) / BOARD.w);
      const g = out.getContext('2d')!;
      g.fillStyle = '#fff'; g.fillRect(0, 0, out.width, out.height);
      const img = new Image();
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(svg).replace('<svg', `<svg width="${out.width}" height="${out.height}"`));
      await img.decode();
      g.drawImage(img, 0, 0, out.width, out.height);
      return out.toDataURL('image/jpeg', 0.85);
    });
    return () => registerCapture(undefined);
  }, []);

  const toBoard = (e: React.PointerEvent): [number, number, number] => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    return [(e.clientX - r.left - ox) / k, (e.clientY - r.top - oy) / k, e.pressure || 0.5];
  };
  const inking = pen === 'pen' || pen === 'highlighter';

  return (
    <div className="box-border w-full [flex:1_1_0] bg-[#FFFFFF] rounded-[20px] overflow-hidden relative">
      <div className="absolute inset-0" style={{ backgroundImage: 'linear-gradient(#E7E3DA80 1px, transparent 1px), linear-gradient(90deg, #E7E3DA80 1px, transparent 1px)', backgroundSize: '28px 28px', backgroundPosition: '28px 28px' }} />
      <div ref={ref} className="absolute inset-0">
        <svg ref={svgRef} viewBox={`0 0 ${BOARD.w} ${BOARD.h}`} className="absolute overflow-visible" style={{ left: ox, top: oy, width: BOARD.w * k, height: BOARD.h * k }}>
          {items.map((it) => {
            switch (it.kind) {
              case 'title': return <text key={it.key} className="ink-write" x={it.x} y={it.y + 34} fontFamily={hand} fontSize={34} fill="#1A1916">{it.text}</text>;
              case 'subtitle': return <text key={it.key} className="ink-write" x={it.x} y={it.y + 22} fontFamily={hand} fontSize={22} fill="#6F695F">{it.text}</text>;
              case 'barLabel': return <text key={it.key} className="ink-write" x={it.x} y={it.y + 22} fontFamily={hand} fontSize={22} fill="#1A1916">{it.text}</text>;
              case 'segment': return <rect key={it.key} className="ink-sweep" x={it.x} y={it.y} width={it.w} height={it.h} rx={4} fill={TONE_FILL[it.tone ?? 'plain']} stroke={BOX_STROKE} strokeWidth={1.5} />;
              case 'segLabel': return <text key={it.key} className="ink-write" x={it.x} y={it.y + 16} textAnchor="middle" fontFamily={hand} fontSize={18} fill="#4D4943">{it.text}</text>;
              case 'math': return <text key={it.key} className="ink-write" x={it.x} y={it.y + 24} fontFamily={hand} fontSize={24} fill="#1A1916">{it.text}</text>;
              case 'step': return (
                <g key={it.key} className="ink-sweep">
                  <rect x={it.x} y={it.y} width={it.w} height={it.h} rx={4} fill={TONE_FILL[it.tone ?? 'plain']} stroke={BOX_STROKE} strokeWidth={1.5} />
                  <text x={it.x + it.w / 2} y={it.y + it.h / 2} textAnchor="middle" dominantBaseline="central" fontFamily={hand} fontSize={24} fill="#1A1916">{it.text}</text>
                </g>
              );
              case 'note': { const author = board.notes.find((n) => n.text === it.text)?.author; return <text key={it.key} className="ink-write" x={it.x} y={it.y} fontFamily={hand} fontSize={22} fill={author === 'examiner' ? theme.examiner : theme.you}>{it.text}</text>; }
            }
            return null;
          })}
          {arrows.map((a, i) => <path key={i} className="ink-draw" pathLength={1} d={`M${a.x1} ${a.y1} L${a.x2} ${a.y2} M${a.x2} ${a.y2} l-11 -6 M${a.x2} ${a.y2} l-11 6`} fill="none" stroke={BOX_STROKE} strokeWidth={1.6} strokeLinecap="round" />)}
          {board.circled.map((c) => { const p = findPlaced(items, c); return p ? <path key={c} className="ink-draw" pathLength={1} d={handEllipse({ x: p.x, y: p.y, w: p.w, h: p.h }, c.length * 7919, 0.25)} fill="none" stroke={theme.examiner} strokeWidth={2} strokeLinecap="round" /> : null; })}
          <InkMarks marks={here} theme={theme} unit={BOARD.w / 800} live={inking && live.length ? { points: live, kind: pen as 'pen' | 'highlighter' } : undefined} />
        </svg>
        {cursor?.surface === 'board' && (
          <div className="cursor-glide absolute pointer-events-none [z-index:5]" style={{ left: ox + cursor.x * k, top: oy + cursor.y * k }}>{cursorLabel}</div>
        )}
        {inking && (
          <div className="absolute inset-0 [z-index:6] cursor-crosshair touch-none"
            onPointerDown={(e) => { drawing.current = true; (e.target as HTMLElement).setPointerCapture(e.pointerId); const pt = toBoard(e); setLive([pt]); }}
            onPointerMove={(e) => { if (!drawing.current) return; const pt = toBoard(e); setLive((p) => [...p, pt]); }}
            onPointerUp={() => { drawing.current = false; if (live.length > 1) addMark({ author, kind: 'stroke', surface: 'board', points: live, text: pen === 'highlighter' ? 'highlighter' : undefined }); setLive([]); }} />
        )}
      </div>
      {toolbar}
    </div>
  );
}
