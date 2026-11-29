// The text map of a document and how a named target becomes a box on a page. Pure: no pdf.js, no DOM, so it can be tested offline.
import type { Box } from './records.ts';

export type Block = { id: string; page: number; text: string; box: Box; size: number; row: number; charOffsets?: number[] };
export type PageInfo = { n: number; width: number; height: number; blocks: Block[]; rows: Block[][] };
/** What the examiner needs from a document: its pages as text blocks with boxes. No pdf.js needed to use it. */
export type DocData = { id: string; name: string; pages: PageInfo[] };

const norm = (s: string) => s.normalize('NFKC').replace(/[‐-―−]/g, '-').replace(/([+-])[$£€](?=\d)/g, '$1').replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim().toLowerCase();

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
  return /^\d+\.\d+([ ,+]+\d+\.\d+)*$/.test(s) ? { ref: s, ...(/^\d+\.\d+$/.test(s) ? { text: s } : {}), page: typeof p === 'number' ? p : undefined } : { text: s, page: typeof p === 'number' ? p : undefined };
};

export type Resolved = { page: number; box: Box; text: string; refs: string[] } | { error: string };
/** onlyPage: search that page and no other (used while the student moves the pages, so a mark never turns the page). */
export type ResolveOptions = { onlyPage?: number };

