// The app's API routes, as plain web Request → Response functions, so
// the same code runs on your PC (server.mjs) and on Cloudflare (worker.mjs).

import { availableServices, isRefusal, serviceSockets, serviceToken, SERVICE_IDS, transcribeCustom } from './stt.mjs';
import { availableModels, translate } from './translate.mjs';

/**
 * howToAdd(name) says how to set a missing key, which differs by where this runs.
 * rooms says whether two phones can be linked here.
 */
export async function api(request, { howToAdd, rooms = false, local = false }) {
  // These routes spend money, so only the app's own pages may call them.
  if (!sameOrigin(request)) return json(403, { error: 'This request didn’t come from the app.' });
  switch (`${request.method} ${new URL(request.url).pathname}`) {
    case 'GET /api/config': return config(howToAdd, rooms, local);
    case 'POST /api/stt-token': return sttToken(request, howToAdd);
    case 'POST /api/scribe-token': return sttToken(null, howToAdd); // pages opened before other services existed
    case 'POST /api/transcribe': return transcribe(request);
    case 'POST /api/translate': return translation(request);
    default: return json(404, { error: 'Not found' });
  }
}

export function pageHeaders(url) {
  const ownSockets = `${url.protocol.replace('http', 'ws')}//${url.host}`; // older Safari doesn't count these as 'self'
  return {
    'content-security-policy': `default-src 'self'; connect-src 'self' ${ownSockets} ${serviceSockets()}; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`,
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

function config(howToAdd, rooms, local) {
  const models = availableModels();
  const services = availableServices();
  const missing = !services.length ? 'ELEVENLABS_API_KEY' : !models.length ? 'ANTHROPIC_API_KEY' : '';
  // problem in English; missing and local let the page say it in the reader's language.
  return json(200, { services, models, problem: missing && howToAdd(missing), missing, local, rooms });
}

/** A short-lived token for the chosen transcription service. Sent without a body, it's Scribe. */
async function sttToken(request, howToAdd) {
  const { service = 'scribe' } = request ? await request.json().catch(() => ({})) : {};
  if (!SERVICE_IDS.includes(service)) return json(400, { error: 'Bad request' });
  try {
    return json(200, await serviceToken(service, howToAdd));
  } catch (err) {
    return json(isRefusal(err) ? 400 : 502, { error: err.message, code: err.code, who: err.who, detail: err.detail });
  }
}

/** The custom service: one finished sentence of speech in, its text out. */
async function transcribe(request) {
  if (!process.env.CUSTOM_STT_URL) return json(400, { error: 'No custom transcription server is set up.', code: 'noCustom' });
  const audio = await request.arrayBuffer();
  if (audio.byteLength < 44 || audio.byteLength > 2_000_000) return json(400, { error: 'Bad request' });
  const query = new URL(request.url).searchParams;
  const languages = (query.get('languages') || '').split(',').filter((l) => /^[a-z]{2}(-[A-Za-z]{2,4})?$/.test(l)).slice(0, 2);
  try {
    return json(200, { text: await transcribeCustom(audio, { languages, prompt: query.get('prompt') || '' }) });
  } catch (err) {
    return json(isRefusal(err) ? 400 : 502, { error: err.message, code: err.code, detail: err.detail });
  }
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
        send({ error: err.message, code: err.code, who: err.who });
        out.close();
      }
    },
    cancel() { abort.abort(); },
  });
  return new Response(stream, { headers: { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store' } });
}
