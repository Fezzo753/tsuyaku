// Transcription services. The browser streams audio straight to the service,
// with a short-lived token from here, so the real key never leaves the server.
// The custom one is any server with OpenAI's /audio/transcriptions: the browser
// sends each sentence here when it's finished, and this passes it on.
//
// To try another model, set SONIOX_MODEL, DEEPGRAM_MODEL or ASSEMBLYAI_MODEL.
// The *_HTTP_URL and *_WS_URL settings are for a data-residency region (or tests).

const SERVICES = [
  {
    id: 'scribe', label: 'ElevenLabs Scribe', key: 'ELEVENLABS_API_KEY',
    http: 'https://api.elevenlabs.io', ws: 'wss://api.elevenlabs.io',
  },
  {
    id: 'soniox', label: 'Soniox', key: 'SONIOX_API_KEY',
    http: 'https://api.soniox.com', ws: 'wss://stt-rt.soniox.com', model: 'stt-rt-v6',
  },
  {
    id: 'deepgram', label: 'Deepgram', key: 'DEEPGRAM_API_KEY',
    http: 'https://api.deepgram.com', ws: 'wss://api.deepgram.com', model: 'nova-3',
  },
  {
    id: 'assemblyai', label: 'AssemblyAI', key: 'ASSEMBLYAI_API_KEY',
    http: 'https://streaming.assemblyai.com', ws: 'wss://streaming.assemblyai.com', model: 'assemblyai-stt-3-7-realtime',
  },
  { id: 'custom', key: 'CUSTOM_STT_URL' },
];

export const SERVICE_IDS = SERVICES.map((s) => s.id);

const env = (name) => process.env[name];
const prefix = (s) => (s.id === 'scribe' ? 'SCRIBE' : s.id.toUpperCase());
const http = (s) => env(`${prefix(s)}_HTTP_URL`) || s.http;
const ws = (s) => env(`${prefix(s)}_WS_URL`) || s.ws;
const model = (s) => env(`${prefix(s)}_MODEL`) || s.model;
/** The services with a key set up, for the Settings list. Custom is named on the page, in its language, unless CUSTOM_STT_LABEL says. */
export function availableServices() {
  return SERVICES.filter((s) => env(s.key)).map((s) => (s.id === 'custom'
    ? { id: s.id, label: env('CUSTOM_STT_LABEL') || '', model: env('CUSTOM_STT_MODEL') || 'whisper-1' }
    : { id: s.id, label: s.label }));
}

/** Where the page may open connections to. */
export function serviceSockets() {
  return SERVICES.filter((s) => s.ws).map(ws).join(' ');
}

class Refused extends Error {} // a problem with the key or account: trying again won't help
/** With a code, the page can say it in the reader's language. */
const fail = (Kind, message, code, who, detail) => Object.assign(new Kind(message), { code, who, detail });

/** A token for one connection: { service, url, token, model }. Throws Refused or Error. */
export async function serviceToken(id, howToAdd) {
  const s = SERVICES.find((x) => x.id === id);
  if (!s) throw new Refused('Unknown transcription service.');
  if (!env(s.key)) throw fail(Refused, howToAdd(s.key), 'missingKey', s.key);
  if (s.id === 'custom') return { service: 'custom', url: '/api/transcribe' };

  const key = env(s.key);
  const ask = {
    scribe: () => [`${http(s)}/v1/single-use-token/realtime_scribe`, { method: 'POST', headers: { 'xi-api-key': key } }],
    soniox: () => [`${http(s)}/v1/auth/temporary-api-key`, {
      method: 'POST',
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ usage_type: 'transcribe_websocket', expires_in_seconds: 60, single_use: true }),
    }],
    deepgram: () => [`${http(s)}/v1/auth/grant`, {
      method: 'POST',
      headers: { authorization: `Token ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ ttl_seconds: 60 }),
    }],
    assemblyai: () => [`${http(s)}/v3/token?expires_in_seconds=60`, { headers: { authorization: key } }],
  }[s.id];
  const path = { scribe: '/v1/speech-to-text/realtime', soniox: '/transcribe-websocket', deepgram: '/v1/listen', assemblyai: '/v3/ws' }[s.id];

  const [url, init] = ask();
  let reply;
  try {
    reply = await fetch(url, { ...init, signal: AbortSignal.timeout(10_000) });
  } catch {
    throw fail(Error, `Couldn’t reach ${s.label}. Check the internet connection.`, 'unreachable', s.label);
  }
  const body = await reply.json().catch(() => ({}));
  if (!reply.ok) {
    const why = body.detail?.message || (typeof body.detail === 'string' && body.detail) || body.message || body.err_msg || body.error || `error ${reply.status}`;
    // 4xx won't fix itself, so the page shows it. 5xx and 429 are worth retrying.
    if (reply.status === 429 || reply.status >= 500) throw fail(Error, `${s.label} isn’t available right now: ${why}`, 'unavailable', s.label, why);
    throw fail(Refused, `${s.label} refused the API key: ${why}`, 'refusedKey', s.label, why);
  }
  const token = body.token ?? body.api_key ?? body.access_token;
  if (!token) throw new Error(`${s.label} sent no token.`);
  return { service: s.id, url: `${ws(s)}${path}`, token, model: model(s) };
}

export const isRefusal = (err) => err instanceof Refused;

/**
 * One finished sentence of speech, as a WAV file, to the custom server.
 * languages: what the speaker may be using. With one, it's passed on; with two, the server decides.
 */
export async function transcribeCustom(audio, { languages = [], prompt = '' }) {
  const base = env('CUSTOM_STT_URL').replace(/\/+$/, '');
  const form = new FormData();
  form.append('file', new Blob([audio], { type: 'audio/wav' }), 'speech.wav');
  form.append('model', env('CUSTOM_STT_MODEL') || 'whisper-1');
  if (languages.length === 1) form.append('language', languages[0].split('-')[0]);
  if (prompt) form.append('prompt', prompt.slice(0, 800));
  form.append('response_format', 'json');
  const headers = env('CUSTOM_STT_KEY') ? { authorization: `Bearer ${env('CUSTOM_STT_KEY')}` } : {};

  let reply;
  try {
    reply = await fetch(`${base}/audio/transcriptions`, { method: 'POST', headers, body: form, signal: AbortSignal.timeout(30_000) });
  } catch (err) {
    if (err.name === 'TimeoutError') throw fail(Error, 'The transcription server took too long to answer.', 'customSlow');
    throw fail(Error, 'Couldn’t reach the transcription server.', 'customUnreachable');
  }
  const body = await reply.json().catch(() => ({}));
  if (!reply.ok) {
    const why = body.error?.message || body.error || body.detail || `error ${reply.status}`;
    const detail = typeof why === 'string' ? why : JSON.stringify(why);
    throw fail(reply.status === 429 || reply.status >= 500 ? Error : Refused, `The transcription server refused: ${detail}`, 'customRefused', '', detail);
  }
  return String(body.text ?? '').trim();
}
