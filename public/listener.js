// Microphone in, transcript out. Streams audio to the chosen transcription
// service (see services.js) and keeps the session alive when the connection drops.

import { RATE, SERVICES } from './services.js';
import { sayError, t } from './words.js';

const NAMES = { scribe: 'ElevenLabs', soniox: 'Soniox', deepgram: 'Deepgram', assemblyai: 'AssemblyAI' };
const nameOf = (service) => NAMES[service] ?? t('transcriptionServer');
const Capital = (text) => text[0].toUpperCase() + text.slice(1);
const QUEUE_LIMIT = 200; // chunks of 100 ms held while disconnected: 20 seconds
const MAX_FAILURES = 6;
const IDLE_LIMIT = 10 * 60_000;

// Hold to talk
const LEAD_IN = 3; // chunks kept from just before the press, so the first word isn't clipped
const LEAD_OUT = 250; // ms kept after letting go, because people let go early
const MIC_REST = 2 * 60_000; // how long the microphone stays ready between presses

/**
 * Tells someone talking into this phone from the room around it, by loudness.
 * It learns how quiet the room is, and how loud its owner is when holding the
 * microphone. Someone across the table reaches this phone a good deal quieter
 * than its owner does, so their voice doesn't count.
 */
export class VoiceMeter {
  constructor() {
    this.voice = 0; // the owner's usual loudness while talking
    this.restart();
  }

  /** A newly opened microphone may be in a different room. */
  restart() {
    this.floor = 0.003; // the room's background level
    this.heard = 0;
  }

  /** level: loudness of 100 ms of sound. owner: whether it's this phone's owner's turn. Returns whether it's a voice. */
  hear(level, owner) {
    if (this.heard++ < 10) {
      this.floor = this.heard === 1 ? level : Math.min(this.floor, level); // the first second sets the room
    } else {
      // Follows quiet at once and noise only slowly, so speech barely moves it.
      this.floor = level < this.floor ? this.floor * 0.6 + level * 0.4 : this.floor * 0.999 + level * 0.001;
    }
    const voiced = level > Math.max(0.01, this.floor * 3, this.voice * 0.4);
    if (owner) {
      if (voiced) this.voice = this.voice ? this.voice * 0.97 + level * 0.03 : level;
      else this.voice *= 0.99; // so a phone moved further away doesn't lock its owner out
    }
    return voiced;
  }
}

/**
 * Two ways to use it:
 *   start(options) … stop()          hands-free
 *   press(options) … release()       hold to talk, with close() at the end
 *
 * options: { service, deviceId, pause, keyterms, languages, onCall }
 *
 * handlers: {
 *   partial(text), commit(text)      transcript
 *   state(name, message?, cause?)    connecting | listening | reconnecting | sending | stopped
 *                                    cause of a stop: 'mic', 'service' or 'idle'
 *   notice(message)                  worth showing, nothing stopped
 *   level(0..1)                      microphone loudness
 *   headers()                        extra headers for the token request
 *   signedOut()                      the server no longer accepts this page
 * }
 */
export class Listener {
  constructor(handlers) {
    this.on = handlers;
    this.active = false; // the microphone is open
    this.attempts = {}; // per service: how many sets of settings it has refused
    this.meter = new VoiceMeter();
  }

