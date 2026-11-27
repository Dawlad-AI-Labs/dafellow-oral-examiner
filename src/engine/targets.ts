// The text map of a document and how a named target becomes a box on a page. Pure: no pdf.js, no DOM, so it can be tested offline.
import type { Box } from './records.ts';

export type Block = { id: string; page: number; text: string; box: Box; size: number; row: number };
export type PageInfo = { n: number; width: number; height: number; blocks: Block[]; rows: Block[][] };
/** What the examiner needs from a document: its pages as text blocks with boxes. No pdf.js needed to use it. */
export type DocData = { id: string; name: string; pages: PageInfo[] };

const norm = (s: string) => s.normalize('NFKC').replace(/[‐-―−]/g, '-').replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim().toLowerCase();
const loose = (s: string) => norm(s).replace(/[^a-z0-9$%.]/g, '');

export const union = (boxes: Box[]): Box => {
  const x = Math.min(...boxes.map((b) => b.x)), y = Math.min(...boxes.map((b) => b.y));
  const r = Math.max(...boxes.map((b) => b.x + b.w)), btm = Math.max(...boxes.map((b) => b.y + b.h));
  return { x, y, w: r - x, h: btm - y };
};

/** A target the examiner names: a block id, a quote, or both. Returns the box on the page, or why not. */
export type Target = { ref?: string; text?: string; page?: number };
/** A tool argument (a block id like "9.18" or "9.3+9.4", or the words as printed) as a Target. */
export const asTarget = (t: unknown, p?: unknown): Target => {
  const s = String(t ?? '').trim();
  return /^\d+\.\d+([ ,+]+\d+\.\d+)*$/.test(s) ? { ref: s, page: typeof p === 'number' ? p : undefined } : { text: s, page: typeof p === 'number' ? p : undefined };
};

export type Resolved = { page: number; box: Box; text: string; refs: string[] } | { error: string };

export function resolveTarget(doc: DocData, target: Target, currentPage: number): Resolved {
  const refs = (target.ref ?? '').split(/[\s,+]+/).filter(Boolean);
  if (refs.length) {
    const found = refs.map((r) => doc.pages.flatMap((p) => p.blocks).find((b) => b.id === r)).filter((b): b is Block => !!b);
    if (found.length && found.every((b) => b.page === found[0].page)) return { page: found[0].page, box: union(found.map((b) => b.box)), text: found.map((b) => b.text).join(' '), refs: found.map((b) => b.id) };
  }
  const quote = target.text?.trim();
  if (!quote) return { error: 'Name the target by its block id or its exact words.' };
  const order = [target.page ?? currentPage, ...doc.pages.map((p) => p.n)].filter((n, i, a) => n >= 1 && n <= doc.pages.length && a.indexOf(n) === i);
  for (const n of order) {
    const hit = findOnPage(doc.pages[n - 1], quote);
    if (hit) return hit;
  }
  return { error: `“${quote}” is not on the slides. Use the words exactly as the slide shows them.` };
}

function findOnPage(page: PageInfo, quote: string): Resolved | null {
  const q = norm(quote), ql = loose(quote);
  if (!ql) return null;
  // 1. Inside one block: cut out the matching span by character share.
  for (const b of page.blocks) {
    const t = norm(b.text);
    const i = t.indexOf(q);
    if (i >= 0) {
      if (q.length >= t.length - 1) return { page: page.n, box: b.box, text: b.text, refs: [b.id] };
      const cw = b.box.w / Math.max(t.length, 1);
      return { page: page.n, box: { x: b.box.x + i * cw, y: b.box.y, w: Math.max(q.length * cw, b.box.h * 0.6), h: b.box.h }, text: b.text.slice(i, i + q.length), refs: [b.id] };
    }
  }
  // 2. Across a row (a table line such as "Card fees and support $1.25").
  for (const row of page.rows) {
    for (let s = 0; s < row.length; s++) {
      let acc = '';
      for (let e = s; e < row.length; e++) {
        acc += loose(row[e].text);
        if (acc.includes(ql) && (e > s || loose(row[s].text) === ql)) {
          const span = row.slice(s, e + 1);
          return { page: page.n, box: union(span.map((b) => b.box)), text: span.map((b) => b.text).join(' '), refs: span.map((b) => b.id) };
        }
        if (acc.length > ql.length * 3) break;
      }
    }
  }
  // 3. Loose match in one block (punctuation or spacing differs).
  for (const b of page.blocks) if (loose(b.text).includes(ql)) return { page: page.n, box: b.box, text: b.text, refs: [b.id] };
  return null;
}

/** The compact map the examiner reads: every page, every block with its id, row by row. */
export function documentMap(doc: DocData, maxChars = 14000): string {
  const lines = [`DOCUMENT “${doc.name}”, ${doc.pages.length} pages. Each block is [page.block] "text". Rows read left to right.`];
  for (const p of doc.pages) {
    lines.push(`--- Page ${p.n}`);
    for (const row of p.rows) lines.push(row.map((b) => `[${b.id}] "${b.text}"`).join('   '));
  }
  const text = lines.join('\n');
  return text.length > maxChars ? text.slice(0, maxChars) + '\n…(truncated)' : text;
}

/** One page as words, for "what is on screen now". */
export function pageText(doc: DocData, n: number): string {
  const p = doc.pages[n - 1];
  if (!p) return '';
  return p.rows.map((r) => r.map((b) => b.text).join('   ')).join('\n');
}

