// A two-device session: two phones kept in step by Cloudflare.
//
// Each session is its own Durable Object, found by a secret code that only
// the QR code carries. It holds the conversation so that a phone which drops
// out can catch up, and deletes its copy when the session ends. (The host's
// device is what saves the transcript to their history.)

import { DurableObject } from 'cloudflare:workers';

const LIFE = 12 * 60 * 60_000;       // a session never outlasts this
const HOST_AWAY = 30 * 60_000;       // it ends this long after the host's phone leaves
const GUEST_GRACE = 2 * 60_000;      // the guest can spend credit this long without the host
const SILENT = 50_000;               // no ping for this long means the phone is gone
const MAX_LINES = 2000;
const MAX_TEXT = 4000;

// Close codes the page understands.
const GONE = 4404;
const FULL = 4403;
const REPLACED = 4409;

export const ROOM_LANGUAGES = ['en', 'ja', 'zh', 'zh-Hant', 'ko'];
export const ROOM_MODES = ['person', 'open', 'remote']; // in person: hold to talk, or microphones on; or apart
const ROLES = ['host', 'guest'];

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  /** { host, langs: [host's, guest's], mode, service, expires, hostSeen }, or undefined if there is no session. */
  async #session() {
    const session = await this.ctx.storage.get('session');
    return session && session.expires > Date.now() ? session : undefined;
  }

  async open(host, langs, mode, service = 'scribe') {
    if (await this.#session()) return;
    const now = Date.now();
    await this.ctx.storage.put('session', { host, langs, mode, service, expires: now + LIFE, hostSeen: now });
    this.ctx.storage.sql.exec(`CREATE TABLE IF NOT EXISTS lines (
      n INTEGER PRIMARY KEY, id TEXT UNIQUE, side INTEGER, text TEXT, at INTEGER,
      out TEXT DEFAULT '', failed INTEGER DEFAULT 0)`);
    await this.ctx.storage.setAlarm(now + HOST_AWAY);
  }

  /** { langs, mode } while the session lasts, otherwise null. */
  async details() {
    const session = await this.#session();
    return session ? { langs: session.langs, mode: session.mode } : null;
  }

  /** May the guest use the paid services? Only while the host is around. */
  async guestAllowed() {
    const session = await this.#session();
    if (!session) return false;
    return this.#sockets(0).length > 0 || Date.now() - session.hostSeen < GUEST_GRACE;
  }

  async fetch(request) {
    const [client, server] = Object.values(new WebSocketPair());
    const reply = new Response(null, { status: 101, webSocket: client, headers: { 'sec-websocket-protocol': 'tsuyaku' } });
    const refuse = (code) => { server.accept(); server.close(code); return reply; };

    const session = await this.#session();
    if (!session) return refuse(GONE);
    const query = new URL(request.url).searchParams;
    const device = query.get('device');
    const lang = query.get('lang');

    // worker.mjs sets this header itself, so a guest can't claim to be the host.
    const side = request.headers.get('x-signed-in') === '1' && device === session.host ? 0 : 1;
    if (this.#sockets(side).some((ws) => ws.deserializeAttachment().device !== device)) return refuse(FULL);
    for (const ws of this.ctx.getWebSockets(ROLES[side])) ws.close(REPLACED);

    this.ctx.acceptWebSocket(server, [ROLES[side]]);
    server.serializeAttachment({ device, side, since: Date.now() });
    if (side === 1 && ROOM_LANGUAGES.includes(lang) && lang !== session.langs[0] && lang !== session.langs[1]) {
      session.langs[1] = lang;
      await this.ctx.storage.put('session', session);
    }
    if (side === 0) await this.ctx.storage.setAlarm(session.expires);

    const lines = this.ctx.storage.sql.exec('SELECT id, side, text, at, out, failed FROM lines ORDER BY at, n').toArray();
    server.send(JSON.stringify({ t: 'hello', me: side, langs: session.langs, mode: session.mode, service: session.service ?? 'scribe', here: this.#here(), lines, now: Date.now() }));
    this.#tell(server, { t: 'here', here: this.#here(), langs: session.langs });
    return reply;
  }

  async webSocketMessage(ws, data) {
    if (typeof data !== 'string' || data.length > 3 * MAX_TEXT) return;
    let msg;
    try { msg = JSON.parse(data); } catch { return; }
    const { side } = ws.deserializeAttachment();
    const { sql } = this.ctx.storage;
    const id = typeof msg.id === 'string' && /^[\w.-]{1,40}$/.test(msg.id) ? msg.id : '';
    const text = typeof msg.text === 'string' ? msg.text.slice(0, MAX_TEXT) : '';

    if (msg.t === 'talk') return this.#tell(null, { t: 'talk', side, on: Boolean(msg.on) });
    if (msg.t === 'end') return side === 0 ? this.#end() : undefined;
    if (!id || !(await this.#session())) return;

    if (msg.t === 'line' && text) {
      // People can only change their own lines. Each phone says when the line was
      // started, by this server's clock, give or take; anything odd gets now instead.
      const at = Number.isFinite(msg.at) && Math.abs(msg.at - Date.now()) < 10 * 60_000 ? Math.round(msg.at) : Date.now();
      const full = sql.exec('SELECT COUNT(*) AS c FROM lines').one().c >= MAX_LINES;
      const [line] = sql.exec('SELECT side FROM lines WHERE id = ?', id).toArray();
      if (line ? line.side !== side : full) return;
      sql.exec(`INSERT INTO lines (id, side, text, at) VALUES (?, ?, ?, ?)
        ON CONFLICT (id) DO UPDATE SET text = excluded.text, out = '', failed = 0`, id, side, text, at);
      this.#tell(ws, { t: 'line', id, side, text, at });
    } else if (msg.t === 'drop') {
      const [line] = sql.exec('SELECT side FROM lines WHERE id = ?', id).toArray();
      if (line?.side !== side) return; // only your own
      sql.exec('DELETE FROM lines WHERE id = ?', id);
      this.#tell(ws, { t: 'drop', id });
    } else if (msg.t === 'out' && side === 0) {
      // The host's phone does the translating, for both people.
      if (!sql.exec('SELECT 1 FROM lines WHERE id = ?', id).toArray().length) return;
      const done = Boolean(msg.done);
      const failed = Boolean(msg.failed);
      if (done || failed) sql.exec('UPDATE lines SET out = ?, failed = ? WHERE id = ?', failed ? '' : text, failed ? 1 : 0, id);
      this.#tell(ws, { t: 'out', id, text, done, failed });
    }
  }

  async webSocketClose(ws) {
    const { side } = ws.deserializeAttachment();
    if (this.#sockets(side).some((other) => other !== ws)) return; // it was replaced by a newer connection
    this.#tell(ws, { t: 'talk', side, on: false });
    this.#tell(ws, { t: 'here', here: this.#here(ws) });
    const session = await this.#session();
    if (side === 0 && session) {
      const now = Date.now();
      await this.ctx.storage.put('session', { ...session, hostSeen: now });
      await this.ctx.storage.setAlarm(Math.min(session.expires, now + HOST_AWAY));
    }
  }

  webSocketError(ws) { return this.webSocketClose(ws); }

  async alarm() {
    const session = await this.#session();
    if (session && this.#sockets(0).length) return this.ctx.storage.setAlarm(session.expires);
    return this.#end();
  }

  async #end() {
    for (const ws of this.ctx.getWebSockets()) ws.close(GONE);
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }

  /** Connections that are really there. Phones often vanish without saying goodbye. */
  #sockets(side) {
    return this.ctx.getWebSockets(ROLES[side]).filter((ws) => {
      if (ws.readyState !== WebSocket.OPEN) return false;
      const heard = this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? ws.deserializeAttachment().since;
      return Date.now() - heard < SILENT;
    });
  }

  #here(leaving) {
    return [0, 1].map((side) => this.#sockets(side).some((ws) => ws !== leaving));
  }

  #tell(from, msg) {
    const data = JSON.stringify(msg);
    for (const ws of this.ctx.getWebSockets()) {
      if (ws !== from && ws.readyState === WebSocket.OPEN) ws.send(data);
    }
  }
}
