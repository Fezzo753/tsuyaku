// Turning a stream of transcript text into separate, translated lines.
// No browser APIs in here, so `npm test` can check it.

export const LANGUAGES = {
  en: { label: 'English', tag: 'en', sample: 'Aa', hint: 'Press the microphone and start talking. Everything appears here in English.' },
  ja: { label: '日本語', tag: 'ja', sample: 'あ', hint: 'マイクを押して話してください。会話はすべて、こちら側に日本語で表示されます。' },
  zh: { label: '简体中文', tag: 'zh-Hans', sample: '简', hint: '按下麦克风开始说话。所有对话都会在这一侧以中文显示。' },
  'zh-Hant': { label: '繁體中文', tag: 'zh-Hant', sample: '繁', hint: '按下麥克風開始說話。所有對話都會在這一側以中文顯示。' },
  ko: { label: '한국어', tag: 'ko', sample: '가', hint: '마이크를 누르고 말씀하세요. 모든 대화가 이쪽에 한국어로 표시됩니다.' },
};

const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}ー]/gu;
const KANA = /[\p{Script=Hiragana}\p{Script=Katakana}]/u;
const HANGUL = /\p{Script=Hangul}/u;
const HAN = /\p{Script=Han}/u;
const WORD = /[\p{Script=Latin}\d][\p{Script=Latin}\d'’-]*/gu;

const count = (text, re) => (text.match(re) || []).length;

/** Which side of the pair (0 or 1) a piece of speech belongs to. */
export function detectSide(text, pair, fallback = 0) {
  const cjk = count(text, CJK);
  const words = count(text, WORD);
  if (!cjk && !/\p{Script=Latin}/u.test(text)) return fallback;

  const asian = pair.map((code) => code !== 'en');
  if (asian[0] !== asian[1]) {
    // One side is English. Two characters weigh about as much as one word, so
    // "Claude Codeを使ってます" is Japanese and "I said ありがとう to her" is English.
    const english = words > cjk / 2;
    return asian[0] === english ? 1 : 0;
  }
  // Both sides are Asian languages: go by the script only one of them uses.
  const fits = (code) => {
    if (code === 'ko') return HANGUL.test(text);
    if (code === 'ja') return KANA.test(text);
    return HAN.test(text) && !KANA.test(text) && !HANGUL.test(text);
  };
  if (fits(pair[0])) return 0;
  if (fits(pair[1])) return 1;
  return fallback;
}

const END = /(?:[。！？｡]+|[!?]+(?=\s|$|[^\x00-\x7F])|\.+(?=\s|$|["'”’)]|[^\x00-\x7F]))["'”’)」』）]*\s*/gu;
const ABBREVIATIONS = new Set(['mr', 'mrs', 'ms', 'dr', 'prof', 'st', 'vs', 'no', 'approx', 'e.g', 'i.e', 'a.m', 'p.m', 'u.s', 'u.k']);

/** Split into sentences. Joining the pieces gives the text back, spaces and all. */
export function splitSentences(text) {
  // "Yeah. OK. So tomorrow…" reads and translates better as one line than three.
  const lines = [];
  for (const piece of sentences(text)) {
    const last = lines.at(-1);
    if (last !== undefined && isShort(last) && sameScript(last, piece)) lines[lines.length - 1] = last + piece;
    else lines.push(piece);
  }
  return lines.filter((line) => key(line));
}

/**
 * When both phones hear both people, each keeps only its own speaker's words:
 * the sentences in its own language. The other phone keeps the rest.
 */
export function ownSpeech(text, pair, side) {
  return sentences(text).filter((piece) => detectSide(piece, pair, side) === side).join('');
}

function sentences(text) {
  const pieces = [];
  let start = 0;
  for (const match of text.matchAll(END)) {
    const end = match.index + match[0].length;
    if (match[0][0] === '.') {
      const word = text.slice(start, match.index).match(/[\p{L}.]+$/u)?.[0].toLowerCase() || '';
      const isInitial = /^\p{Script=Latin}$/u.test(word) && word !== 'i';
      if (ABBREVIATIONS.has(word) || isInitial || /^\p{Ll}/u.test(text.slice(end))) continue;
    }
    pieces.push(text.slice(start, end));
    start = end;
  }
  if (text.slice(start).trim()) pieces.push(text.slice(start));
  return pieces;
}

const isShort = (text) => text.trim().length + count(text, CJK) * 1.5 < 18;
const sameScript = (a, b) => (count(a, CJK) > 0) === (count(b, CJK) > 0);

/** What a line says, ignoring case, spaces and punctuation. Empty if it says nothing. */
export function key(text) {
  return text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
}

/**
 * Match new sentences against the lines already on screen, so that a line
 * whose words didn't change keeps its translation.
 * Returns the lines in their new order; `make(text, i)` creates the missing ones.
 */
export function reconcile(lines, sentences, make) {
  const unused = [...lines];
  return sentences.map((sentence, i) => {
    const text = sentence.trim();
    const at = unused.findIndex((line) => key(line.text) === key(text));
    if (at < 0) return make(text, i);
    const [line] = unused.splice(at, 1);
    line.text = text;
    return line;
  });
}

/**
 * Follows one segment of speech, from the first guess to the final text.
 *
 * Scribe finalizes text when the speaker pauses. Someone who talks for thirty
 * seconds straight would see no translation until the end, so a sentence also
 * counts as finished once more words follow it and it has stayed the same
 * between two updates. If the final text differs, the line is redone.
 *
 * make(text, startedAt) gets the time each sentence's first words appeared,
 * which is what puts two people's lines in the order they were said.
 */
export class Segment {
  constructor(make) {
    this.make = make;
    this.lines = [];
    this.seen = new Set();
    this.started = [];
  }

  #note(count) {
    while (this.started.length < count) this.started.push(Date.now());
  }

  #make = (text, i) => this.make(text, this.started[i] ?? Date.now());

  /** Provisional text. Returns whatever isn't a finished line yet. */
  update(text) {
    const pieces = splitSentences(text);
    this.#note(pieces.length);
    const candidates = pieces.slice(0, -1);
    let stable = 0;
    while (stable < candidates.length && this.seen.has(key(candidates[stable]))) stable++;
    this.seen = new Set(candidates.map(key));
    if (stable >= this.lines.length) this.lines = reconcile(this.lines, candidates.slice(0, stable), this.#make);
    return pieces.slice(this.lines.length).join('').trim();
  }

  /** Final text. */
  finish(text) {
    const pieces = splitSentences(text);
    this.#note(pieces.length);
    if (pieces.length) this.lines = reconcile(this.lines, pieces, this.#make);
  }
}

/** "Kenji = ケンジ" and plain names, as the word list Scribe listens for. */
export function keyterms(terms) {
  const list = [];
  let total = 0;
  for (const term of terms.split(/[\n=]/).map((t) => t.trim()).filter(Boolean)) {
    if (list.includes(term)) continue;
    total += term.length;
    if (list.length === 100 || total > 1000) break; // Scribe's limits
    list.push(term);
  }
  return list;
}
