// Prints the evaluation documents (eval/resolver/decks.mjs) to PDF with Chrome and records where every marked span
// landed, in PDF points, as the answer key. Also writes an image-only copy of the slides (a "scan") with no text layer.
//
//   node tools/make-eval-decks.mjs        writes eval/resolver/pdf/*.pdf and eval/resolver/answer-boxes.json
//
// Needs Google Chrome, or CHROME_PATH set to a Chromium binary (playwright-core downloads no browser).
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { DECKS, slides } from '../eval/resolver/decks.mjs';

const out = fileURLToPath(new URL('../eval/resolver/pdf/', import.meta.url));
mkdirSync(out, { recursive: true });
const PT = 0.75; // CSS px to PDF points: Chrome prints 96 px to the inch, PDF has 72 points to the inch.

const base = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' };
const browser = await chromium.launch(base);
const html = (d) => `<!doctype html><html><head><meta charset="utf-8"><style>${d.css}</style></head><body>${d.pages.join('')}</body></html>`;
const answers = {};

for (const deck of DECKS) {
  const page = await browser.newPage({ viewport: { width: deck.width, height: deck.height } });
  await page.setContent(html(deck), { waitUntil: 'load' });
  const boxes = await page.evaluate(() => {
    const pages = [...document.querySelectorAll('section.page')];
    const res = {};
    for (const el of document.querySelectorAll('[data-g]')) {
      const sec = el.closest('section.page');
      const s = sec.getBoundingClientRect(), r = el.getBoundingClientRect();
      res[el.dataset.g] = { page: pages.indexOf(sec) + 1, text: el.textContent, box: { x: r.left - s.left, y: r.top - s.top, w: r.width, h: r.height } };
    }
    return res;
  });
  for (const v of Object.values(boxes)) for (const k of ['x', 'y', 'w', 'h']) v.box[k] = Math.round(v.box[k] * PT * 100) / 100;
  answers[deck.id] = { pages: deck.pages.length, width: deck.width * PT, height: deck.height * PT, boxes };
  await page.pdf({ path: out + deck.id + '.pdf', width: `${deck.width}px`, height: `${deck.height}px`, printBackground: true, preferCSSPageSize: true });

  if (deck === slides) {
    // The scan: each slide as a picture, printed into a PDF that has no text at all.
    const shots = [];
    for (const sec of await page.$$('section.page')) shots.push((await sec.screenshot({ type: 'png' })).toString('base64'));
    const scan = await browser.newPage({ viewport: { width: deck.width, height: deck.height } });
    await scan.setContent(`<!doctype html><html><head><style>${deck.css} img{display:block;width:${deck.width}px;height:${deck.height}px}</style></head><body>${shots.map((s) => `<section class="page"><img src="data:image/png;base64,${s}"></section>`).join('')}</body></html>`, { waitUntil: 'load' });
    await scan.pdf({ path: out + 'harbourline-scan.pdf', width: `${deck.width}px`, height: `${deck.height}px`, printBackground: true, preferCSSPageSize: true });
    answers['harbourline-scan'] = { ...answers[deck.id], scanOf: deck.id };
  }
  console.log(`${deck.id}: ${deck.pages.length} pages, ${Object.keys(boxes).length} answer boxes`);
}
await browser.close();
writeFileSync(fileURLToPath(new URL('../eval/resolver/answer-boxes.json', import.meta.url)), JSON.stringify(answers, null, 1) + '\n');
console.log('wrote eval/resolver/pdf and eval/resolver/answer-boxes.json');
