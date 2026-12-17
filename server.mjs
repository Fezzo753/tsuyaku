// Tsuyaku on your own PC.
// Run with:  node server.mjs     (Node 20.12 or newer, no packages to install)
//
// This server holds the API keys. The browser never sees them: it gets a
// single-use Scribe token for the microphone, and sends text here to translate.

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { api, json, pageHeaders } from './api.mjs';
import { history } from './history.mjs';
import { fileStore } from './history-files.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(ROOT, 'public');

if (!process.loadEnvFile) {
  console.error(`Tsuyaku needs Node 20.12 or newer. This is ${process.version}.`);
  process.exit(1);
}
try {
  process.loadEnvFile(path.join(ROOT, '.env'));
} catch (err) {
  if (err.code !== 'ENOENT') throw err;
}

const PORT = Number(process.env.PORT) || 4477;
const options = { local: true, howToAdd: (name) => `Add ${name} to the .env file, then restart Tsuyaku.` };

const sessions = fileStore(path.join(ROOT, 'sessions'));

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
};

const server = createServer(async (req, res) => {
  try {
    const response = await respond(req);
    res.writeHead(response.status, Object.fromEntries(response.headers));
    if (response.body) await pipeline(Readable.fromWeb(response.body), res);
    else res.end();
  } catch (err) {
    if (err.code === 'ERR_STREAM_PREMATURE_CLOSE') return; // the browser hung up
    console.error(err);
    if (!res.headersSent) res.writeHead(500);
    res.end();
  }
});

async function respond(req) {
  if (!knownHost(req)) return json(403, { error: 'This address is not allowed. See ALLOWED_HOSTS in .env.' });
  const url = new URL(req.url, `http://${req.headers.host}`);
  if (!url.pathname.startsWith('/api/')) return req.method === 'GET' ? file(url) : json(404, { error: 'Not found' });
  const body = req.method === 'POST' ? Readable.toWeb(req) : undefined;
  const request = new Request(url, { method: req.method, headers: req.headers, body, duplex: 'half' });
  return url.pathname.startsWith('/api/sessions') ? history(request, sessions) : api(request, options);
}

// Refusing unknown host names stops DNS-rebinding tricks.
function knownHost(req) {
  const name = (req.headers.host || '').replace(/:\d+$/, '').toLowerCase();
  const extra = (process.env.ALLOWED_HOSTS || '').split(',').map((h) => h.trim().toLowerCase()).filter(Boolean);
  return name === 'localhost' || name === '127.0.0.1' || name.endsWith('.ts.net') || extra.includes(name);
}

async function file(url) {
  const { pathname } = url;
  const wanted = path.join(PUBLIC, pathname === '/' ? 'index.html' : pathname);
  if (!wanted.startsWith(PUBLIC + path.sep)) return json(404, { error: 'Not found' });
  let data;
  try { data = await readFile(wanted); } catch { return json(404, { error: 'Not found' }); }
  const type = TYPES[path.extname(wanted)] || 'application/octet-stream';
  return new Response(data, { headers: { 'content-type': type, 'cache-control': 'no-cache', ...pageHeaders(url) } });
}

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`Port ${PORT} is already in use. Tsuyaku may already be running at http://localhost:${PORT}`);
    process.exit(1);
  }
  throw err;
});

// Loopback only, because there is no password here. The hosted version has one.
server.listen(PORT, '127.0.0.1', async () => {
  console.log(`Tsuyaku is running at http://localhost:${PORT}   (Ctrl+C to stop)`);
  const { models, problem } = await (await api(new Request('http://localhost/api/config'), options)).json();
  if (problem) console.log(`  ${problem}`);
  if (models.length) console.log(`  Translating with: ${models.map((m) => m.label).join(', ')}`);
});
