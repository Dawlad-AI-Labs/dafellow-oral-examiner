// One local process: the API (which alone holds the keys) plus the app. Development mounts Vite as
// middleware; production serves dist/. Binds to loopback only and refuses foreign Host/Origin headers.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { health, config, liveSession, realtimeSecret, respond, speech, ProviderError } from './openai.mjs';
import { appendLines, saveAudio, listSessions, getSession, getAudio } from './sessions.mjs';
import { voices, tts, attachRelay } from './phonic.mjs';
import { makeGuard } from './guard.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const port = Number(process.env.PORT ?? 5310);
const prod = process.env.NODE_ENV === 'production';

const readJson = (req) => new Promise((resolve, reject) => {
  let size = 0; const chunks = [];
  req.on('data', (c) => { size += c.length; if (size > 12_000_000) { reject(new ProviderError(413, 'Request too large.')); req.destroy(); } else chunks.push(c); });
  req.on('end', () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); } catch { reject(new ProviderError(400, 'Invalid JSON.')); } });
  req.on('error', reject);
});
const send = (res, status, value) => { res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(value)); };

const readBody = (req, limit = 80_000_000) => new Promise((resolve, reject) => {
  const chunks = []; let size = 0;
  req.on('data', (c) => { size += c.length; if (size > limit) { reject(new ProviderError(413, 'Too large.')); req.destroy(); } else chunks.push(c); });
  req.on('end', () => resolve(Buffer.concat(chunks)));
  req.on('error', reject);
});

const q = (req, name) => new URL(req.url, 'http://x').searchParams.get(name);
const routes = {
  'GET /api/config': async () => config(),
  'GET /api/health': async () => health(),
  'GET /api/phonic/voices': async () => voices(),
  'POST /api/sessions/log': async (req) => { const b = await readJson(req); return appendLines(b.id, b.lines); },
  'POST /api/sessions/audio': async (req) => { const q = new URL(req.url, 'http://x').searchParams; return saveAudio(q.get('id'), req.headers['content-type'] ?? '', await readBody(req)); },
  'GET /api/sessions': async () => listSessions(),
  'GET /api/sessions/one': async (req) => getSession(new URL(req.url, 'http://x').searchParams.get('id')),
  'POST /api/live/session': async (req) => liveSession(await readJson(req)),
  'POST /api/realtime/secret': async (req) => realtimeSecret(await readJson(req)),
  'POST /api/respond': async (req) => respond(await readJson(req)),
};

const allowed = makeGuard(port);

async function api(req, res) {
  if (!allowed(req)) return send(res, 403, { error: 'This server only answers pages served from itself.' });
  if (req.method === 'POST' && req.url === '/api/phonic/tts') {
    try {
      const wav = await tts(await readJson(req));
      res.writeHead(200, { 'Content-Type': 'audio/wav', 'Content-Length': wav.length, 'Cache-Control': 'no-store' });
      return res.end(wav);
    } catch (e) { return send(res, e.status ?? 500, { error: e.message }); }
  }
  if (req.method === 'POST' && req.url === '/api/speech') {
    try {
      const wav = await speech(await readJson(req));
      res.writeHead(200, { 'Content-Type': 'audio/wav', 'Content-Length': wav.length, 'Cache-Control': 'no-store' });
      return res.end(wav);
    } catch (e) { return send(res, e.status ?? 500, { error: e.message }); }
  }
  if (req.method === 'GET' && req.url.startsWith('/api/sessions/audio')) {
    const a = await getAudio(new URL(req.url, 'http://x').searchParams.get('id'));
    if (!a) return send(res, 404, { error: 'No audio' });
    res.writeHead(200, { 'Content-Type': a.type, 'Content-Length': a.data.length, 'Accept-Ranges': 'none' });
    return res.end(a.data);
  }
  const route = routes[`${req.method} ${req.url.split('?')[0]}`];
  if (!route) return send(res, 404, { error: 'Not found' });
  const started = Date.now();
  try {
    const value = await route(req);
    if (!/^\/api\/sessions/.test(req.url)) console.log(`${req.method} ${req.url} ${Date.now() - started}ms`);
    send(res, 200, value);
  } catch (e) {
    const status = e instanceof ProviderError ? e.status : (e.status ?? 500);
    console.warn(`${req.method} ${req.url} ${status} ${e.message}`);
    send(res, status, { error: e.message });
  }
}

let vite;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.pdf': 'application/pdf', '.json': 'application/json', '.woff2': 'font/woff2', '.wasm': 'application/wasm' };

const server = http.createServer(async (req, res) => {
  if (req.url.startsWith('/api/')) return api(req, res);
  if (vite) return vite.middlewares(req, res);
  const path = req.url.split('?')[0];
  for (const candidate of [join(root, 'dist', path), join(root, 'dist/index.html')]) {
    try { const body = await readFile(candidate); res.writeHead(200, { 'Content-Type': types[extname(candidate)] ?? 'application/octet-stream' }); return res.end(body); } catch { /* next */ }
  }
  res.writeHead(404).end();
});
attachRelay(server, allowed);
if (!prod) {
  const { createServer } = await import('vite');
  // Hot updates ride on this same HTTP server (no second port). Avoid editing source while a call is running:
  // a change outside a React component reloads the page and ends the call.
  vite = await createServer({ root, server: { middlewareMode: true, hmr: { server } }, appType: 'spa' });
}
server.listen(port, '127.0.0.1', () => console.log(`Oral examiner on http://localhost:${port}`));
