// How to talk to each transcription service. listener.js does the microphone,
// reconnecting and hold to talk. Each service here turns that into its own
// messages, and its replies into a few plain events:
//
//   { ready }                      audio can go now
//   { partial: text }              words so far in this utterance, may still change
//   { commit: text }               the utterance is finished
//   { refused: why }               it didn't like the settings: try the next, simpler set
//   { fatal: why }                 a problem with the key or account
//   { problem: why, quiet }        the connection will end; quiet if that's normal
//
// link(session, options, attempt, lastLine, headers) builds one connection. session is
// from /api/stt-token; options are { pause, keyterms, languages }; attempt counts up
// through simpler settings each time a service refuses.

import { sayError, t } from './words.js';

export const RATE = 16000;

const base = (code) => code.split('-')[0];
const unique = (list) => [...new Set(list)];
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
/** Words from separate pieces: spaced in English, run together in Chinese and Japanese. */
export function joinWords(a, b) {
  if (!a) return b;
  if (!b) return a;
  if (/\s$/.test(a) || /^\s/.test(b) || (CJK.test(a.at(-1)) && CJK.test(b[0]))) return a + b;
  return `${a} ${b}`;
}

function base64(pcm) {
  const bytes = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 32768) binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 32768));
  return btoa(binary);
}

/* ElevenLabs Scribe. https://elevenlabs.io/docs/api-reference/speech-to-text/v-1-speech-to-text-realtime */

// Best first. If ElevenLabs rejects the options (an account without v3 Live, or a
// parameter that has changed), the next set is tried instead of giving up.
// One language when each person has their own phone, two when they share one.
const SCRIBE_SETTINGS = [
  // multilang_mode: each language in its own script, even switching mid-sentence.
  // turn_prediction: also ends a line when the speaker sounds finished, not only on silence.
  // language_code and secondary_languages: only these, so a short "hai" isn't heard as Korean.
  ([a, b]) => ({ model_id: 'scribe_v3_live', commit_strategy: 'turn_prediction', no_verbatim: 'true', language_code: a, ...(b && { multilang_mode: 'true', secondary_languages: b }) }),
  ([a, b]) => ({ model_id: 'scribe_v3_live', commit_strategy: 'vad', ...(b ? { multilang_mode: 'true' } : { language_code: a }) }),
  ([a, b]) => ({ model_id: 'scribe_v2_realtime', commit_strategy: 'vad', ...(!b && { language_code: a }) }),
];

// Errors that trying again won't fix.
const SCRIBE_FATAL = {
  auth_error: () => t('keyRejected', 'ElevenLabs', 'ELEVENLABS_API_KEY'),
  quota_exceeded: () => t('noCredit', 'ElevenLabs'),
  unaccepted_terms: () => t('acceptTerms'),
};

function scribe(session, { pause, keyterms, languages }, attempt, lastLine) {
  const params = new URLSearchParams({
    token: session.token,
    audio_format: 'pcm_16000',
    vad_silence_threshold_secs: String(pause),
    ...SCRIBE_SETTINGS[attempt](unique(languages.map(base))),
  });
  for (const term of keyterms) params.append('keyterms', term);
  // Only the first chunk may carry context, and it works best under 50 characters.
  let context = lastLine.slice(-49);
  return {
    url: `${session.url}?${params}`,
    simpler: attempt < SCRIBE_SETTINGS.length - 1,
    waits: true, // for session_started
    burst: true, // silence is what tells it someone has stopped
    audio(pcm, commit = false) {
      const message = { message_type: 'input_audio_chunk', audio_base_64: base64(pcm), commit, sample_rate: RATE };
      if (context) message.previous_text = context;
      context = '';
      return JSON.stringify(message);
    },
    finish() { return this.audio(new Int16Array(0), true); },
    read(data) {
      const msg = JSON.parse(data);
      switch (msg.message_type) {
        case 'session_started': return [{ ready: true }];
        case 'partial_transcript': return msg.text.trim() ? [{ partial: msg.text }] : [];
        case 'committed_transcript': return [{ commit: msg.text }];
        case 'invalid_request': return [{ refused: msg.error }];
        case 'commit_throttled':
        case 'warning': console.warn('Scribe:', msg.error || msg.warning); return [];
        default:
          if (SCRIBE_FATAL[msg.message_type]) return [{ fatal: SCRIBE_FATAL[msg.message_type]() }];
          if (!msg.error) return [];
          console.warn('Scribe:', msg.message_type, msg.error);
          // Long silences and session limits are normal.
          return [{ problem: msg.error, quiet: ['insufficient_audio_activity', 'session_time_limit_exceeded'].includes(msg.message_type) }];
      }
    },
  };
}

