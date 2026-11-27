// Offline probe: resolves targets on a PDF with the same code the app uses, in Node. No server, no browser, no key.
//   node tools/probe-offline.mjs                           the sample deck against its built-in checks (exit 1 on a failure)
//   node tools/probe-offline.mjs my.pdf                    print the text map of your own deck
//   node tools/probe-offline.mjs my.pdf '$5.48' 'Card fees $0.82' ...   resolve your own targets (a block id like 4.1 also works)
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { mapPdf } from '../src/engine/pdfmap.ts';
import { resolveTarget, documentMap, asTarget } from '../src/engine/targets.ts';
import { SAMPLE_PROBES } from '../src/dev/sample-probes.ts';

const [file, ...targets] = process.argv.slice(2);
const path = file ?? fileURLToPath(new URL('../public/samples/northwind-deck.pdf', import.meta.url));
const t0 = performance.now();
const pdf = await pdfjs.getDocument({ data: new Uint8Array(readFileSync(path)), useSystemFonts: false, verbosity: 0 }).promise;
const doc = { id: 'probe', name: path.split('/').pop(), pages: await mapPdf(pdf) };
const blocks = doc.pages.reduce((n, p) => n + p.blocks.length, 0);
console.log(`${doc.name}: ${doc.pages.length} pages, ${blocks} text blocks, mapped in ${Math.round(performance.now() - t0)} ms`);
if (blocks === 0) { console.error('No text layer found. Export the slides as PDF from the deck tool (a scan or an image-only PDF cannot be pointed at).'); process.exit(2); }

let failed = 0;
const show = (label, r) => console.log(`${label} => ${'error' in r ? 'ERROR ' + r.error : `page ${r.page}, box ${['x', 'y', 'w', 'h'].map((k) => Math.round(r.box[k])).join('/')}, "${r.text}"`}`);
if (targets.length) {
  for (const t of targets) show(JSON.stringify(t), resolveTarget(doc, asTarget(t), 1));
} else if (!file) {
  for (const p of SAMPLE_PROBES) {
    const r = resolveTarget(doc, p.target, p.currentPage);
    const ok = !('error' in r) && r.page === p.page && r.text.includes(p.expect);
    if (!ok) failed++;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${p.name}`);
    show('     ' + JSON.stringify(p.target), r);
  }
  console.log(failed ? `\n${failed} of ${SAMPLE_PROBES.length} checks failed` : `\nall ${SAMPLE_PROBES.length} target checks resolved`);
} else {
  console.log('\n' + documentMap(doc, 6000));
}
process.exit(failed ? 1 : 0);
