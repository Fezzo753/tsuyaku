// This phone's connection to a two-device session. Passes messages to and from the
// other phone (see room.mjs) and reconnects for as long as the session lasts.

const ENDINGS = { 4403: 'full', 4404: 'ended', 4409: 'elsewhere' };
const PING_EVERY = 15_000;

export class Link {
  /** on: { hello, here, talk, line, drop, out }, each given the message, plus offline() and over(why). */
  constructor({ code, device, lang, on }) {
    Object.assign(this, { code, device, lang, on, ready: false, closed: false, tries: 0, unsent: [] });
    this.check = this.check.bind(this);
    document.addEventListener('visibilitychange', this.check);
    window.addEventListener('online', this.check);
    this.#connect();
  }

  /** Delivered now, or as soon as the connection is back. */
  send(msg) {
    if (this.ready) this.ws.send(JSON.stringify(msg));
    else this.unsent.push(msg);
  }

  /** For things that only matter this moment. Returns whether it went. */
  sendNow(msg) {
    if (this.ready) this.ws.send(JSON.stringify(msg));
    return this.ready;
  }

  close() {
    this.closed = true;
    this.ready = false;
    clearInterval(this.pinging);
    clearTimeout(this.retrying);
    document.removeEventListener('visibilitychange', this.check);
    window.removeEventListener('online', this.check);
    this.ws.close();
  }

  /** Phones come back from sleep holding connections that died hours ago. */
  check() {
    if (this.closed || document.visibilityState !== 'visible') return;
    if (this.retrying) { this.tries = 0; this.#connect(); } else this.#ping(3000);
  }

  #connect() {
    clearTimeout(this.retrying);
    this.retrying = null;
    const query = new URLSearchParams({ device: this.device, lang: this.lang });
    const ws = new WebSocket(`${location.origin.replace(/^http/, 'ws')}/api/room?${query}`, ['tsuyaku', this.code]);
    this.ws = ws;
    ws.onmessage = ({ data }) => {
      if (ws !== this.ws || this.closed) return;
      if (data === 'pong') { clearTimeout(this.deadline); this.deadline = null; return; }
      const msg = JSON.parse(data);
      if (msg.t !== 'hello') return this.on[msg.t]?.(msg);
      this.ready = true;
      this.tries = 0;
      clearInterval(this.pinging);
      this.pinging = setInterval(() => this.#ping(8000), PING_EVERY);
      this.on.hello(msg);
      for (const waiting of this.unsent.splice(0)) this.send(waiting);
    };
    ws.onclose = ({ code }) => this.#lost(ws, code);
  }

  #ping(patience) {
    const { ws } = this;
    if (!this.ready || this.deadline) return;
    ws.send('ping');
    this.deadline = setTimeout(() => { ws.close(); this.#lost(ws); }, patience);
  }

  #lost(ws, code) {
    if (ws !== this.ws || this.closed || this.retrying) return;
    this.ready = false;
    clearInterval(this.pinging);
    clearTimeout(this.deadline);
    this.deadline = null;
    if (ENDINGS[code]) {
      this.close();
      this.on.over(ENDINGS[code]);
      return;
    }
    this.on.offline();
    this.retrying = setTimeout(() => this.#connect(), Math.min(5000, 300 * 2 ** this.tries++));
  }
}
