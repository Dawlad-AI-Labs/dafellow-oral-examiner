// Opens an app route in headless Chrome and prints the text of a selector once it stops saying "loading…".
// The dev server must be running (npm run dev). Examples:
//   node tools/probe.mjs /dev/doc            the sample deck's text map and target checks (needs no key)
//   FAKE_AUDIO=.local/audio/student.wav node tools/probe.mjs '/dev/voice?voice=realtime' '#probe' 60000   (paid)
import { launch, base } from './browser.mjs';

const [route = '/dev/doc', sel = '#probe', wait = '30000'] = process.argv.slice(2);
const browser = await launch({ audio: process.env.FAKE_AUDIO, loop: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.error('[console]', m.type(), m.text()); });
page.on('pageerror', (e) => console.error('[pageerror]', e.message));
await page.goto(`${base()}/#${route}`);
await page.waitForFunction((s) => { const el = document.querySelector(s); return el && !/^loading/.test(el.textContent); }, sel, { timeout: Number(wait) });
console.log(await page.locator(sel).innerText());
await browser.close();