/* Soniox. https://docs.soniox.com/api-reference/stt/websocket-api */

function soniox(session, { pause, keyterms, languages }, attempt, lastLine) {
  let final = ''; // finished words of this utterance
  return {
    url: session.url,
    protocols: ['soniox-api-key', session.token],
    simpler: attempt === 0,
    hello() {
      const context = { ...(keyterms.length && { terms: keyterms }), ...(lastLine && { text: lastLine }) };
      return JSON.stringify({
        model: session.model,
        audio_format: 's16le', sample_rate: RATE, num_channels: 1,
        language_hints: unique(languages.map(base)),
        ...(attempt === 0 && { language_hints_strict: true, ...(Object.keys(context).length && { context }) }),
        enable_endpoint_detection: true,
        max_endpoint_delay_ms: clamp(Math.round(pause * 1000), 500, 3000),
      });
    },
    audio: (pcm) => pcm,
    finish: () => JSON.stringify({ type: 'finalize' }),
    end: () => '',
    read(data) {
      const msg = JSON.parse(data);
      if (msg.error_code || msg.error_type) {
        const why = msg.error_message || msg.error_type;
        if ([401, 403].includes(msg.error_code)) return [{ fatal: t('keyRejected', 'Soniox', why) }];
        if (msg.error_code === 402) return [{ fatal: t('noCredit', 'Soniox') }];
        if (msg.error_code === 400) return [{ refused: why }];
        return [{ problem: why }];
      }
      const events = [];
      let live = '';
      for (const token of msg.tokens ?? []) {
        if (token.text === '<end>' || token.text === '<fin>') { // the end of an utterance
          events.push({ commit: final });
          final = '';
        } else if (token.is_final) final += token.text;
        else live += token.text;
      }
      if ((final + live).trim()) events.push({ partial: final + live });
      return events;
    },
  };
}

/* Deepgram. https://developers.deepgram.com/reference/speech-to-text/listen-streaming */

const deepgramLanguage = (code) => ({ 'zh-Hant': 'zh-TW' })[code] ?? base(code);

function deepgram(session, { pause, keyterms, languages }, attempt) {
  const langs = unique(languages.map(deepgramLanguage));
  const wait = Math.round(pause * 1000);
  const params = new URLSearchParams({
    model: session.model, encoding: 'linear16', sample_rate: String(RATE), channels: '1',
    interim_results: 'true', smart_format: 'true', punctuate: 'true',
    endpointing: String(wait), utterance_end_ms: String(Math.max(1000, wait)),
    language: langs.length > 1 ? 'multi' : langs[0],
  });
  if (attempt === 0) {
    if (langs.length > 1) for (const lang of langs) params.append('language_hint', lang);
    for (const term of keyterms) params.append('keyterm', term);
  }
  let final = '';
  const done = () => { const text = final; final = ''; return [{ commit: text }]; };
  return {
    url: `${session.url}?${params}`,
    protocols: ['bearer', session.token],
    simpler: attempt === 0,
    audio: (pcm) => pcm,
    finish: () => JSON.stringify({ type: 'Finalize' }),
    end: () => JSON.stringify({ type: 'CloseStream' }),
    read(data) {
      const msg = JSON.parse(data);
      if (msg.type === 'Results') {
        const text = msg.channel?.alternatives?.[0]?.transcript ?? '';
        if (!msg.is_final) return joinWords(final, text) ? [{ partial: joinWords(final, text) }] : [];
        final = joinWords(final, text);
        if (msg.speech_final || msg.from_finalize) return done();
        return final ? [{ partial: final }] : [];
      }
      if (msg.type === 'UtteranceEnd') return final ? done() : [];
      if (msg.type === 'Error' || msg.err_code) return [{ problem: msg.description || msg.err_msg || 'Deepgram ended the connection.' }];
      return [];
    },
    closed: ({ code, reason }) => closedBy('Deepgram', code, reason),
  };
}

