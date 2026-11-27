// Shared by the headless tools: launch Chromium with a fake microphone. Needs a Chrome or Chromium on this machine
// (playwright-core downloads no browser). Set CHROME_PATH to a browser binary, or have Google Chrome installed.
import { chromium } from 'playwright-core';

/** @param {{ audio?: string, loop?: boolean }} o  audio: a WAV played as the microphone (default: the browser's beep). */
export async function launch({ audio, loop = false } = {}) {
  const args = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'];
  if (audio) args.push(`--use-file-for-fake-audio-capture=${audio}${loop ? '' : '%noloop'}`);
  const base = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' };
  try { return await chromium.launch({ ...base, args }); }
  catch (e) { throw new Error(`Could not start a browser (${e.message.split('\n')[0]}). Install Google Chrome or set CHROME_PATH=/path/to/chromium.`); }
}

export const base = () => `http://localhost:${process.env.PORT ?? 5310}`;
