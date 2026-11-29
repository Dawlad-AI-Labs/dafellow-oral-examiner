// A slide on stage: the real PDF page, the ink over it, the examiner's cursor, and the participant's pen.
// Coordinates are page units throughout (pdf.js viewport at scale 1), so ink stays put at any size.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { renderPage, type Doc } from '../engine/document';
import { addMark, call, useCall } from '../engine/call';
import { registerCapture } from '../engine/look';
import { InkLayer } from './InkLayer';
import { Guard } from './Guard';
import type { InkTheme } from './ink-theme';
import type { Author } from '../engine/records';

export function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

/** Fit a page into a box, keeping its shape. */
const fit = (box: { w: number; h: number }, page: { width: number; height: number }) => {
  const k = Math.min(box.w / page.width, box.h / page.height);
  return { w: Math.max(0, Math.floor(page.width * k)), h: Math.max(0, Math.floor(page.height * k)) };
};

const CURSOR_MS = 6000;

export function DeckStage(props: Parameters<typeof DeckStageInner>[0]) {
  return <Guard where="slide"><DeckStageInner {...props} /></Guard>;
}

function DeckStageInner({ doc, theme, author, cursorLabel, slideClass = '', children }: { doc: Doc; theme: InkTheme; author: Author; cursorLabel: ReactNode; slideClass?: string; children?: ReactNode }) {
  const page = useCall((s) => s.page);
  const marks = useCall((s) => s.marks);
  const cursor = useCall((s) => s.cursor);
  const pen = useCall((s) => s.pen);
  const [boxRef, box] = useSize<HTMLDivElement>();
  const canvas = useRef<HTMLCanvasElement>(null);
  const info = doc.pages[page - 1] ?? doc.pages[0];
  const size = fit(box, info);
  const [live, setLive] = useState<[number, number, number?][]>([]);
  const drawing = useRef(false);

  const [rendered, setRendered] = useState(0);
  useEffect(() => {
    if (canvas.current && size.w > 10) void renderPage(doc, info.n, canvas.current, size.w).then(() => setRendered((n) => n + 1));
  }, [doc, info.n, size.w]);

  // The examiner can read the slide with the participant's ink on it.
  useEffect(() => {
    registerCapture(async () => {
      const c = canvas.current;
      const svg = c?.parentElement?.querySelector('svg');
      if (!c || !svg) return undefined;
      const out = document.createElement('canvas');
      out.width = Math.min(c.width, 1600);
      out.height = Math.round((out.width * c.height) / c.width);
      const g = out.getContext('2d')!;
      g.drawImage(c, 0, 0, out.width, out.height);
      const xml = new XMLSerializer().serializeToString(svg);
      const img = new Image();
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml.replace('<svg', `<svg width="${out.width}" height="${out.height}"`));
      await img.decode();
      g.drawImage(img, 0, 0, out.width, out.height);
      return out.toDataURL('image/jpeg', 0.85);
    });
    return () => registerCapture(undefined);
  }, []);

  const toPage = (e: React.PointerEvent): [number, number, number] => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * info.width, ((e.clientY - r.top) / r.height) * info.height, e.pressure || 0.5];
  };
  const inking = pen === 'pen' || pen === 'highlighter';
  const surface = `deck:${info.n}`;
  const here = marks.filter((m) => m.surface === surface);
  // Which marks sit on a dark part of the slide (the examiner then writes in light ink there).
  const dark = useBackdrop(canvas, here, info.width, rendered);
  // The examiner's pointer rests on what it is talking about, then fades after a few seconds so it never sits on the text.
  const [, setTick] = useState(0);
  useEffect(() => { if (!cursor) return; const t = setTimeout(() => setTick((n) => n + 1), CURSOR_MS - (Date.now() - cursor.at) + 50); return () => clearTimeout(t); }, [cursor]);
  const showCursor = cursor && cursor.surface === surface && Date.now() - cursor.at < CURSOR_MS;

  return (
    <div ref={boxRef} className="relative w-full h-full flex items-center justify-center">
      <div className={`relative ${slideClass}`} style={{ width: size.w, height: size.h }}>
        <canvas ref={canvas} className="block w-full h-full" />
        <InkLayer marks={here} width={info.width} height={info.height} theme={theme} dark={dark} live={inking && live.length ? { points: live, kind: pen as 'pen' | 'highlighter' } : undefined} />
        {showCursor && (
          <div className="cursor-glide absolute pointer-events-none [z-index:5]" style={{ left: `${(cursor.x / info.width) * 100}%`, top: `${(cursor.y / info.height) * 100}%` }}>
            {cursorLabel}
          </div>
        )}
        {inking && (
          <div
            className="absolute inset-0 [z-index:6] cursor-crosshair touch-none"
            onPointerDown={(e) => { drawing.current = true; (e.target as HTMLElement).setPointerCapture(e.pointerId); const pt = toPage(e); setLive([pt]); }}
            onPointerMove={(e) => { if (!drawing.current) return; const pt = toPage(e); setLive((p) => [...p, pt]); }}
            onPointerUp={() => {
              drawing.current = false;
              if (live.length > 1) addMark({ author, kind: 'stroke', surface, points: live, text: pen === 'highlighter' ? 'highlighter' : undefined });
              setLive([]);
            }}
          />
        )}
        {pen === 'text' && <TextDrop surface={surface} author={author} width={info.width} height={info.height} theme={theme} />}
        {children}
      </div>
    </div>
  );
}

