// Scores the target resolver against the answer key in eval/resolver (see its README for the rules).
//   node tools/eval-resolver.mjs           prints the tables and writes eval/resolver/results.json
// No model, no network, no key. Needs only the PDFs already in eval/resolver/pdf.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { mapPdf } from '../src/engine/pdfmap.ts';
import { resolveTarget, union, onBoundary, exactSpan, asTarget, relaxedPageMatch } from '../src/engine/targets.ts';

const dir = new URL('../eval/resolver/', import.meta.url);
const read = (f) => JSON.parse(readFileSync(new URL(f, dir), 'utf8'));
const answers = read('answer-boxes.json');
const targets = read('targets.json');

// ---------- documents ----------
const docs = {};
const mapMs = {};
for (const id of Object.keys(answers)) {
  const data = readFileSync(new URL(`pdf/${id}.pdf`, dir));
  const times = [];
  for (let i = 0; i < 5; i++) {
    const pdf = await pdfjs.getDocument({ data: new Uint8Array(data), useSystemFonts: false, verbosity: 0 }).promise;
    const t0 = performance.now();
    const pages = await mapPdf(pdf);
    times.push(performance.now() - t0);
    docs[id] = { id, name: id, pages };
  }
  mapMs[id] = median(times);
}

// ---------- the methods ----------
// A copy of resolveTarget's text search with each step behind a switch. With every switch on it must give exactly
// what resolveTarget gives; that is checked below on every target before any number is reported.
const ALL = { cutout: true, rows: true, loose: true, pageFirst: true, normalise: true, boundaries: true, ambiguity: true };
// The resolver as tagged in v0.1.0 (before the review of 27 November 2026): no word or number boundaries, first match wins.
const V010 = { ...ALL, boundaries: false, ambiguity: false };
function legacyVariant(doc, target, currentPage, o) {
  const norm = o.normalise
    ? (s) => s.normalize('NFKC').replace(/[‐-―−]/g, '-').replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim().toLowerCase()
    : (s) => s.replace(/\s+/g, ' ').trim().toLowerCase();
  const loose = (s) => norm(s).replace(/[^a-z0-9$%.]/g, '');
  const quote = target.text?.trim();
  if (!quote) return { error: 'empty' };
  const order = (o.pageFirst ? [target.page ?? currentPage, ...doc.pages.map((p) => p.n)] : doc.pages.map((p) => p.n))
    .filter((n, i, a) => n >= 1 && n <= doc.pages.length && a.indexOf(n) === i);
  for (const n of order) {
    const page = doc.pages[n - 1];
    const q = norm(quote), ql = loose(quote);
    if (!ql) continue;
    let hits = [];
    for (const b of page.blocks) {
      const t = norm(b.text);
      for (let i = t.indexOf(q); i >= 0; i = t.indexOf(q, i + 1)) {
        if (o.boundaries && !onBoundary(t, i, q.length)) continue;
        hits.push({ b, i });
        if (!o.ambiguity) break;
      }
      if (!o.ambiguity && hits.length) break;
    }
    if (o.ambiguity) {
      const whole = hits.filter(({ b }) => q.length >= norm(b.text).length - 1);
      if (hits.length > 1 && whole.length === 1) hits = whole;
      if (hits.length > 1) return { error: 'ambiguous' };
    }
    if (hits.length) {
      const { b, i } = hits[0], t = norm(b.text);
      if (!o.cutout || q.length >= t.length - 1) return { page: n, box: b.box, text: b.text, refs: [b.id] };
      const cw = b.box.w / Math.max(t.length, 1);
      return { page: n, box: { x: b.box.x + i * cw, y: b.box.y, w: Math.max(q.length * cw, b.box.h * 0.6), h: b.box.h }, text: b.text.slice(i, i + q.length), refs: [b.id] };
    }
    if (o.rows) for (const row of page.rows) for (let s = 0; s < row.length; s++) {
      let acc = '';
      for (let e = s; e < row.length; e++) {
        acc += loose(row[e].text);
        if (acc.includes(ql) && (e > s || loose(row[s].text) === ql)) { const span = row.slice(s, e + 1); return { page: n, box: union(span.map((b) => b.box)), text: span.map((b) => b.text).join(' '), refs: span.map((b) => b.id) }; }
        if (acc.length > ql.length * 3) break;
      }
    }
    if (o.loose) {
      const loosely = page.blocks.filter((b) => loose(b.text).includes(ql));
      if (o.ambiguity && loosely.length > 1) return { error: 'ambiguous' };
      if (loosely.length) return { page: n, box: loosely[0].box, text: loosely[0].text, refs: [loosely[0].id] };
    }
  }
  return { error: 'not found' };
}
// Current resolver text path, with independent feature switches; fidelity checked below.
function variant(doc, target, currentPage, o) {
  const norm = s => (o.normalise ? s.normalize('NFKC').replace(/[‐-―−]/g, '-').replace(/([+-])[$£€](?=\d)/g, '$1').replace(/[’‘]/g, "'") : s).replace(/\s+/g, ' ').trim().toLowerCase();
  const span = (t, q, from = 0) => {
    if (!o.boundaries) return t.indexOf(q, from);
    if (o.normalise) return exactSpan(t, q, from);
    for (let i = t.indexOf(q, from); i >= 0; i = t.indexOf(q, i + 1)) if (onBoundary(t, i, q.length) && !(/^\d/.test(q) && /[+-]/.test(t[i - 1] ?? ''))) return i;
    return -1;
  };
  const q = norm(target.text ?? '');
  if (!q) return { error: 'empty' };
  const order = o.pageFirst ? [currentPage, ...doc.pages.map(p => p.n)] : doc.pages.map(p => p.n);
  for (const n of [...new Set(order)]) {
    const page = doc.pages[n - 1]; if (!page) continue;
    let hits = page.blocks.filter(b => span(norm(b.text), q) >= 0);
    const whole = hits.filter(b => norm(b.text) === q);
    if (o.ambiguity && whole.length === 1) hits = whole;
    const rows = [];
    if (o.rows) for (const row of page.rows) for (let a = 0; a < row.length; a++) for (let b = a + 1; b < row.length; b++) {
      const parts = row.slice(a, b + 1);
      if (norm(parts.map(b => b.text).join(' ')) === q) rows.push(parts);
    }
    if (o.ambiguity && hits.length + rows.length > 1) return { error: 'ambiguous' };
    if (hits.length) {
      const b = hits[0], t = norm(b.text), i = span(t, q);
      if (o.ambiguity && span(t, q, i + 1) >= 0) return { error: 'repeated' };
      if (!o.cutout) return { page: n, box: b.box, text: b.text, refs: [b.id] };
      const cw = b.box.w / Math.max(t.length, 1), offsets = t.length === b.text.length ? b.charOffsets : undefined;
      const left = offsets?.[i] ?? i * cw, right = offsets?.[i + q.length] ?? (i + q.length) * cw;
      return { page: n, box: { x: b.box.x + left, y: b.box.y, w: right - left, h: b.box.h }, refs: [b.id] };
    }
    if (rows.length) { const parts = rows[0]; return { page: n, box: union(parts.map(b => b.box)), refs: parts.map(b => b.id) }; }
    // The separator fallback is shared with the app; exact-search ablations above remain independent.
    if (o.loose && o.normalise) {
      const relaxed = relaxedPageMatch(o.rows ? page : { ...page, rows: [] }, target.text);
      if (relaxed) {
        if (!o.cutout && !('error' in relaxed)) return { ...relaxed, box: union(page.blocks.filter(b => relaxed.refs.includes(b.id)).map(b => b.box)) };
        return relaxed;
      }
    }
  }
  return { error: 'not found' };
}
// The boring baseline: first block, from page 1 on, whose text contains the words exactly. Whole block.
function plainMatch(doc, target) {
  for (const p of doc.pages) for (const b of p.blocks) if (b.text.includes(target.text)) return { page: p.n, box: b.box, text: b.text, refs: [b.id] };
  return { error: 'not found' };
}

