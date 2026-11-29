import { exactSpan } from './targets.ts';
// The shared board: the examiner builds a small explanatory diagram from structured parts;
// the layout is fixed by the design, so the model says what to show, never where.
export type Tone = 'plain' | 'warm' | 'cool' | 'good' | 'grey';
export type BoardBarRow = { label: string; segments: { label: string; value: number; tone?: Tone }[] };
export type BoardStep = { text: string; tone?: Tone };
export type BoardState = {
  title?: string;
  subtitle?: string;
  bars: BoardBarRow[];
  math: string[];
  flow: BoardStep[];
  circled: string[]; // texts of circled items
  notes: { text: string; near?: string; author: 'examiner' | 'student' | 'professor' }[];
  updatedAt: number;
};

export const emptyBoard = (): BoardState => ({ bars: [], math: [], flow: [], circled: [], notes: [], updatedAt: 0 });

/** Board units: 1000 × 560. Positions are fixed so the model says what, never where. */
export const BOARD = { w: 1000, h: 560 };

export type Placed = { key: string; text: string; x: number; y: number; w: number; h: number; tone?: Tone; kind: 'title' | 'subtitle' | 'barLabel' | 'segment' | 'segLabel' | 'math' | 'step' | 'note' };

export function layoutBoard(b: BoardState): { items: Placed[]; arrows: { x1: number; y1: number; x2: number; y2: number }[] } {
  const items: Placed[] = [];
  const arrows: { x1: number; y1: number; x2: number; y2: number }[] = [];
  if (b.title) items.push({ key: 'title', text: b.title, x: 44, y: 34, w: 600, h: 44, kind: 'title' });
  if (b.subtitle) items.push({ key: 'subtitle', text: b.subtitle, x: 44, y: 84, w: 600, h: 30, kind: 'subtitle' });
  const barTop = b.subtitle ? 140 : 120;
  const maxTotal = Math.max(1, ...b.bars.map((r) => r.segments.reduce((s, x) => s + Math.max(0, x.value), 0)));
  b.bars.slice(0, 3).forEach((row, i) => {
    const y = barTop + i * 78;
    items.push({ key: `bar${i}`, text: row.label, x: 44, y: y + 8, w: 80, h: 30, kind: 'barLabel' });
    let x = 132;
    const width = 384;
    row.segments.forEach((s, j) => {
      const w = (width * Math.max(0, s.value)) / maxTotal;
      items.push({ key: `bar${i}.${j}`, text: '', x, y, w: Math.max(w, 18), h: 40, tone: s.tone ?? (j === 0 ? 'plain' : 'warm'), kind: 'segment' });
      items.push({ key: `bar${i}.${j}.l`, text: s.label, x: x + Math.max(w, 18) / 2, y: y + 46, w: 0, h: 22, kind: 'segLabel' });
      x += Math.max(w, 18);
    });
  });
  b.math.slice(0, 4).forEach((m, i) => items.push({ key: `math${i}`, text: m, x: 640, y: barTop + 6 + i * 40, w: 330, h: 30, kind: 'math' }));
  const flowY = b.bars.length ? barTop + Math.min(b.bars.length, 3) * 78 + 46 : 230;
  const n = Math.min(b.flow.length, 4);
  const stepW = n >= 4 ? 170 : 190, gap = n >= 4 ? 56 : 70;
  const startX = Math.max(44, (BOARD.w - (n * stepW + (n - 1) * gap)) / 2 - 20);
  b.flow.slice(0, 4).forEach((s, i) => {
    const x = startX + i * (stepW + gap);
    items.push({ key: `step${i}`, text: s.text, x, y: flowY, w: stepW, h: 62, tone: s.tone ?? (['warm', 'cool', 'good', 'plain'] as Tone[])[i % 4], kind: 'step' });
    if (i > 0) arrows.push({ x1: x - gap + 8, y1: flowY + 31, x2: x - 8, y2: flowY + 31 });
  });
  b.notes.slice(-3).forEach((note, i) => {
    const anchor = note.near ? findPlaced(items, note.near) : undefined;
    const x = anchor ? anchor.x + 10 : 60 + i * 300, y = anchor ? anchor.y + anchor.h + 22 : BOARD.h - 60;
    items.push({ key: `note${i}`, text: note.text, x, y, w: 260, h: 30, kind: 'note' });
  });
  return { items, arrows };
}

const n = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[‐-―−]/g, '-').replace(/[^a-z0-9$.,%+-]/g, '');
export function findPlaced(items: Placed[], text: string): Placed | undefined {
  const q = n(text);
  if (!q) return undefined;
  // Numeric anchors use the same complete signed-number boundaries as document quotes.
  if (/\d/.test(text)) return items.find(i => i.text && exactSpan(i.text, text) >= 0);
  return items.find((i) => i.text && n(i.text) === q) ?? items.find((i) => i.text && n(i.text).includes(q)) ?? items.find((i) => i.text && q.includes(n(i.text)) && n(i.text).length > 2);
}

export function boardText(b: BoardState): string {
  const parts = [b.title && `Title: ${b.title}`, b.subtitle && `Subtitle: ${b.subtitle}`,
    ...b.bars.map((r) => `Bar “${r.label}”: ${r.segments.map((s) => `${s.label} (${s.value})`).join(' | ')}`),
    ...b.math.map((m) => `Working: ${m}`), b.flow.length && `Flow: ${b.flow.map((s) => s.text).join(' → ')}`,
    ...b.circled.map((c) => `Circled: ${c}`), ...b.notes.map((x) => `Note by ${x.author}: ${x.text}`)].filter(Boolean);
  return parts.join('\n') || 'The board is empty.';
}
