// Draws the marks for one surface in that surface's own units, over whatever is under it (a slide or the board).
// Examiner marks draw themselves in, the way a hand would; student strokes are perfect-freehand outlines.
import { getStroke } from 'perfect-freehand';
import type { Mark } from '../engine/records';
import { handArrow, handEllipse, handUnderline, inkWidth } from '../engine/ink';
import type { InkTheme } from './ink-theme';

const strokePath = (pts: number[][]) => {
  if (!pts.length) return '';
  const d = pts.reduce((acc, [x0, y0], i, arr) => { const [x1, y1] = arr[(i + 1) % arr.length]; acc.push(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2); return acc; }, ['M', ...pts[0], 'Q'] as (string | number)[]);
  d.push('Z');
  return d.join(' ');
};

export function freehand(points: [number, number, number?][], size: number) {
  return strokePath(getStroke(points.map(([x, y, p]) => [x, y, p ?? 0.5]), { size, thinning: 0.55, smoothing: 0.6, streamline: 0.45, simulatePressure: points.every((p) => p[2] === undefined) }));
}

export type LiveInk = { points: [number, number, number?][]; kind: 'pen' | 'highlighter' };

/** The marks as an SVG group, for a surface that already has its own SVG (the board). `unit` = surface width / 800. */
export function InkMarks({ marks, theme, unit, live, dark }: { marks: Mark[]; theme: InkTheme; unit: number; live?: LiveInk; dark?: Set<string> }) {
  return (
    <g>
      {marks.filter((m) => m.revealAt === undefined).map((m) => <MarkView key={m.id} m={m} theme={theme} unit={unit} dark={dark?.has(m.id)} />)}
      {live && live.points.length > 0 && (
        <path d={freehand(live.points, live.kind === 'highlighter' ? 14 * unit : 3.2 * unit)} fill={live.kind === 'highlighter' ? theme.highlight : theme.you} />
      )}
    </g>
  );
}

export function InkLayer({ marks, width, height, theme, live, dark }: { marks: Mark[]; width: number; height: number; theme: InkTheme; live?: LiveInk; dark?: Set<string> }) {
  return (
    <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" className="absolute inset-0 w-full h-full overflow-visible pointer-events-none" aria-hidden>
      <InkMarks marks={marks} theme={theme} unit={width / 800} live={live} dark={dark} />
    </svg>
  );
}

function MarkView({ m, theme, unit, dark }: { m: Mark; theme: InkTheme; unit: number; dark?: boolean }) {
  // On a dark part of the slide the examiner writes in light ink, like chalk; nothing is outlined, so nothing nearby is covered.
  // Notes sit in open space, so their text alone keeps a thin outline to stay legible across a light/dark edge.
  const color = dark && m.author === 'examiner' ? '#FEFDFA' : m.author === 'examiner' ? theme.examiner : theme.you;
  const w = m.box ? inkWidth(m.box, unit) : 2.5 * unit;
  const draw = { pathLength: 1, className: 'ink-draw', fill: 'none', stroke: color, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  const ink = (d: string, width: number) => <path d={d} {...draw} strokeWidth={width} />;
  switch (m.kind) {
    case 'circle':
      return m.box ? <g>{ink(handEllipse(m.box, m.seed), w)}</g> : null;
    case 'underline': {
      if (!m.box) return null;
      const r = Math.min(12 * unit, Math.max(5 * unit, m.box.h * 0.36));
      // The number sits up and to the left of the first word, clear of the text before it on the line.
      const bx = m.box.x - r * 0.55, by = m.box.y - r * 0.35;
      return (
        <g>
          {ink(handUnderline(m.box, m.seed), w)}
          {m.number !== undefined && (
            <g className="ink-pop" style={{ transformOrigin: `${bx}px ${by}px` }}>
              <circle cx={bx} cy={by} r={r} fill={color} />
              <text x={bx} y={by} textAnchor="middle" dominantBaseline="central" fontFamily="Inter, system-ui, sans-serif" fontWeight={700} fontSize={r * 1.2} fill={dark ? '#1A1916' : '#FEFDFA'}>{m.number}</text>
            </g>
          )}
        </g>
      );
    }
    case 'box':
      return m.box ? <rect x={m.box.x - 6} y={m.box.y - 4} width={m.box.w + 12} height={m.box.h + 8} rx={6} strokeWidth={w} {...draw} /> : null;
    case 'highlight':
      // The marker blends with the slide (multiply on light, screen on dark), so the words under it stay fully legible.
      return m.box ? <rect className="ink-sweep" x={m.box.x - 4} y={m.box.y + m.box.h * 0.05} width={m.box.w + 8} height={m.box.h * 0.9} rx={m.box.h * 0.15} fill={dark ? 'rgba(246, 214, 92, 0.55)' : theme.highlight} style={{ mixBlendMode: dark ? 'screen' : 'multiply' }} /> : null;
    case 'note':
      return m.box ? (
        <g>
          {m.from && m.to && ink(handArrow(m.from, m.to, m.seed), 2 * unit)}
          <text className="ink-write" x={m.box.x} y={m.box.y + 26 * unit} fontFamily={theme.hand} fontWeight={theme.handWeight} fontSize={26 * unit} fill={color} stroke={dark ? '#1A1916' : '#FEFDFA'} strokeWidth={2.4 * unit} strokeOpacity={0.9} paintOrder="stroke" strokeLinejoin="round" transform={`rotate(-3 ${m.box.x} ${m.box.y})`}>{m.text}</text>
        </g>
      ) : null;
    case 'arrow':
      return m.from && m.to ? <g>{ink(handArrow(m.from, m.to, m.seed), 2 * unit)}</g> : null;
    case 'stroke':
      return m.points ? <path d={freehand(m.points, (m.text === 'highlighter' ? 14 : 3.2) * unit)} fill={m.text === 'highlighter' ? theme.highlight : color} /> : null;
    default:
      return null;
  }
}
