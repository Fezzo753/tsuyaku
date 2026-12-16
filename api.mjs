// The app's three API routes, as plain web Request → Response functions, so
// the same code runs on your PC (server.mjs) and on Cloudflare (worker.mjs).

import { availableModels, translate } from './translate.mjs';

// Change these two only for an ElevenLabs data-residency workspace.
const scribeHttp = () => process.env.SCRIBE_HTTP_URL || 'https://api.elevenlabs.io';
const scribeWs = () => process.env.SCRIBE_WS_URL || 'wss://api.elevenlabs.io';

/**
 * howToAdd(name) says how to set a missing key, which differs by where this runs.
 * rooms says whether two phones can be linked here.
 */
export async function api(request, { howToAdd, rooms = false }) {
  // These routes spend money, so only the app's own pages may call them.
  if (!sameOrigin(request)) return json(403, { error: 'This request didn’t come from the app.' });
  switch (`${request.method} ${new URL(request.url).pathname}`) {
    case 'GET /api/config': return config(howToAdd, rooms);
    case 'POST /api/scribe-token': return scribeToken(howToAdd);
    case 'POST /api/translate': return translation(request);
    default: return json(404, { error: 'Not found' });
  }
}

export function pageHeaders(url) {
  const ownSockets = `${url.protocol.replace('http', 'ws')}//${url.host}`; // older Safari doesn't count these as 'self'
  return {
    'content-security-policy': `default-src 'self'; connect-src 'self' ${ownSockets} ${scribeWs()}; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`,
    'permissions-policy': 'microphone=(self)',
    'referrer-policy': 'same-origin',
    'x-content-type-options': 'nosniff',
  };
}

export function json(status, body) {
  return Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
}

export function sameOrigin(request) {
  const origin = request.headers.get('origin');
  if (!origin) return true; // same-origin GETs and non-browser clients send none
  try { return new URL(origin).host === new URL(request.url).host; } catch { return false; }
}

function config(howToAdd, rooms) {
  const models = availableModels();
  const scribe = Boolean(process.env.ELEVENLABS_API_KEY);
  let problem = '';
  if (!scribe) problem = howToAdd('ELEVENLABS_API_KEY');
  else if (!models.length) problem = howToAdd('ANTHROPIC_API_KEY');
  return json(200, { scribe, models, problem, rooms });
}

async function scribeToken(howToAdd) {
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) return json(400, { error: howToAdd('ELEVENLABS_API_KEY') });
  let reply;
  try {
    reply = await fetch(`${scribeHttp()}/v1/single-use-token/realtime_scribe`, {
      method: 'POST',
      headers: { 'xi-api-key': key },
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    return json(502, { error: 'Couldn’t reach ElevenLabs. Check the internet connection.' });
  }
  const body = await reply.json().catch(() => ({}));
  if (!reply.ok) {
    const why = body.detail?.message || body.detail || `error ${reply.status}`;
    // 4xx won't fix itself, so the page shows it. 5xx and 429 are worth retrying.
    const status = reply.status === 429 || reply.status >= 500 ? 502 : 400;
    return json(status, { error: `ElevenLabs refused the API key: ${why}` });
  }
  return json(200, { token: body.token, url: `${scribeWs()}/v1/speech-to-text/realtime` });
}

// Streams the translation as one JSON object per line:
// {"text":"..."} as it arrives, then {"done":true} or {"error":"..."}.
async function translation(request) {
  const raw = await request.text();
  let input;
  try { input = JSON.parse(raw.length > 100_000 ? '' : raw); } catch { return json(400, { error: 'Bad request' }); }

  const abort = new AbortController();
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(out) {
      const send = (obj) => out.enqueue(encoder.encode(`${JSON.stringify(obj)}\n`));
      try {
        for await (const text of translate(input, abort.signal)) send({ text });
        send({ done: true });
        out.close();
      } catch (err) {
        if (abort.signal.aborted) return; // the line was redone or the page closed
        console.error('Translation failed:', err.message);
        send({ error: err.message });
        out.close();
      }
    },
    cancel() { abort.abort(); },
  });
  return new Response(stream, { headers: { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store' } });
}