  async start(options) {
    // The microphone is already recording into the queue, so nothing said
    // while the connection opens is lost.
    if (await this.#begin(options, false)) this.#connect();
  }

  /** Stop, after letting Scribe finish whatever was being said. */
  async stop() {
    if (!this.active) return;
    this.#closeMic();
    if (this.ready && this.pending) {
      this.#flush();
      this.#raw(this.link.finish());
      await this.#committedWithin(this.link.patience ?? 2500);
    }
    this.#end();
  }

  /** Open the microphone ahead of the first press, while there's a tap to ask permission with. */
  async prepare(options) {
    if (await this.#begin(options, true)) {
      if (this.held) this.press(options);
      else this.on.state('stopped');
    }
  }

  async press(options) {
    clearTimeout(this.lettingGo);
    this.held = true;
    this.turnStart = this.turnVoice = 0;
    this.turn = (this.turn || 0) + 1; // calls off any release still finishing
    if (this.opening) return; // prepare() carries on from here
    if (this.active && this.options.deviceId !== options.deviceId) this.#end();
    if (!this.active && !(await this.#begin(options, true))) return;
    if (!this.held) return this.on.state('stopped'); // let go while the browser was asking

    if (this.ws && JSON.stringify(this.options) !== JSON.stringify(options)) this.#dropSession();
    this.options = options;
    this.finishing = false;
    this.heard = false;
    this.lastSpeech = Date.now();
    this.queue.push(...this.recent.splice(0));
    if (this.ready) {
      this.#flush();
      this.on.state('listening');
    } else {
      this.failures = 0;
      this.on.state('connecting');
      if (!this.ws) this.#connect();
    }
  }

  /** While it's held: how long since the speaker's voice was last heard, and whether it has been yet. */
  silence() {
    if (!this.held || !this.turnStart) return { quiet: 0, spoke: false };
    return { quiet: Date.now() - (this.turnVoice || this.turnStart), spoke: Boolean(this.turnVoice) };
  }

  release() {
    if (!this.held) return;
    if (!this.active) { this.held = false; return; }
    clearTimeout(this.lettingGo);
    this.lettingGo = setTimeout(() => { this.held = false; this.#finishTurn(); }, LEAD_OUT);
  }

  /** Put the microphone away at once. */
  close() {
    clearTimeout(this.lettingGo);
    this.#end();
  }

  /** Phones suspend audio when the screen locks or a call comes in. Call this on returning. */
  wake() {
    if (this.audio && this.audio.state !== 'running') this.audio.resume().catch(() => {});
  }

  async #begin(options, byHand) {
    if (this.active || this.opening) return false;
    Object.assign(this, {
      active: true, opening: true, byHand, options,
      queue: [], recent: [], pending: '', lastLine: '', failures: 0, finishing: false,
      lastSpeech: Date.now(),
    });
    this.on.state('connecting');
    this.meter.restart();
    try {
      await this.#openMic(options);
    } catch (err) {
      this.held = false;
      this.#end(micError(err), 'mic');
      return false;
    } finally {
      this.opening = false;
    }
    return this.active;
  }

  async #openMic({ deviceId, onCall = false }) {
    if (!navigator.mediaDevices) throw new DOMException('', 'SecurityError');
    // iPhones only let audio start from the tap itself, so this comes before any waiting.
    const context = new AudioContext();
    this.audio = context;
    context.resume();

    const audio = { channelCount: 1, echoCancellation: onCall, noiseSuppression: true, autoGainControl: true };
    const open = (id) => navigator.mediaDevices.getUserMedia({ audio: id ? { ...audio, deviceId: { exact: id } } : audio });
    try {
      this.stream = await open(deviceId);
    } catch (err) {
      if (!deviceId || err.name !== 'OverconstrainedError') throw err;
      this.stream = await open(); // the chosen microphone is unplugged: use the default
    }
    if (!this.active) return this.#closeMic();
    this.stream.getAudioTracks()[0].addEventListener('ended', () => {
      if (this.active) this.#end(t('micUnplugged'), 'mic');
    });
    await context.audioWorklet.addModule('/mic-worklet.js');
    if (!this.active) return;
    this.node = new AudioWorkletNode(context, 'mic', { outputChannelCount: [1], channelCount: 1, channelCountMode: 'explicit' });
    this.node.port.onmessage = ({ data }) => this.#onAudio(data);
    // The node plays silence. It's only connected because Safari doesn't run one that leads nowhere.
    context.createMediaStreamSource(this.stream).connect(this.node).connect(context.destination);
  }

  #closeMic() {
    if (this.node) this.node.port.onmessage = null;
    this.stream?.getTracks().forEach((track) => track.stop());
    this.audio?.close().catch(() => {});
    this.stream = this.audio = this.node = null;
    this.on.level(0);
  }

  #onAudio({ pcm, level }) {
    const now = Date.now();
    const quietFor = now - this.lastSpeech;
    const voiced = this.meter.hear(level, this.byHand && this.held);
    if (this.byHand && this.held) {
      this.turnStart ||= now;
      if (voiced) this.turnVoice = now;
    }
    if (this.byHand && !this.held) {
      // Between presses, sound goes nowhere: only the last moment is kept, and overwritten.
      this.recent.push(pcm);
      if (this.recent.length > LEAD_IN) this.recent.shift();
      if (quietFor > MIC_REST && !this.finishing) this.#end();
      return;
    }
    this.on.level(level);
    this.queue.push(pcm);
    if (this.queue.length > QUEUE_LIMIT) this.queue.shift();
    if (this.ready) this.#flush();
    if (quietFor > IDLE_LIMIT) this.#end(t('idle'), 'idle');
  }

  /** After letting go: get the last words transcribed. */
  async #finishTurn() {
    if (!this.active) return;
    const { turn } = this;
    const current = () => this.active && turn === this.turn;
    this.finishing = true;
    this.on.level(0);
    this.on.state('sending');
    for (let waited = 0; !this.ready && current() && waited < 8000; waited += 100) await wait(100);
    if (!current()) return;

    this.#flush();
    if (this.link.burst) {
      // Silence is what tells Scribe someone has stopped, so send it a burst.
      // If that isn't enough, ask outright.
      this.#send(new Int16Array(Math.round(RATE * Math.max(1, this.options.pause + 0.3))));
      const ended = await this.#committedWithin(900);
      if (!ended && current() && (this.pending || !this.heard)) {
        this.#raw(this.link.finish());
        await this.#committedWithin(1600);
      }
    } else {
      this.#raw(this.link.finish()); // the others can be asked straight away
      await this.#committedWithin(this.link.patience ?? 2500);
    }
    if (!current()) return;
    if (this.pending) this.#commit(this.pending);
    this.finishing = false;
    this.on.state('stopped');
  }

