// Turns a pdf.js document into the text map (blocks with stable ids, grouped into rows). Takes any pdf.js document
// object, so the browser app and the offline tests/tools share one implementation.
import type { PageInfo, Block } from './targets.ts';
import { OPS } from 'pdfjs-dist';
import type { PDFDocumentProxy } from 'pdfjs-dist';

export type PdfLike = PDFDocumentProxy;

export async function mapPdf(pdf: PdfLike): Promise<PageInfo[]> {
  const pages: PageInfo[] = [];
  for (let n = 1; n <= pdf.numPages; n++) pages.push(await mapPage(pdf, n));
  return pages;
}

export async function mapPage(pdf: PdfLike, n: number): Promise<PageInfo> {
  const page = await pdf.getPage(n);
  const vp = page.getViewport({ scale: 1 });
  const content = await page.getTextContent();
  type Piece = { text: string; x: number; y: number; w: number; h: number };
  const pieces: Piece[] = [];
  for (const item of content.items as { str?: string; transform: number[]; width: number; height: number }[]) {
    if (!item.str || !item.str.trim()) continue;
    const [, , c, d, e, f] = item.transform;
    const fontH = Math.hypot(c, d) || item.height || 10;
    const [x1, y1] = vp.convertToViewportPoint(e, f - fontH * 0.22);
    const [x2, y2] = vp.convertToViewportPoint(e + item.width, f + fontH * 0.78);
    pieces.push({ text: item.str, x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1) });
  }
  // Join pieces that sit on one baseline and nearly touch; keep wide gaps (table columns) as separate blocks.
  pieces.sort((a, b) => (Math.abs(a.y - b.y) < Math.min(a.h, b.h) * 0.45 ? a.x - b.x : a.y - b.y));
  const merged: Piece[] = [];
  for (const p of pieces) {
    const last = merged[merged.length - 1];
    if (last && Math.abs(last.y - p.y) < Math.min(last.h, p.h) * 0.45 && p.x - (last.x + last.w) < Math.max(last.h, p.h) * 1.1 && p.x >= last.x) {
      const gap = p.x - (last.x + last.w);
      last.text += (gap > p.h * 0.12 && !last.text.endsWith(' ') && !p.text.startsWith(' ') ? ' ' : '') + p.text;
      const right = Math.max(last.x + last.w, p.x + p.w);
      last.y = Math.min(last.y, p.y);
      last.h = Math.max(last.h, p.h);
      last.w = right - last.x;
    } else merged.push({ ...p });
  }
  const blocks: Block[] = [];
  const rows: Block[][] = [];
  for (const p of merged) {
    const row = rows.findIndex((r) => Math.abs(r[0].box.y + r[0].box.h / 2 - (p.y + p.h / 2)) < Math.min(r[0].box.h, p.h) * 0.5);
    const block: Block = { id: `${n}.${blocks.length + 1}`, page: n, text: p.text.replace(/\s+/g, ' ').trim(), box: { x: p.x, y: p.y, w: p.w, h: p.h }, size: Math.round(p.h), row: row < 0 ? rows.length : row };
    blocks.push(block);
    if (row < 0) rows.push([block]); else rows[row].push(block);
  }
  // Recover glyph advances when one unambiguous horizontal text run exactly matches a block.
  // Mixed/merged runs retain the documented character-share fallback.
  const ops = await page.getOperatorList();
  const runs = new Map<string, number[][]>();
  ops.fnArray.forEach((op, index) => {
    if (op !== OPS.showText) return;
    const glyphs = ops.argsArray[index][0] as ({ unicode: string; width: number } | number)[];
    if (!Array.isArray(glyphs) || glyphs.some(g => typeof g === 'number' || !g || typeof g.unicode !== 'string' || g.unicode.length !== 1 || !Number.isFinite(g.width))) return;
    const gs = glyphs as { unicode: string; width: number }[];
    const text = gs.map(g => g.unicode).join('');
    const total = gs.reduce((sum, g) => sum + g.width, 0);
    if (total <= 0) return;
    const offsets = [0];
    for (const g of gs) offsets.push(offsets[offsets.length - 1] + g.width / total);
    runs.set(text, [...(runs.get(text) ?? []), offsets]);
  });
  for (const block of blocks) {
    const candidates = runs.get(block.text);
    if (candidates?.length && candidates.every(v => v.every((x, i) => Math.abs(x - candidates[0][i]) < 1e-8))) block.charOffsets = candidates[0].map(x => x * block.box.w);
  }
  rows.forEach((r) => r.sort((a, b) => a.box.x - b.box.x));
  rows.sort((a, b) => a[0].box.y - b[0].box.y);
  return { n, width: vp.width, height: vp.height, blocks, rows };
}

