// Headless spoken trial of a call route: plays a WAV as the microphone, waits, then prints the ledger.
// Paid when the route starts a call. Usage: FAKE_AUDIO=.local/audio/student.wav node tools/call-trial.mjs '/student/call' 150
// STOP_AT=<text> ends early once the route's hash contains it (for example "done").
import { mkdirSync } from 'node:fs';
import { launch, base } from './browser.mjs';

const [route, seconds = '120'] = process.argv.slice(2);
if (!route) { console.error("usage: node tools/call-trial.mjs '<route>' <seconds>"); process.exit(1); }
const browser = await launch({ audio: process.env.FAKE_AUDIO });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', (e) => console.error('[pageerror]', e.message));
page.on('console', (m) => { if (m.type() === 'error') console.error('[console]', m.text().slice(0, 300)); });
await page.goto(`${base()}/#${route}`);
const until = Date.now() + Number(seconds) * 1000;
let lastHash = '';
while (Date.now() < until) {
  await page.waitForTimeout(3000);
  const h = await page.evaluate(() => location.hash);
  if (h !== lastHash) { console.log('ROUTE', h); lastHash = h; }
  if (process.env.STOP_AT && h.includes(process.env.STOP_AT)) break;
}
mkdirSync('.local', { recursive: true });
await page.screenshot({ path: '.local/trial.png' });
console.log('LEDGER\n' + (await page.evaluate(() => window.__ledger?.() ?? '')));
await browser.close();
