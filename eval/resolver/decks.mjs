// Three invented documents for the resolver evaluation, written as HTML so a browser can lay them out and print them
// to PDF. Every span marked with g(id, text) is a place a target should land; its box comes from the browser's own
// layout, not from our code, so the answer key does not depend on the resolver it is used to check.
// All names, people and figures are made up.

export const g = (id, text) => `<span data-g="${id}">${text}</span>`;

const css = (w, h, extra = '') => `
  @page { size: ${w}px ${h}px; margin: 0; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: Helvetica, Arial, sans-serif; color: #1a1916; }
  .page { position: relative; width: ${w}px; height: ${h}px; overflow: hidden; page-break-after: always; background: #faf8f3; }
  .abs { position: absolute; white-space: nowrap; }
  ${extra}`;

// ---------- A. Slides: Harbourline Bikes, a pricing review (6 slides, 960 x 540) ----------
const slide = (n, title, sub, body) => `<section class="page">
  <div class="abs" style="left:56px;top:44px;font-size:34px;font-weight:bold">${title}</div>
  ${sub ? `<div class="abs" style="left:56px;top:92px;font-size:16px;color:#66625b">${sub}</div>` : ''}
  ${body}
  <div class="abs" style="left:56px;top:505px;font-size:10px;color:#66625b">Harbourline Bikes (a made-up company for a software test)</div>
  <div class="abs" style="left:884px;top:505px;font-size:10px;color:#66625b">${n} / 6</div>
</section>`;
const row = (top, label, value, bold = false) =>
  `<div class="abs" style="left:56px;top:${top}px;font-size:22px;${bold ? 'font-weight:bold' : ''}">${label}</div>
   <div class="abs" style="left:520px;top:${top}px;font-size:22px;${bold ? 'font-weight:bold' : ''}">${value}</div>`;
const line = (top, html, size = 22) => `<div class="abs" style="left:56px;top:${top}px;font-size:${size}px">${html}</div>`;

export const slides = {
  id: 'harbourline-slides', width: 960, height: 540, css: css(960, 540),
  pages: [
    slide(1, g('a1-title', 'Harbourline Bikes'), g('a1-sub', 'Pricing review for the 2027 season'),
      line(200, 'Prepared for the operations committee', 20) + line(236, 'Figures are invented for a software test', 16)),
    slide(2, 'What members pay', 'Current prices, before any change',
      row(150, g('a2-annual-l', 'Annual pass'), g('a2-annual-v', '$96.00')) +
      row(196, g('a2-monthly-l', 'Monthly pass'), g('a2-monthly-v', '$12.50')) +
      row(242, g('a2-single-l', 'Single ride'), g('a2-single-v', '$3.25')) +
      row(288, g('a2-student-l', 'Student annual pass'), g('a2-student-v', '$64.00')) +
      line(360, `Prices include the ${g('a2-tax', '13% sales tax')}.`, 18)),
    slide(3, g('a3-title', 'Cost per ride'), 'What one ride costs us, on average',
      row(150, g('a3-maint-l', 'Bike maintenance'), g('a3-maint-v', '$0.58')) +
      row(196, g('a3-rebal-l', 'Station rebalancing'), g('a3-rebal-v', '$0.41')) +
      row(242, g('a3-ins-l', 'Insurance'), g('a3-ins-v', '$0.22')) +
      row(288, g('a3-fees-l', 'Payment fees'), g('a3-fees-v', '$0.19')) +
      row(348, g('a3-total-l', 'Total cost per ride'), g('a3-total-v', '$1.40'), true)),
    slide(4, 'Rides per member', 'Annual members ride more than they pay for',
      line(160, `An annual member rides ${g('a4-74', '74 times a year')} on average.`) +
      line(206, `A monthly member rides ${g('a4-9', '9 times a month')}.`) +
      line(252, `Revenue per ride for an annual member is ${g('a4-130', '$1.30')},`) +
      line(290, `below the ${g('a4-cpr', 'cost per ride')}.`)),
    slide(5, 'Three options', 'Each closes part of the gap',
      line(160, `Option A: ${g('a5-a', 'raise the annual pass to $108.00')}`) +
      line(206, `Option B: ${g('a5-b', 'cap rides at 60 per year')}`) +
      line(252, `Option C: ${g('a5-c', 'charge $0.25 per ride after 50 rides')}`)),
    slide(6, 'Where it breaks even', null,
      line(140, g('a6-be', 'Break-even at 18,500 members'), 28) +
      line(196, `Today: ${g('a6-today', '14,200 members')}`) +
      line(252, `${g('a6-cpr', 'Cost per ride')} must fall to ${g('a6-118', '$1.18')},`) +
      line(290, `or revenue per ride must rise by ${g('a6-010', '$0.10')}.`)),
  ],
};

// ---------- B. Report: field notes on reading groups (3 pages, 816 x 1056, wrapped paragraphs) ----------
const rp = (n, body) => `<section class="page"><div style="position:absolute;left:88px;top:80px;width:640px">${body}</div>
  <div class="abs" style="left:88px;top:1000px;font-size:10px;color:#66625b">Invented field notes for a software test · page ${n} of 3</div></section>`;
const h = (s) => `<h2 style="font-size:18px;margin:22px 0 10px">${s}</h2>`;
const p = (s) => `<p style="font-size:15px;line-height:1.5;margin:0 0 12px">${s}</p>`;