const METHODS = {
  // onPage is the page currently on screen, a search preference, not a named slide restriction.
  resolver: (doc, t) => resolveTarget(doc, asTarget(t.text), t.page),
  'plain match': (doc, t) => plainMatch(doc, t),
  'resolver as in v0.1.0': (doc, t) => legacyVariant(doc, t, t.page, V010),
  'without boundaries': (doc, t) => variant(doc, t, t.page, { ...ALL, boundaries: false }),
  'without ambiguity check': (doc, t) => variant(doc, t, t.page, { ...ALL, ambiguity: false }),
  'without cut-out': (doc, t) => variant(doc, t, t.page, { ...ALL, cutout: false }),
  'without separator fallback': (doc, t) => variant(doc, t, t.page, { ...ALL, loose: false }),
  'without rows': (doc, t) => variant(doc, t, t.page, { ...ALL, rows: false }),
  'without current page first': (doc, t) => variant(doc, t, t.page, { ...ALL, pageFirst: false }),
  'without normalising text': (doc, t) => variant(doc, t, t.page, { ...ALL, normalise: false }),
};

// ---------- fidelity check ----------
let drift = 0;
for (const t of targets) {
  const doc = docs[t.doc], q = { text: t.say };
  const a = resolveTarget(doc, asTarget(t.say), t.onPage), b = variant(doc, q, t.onPage, ALL);
  const same = ('error' in a && 'error' in b) || (!('error' in a) && !('error' in b) && a.page === b.page && a.refs.join() === b.refs.join() && ['x', 'y', 'w', 'h'].every((k) => Math.abs(a.box[k] - b.box[k]) < 1e-9));
  if (!same) { drift++; console.error('ablation copy differs from resolveTarget on', t.id, t.say); }
}
if (drift) { console.error(`${drift} targets differ; fix the copy before reading any ablation`); process.exit(1); }

