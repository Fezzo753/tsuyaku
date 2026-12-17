// Saved sessions: the list, reading one back, adding to it, deleting it.
// `store` is where they live: Cloudflare D1 when hosted, files on your own PC.

import { json, sameOrigin } from './api.mjs';

const LANGUAGES = ['en', 'ja', 'zh', 'zh-Hant', 'ko'];
const KINDS = ['one', 'person', 'open', 'remote']; // one device, two in the same room (hold to talk, or microphones on), or two apart
const MOST_LINES = 100; // in one request

export async function history(request, store) {
  if (!sameOrigin(request)) return json(403, { error: 'This request didn’t come from the app.' });
  const [, id] = new URL(request.url).pathname.match(/^\/api\/sessions(?:\/([\w-]{8,40}))?$/) ?? [null, null];
  const route = `${request.method} ${id ? 'one' : 'all'}`;

  if (route === 'GET all') return json(200, { sessions: await store.list() });
  if (route === 'GET one') {
    const session = await store.get(id);
    return session ? json(200, session) : json(404, { error: 'That session isn’t there any more.' });
  }
  if (route === 'POST one') {
    const raw = await request.text();
    const session = clean(id, raw.length < 1_500_000 ? raw : '');
    if (!session) return json(400, { error: 'Bad request' });
    await store.add(session);
    return json(200, { saved: session.lines.length });
  }
  if (route === 'DELETE one') {
    await store.remove(id);
    return json(200, { removed: true });
  }
  return json(404, { error: 'Not found' });
}

function clean(id, raw) {
  let body;
  try { body = JSON.parse(raw); } catch { return null; }
  const known = (code) => LANGUAGES.includes(code);
  const lines = Array.isArray(body.lines) ? body.lines : [];
  const good = lines.length <= MOST_LINES && lines.every((l) => (
    /^[\w.-]{1,40}$/.test(l.id) && Number.isInteger(l.n) && Number.isFinite(l.at) && (l.side === 0 || l.side === 1)
    && Array.isArray(l.pair) && l.pair.length === 2 && l.pair.every(known) && typeof l.text === 'string' && typeof l.out === 'string'
  ));
  if (!good || !Number.isFinite(body.started) || !KINDS.includes(body.kind)) return null;
  return {
    id,
    started: Math.round(body.started),
    kind: body.kind,
    lines: lines.map((l) => ({ id: l.id, n: l.n, at: Math.round(l.at), side: l.side, pair: l.pair, text: l.text.slice(0, 5000), out: l.out.slice(0, 10000) })),
  };
}

/* Cloudflare D1 */

let tablesReady = false;

export function d1Store(db) {
  async function ready() {
    if (tablesReady) return;
    await db.batch([
      db.prepare('CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, started INTEGER NOT NULL, kind TEXT NOT NULL)'),
      db.prepare(`CREATE TABLE IF NOT EXISTS lines (
        session TEXT NOT NULL, id TEXT NOT NULL, n INTEGER NOT NULL, at INTEGER NOT NULL, side INTEGER NOT NULL,
        lang_a TEXT NOT NULL, lang_b TEXT NOT NULL, text TEXT NOT NULL, out TEXT NOT NULL, PRIMARY KEY (session, id))`),
      db.prepare('CREATE INDEX IF NOT EXISTS sessions_started ON sessions (started)'),
    ]);
    tablesReady = true;
  }

  return {
    async list() {
      await ready();
      const { results } = await db.prepare(`
        SELECT s.id, s.started, s.kind, COUNT(l.id) AS count, MAX(l.at) AS ended,
          (SELECT text FROM lines WHERE session = s.id ORDER BY n, at LIMIT 1) AS first,
          (SELECT lang_a || ' ' || lang_b FROM lines WHERE session = s.id ORDER BY n, at LIMIT 1) AS langs
        FROM sessions s JOIN lines l ON l.session = s.id
        GROUP BY s.id ORDER BY s.started DESC LIMIT 1000`).all();
      return results.map((s) => ({ ...s, langs: s.langs.split(' ') }));
    },
    async get(id) {
      await ready();
      const [session, lines] = await db.batch([
        db.prepare('SELECT id, started, kind FROM sessions WHERE id = ?').bind(id),
        db.prepare('SELECT id, n, at, side, lang_a, lang_b, text, out FROM lines WHERE session = ? ORDER BY n, at').bind(id),
      ]);
      if (!session.results.length) return null;
      return { ...session.results[0], lines: lines.results.map(({ lang_a: a, lang_b: b, ...line }) => ({ ...line, pair: [a, b] })) };
    },
    async add({ id, started, kind, lines }) {
      await ready();
      const line = db.prepare(`INSERT INTO lines (session, id, n, at, side, lang_a, lang_b, text, out) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (session, id) DO UPDATE SET n = excluded.n, text = excluded.text, out = excluded.out`);
      await db.batch([
        db.prepare('INSERT INTO sessions (id, started, kind) VALUES (?, ?, ?) ON CONFLICT (id) DO UPDATE SET started = MIN(started, excluded.started)').bind(id, started, kind),
        ...lines.map((l) => line.bind(id, l.id, l.n, l.at, l.side, l.pair[0], l.pair[1], l.text, l.out)),
      ]);
    },
    async remove(id) {
      await ready();
      await db.batch([
        db.prepare('DELETE FROM lines WHERE session = ?').bind(id),
        db.prepare('DELETE FROM sessions WHERE id = ?').bind(id),
      ]);
    },
  };
}
