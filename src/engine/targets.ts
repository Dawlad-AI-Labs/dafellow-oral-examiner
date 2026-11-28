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
/** onlyPage: search that page and no other (used while the student moves the pages, so a mark never turns the page). */
export type ResolveOptions = { onlyPage?: number };

export function resolveTarget(doc: DocData, target: Target, currentPage: number, opts: ResolveOptions = {}): Resolved {
  const refs = (target.ref ?? '').split(/[\s,+]+/).filter(Boolean);
  if (refs.length) {
    const found = refs.map((r) => doc.pages.flatMap((p) => p.blocks).find((b) => b.id === r)).filter((b): b is Block => !!b);
    // Every id must exist and share one page; a partial set is not the target that was named.
    if (found.length === refs.length && found.every((b) => b.page === found[0].page)) {
      if (opts.onlyPage && found[0].page !== opts.onlyPage) return { error: `Block ${refs.join('+')} is on page ${found[0].page}; the student moves the pages, so mark only page ${opts.onlyPage}.` };
      return { page: found[0].page, box: union(found.map((b) => b.box)), text: found.map((b) => b.text).join(' '), refs: found.map((b) => b.id) };
    }
  }
  // A ref that names no block ("9.18" said as a price) is read as the words themselves.
  const quote = (target.text ?? (refs.length ? target.ref : ''))?.trim();
  if (!quote) return { error: 'Name the target by its block id or its exact words.' };
  const order = opts.onlyPage ? [opts.onlyPage] : [target.page ?? currentPage, ...doc.pages.map((p) => p.n)];
  for (const n of order.filter((n, i, a) => n >= 1 && n <= doc.pages.length && a.indexOf(n) === i)) {
    const hit = findOnPage(doc.pages[n - 1], quote);
    if (hit) return hit;
  }
  return { error: opts.onlyPage ? `“${quote}” is not on page ${opts.onlyPage}, and the student moves the pages.` : `“${quote}” is not on the slides. Use the words exactly as the slide shows them.` };
}

const ALNUM = /[\p{L}\p{N}]/u;
/** The match at t[i, i+len) starts and ends on a word or number boundary: "5" is not inside "50", "fee" not inside "feet". */
export function onBoundary(t: string, i: number, len: number): boolean {
  const q = t.slice(i, i + len), before = t[i - 1] ?? '', after = t[i + len] ?? '';
  const numberGoesOn = (c: string, next: string) => /[.,]/.test(c) && /\d/.test(next);
  if (ALNUM.test(q[0] ?? '') && (ALNUM.test(before) || (/\d/.test(q[0]) && numberGoesOn(before, t[i - 2] ?? '')))) return false;
  if (ALNUM.test(q.at(-1) ?? '') && (ALNUM.test(after) || (/\d/.test(q.at(-1)!) && numberGoesOn(after, t[i + len + 1] ?? '')))) return false;
  return true;
}
/** Every start index of q in t that sits on boundaries. */
function boundedHits(t: string, q: string): number[] {
  const out: number[] = [];
  for (let i = t.indexOf(q); i >= 0; i = t.indexOf(q, i + 1)) if (onBoundary(t, i, q.length)) out.push(i);
  return out;
}

function findOnPage(page: PageInfo, quote: string): Resolved | null {
  const q = norm(quote), ql = loose(quote);
  if (!ql) return null;
  // 1. Inside one block: cut out the matching span by character share. Words that appear in two places on the page
  // are ambiguous: refuse rather than guess (a wrong mark is worse than none), unless exactly one block is those words.
  let hits = page.blocks.flatMap((b) => boundedHits(norm(b.text), q).map((i) => ({ b, i })));
  // A block that is exactly these words beats the same words inside a longer line ("Left per bag" vs a sentence).
  const whole = hits.filter(({ b }) => q.length >= norm(b.text).length - 1);
  if (hits.length > 1 && whole.length === 1) hits = whole;
  if (hits.length > 1) return { error: `“${quote}” appears ${hits.length} times on page ${page.n}; name the block id instead.` };
  if (hits.length === 1) {
    const { b, i } = hits[0], t = norm(b.text);
    if (q.length >= t.length - 1) return { page: page.n, box: b.box, text: b.text, refs: [b.id] };
    const cw = b.box.w / Math.max(t.length, 1);
    return { page: page.n, box: { x: b.box.x + i * cw, y: b.box.y, w: Math.max(q.length * cw, b.box.h * 0.6), h: b.box.h }, text: b.text.slice(i, i + q.length), refs: [b.id] };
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
  // 3. Loose match in one block (punctuation or spacing differs); only when exactly one block matches.
  const loosely = page.blocks.filter((b) => loose(b.text).includes(ql));
  if (loosely.length > 1) return { error: `“${quote}” loosely matches ${loosely.length} blocks on page ${page.n}; name the block id instead.` };
  if (loosely.length === 1) return { page: page.n, box: loosely[0].box, text: loosely[0].text, refs: [loosely[0].id] };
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