// ---------- scoring ----------
const area = (b) => Math.max(0, b.w) * Math.max(0, b.h);
const inter = (a, b) => area({ w: Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h: Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) });
function score(t, r) {
  if (!t.answer) return 'error' in r ? 'refused (right)' : 'false mark';
  if ('error' in r) return 'refused';
  const ans = t.answer.map((g) => answers[t.doc].boxes[g]);
  if (r.page !== ans[0].page) return 'wrong place';
  const a = union(ans.map((x) => x.box)), i = inter(r.box, a), iou = i / (area(r.box) + area(a) - i);
  if (iou >= 0.5) return 'on the words';
  if (i / area(a) >= 0.8) return 'too big';
  return 'wrong place';
}

const textTargets = targets.filter((t) => t.doc !== 'harbourline-scan');
const scanTargets = targets.filter((t) => t.doc === 'harbourline-scan');
const results = { generated: new Date().toISOString(), targets: textTargets.length, withAnswer: textTargets.filter((t) => t.answer).length, methods: {}, byKind: {}, scan: {}, perTarget: [], timing: {} };

for (const [name, fn] of Object.entries(METHODS)) {
  const rows = textTargets.map((t) => ({ t, r: fn(docs[t.doc], { text: t.say, page: t.onPage }) })).map(({ t, r }) => ({ t, r, s: score(t, r) }));
  const present = rows.filter((x) => x.t.answer), absent = rows.filter((x) => !x.t.answer);
  const count = (xs, s) => xs.filter((x) => x.s === s).length;
  results.methods[name] = {
    'on the words': count(present, 'on the words'), 'too big': count(present, 'too big'), 'wrong place': count(present, 'wrong place'), refused: count(present, 'refused'),
    'of present': present.length, 'false marks': count(absent, 'false mark'), 'of absent': absent.length,
  };
  if (name === 'resolver' || name === 'plain match') {
    const kinds = [...new Set(textTargets.map((t) => t.kind))];
    results.byKind[name] = Object.fromEntries(kinds.map((k) => { const xs = rows.filter((x) => x.t.kind === k); return [k, Object.fromEntries([...new Set(xs.map((x) => x.s))].map((s) => [s, count(xs, s)]).concat([['n', xs.length]]))]; }));
    for (const x of rows) {
      let e = results.perTarget.find((p) => p.id === x.t.id);
      if (!e) results.perTarget.push((e = { id: x.t.id, doc: x.t.doc, say: x.t.say, kind: x.t.kind }));
      e[name] = x.s;
      if (name === 'resolver') {
        e.marked = 'error' in x.r ? null : x.r.text;
        if ('error' in x.r) e.reason = x.r.error;
      }
    }
  }
}
const scanRows = scanTargets.map((t) => score(t, resolveTarget(docs[t.doc], asTarget(t.say), t.onPage)));
results.scan = { n: scanRows.length, refused: scanRows.filter((s) => s === 'refused').length, blocks: docs['harbourline-scan'].pages.reduce((n, p) => n + p.blocks.length, 0) };

