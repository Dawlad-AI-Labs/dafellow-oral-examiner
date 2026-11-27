// Writes public/samples/northwind-deck.pdf: a synthetic 8-slide deck about the unit economics of a made-up coffee
// subscription ("Northwind Roasters"). It is a real PDF with a real text layer (standard Helvetica, no images), written
// by a tiny PDF writer so no browser or extra dependency is needed. Every figure is invented and the arithmetic is
// consistent, so there are numbers worth circling and one assumption (shipping) worth changing.
//
//   node tools/make-sample-deck.mjs            writes public/samples/northwind-deck.pdf
//   node tools/make-sample-deck.mjs out.pdf    writes elsewhere
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const W = 960, H = 540;
const INK = [0.1, 0.1, 0.09], MUTED = [0.4, 0.38, 0.35], ACCENT = [0.18, 0.36, 0.31], WARM = [0.62, 0.32, 0.2], PAPER = [0.98, 0.97, 0.94];

/** The model: one place for every figure, so the slides cannot disagree with each other. */
export const NUMBERS = (() => {
  const price = 18.0, green = 5.4, roast = 2.1, ship = 4.2;
  const fee = Math.round((price * 0.029 + 0.3) * 100) / 100; // 2.9% + 30 cents = 0.82
  const margin = Math.round((price - green - roast - ship - fee) * 100) / 100; // 5.48
  const churn = 0.06, lifetime = 1 / churn, ltv = margin / churn; // 16.7 months, $91.33
  const spend = 9000, newSubs = 150, cac = spend / newSubs; // $60
  const payback = cac / margin; // 10.95 months
  const fixed = 13150, breakeven = Math.round(fixed / margin); // 2,400 subscribers
  const ship5 = 5.0, margin5 = Math.round((price - green - roast - ship5 - fee) * 100) / 100; // 4.68
  return { price, green, roast, ship, fee, margin, churn, lifetime, ltv, spend, newSubs, cac, payback, fixed, breakeven, ship5, margin5 };
})();
const n = NUMBERS;
const $ = (v) => '$' + v.toFixed(2);

const esc = (s) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
const col = (c) => c.map((v) => v.toFixed(3)).join(' ');

function page() {
  const ops = [];
  const api = {
    bg(c) { ops.push(`${col(c)} rg 0 0 ${W} ${H} re f`); },
    rect(x, top, w, h, c) { ops.push(`${col(c)} rg ${x} ${H - top - h} ${w} ${h} re f`); },
    line(x1, t1, x2, t2, c, lw = 1) { ops.push(`${col(c)} RG ${lw} w ${x1} ${H - t1} m ${x2} ${H - t2} l S`); },
    text(x, top, s, { size = 20, bold = false, color = INK } = {}) {
      ops.push(`BT ${col(color)} rg /${bold ? 'F2' : 'F1'} ${size} Tf ${x} ${H - top - size * 0.8} Td (${esc(s)}) Tj ET`);
    },
    footer(i) {
      api.text(56, 505, 'Northwind Roasters (a made-up company for a software demo)', { size: 10, color: MUTED });
      api.text(884, 505, `${i} / 8`, { size: 10, color: MUTED });
    },
    title(s, sub) { api.text(56, 44, s, { size: 34, bold: true }); if (sub) api.text(56, 92, sub, { size: 16, color: MUTED }); },
    row(top, label, value, { bold = false, color = INK, x = 56, valueX = 520 } = {}) {
      api.text(x, top, label, { size: 22, bold, color });
      api.text(valueX, top, value, { size: 22, bold, color });
    },
    stream() { return ops.join('\n'); },
  };
  return api;
}

const slides = [];
const add = (fn) => slides.push(fn);