  async #connect() {
    if (this.connecting) return;
    this.connecting = true;
    const service = this.options.service || 'scribe';
    const name = nameOf(service);
    const headers = () => this.on.headers?.() ?? {};
    let session;
    try {
      const reply = await fetch('/api/stt-token', {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...headers() },
        body: JSON.stringify({ service }),
      });
      if (reply.status === 401) { this.#end(); return this.on.signedOut(); }
      session = await reply.json();
      if (reply.status === 400 || reply.status === 403) return this.#end(sayError(session), 'service');
      if (!reply.ok) throw new Error(sayError(session));
    } catch (err) {
      return this.#retry(err instanceof TypeError ? t('serverSilent') : err.message);
    } finally {
      this.connecting = false;
    }
    if (!this.active) return;

    const attempt = this.attempts[service] ?? 0;
    const link = SERVICES[session.service ?? service](session, this.options, attempt, this.lastLine, headers);
    const ws = link.socket ? link.socket() : new WebSocket(link.url, link.protocols ?? []);
    ws.binaryType = 'arraybuffer';
    let problem = '';
    let opened = 0;
    let quiet = false; // an ending that isn't a fault
    this.ws = ws;
    this.link = link;

    const ready = () => {
      opened = Date.now();
      this.ready = true;
      this.unopened = 0;
      this.#flush();
      if (!this.byHand || this.held) this.on.state('listening');
    };
    const refused = (why) => {
      problem = why;
      if (link.simpler) {
        this.attempts[service] = attempt + 1;
        quiet = true;
        this.on.notice(Capital(t('simpler', name, why)));
      } else {
        this.#end(Capital(t('refusedConnection', name, why)), 'service');
      }
    };
    const handle = (event) => {
      if (this.ws !== ws) return;
      if (event.ready) ready();
      else if ('partial' in event) {
        this.lastSpeech = Date.now();
        this.pending = event.partial;
        this.on.partial(event.partial);
      } else if ('commit' in event) this.#commit(event.commit);
      else if (event.refused) refused(event.refused);
      else if (event.fatal) this.#end(event.fatal, 'service');
      else if (event.keep) { // one sentence went wrong, the rest carry on
        this.on.notice(event.problem);
        this.#commit('');
      } else if (event.problem) {
        problem = event.problem;
        quiet = Boolean(event.quiet);
      }
    };