export function resolveTarget(doc: DocData, target: Target, currentPage: number, opts: ResolveOptions = {}): Resolved {
  if (opts.onlyPage !== undefined && target.page !== undefined && target.page !== opts.onlyPage) return { error: "Target is outside the locked page." };
  if (opts.onlyPage !== undefined) target = { ...target, page: opts.onlyPage };
  // Bare decimals are dual-use: prefer a printed quote when no id exists; refuse competing meanings.
  if (target.ref && target.text === target.ref) {
    const literal = resolveTarget(doc, { text: target.text, page: target.page }, currentPage, opts);
    const exists = doc.pages.some(p => p.blocks.some(b => b.id === target.ref));
    const block: Resolved = exists ? resolveTarget(doc, { ref: target.ref, page: target.page }, currentPage, opts) : { error: 'No such block id.' };
    if (('error' in literal && /Ambiguous|Repeated/.test(literal.error)) || (!('error' in literal) && !('error' in block))) return { error: 'Ambiguous decimal or block id; use an explicit ref or a longer quote.' };
    if (!('error' in literal) || !('error' in block)) return !('error' in literal) ? literal : block;
    return literal;
  }
  const refs = (target.ref ?? '').split(/[\s,+]+/).filter(Boolean);
  if (refs.length) {
    const found = refs.map((r) => doc.pages.flatMap((p) => p.blocks).find((b) => b.id === r)).filter((b): b is Block => !!b);
    if (found.length === refs.length && found.every((b) => b.page === found[0].page && (target.page === undefined || b.page === target.page))) return { page: found[0].page, box: union(found.map((b) => b.box)), text: found.map((b) => b.text).join(' '), refs: found.map((b) => b.id) };
    if (refs.length !== 1 || found.length) return { error: 'Every block reference must exist on the same page.' };
    return resolveTarget(doc, { text: target.ref, page: target.page }, currentPage, opts);
  }
  // A ref that names no block ("9.18" said as a price) is read as the words themselves.
  const quote = (target.text ?? (refs.length ? target.ref : ''))?.trim();
  if (!quote) return { error: 'Name the target by its block id or its exact words.' };
  const order = (target.page !== undefined ? [target.page] : [currentPage, ...doc.pages.map((p) => p.n)]).filter((n, i, a) => n >= 1 && n <= doc.pages.length && a.indexOf(n) === i);
  for (const n of order) {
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
/** Match complete normalized words/numbers, never fragments. */
export function exactSpan(text: string, quote: string, from = 0): number {
  const t = norm(text), q = norm(quote);
  let at = t.indexOf(q, from);
  while (q && at >= 0) {
    const word = (c: string) => /[\p{L}\p{N}]/u.test(c);
    const end = at + q.length;
    const digit = (c: string) => /[0-9]/.test(c);
    const numericLeft = digit(q[0]) && ((/[.,]/.test(t[at - 1] ?? '') && digit(t[at - 2] ?? '')) || /[+-]/.test(t[at - 1] ?? ''));
    const numericRight = digit(q.at(-1) ?? '') && /[.,]/.test(t[end] ?? '') && digit(t[end + 1] ?? '');
    if ((!at || !word(Array.from(t.slice(0, at)).at(-1) ?? '')) && (end === t.length || !word(Array.from(t.slice(end))[0] ?? '')) && !numericLeft && !numericRight) return at;
    at = t.indexOf(q, at + 1);
  }
  return -1;
}
/** Separator-only fallback. Retain source indices so a relaxed quote cuts out just its words.
 * Numeric signs and punctuation remain significant; only letter-to-letter dashes are separators. */
export function relaxedPageMatch(page: PageInfo, quote: string): Resolved | null {
  const compact = (text: string) => {
    const positions: number[] = [];
    let value = '';
    for (let i = 0; i < text.length; i++) {
      if (/\s/.test(text[i])) continue;
      if (text[i] === '-' && /\p{L}$/u.test(text.slice(0, i).trimEnd()) && /^\p{L}/u.test(text.slice(i + 1).trimStart())) continue;
      positions.push(i); value += text[i];
    }
    return { value, positions };
  };
  const q = compact(norm(quote)).value;
  if (!q) return null;
  const hits: Resolved[] = [];
  const seen = new Set<string>();
  const sources = [...page.blocks.map(b => [b]), ...page.rows.filter(row => row.length > 1)];
  for (const blocks of sources) {
    const texts = blocks.map(b => norm(b.text));
    const t = texts.join(' '), { value, positions } = compact(t);
    for (let at = value.indexOf(q); at >= 0; at = value.indexOf(q, at + 1)) {
      const start = positions[at], end = positions[at + q.length - 1] + 1;
      const matched = t.slice(start, end);
      if (exactSpan(t, matched, start) !== start) continue;
      // Currency whitespace must not let an unsigned quote drop a preceding numeric sign.
      if (/^[$£€]?\d/.test(q) && /[+-]\s*[$£€]?\s*$/.test(t.slice(0, start))) continue;
      let offset = 0;
      const pieces: { b: Block; start: number; end: number; box: Box; text: string }[] = [];
      blocks.forEach((b, index) => {
        const text = texts[index], leftIndex = Math.max(0, start - offset), rightIndex = Math.min(text.length, end - offset);
        offset += text.length + 1;
        if (rightIndex <= leftIndex) return;
        const offsets = text.length === b.text.length ? b.charOffsets : undefined;
        const cw = b.box.w / Math.max(text.length, 1);
        const left = offsets?.[leftIndex] ?? leftIndex * cw, right = offsets?.[rightIndex] ?? rightIndex * cw;
        pieces.push({ b, start: leftIndex, end: rightIndex, box: { x: b.box.x + left, y: b.box.y, w: right - left, h: b.box.h }, text: (text.length === b.text.length ? b.text : text).slice(leftIndex, rightIndex) });
      });
      const key = pieces.map(p => `${p.b.id}:${p.start}:${p.end}`).join('|');
      if (seen.has(key)) continue;
      seen.add(key);
      hits.push({ page: page.n, box: union(pieces.map(p => p.box)), text: pieces.map(p => p.text).join(' '), refs: pieces.map(p => p.b.id) });
    }
  }
  if (hits.length > 1) return { error: `Ambiguous separator-only quote on page ${page.n}; use a block id.` };
  return hits[0] ?? null;
}

function findOnPage(page: PageInfo, quote: string): Resolved | null {
  const q = norm(quote);
  if (!q) return null;
  let hits = page.blocks.filter(b => exactSpan(b.text, quote) >= 0);
  const whole = hits.filter(b => norm(b.text) === q);
  if (whole.length === 1) hits = whole;
  const rows: Block[][] = [];
  for (const row of page.rows) {
    for (let start = 0; start < row.length; start++) {
      for (let end = start + 1; end < row.length; end++) {
        const span = row.slice(start, end + 1);
        if (norm(span.map(b => b.text).join(' ')) === q) rows.push(span);
      }
    }
  }
  if (hits.length + rows.length > 1) return { error: `Ambiguous quote: appears ${hits.length + rows.length} times on page ${page.n}; use a block id.` };
  if (hits.length) {
    const b = hits[0], t = norm(b.text), i = exactSpan(t, q);
    if (exactSpan(t, q, i + 1) >= 0) return { error: 'Repeated quote within block; use the full block id.' };
    const cw = b.box.w / Math.max(t.length, 1);
    const offsets = t.length === b.text.length ? b.charOffsets : undefined;
    const left = offsets?.[i] ?? i * cw, right = offsets?.[i + q.length] ?? (i + q.length) * cw;
    return { page: page.n, box: { x: b.box.x + left, y: b.box.y, w: right - left, h: b.box.h }, text: t.length === b.text.length ? b.text.slice(i, i + q.length) : t.slice(i, i + q.length), refs: [b.id] };
  }
  if (rows.length > 1) return { error: 'Ambiguous row quote; use block ids.' };
  if (rows.length) { const span = rows[0]; return { page: page.n, box: union(span.map(b => b.box)), text: span.map(b => b.text).join(' '), refs: span.map(b => b.id) }; }
  return relaxedPageMatch(page, quote);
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


/** Signed numeric values for provenance checks and reveal keys; commas group digits. */
export const numericTokens = (text: string): string[] => (norm(text).match(/(?<![\p{L}\p{N}.,+-])[+-]?\d+(?:[.,]\d+)*(?![\p{L}\p{N}]|[.,]\d)/gu) ?? []).map(n => String(Number(n.replace(/,/g, ''))));