add((p) => {
  p.bg(PAPER);
  p.text(56, 170, 'Northwind Roasters', { size: 54, bold: true });
  p.text(56, 240, 'What is left of one bag of coffee?', { size: 28, color: ACCENT });
  p.text(56, 300, 'Unit economics of the monthly subscription', { size: 20, color: MUTED });
  p.text(56, 330, 'Investor update, draft 1. All figures are invented for a demo.', { size: 16, color: MUTED });
});
add((p) => {
  p.bg(PAPER); p.title('The business', 'A small roaster that posts a fresh bag every month');
  p.row(150, 'Subscribers today', '1,200');
  p.row(196, 'Price per 340 g bag', $(n.price));
  p.row(242, 'Bags per subscriber per month', '1');
  p.row(288, 'Shipping to the customer', 'free');
  p.text(56, 360, 'We roast on Monday and post on Tuesday. The first bag is a trial price; after that the price is the same.', { size: 16, color: MUTED });
});
add((p) => {
  p.bg(PAPER); p.title('Revenue per subscriber', 'One bag a month, paid by card');
  p.text(56, 150, $(n.price), { size: 84, bold: true, color: ACCENT });
  p.text(56, 260, 'per subscriber per month', { size: 22, color: MUTED });
  p.text(56, 330, 'Payment fees are 2.9% plus 30 cents on every charge.', { size: 20 });
  p.text(56, 366, 'Shipping is free to the customer, so we pay for it.', { size: 20 });
});
add((p) => {
  p.bg(PAPER); p.title('What is left per bag', 'Costs come off one by one');
  const rows = [['Price', n.price, 0], ['Green coffee', -n.green, 1], ['Roasting and packaging', -n.roast, 1], ['Shipping', -n.ship, 1], ['Card fees', -n.fee, 1]];
  let top = 140;
  for (const [label, v, cost] of rows) {
    p.text(56, top, label, { size: 22 });
    p.text(360, top, (v < 0 ? '-' : '') + $(Math.abs(v)), { size: 22, bold: !cost });
    p.rect(520, top + 2, Math.abs(v) * 20, 22, cost ? WARM : ACCENT);
    top += 46;
  }
  p.line(56, top + 6, 904, top + 6, MUTED, 1.5);
  p.text(56, top + 22, 'Left per bag', { size: 26, bold: true });
  p.text(360, top + 22, $(n.margin), { size: 26, bold: true, color: ACCENT });
  p.text(56, top + 66, 'That is the contribution margin: what each bag adds towards fixed costs.', { size: 16, color: MUTED });
});
add((p) => {
  p.bg(PAPER); p.title('How long a subscriber stays', 'Churn sets the lifetime');
  p.row(150, 'Monthly churn', `${Math.round(n.churn * 100)}%`);
  p.row(196, 'Average lifetime', `${n.lifetime.toFixed(1)} months`);
  p.row(242, 'Left per bag', $(n.margin));
  p.line(56, 290, 904, 290, MUTED, 1.5);
  p.row(306, 'Lifetime value per subscriber', $(n.ltv), { bold: true, color: ACCENT });
  p.text(56, 370, `Lifetime value = left per bag divided by monthly churn (${$(n.margin)} / 0.06).`, { size: 16, color: MUTED });
});
add((p) => {
  p.bg(PAPER); p.title('What it costs to win one', 'Paid social is our only channel');
  p.row(150, 'Ad spend per month', `$${n.spend.toLocaleString('en-US')}`);
  p.row(196, 'New subscribers per month', `${n.newSubs}`);
  p.row(242, 'Cost to win one subscriber', `$${n.cac.toFixed(0)}`, { bold: true });
  p.line(56, 290, 904, 290, MUTED, 1.5);
  p.row(306, 'Payback', `${Math.round(n.payback)} months`, { bold: true, color: ACCENT });
  p.text(56, 370, `Payback = cost to win one divided by left per bag ($${n.cac.toFixed(0)} / ${$(n.margin)}).`, { size: 16, color: MUTED });
});
add((p) => {
  p.bg(PAPER); p.title('The plan for next year', 'We are raising $150,000');
  p.row(150, 'Subscribers: today', '1,200');
  p.row(196, 'Subscribers: end of next year', '3,000');
  p.row(242, 'Fixed costs per month', `$${n.fixed.toLocaleString('en-US')}`);
  p.line(56, 290, 904, 290, MUTED, 1.5);
  p.row(306, 'Break-even subscribers', n.breakeven.toLocaleString('en-US'), { bold: true, color: ACCENT });
  p.text(56, 370, `Break-even = fixed costs divided by left per bag ($${n.fixed.toLocaleString('en-US')} / ${$(n.margin)}).`, { size: 16, color: MUTED });
});
add((p) => {
  p.bg(PAPER); p.title('What could change this', 'Shipping is our biggest cost we do not control');
  p.row(150, 'Shipping today', $(n.ship));
  p.row(196, 'Carrier has warned', `up to ${$(n.ship5)}`);
  p.row(242, 'Left per bag at that price', $(n.margin5), { bold: true, color: WARM });
  p.text(56, 330, 'We have not yet worked out what this does to payback or to break-even.', { size: 20 });
  p.text(56, 366, 'Next step: test a $2.00 shipping charge on new subscribers.', { size: 20 });
});

function build() {
  const objs = []; // object ids are 1-based
  const push = (s) => { objs.push(s); return objs.length; };
  const catalog = push('');
  const pages = push('');
  const f1 = push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const f2 = push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const kids = [];
  slides.forEach((fn, i) => {
    const p = page();
    fn(p);
    p.footer(i + 1);
    const body = p.stream();
    const content = push(`<< /Length ${body.length} >>\nstream\n${body}\nendstream`);
    kids.push(push(`<< /Type /Page /Parent ${pages} 0 R /MediaBox [0 0 ${W} ${H}] /Contents ${content} 0 R /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> >>`));
  });
  objs[catalog - 1] = `<< /Type /Catalog /Pages ${pages} 0 R >>`;
  objs[pages - 1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`;
  let out = '%PDF-1.4\n';
  const offsets = [];
  objs.forEach((o, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('');
  out += `trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R /Info << /Title (Northwind Roasters: unit economics, a synthetic demo deck) >> >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

// Run as a script (not when imported for NUMBERS by the tests): write the PDF.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const target = process.argv[2] ?? fileURLToPath(new URL('../public/samples/northwind-deck.pdf', import.meta.url));
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, build());
  console.log(`wrote ${target} (${slides.length} slides)`);
}
