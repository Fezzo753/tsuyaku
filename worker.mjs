// Tsuyaku on Cloudflare. Deploy with:  npx wrangler deploy
//
// Anyone can reach a public address, and every conversation costs money, so
// nothing but the sign-in page works until you have entered APP_PASSWORD. The
// one exception is the guest in a two-device session, who may transcribe and
// nothing else, and only while the host's device is in the session too.

import { api, json, pageHeaders, sameOrigin } from './api.mjs';
import { d1Store, history } from './history.mjs';
import { ROOM_LANGUAGES, ROOM_MODES } from './room.mjs';

export { Room } from './room.mjs';

const COOKIE = '__Host-tsuyaku';
const STAY_SIGNED_IN = 90 * 24 * 60 * 60; // seconds, renewed on every visit
const SHORTEST_PASSWORD = 12;

const options = { rooms: true, howToAdd: (name) => `${name} isn’t set up yet. Run: npx wrangler secret put ${name}` };

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const { pathname } = url;
    if (url.protocol === 'http:' && url.hostname !== 'localhost') {
      url.protocol = 'https:'; // a password must never travel unencrypted
      return Response.redirect(url, 308);
    }
    if (pathname === '/login' && request.method === 'POST') return signIn(request, env);

    const signedIn = await hasSession(request, env);
    if (pathname === '/api/room') return room(request, env, signedIn);
    if (signedIn && pathname.startsWith('/api/sessions')) return history(request, d1Store(env.DB));
    if (pathname.startsWith('/api/')) {
      return signedIn || (await guestMay(request, env)) ? api(request, options) : json(401, { error: 'Sign in again.' });
    }
    if (pathname === '/' && !signedIn) return redirect('/login');
    if (pathname === '/login' && signedIn) return redirect('/');

    // Everything else is the page's own code and fonts, which hold no secrets.
    // The guest's page is the same page. The session code after the # stays in their browser.
    const asset = await env.ASSETS.fetch(pathname === '/join' ? new Request(new URL('/', url), request) : request);
    const response = new Response(asset.body, asset);
    for (const [name, value] of Object.entries(pageHeaders(url))) response.headers.set(name, value);
    response.headers.set('strict-transport-security', 'max-age=31536000');
    response.headers.set('x-robots-tag', 'noindex');
    if (['/', '/login', '/join'].includes(pathname)) response.headers.set('cache-control', 'no-store');
    if (pathname === '/') response.headers.append('set-cookie', await newSession(env));
    return response;
  },
};

/* Two devices */

const CODE = /^[\w-]{22}$/;
const roomNamed = (env, code) => env.ROOMS.get(env.ROOMS.idFromName(code));

async function room(request, env, signedIn) {
  if (!sameOrigin(request)) return json(403, { error: 'This request didn’t come from the app.' });

  if (request.method === 'POST') {
    if (!signedIn) return json(401, { error: 'Sign in again.' });
    const { device, langs, mode } = await request.json().catch(() => ({}));
    const [a, b] = Array.isArray(langs) ? langs : [];
    if (!/^[\w-]{8,40}$/.test(device) || a === b || ![a, b].every((l) => ROOM_LANGUAGES.includes(l)) || !ROOM_MODES.includes(mode)) return json(400, { error: 'Bad request' });
    const code = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    await roomNamed(env, code).open(device, [a, b], mode);
    return json(200, { code });
  }

  // The code travels as a WebSocket subprotocol, which keeps it out of URLs and logs.
  const code = (request.headers.get('sec-websocket-protocol') || '').split(',').map((p) => p.trim())[1] || '';
  const { searchParams } = new URL(request.url);
  if (request.headers.get('upgrade') !== 'websocket' || !CODE.test(code) || !/^[\w-]{8,40}$/.test(searchParams.get('device') || '')) {
    return json(400, { error: 'Bad request' });
  }
  const headers = new Headers(request.headers);
  headers.set('x-signed-in', signedIn ? '1' : '0');
  return roomNamed(env, code).fetch(new Request(request, { headers }));
}

async function guestMay(request, env) {
  const { pathname } = new URL(request.url);
  const code = request.headers.get('x-room') || '';
  if (request.method !== 'POST' || pathname !== '/api/scribe-token' || !CODE.test(code)) return false;
  if (!(await roomNamed(env, code).guestAllowed())) return false;
  return (await env.GUEST_LIMIT.limit({ key: code })).success;
}

/* Signing in */

async function signIn(request, env) {
  if (!usable(env.APP_PASSWORD)) return redirect('/login#unset');
  const from = request.headers.get('cf-connecting-ip') || 'unknown';
  const { success } = await env.SIGN_IN_LIMIT.limit({ key: from });
  if (!success) return redirect('/login#slow');

  let given = '';
  try { given = String((await request.formData()).get('password') ?? ''); } catch { /* not a form: treated as wrong */ }
  if (!(await samePassword(given, env.APP_PASSWORD))) return redirect('/login#wrong');
  return redirect('/', { 'set-cookie': await newSession(env) });
}

const usable = (password) => typeof password === 'string' && password.length >= SHORTEST_PASSWORD;

// The session is an expiry date signed with a key made from the password, so
// there is nothing to store, and changing the password signs everyone out.

async function newSession(env) {
  const expires = String(Math.floor(Date.now() / 1000) + STAY_SIGNED_IN);
  const signature = await crypto.subtle.sign('HMAC', await key(env), bytes(expires));
  return `${COOKIE}=${expires}.${toHex(signature)}; Path=/; Max-Age=${STAY_SIGNED_IN}; HttpOnly; Secure; SameSite=Lax`;
}

async function hasSession(request, env) {
  if (!usable(env.APP_PASSWORD)) return false;
  const cookies = request.headers.get('cookie') || '';
  const match = cookies.match(new RegExp(`(?:^|;\\s*)${COOKIE}=(\\d{1,12})\\.([0-9a-f]{64})(?:;|$)`));
  if (!match) return false;
  const [, expires, signature] = match;
  const genuine = await crypto.subtle.verify('HMAC', await key(env), fromHex(signature), bytes(expires));
  return genuine && Number(expires) > Date.now() / 1000;
}

const key = (env) => crypto.subtle.importKey('raw', bytes(`tsuyaku session ${env.APP_PASSWORD}`), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);

/** Compares hashes, and all of every hash, so timing gives nothing away. */
async function samePassword(a, b) {
  const [x, y] = await Promise.all([a, b].map(async (p) => new Uint8Array(await crypto.subtle.digest('SHA-256', bytes(p)))));
  let difference = 0;
  for (let i = 0; i < x.length; i++) difference |= x[i] ^ y[i];
  return difference === 0;
}

const bytes = (text) => new TextEncoder().encode(text);
const toHex = (buffer) => Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, '0')).join('');
const fromHex = (hex) => Uint8Array.from(hex.match(/../g), (pair) => parseInt(pair, 16));
const redirect = (location, headers = {}) => new Response(null, { status: 303, headers: { location, 'cache-control': 'no-store', ...headers } });
