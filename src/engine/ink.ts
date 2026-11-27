// Hand-drawn geometry for marks. Clean strokes like the design (2.5px ink, slight tilt), with the small
// imperfections of a hand: an ellipse that overshoots its start, an underline that wavers a little.
import type { Box } from './records';

/** Deterministic noise so a mark looks the same every render. */
export function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 10000) / 10000; };
}

const smooth = (pts: [number, number][]) => {
  // Catmull-Rom through the points, as cubic Béziers.
  if (pts.length < 2) return '';
  let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] ?? p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6], c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${c1[0].toFixed(1)} ${c1[1].toFixed(1)} ${c2[0].toFixed(1)} ${c2[1].toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return d;
};

/** An ellipse around a box, drawn the way a person circles a number: starts upper-left, goes round once and overshoots. */
export function handEllipse(box: Box, seed: number, pad = 0.35): string {
  const r = rng(seed);
  // Text boxes run from the ascender to below the descender; centre on the glyphs people see.
  const cx = box.x + box.w / 2, cy = box.y + box.h * 0.47;
  const rx = box.w / 2 + Math.max(box.h * pad * 1.4, 10), ry = box.h * 0.42 + Math.max(box.h * pad, 7);
  const tilt = ((r() - 0.5) * 3 * Math.PI) / 180;
  const start = Math.PI * (1.05 + r() * 0.15), sweep = Math.PI * 2 * (1.08 + r() * 0.05);
  const pts: [number, number][] = [];
  const steps = 28;
  for (let i = 0; i <= steps; i++) {
    const a = start + (sweep * i) / steps;
    const wobble = 1 + (r() - 0.5) * 0.035 + (i / steps) * 0.05; // spirals out a touch at the end
    const x = Math.cos(a) * rx * wobble, y = Math.sin(a) * ry * wobble;
    pts.push([cx + x * Math.cos(tilt) - y * Math.sin(tilt), cy + x * Math.sin(tilt) + y * Math.cos(tilt)]);
  }
  return smooth(pts);
}

/** An underline that starts a little before the words and wavers slightly. */
export function handUnderline(box: Box, seed: number): string {
  const r = rng(seed);
  const y = box.y + box.h * 0.9; // just under the baseline, above the descender space
  const x0 = box.x - 4, x1 = box.x + box.w + 4;
  const pts: [number, number][] = [];
  for (let i = 0; i <= 6; i++) pts.push([x0 + ((x1 - x0) * i) / 6, y + (r() - 0.5) * Math.max(box.h * 0.08, 1.6) + (i / 6) * box.h * 0.03]);
  return smooth(pts);
}

/** A curved arrow from a note to its target, with a two-stroke head. */
export function handArrow(from: [number, number], to: [number, number], seed: number): string {
  const r = rng(seed);
  const [x1, y1] = from, [x2, y2] = to;
  const mx = (x1 + x2) / 2 + (y2 - y1) * (0.18 + r() * 0.1), my = (y1 + y2) / 2 - (x2 - x1) * (0.18 + r() * 0.1);
  const ang = Math.atan2(y2 - my, x2 - mx), len = Math.max(10, Math.hypot(x2 - x1, y2 - y1) * 0.12);
  const h1 = [x2 - len * Math.cos(ang - 0.45), y2 - len * Math.sin(ang - 0.45)], h2 = [x2 - len * Math.cos(ang + 0.45), y2 - len * Math.sin(ang + 0.45)];
  return `M${x1} ${y1} Q${mx} ${my} ${x2} ${y2} M${x2} ${y2} L${h1[0]} ${h1[1]} M${x2} ${y2} L${h2[0]} ${h2[1]}`;
}

/** Where a short note should sit so it does not cover its target: to the right if there is room, else above. */
export function placeNote(target: Box, page: { width: number; height: number }, textWidth: number): { x: number; y: number; from: [number, number]; to: [number, number] } {
  const right = target.x + target.w + 60;
  if (right + textWidth < page.width - 20) {
    const y = Math.max(20, target.y - target.h * 2.2);
    return { x: right, y, from: [right - 8, y + target.h * 1.1], to: [target.x + target.w + 10, target.y + target.h * 0.3] };
  }
  const x = Math.max(20, target.x + target.w / 2 - textWidth / 2), y = Math.max(20, target.y - target.h * 3.2);
  return { x, y, from: [x + textWidth / 2, y + target.h * 1.4], to: [target.x + target.w / 2, target.y - 6] };
}

/** How thick a mark is: about 8.5% of the text it marks, so it never swamps small labels or vanishes under a title. */
export function inkWidth(box: Box, unit: number): number {
  return Math.min(3 * unit, Math.max(1.1 * unit, box.h * 0.085));
}