    ws.onopen = () => {
      if (this.ws !== ws) return;
      if (link.hello) ws.send(link.hello());
      if (!link.waits) ready();
    };
    ws.onmessage = ({ data }) => {
      if (this.ws !== ws) return;
      let events;
      try { events = link.read(data); } catch (err) { console.warn(name, err, data); return; }
      for (const event of events) handle(event);
    };
    ws.onclose = (close) => {
      if (this.ws !== ws) return;
      for (const event of link.closed?.(close) ?? []) handle(event);
      if (this.ws !== ws || !this.active) return;
      this.ready = false;
      this.ws = null;
      // The old session's unfinished words won't be sent again, so keep them.
      if (this.pending) this.#commit(this.pending);
      if (opened && Date.now() - opened > 5000) this.failures = 0;
      // Refused at the door, twice: try without the extras.
      if (!opened && link.closed && link.simpler && (this.unopened = (this.unopened || 0) + 1) >= 2) {
        this.attempts[service] = attempt + 1;
        this.unopened = 0;
      }
      // The service hangs up a while after the last word. The next press calls back.
      if (this.byHand && !this.held && !this.finishing) return;
      this.#retry(problem || close.reason || t('lostConnection', name), quiet);
    };
  }

  async #retry(problem, quiet = false) {
    if (!this.active) return;
    if (++this.failures > MAX_FAILURES) return this.#end(problem, 'service');
    if (Date.now() - this.lastSpeech > IDLE_LIMIT) return this.#end(t('idle'), 'idle');
    if (!quiet) this.on.state('reconnecting', problem);
    await wait(Math.min(8000, 250 * 2 ** this.failures));
    if (!this.active || this.ws) return;
    if (!this.byHand || this.held || this.finishing) this.#connect();
  }

  #commit(text) {
    this.pending = '';
    if (text.trim()) {
      this.heard = true;
      this.lastSpeech = Date.now();
      this.lastLine = text.trim();
    }
    this.on.commit(text);
    this.onCommitted?.();
  }

  /** Resolves true once Scribe finishes a line, or false if it takes too long. */
  #committedWithin(ms) {
    return new Promise((resolve) => {
      this.onCommitted = () => resolve(true);
      setTimeout(() => resolve(false), ms);
    });
  }

  #flush() {
    const most = Math.max(1, Math.floor((this.link?.largest ?? RATE) / 1600));
    while (this.queue.length) {
      const batch = this.queue.splice(0, Math.min(10, most)); // at most one second per message
      const pcm = new Int16Array(batch.reduce((n, c) => n + c.length, 0));
      let at = 0;
      for (const chunk of batch) { pcm.set(chunk, at); at += chunk.length; }
      this.#send(pcm);
    }
  }

  #send(pcm) {
    if (this.ws?.readyState === 1) this.#raw(this.link.audio(pcm));
  }

  /** A message as the service wants it. */
  #raw(data) {
    if (this.ws?.readyState === 1) this.ws.send(data);
  }

  #dropSession() {
    const { ws } = this;
    this.ws = null; // from here its events are ignored
    this.ready = false;
    ws?.close();
  }

  #end(message, cause) {
    if (!this.active) return;
    this.active = false;
    this.held = false;
    this.finishing = false;
    this.#closeMic();
    this.#dropSession();
    if (this.pending) this.#commit(this.pending);
    this.on.state('stopped', message, cause);
  }
}

function micError(err) {
  switch (err.name) {
    case 'NotAllowedError': return t('micBlocked');
    case 'NotFoundError': return t('noMic');
    case 'NotReadableError': return t('micBusy');
    case 'SecurityError': return t('needHttps');
    default: return t('micFailed', err.message || err.name);
  }
}

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
