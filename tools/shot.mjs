// Screenshot a live route after a wait, then print the call's ledger:  node tools/shot.mjs '<route>' <seconds> <out.png> [selector[@wait]]...
// AUDIO=<wav> plays a scripted student into the fake microphone; VOICE=realtime|live|phonic picks the voice;
// SHOTS=<n> adds n more screenshots eight seconds apart. A `js:<code>` step runs code in the page. Paid when the
// route starts a call. Make the scripted student with tools/make-student-audio.sh.
import { launch, base } from './browser.mjs';

const [route, secs = '20', out = '.local/shot.png', ...steps] = process.argv.slice(2);
if (!route) { console.error("usage: node tools/shot.mjs '<route>' <seconds> <out.png>"); process.exit(1); }
const b = await launch({ audio: process.env.AUDIO ?? '.local/audio/silence.wav' });
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
p.on('console', (m) => { if (m.type() === 'error' || /^\[(tool|pen|notes)\]/.test(m.text())) console.log('[console]', m.text().slice(0, 300)); });
p.on('pageerror', (e) => console.log('[pageerror]', e.message));
if (process.env.VOICE) {
  await p.goto(`${base()}/`);
  await p.evaluate((v) => { const k = 'oral-examiner-v1'; const s = JSON.parse(localStorage.getItem(k) ?? '{}'); s.voice = v; localStorage.setItem(k, JSON.stringify(s)); }, process.env.VOICE);
}
await p.goto(`${base()}/#${route}`);
await p.waitForTimeout(Number(secs) * 1000);
for (const s of steps) {
  const [sel, wait = '3'] = s.split('@');
  if (sel.startsWith('js:')) { await p.evaluate(sel.slice(3)); await p.waitForTimeout(Number(wait) * 1000); await p.screenshot({ path: out.replace('.png', `-${sel.slice(3, 20).replace(/\W/g, '')}.png`) }); continue; }
  await p.click(sel).catch((e) => console.log('click failed', sel, e.message));
  await p.waitForTimeout(Number(wait) * 1000);
}
await p.screenshot({ path: out });
if (process.env.SHOTS) for (let i = 1; i <= Number(process.env.SHOTS); i++) { await p.waitForTimeout(8000); await p.screenshot({ path: out.replace('.png', `-${i}.png`) }); }
const report = await p.evaluate(() => {
  const w = window;
  const notes = (() => { try { const d = JSON.parse(localStorage.getItem('oral-examiner-v1') ?? '{}').draft ?? {}; return { howToAsk: (d.howToAsk ?? []).map((n) => n.text), leaveAlone: (d.leaveAlone ?? []).map((n) => n.text), examples: (d.examples ?? []).map((n) => n.text) }; } catch { return {}; } })();
  return `LEDGER\n${w.__ledger?.() ?? 'no __ledger'}\nNOTES ${JSON.stringify(notes)}\nSTATE ${JSON.stringify(w.__callState?.() ?? {})}`;
});
console.log(report);
await b.close();