/* AssemblyAI. https://www.assemblyai.com/docs/api-reference/streaming-api/streaming-api */

function assemblyai(session, { pause, keyterms, languages }, attempt) {
  const params = new URLSearchParams({ sample_rate: String(RATE), encoding: 'pcm_s16le', speech_model: session.model, token: session.token });
  if (attempt === 0) {
    params.set('language_codes', JSON.stringify(unique(languages.map(base))));
    params.set('max_turn_silence', String(clamp(Math.round(pause * 1000), 400, 5000)));
    if (keyterms.length) params.set('keyterms_prompt', JSON.stringify(keyterms));
  }
  let finished = -1; // the last turn already passed on
  return {
    url: `${session.url}?${params}`,
    simpler: attempt === 0,
    waits: true, // for Begin
    largest: RATE / 2, // it takes up to a second of audio per message
    audio: (pcm) => pcm,
    finish: () => JSON.stringify({ type: 'ForceEndpoint' }),
    end: () => JSON.stringify({ type: 'Terminate' }),
    read(data) {
      const msg = JSON.parse(data);
      if (msg.type === 'Begin') return [{ ready: true }];
      if (msg.type !== 'Turn') return msg.error ? [{ problem: msg.error }] : [];
      if (msg.turn_order <= finished) return []; // a formatted copy of a turn already done
      if (msg.end_of_turn) {
        finished = msg.turn_order;
        return [{ commit: msg.transcript }];
      }
      const unsure = (msg.words ?? []).filter((w) => !w.word_is_final).map((w) => w.text);
      const text = unsure.reduce(joinWords, msg.transcript ?? '');
      return text.trim() ? [{ partial: text }] : [];
    },
    closed: ({ code, reason }) => closedBy('AssemblyAI', code, reason),
  };
}

/** Services that explain themselves only in how they hang up. */
function closedBy(name, code, reason) {
  if ([1008, 4001, 4003].includes(code) || /auth|token|key/i.test(reason)) return [{ fatal: t('keyRejected', name, reason || code) }];
  if ([4002].includes(code) || /credit|balance|quota/i.test(reason)) return [{ fatal: t('noCredit', name) }];
  if (code === 3006 || code === 4000 || /invalid|param/i.test(reason)) return [{ refused: reason || `error ${code}` }];
  return [];
}

/* Custom: a server with OpenAI's /audio/transcriptions, through ours. */

export const FINISH = Symbol('finish');

/**
 * Stands in for a WebSocket. It listens for pauses itself and sends each
 * finished stretch of speech to /api/transcribe as a WAV file. No words
 * appear while someone is talking, only a "…", then the sentence.
 */
class Chunked {
  constructor({ pause, keyterms, languages }, headers) {
    Object.assign(this, { pause, languages, headers, prompt: keyterms.join(', ') });
    this.readyState = 0;
    this.floor = 0;
    this.heard = 0;
    this.speech = [];
    this.before = [];
    this.quiet = 0;
    this.order = Promise.resolve(); // results in the order things were said
    setTimeout(() => {
      if (this.readyState !== 0) return;
      this.readyState = 1;
      this.onopen?.();
    });
  }