export const report = {
  id: 'reading-groups-report', width: 816, height: 1056, css: css(816, 1056),
  pages: [
    rp(1, `<h1 style="font-size:24px;margin:0 0 6px">${g('b1-title', 'Reading groups in first-year statistics')}</h1>
      <div style="font-size:14px;color:#66625b;margin-bottom:18px">Field notes, autumn term</div>
      ${h(g('b1-s1', 'Why we tried it'))}
      ${p(`Students told us the textbook chapters were long and that they read them alone, late, and mostly the night before a quiz. Of the ${g('b1-212', '212 students')} enrolled, ${g('b1-148', '148 joined at least one group')}, which was more than the teaching team expected.`)}
      ${p(`Groups met for ${g('b1-50', '50 minutes')} once a week, and most sessions ran ${g('b1-1215', '12–15 minutes')} over. Nobody asked to leave early.`)}
      ${p(`${g('b1-first', 'The first efficient habit')} we saw was splitting the reading: each student took a section and explained it to the others. The second was the ${g('b1-muddy', '“muddiest point”')} card, where each student wrote the one idea they could not yet explain.`)}
      ${p(`We did not plan either habit. Both came from the students, in the second and third weeks.`)}`),
    rp(2, `${h(g('b2-s2', 'What changed'))}
      ${p(`${g('b2-median', 'Median quiz scores rose from 61% to 68%')} between week 3 and week 9.¹ The rise was largest for students who came to at least six sessions, though those students may simply have been the more motivated ones.`)}
      ${p(`Attendance fell after the midterm, to ${g('b2-71', '71% of the starting groups')}. When we asked why, the most common answer was that ${g('b2-wrap', 'the reading load in week 6<br>was simply too heavy')} to finish before the group met, so there was nothing to explain.`)}
      ${p(`Two groups stopped meeting entirely. Both had seven or more students, and in both the same two people did most of the talking.`)}
      <p style="font-size:12px;line-height:1.4;margin-top:24px;color:#4d4943">${g('b2-foot', '¹ Scores are from the department’s own quizzes')}, not a standardised test.</p>`),
    rp(3, `${h(g('b3-s3', 'What we would change'))}
      <ul style="font-size:15px;line-height:1.6;margin:0 0 18px 20px">
        <li>${g('b3-li1', 'Start groups in week 2, not week 4.')}</li>
        <li>${g('b3-li2', 'Keep groups to five students.')}</li>
        <li>${g('b3-li3', 'Give each group one printed question.')}</li>
      </ul>
      <table style="font-size:15px;border-collapse:collapse;width:360px">
        <tr><td style="padding:6px 0;font-weight:bold">${g('b3-th1', 'Group size')}</td><td style="padding:6px 0;font-weight:bold">${g('b3-th2', 'Mean attendance')}</td></tr>
        <tr><td style="padding:6px 0">${g('b3-r1l', '3 to 4')}</td><td>${g('b3-r1v', '82%')}</td></tr>
        <tr><td style="padding:6px 0">${g('b3-r2l', '5 to 6')}</td><td>${g('b3-r2v', '77%')}</td></tr>
        <tr><td style="padding:6px 0">${g('b3-r3l', '7 or more')}</td><td>${g('b3-r3v', '58%')}</td></tr>
      </table>`),
  ],
};

// ---------- C. Sheet: a weekly operations table (2 pages, 1056 x 816, many repeated numbers) ----------
const weeks = Array.from({ length: 24 }, (_, i) => {
  const w = i + 1;
  return { w, riders: 3200 + ((w * 377) % 900), minutes: (14 + ((w * 7) % 9) / 2).toFixed(1), cost: (1.34 + ((w * 5) % 11) / 100).toFixed(2), faults: (w * 3) % 7 };
});
export const sheetWeeks = weeks;
const cell = (w, k, v) => (w === 7 || w === 18 || w === 22 ? g(`c-w${w}-${k}`, v) : v);
const tablePage = (n, from, to) => `<section class="page"><div style="position:absolute;left:64px;top:56px">
  <div style="font-size:22px;font-weight:bold;margin-bottom:14px">${n === 1 ? g('c1-title', 'Weekly operations, weeks 1 to 12') : 'Weekly operations, weeks 13 to 24'}</div>
  <table style="font-size:14px;border-collapse:collapse">
    <tr>${['Week', 'Riders', g(`c${n}-h-min`, 'Avg minutes'), 'Cost per ride', 'Fault reports'].map((t) => `<th style="text-align:left;padding:5px 48px 5px 0">${t}</th>`).join('')}</tr>
    ${weeks.slice(from, to).map((r) => `<tr>
      <td style="padding:5px 48px 5px 0">${cell(r.w, 'week', `Week ${r.w}`)}</td>
      <td style="padding:5px 48px 5px 0">${cell(r.w, 'riders', r.riders.toLocaleString('en-US'))}</td>
      <td style="padding:5px 48px 5px 0">${cell(r.w, 'min', r.minutes)}</td>
      <td style="padding:5px 48px 5px 0">${cell(r.w, 'cost', '$' + r.cost)}</td>
      <td style="padding:5px 48px 5px 0">${cell(r.w, 'faults', String(r.faults))}</td></tr>`).join('')}
  </table>
  <div style="font-size:12px;color:#66625b;margin-top:16px">Invented figures for a software test.</div></div></section>`;

export const sheet = {
  id: 'weekly-sheet', width: 1056, height: 816, css: css(1056, 816),
  pages: [tablePage(1, 0, 12), tablePage(2, 12, 24)],
};

export const DECKS = [slides, report, sheet];