/** The text tool: click where to write, type, Enter. */
function TextDrop({ surface, author, width, height, theme }: { surface: string; author: Author; width: number; height: number; theme: InkTheme }) {
  const [at, setAt] = useState<{ x: number; y: number; px: number; py: number } | null>(null);
  const [value, setValue] = useState('');
  return (
    <div className="absolute inset-0 [z-index:6] cursor-text" onPointerDown={(e) => {
      if (at) return;
      const r = e.currentTarget.getBoundingClientRect();
      setAt({ x: ((e.clientX - r.left) / r.width) * width, y: ((e.clientY - r.top) / r.height) * height, px: e.clientX - r.left, py: e.clientY - r.top });
    }}>
      {at && (
        <input autoFocus value={value} onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') { setAt(null); setValue(''); }
            if (e.key === 'Enter' && value.trim()) {
              addMark({ author, kind: 'note', surface, box: { x: at.x, y: at.y - 20, w: value.length * 26, h: 64 }, text: value.trim() });
              setAt(null); setValue(''); call.set({ pen: 'pen' });
            }
          }}
          onBlur={() => { setAt(null); setValue(''); }}
          className="absolute bg-transparent outline-none border-0 border-b border-dashed"
          style={{ left: at.px, top: at.py - 18, color: theme.you, fontFamily: theme.hand, fontWeight: theme.handWeight, fontSize: 22, borderColor: theme.you, minWidth: 120 }} />
      )}
    </div>
  );
}

/** Samples the rendered page under each mark's box and reports the marks whose backdrop is dark. */
function useBackdrop(canvas: React.RefObject<HTMLCanvasElement | null>, marks: import('../engine/records').Mark[], pageWidth: number, rendered: number): Set<string> {
  const cache = useRef(new Map<string, boolean>());
  const [, bump] = useState(0);
  useEffect(() => { cache.current.clear(); bump((n) => n + 1); }, [rendered]);
  const c = canvas.current;
  const g = c?.getContext('2d', { willReadFrequently: true });
  if (c && g && rendered) {
    const k = c.width / pageWidth;
    for (const m of marks) {
      if (!m.box || cache.current.has(m.id)) continue;
      // The box plus a margin: the circle and underline sit around and under the words.
      const x = Math.max(0, Math.floor((m.box.x - m.box.h * 0.3) * k)), y = Math.max(0, Math.floor((m.box.y - m.box.h * 0.2) * k));
      const w = Math.min(c.width - x, Math.ceil((m.box.w + m.box.h * 0.6) * k)), h = Math.min(c.height - y, Math.ceil(m.box.h * 1.5 * k));
      if (w < 2 || h < 2) { cache.current.set(m.id, false); continue; }
      const px = g.getImageData(x, y, w, h).data, lum: number[] = [];
      const step = Math.max(4, Math.floor((w * h) / 400)) * 4;
      for (let i = 0; i < px.length; i += step) lum.push((0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]) / 255);
      lum.sort((a, b) => a - b);
      cache.current.set(m.id, (lum[Math.floor(lum.length / 2)] ?? 1) < 0.42);
    }
  }
  return new Set([...cache.current].filter(([, d]) => d).map(([id]) => id));
}