// ---------- timing (this machine, informal) ----------
const per = [];
for (const t of textTargets) {
  const doc = docs[t.doc];
  const t0 = performance.now();
  for (let i = 0; i < 200; i++) resolveTarget(doc, asTarget(t.say), t.onPage);
  per.push(((performance.now() - t0) / 200) * 1000);
}
per.sort((a, b) => a - b);
results.timing = { resolveMicroseconds: { median: round(median(per)), p95: round(per[Math.floor(per.length * 0.95)]) }, mapMilliseconds: Object.fromEntries(Object.entries(mapMs).map(([k, v]) => [k, round(v)])), node: process.version, platform: `${process.platform} ${process.arch}` };

writeFileSync(new URL('results.json', dir), JSON.stringify(results, null, 1) + '\n');

// ---------- print ----------
const pct = (a, b) => `${a}/${b} (${Math.round((100 * a) / b)}%)`;
console.log(`\n${results.targets} targets on 3 documents, ${results.withAnswer} with an answer, ${results.targets - results.withAnswer} without\n`);
console.log('method'.padEnd(30), 'on the words'.padEnd(14), 'too big'.padEnd(10), 'wrong place'.padEnd(13), 'refused'.padEnd(10), 'false marks');
for (const [m, r] of Object.entries(results.methods)) console.log(m.padEnd(30), pct(r['on the words'], r['of present']).padEnd(14), String(r['too big']).padEnd(10), String(r['wrong place']).padEnd(13), String(r.refused).padEnd(10), `${r['false marks']}/${r['of absent']}`);
console.log('\nresolver by kind');
for (const [k, v] of Object.entries(results.byKind.resolver)) console.log(' ', k.padEnd(30), JSON.stringify(v));
console.log('\nresolver misses');
for (const p of results.perTarget.filter((p) => p.resolver !== 'on the words' && p.resolver !== 'refused (right)')) console.log(' ', p.id, p.resolver.padEnd(12), JSON.stringify(p.say), '->', JSON.stringify(p.marked));
console.log(`\nimage-only PDF: ${results.scan.blocks} text blocks, ${results.scan.refused} of ${results.scan.n} refused`);
console.log(`timing: resolve median ${results.timing.resolveMicroseconds.median} µs, p95 ${results.timing.resolveMicroseconds.p95} µs; map ${JSON.stringify(results.timing.mapMilliseconds)} ms (${results.timing.node}, ${results.timing.platform})`);

function median(xs) { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; }
function round(x) { return Math.round(x * 10) / 10; }