  send(data) {
    if (this.readyState !== 1) return;
    if (data === FINISH) return this.#cut(true);
    const voiced = this.#voiced(data);
    if (voiced && !this.speech.length) {
      this.speech.push(...this.before.splice(0)); // the start of the first word
      this.#emit({ partial: '…' });
    }
    if (this.speech.length) {
      this.speech.push(data);
      this.quiet = voiced ? 0 : this.quiet + data.length / RATE;
      if (this.quiet >= this.pause || this.speech.reduce((n, c) => n + c.length, 0) > RATE * 25) this.#cut(false);
    } else {
      this.before.push(data);
      if (this.before.length > 3) this.before.shift();
    }
  }

  close() {
    if (this.readyState === 3) return;
    this.readyState = 3;
    setTimeout(() => this.onclose?.({ code: 1000, reason: '' }));
  }

  /** Like VoiceMeter: well above the room's own background is a voice. */
  #voiced(pcm) {
    let sum = 0;
    for (let i = 0; i < pcm.length; i++) sum += pcm[i] * pcm[i];
    const level = Math.sqrt(sum / Math.max(1, pcm.length)) / 32768;
    if (this.heard++ < 10) this.floor = this.heard === 1 ? level : Math.min(this.floor, level);
    else this.floor = level < this.floor ? this.floor * 0.6 + level * 0.4 : this.floor * 0.999 + level * 0.001;
    return level > Math.max(0.01, this.floor * 3);
  }

  #cut(finishing) {
    const speech = this.speech.splice(0);
    this.quiet = 0;
    if (!speech.length) {
      if (finishing) this.order = this.order.then(() => this.#emit({ commit: '' }));
      return;
    }
    const job = this.#transcribe(wav(speech)); // starts now, reported in turn
    this.order = this.order.then(() => job).then(
      (text) => this.#emit({ commit: text }),
      (err) => this.#emit(err.fatal ? { fatal: err.message } : { problem: err.message, keep: true }),
    );
  }

  async #transcribe(audio) {
    const query = new URLSearchParams({ languages: this.languages.join(','), prompt: this.prompt });
    let reply;
    try {
      reply = await fetch(`/api/transcribe?${query}`, { method: 'POST', headers: { 'content-type': 'audio/wav', ...this.headers() }, body: audio });
    } catch {
      throw new Error(t('serverSilent'));
    }
    const body = await reply.json().catch(() => ({}));
    if (reply.ok) return body.text ?? '';
    const err = new Error(body.error ? sayError(body) : `error ${reply.status}`);
    err.fatal = reply.status === 400 || reply.status === 401;
    throw err;
  }

  #emit(event) {
    if (this.readyState === 1) this.onmessage?.({ data: event });
  }
}

function custom(session, options, attempt, lastLine, headers) {
  return {
    socket: () => new Chunked(options, headers),
    patience: 15_000, // a sentence has to upload and be transcribed before it comes back
    audio: (pcm) => pcm,
    finish: () => FINISH,
    read: (event) => [event],
  };
}

/** 16-bit mono WAV from 100 ms chunks. */
function wav(chunks) {
  const samples = chunks.reduce((n, c) => n + c.length, 0);
  const out = new DataView(new ArrayBuffer(44 + samples * 2));
  const text = (at, s) => [...s].forEach((ch, i) => out.setUint8(at + i, ch.charCodeAt(0)));
  text(0, 'RIFF'); out.setUint32(4, 36 + samples * 2, true); text(8, 'WAVE');
  text(12, 'fmt '); out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 1, true);
  out.setUint32(24, RATE, true); out.setUint32(28, RATE * 2, true); out.setUint16(32, 2, true); out.setUint16(34, 16, true);
  text(36, 'data'); out.setUint32(40, samples * 2, true);
  let at = 44;
  for (const chunk of chunks) for (const s of chunk) { out.setInt16(at, s, true); at += 2; }
  return out.buffer;
}

export const SERVICES = { scribe, soniox, deepgram, assemblyai, custom };
