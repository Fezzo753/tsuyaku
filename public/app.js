import { Listener } from './listener.js';
import { LANGUAGES, Segment, detectSide, key, keyterms, ownSpeech } from './text.js';
import { Link } from './room.js';
import { WORDS, around, deviceLanguage, language, sayError, setLanguage, t } from './words.js';

// A guest gets here by scanning a code: /join#code.theirLanguage.hostLanguage
const joining = location.pathname === '/join' ? location.hash.slice(1).split('.') : null;

const root = document.documentElement;
const $ = (id) => document.getElementById(id);
const sides = [...document.querySelectorAll('.side')];

// Settings and the current conversation survive a refresh.
const shelf = joining ? 'tsuyaku.guest' : 'tsuyaku';
const store = {
  get(name, fallback) {
    try { return JSON.parse(localStorage.getItem(`${shelf}.${name}`)) ?? fallback; } catch { return fallback; }
  },
  set(name, value) {
    try { localStorage.setItem(`${shelf}.${name}`, JSON.stringify(value)); } catch { /* private window or full: carry on without */ }
  },
};

// What the Display panel controls, as it starts and as Reset puts it back.
const LOOK = {
  view: 'both', // both, a, b or lines
  swapped: false, flip: false, translationFirst: false,
  theme: 'navy', size: 1, leading: 1, gap: 1, bold: true, liveWords: true,
};
const settings = {
  pair: ['en', 'ja'], ui: '', service: '', deviceId: '', model: '', politeness: 'polite', pause: 1, terms: '',
  ...LOOK, custom: null,
  ...store.get('settings', {}),
};
const saveSettings = () => store.set('settings', settings);

// Set during a two-device session:
// { code, mode, link, me: 0 host or 1 guest, pair: [host's language, guest's], view, swapped, … }
let room = null;
const currentPair = () => room?.pair ?? settings.pair;

/* ---------- Lines: one spoken sentence and its translation ---------- */

let lines = [];                     // finished, in the order they were said
let segment = new Segment(newLine); // being spoken now
const everyLine = () => [...lines, ...segment.lines];
// Linked, both phones tell the time by the session's server, so their lines sort together.
const now = (local = Date.now()) => local + (room?.clock ?? 0);

/** Into the finished lines, by when it was said. Two people can overlap, and lines take a moment to cross. */
function place(line) {
  let i = lines.length;
  while (i > 0 && lines[i - 1].at > line.at) i--;
  lines.splice(i, 0, line);
}

function newLine(text, startedAt) {
  const last = everyLine().at(-1);
  return {
    id: crypto.randomUUID?.() ?? String(Math.random()),
    at: now(startedAt),
    side: room ? room.me : detectSide(text, settings.pair, last?.side ?? 0),
    pair: [...currentPair()],
    code: room?.code,
    text,
    out: '',
    state: 'new', // new → waiting → done | failed
  };
}

// In person with both microphones on, each phone also hears the other person.
// It keeps only what's in its own speaker's language.
const heard = (text) => (room?.mode === 'open' ? ownSpeech(text, room.pair, room.me) : text);
const showsTalking = () => room && room.mode !== 'person'; // hold to talk says so itself

function onPartial(raw) {
  const text = heard(raw);
  if (showsTalking() && text.trim() && !room.talking) room.talking = room.link.sendNow({ t: 'talk', on: true });
  const before = segment.lines;
  // No words yet, only a sign that someone is talking: the custom service's "…".
  const rest = key(text) ? segment.update(text) : text.trim();
  afterSegmentChange(before, rest);
}

function onCommit(raw) {
  const text = heard(raw);
  if (showsTalking() && room.talking) room.talking = !room.link.sendNow({ t: 'talk', on: false });
  const before = segment.lines;
  segment.finish(text);
  const finished = segment.lines;
  finished.forEach(place);
  segment = new Segment(newLine);
  afterSegmentChange(before, '', finished);
  if (finished.length) saveLines();
}

function afterSegmentChange(before, rest, now = segment.lines) {
  for (const line of before) if (!now.includes(line)) line.abort?.abort();
  keepingPlace(() => { layOut(); showLive(rest); });
  if (room) shareLines(before, now);
  for (const line of now) if (line.state === 'new') translate(line);
}

async function translate(line) {
  line.abort?.abort();
  const abort = new AbortController();
  line.abort = abort;
  line.state = 'waiting';
  line.problem = '';
  paint(line);
  if (room?.me === 1) return; // the host's phone translates for both

  const all = everyLine();
  const context = all.slice(0, Math.max(0, all.indexOf(line))).slice(-6)
    .map((l) => ({ from: l.pair[l.side], text: l.text, out: l.state === 'done' ? l.out : '' }));
  try {
    const reply = await fetch('/api/translate', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      signal: abort.signal,
      body: JSON.stringify({
        text: line.text,
        from: line.pair[line.side],
        to: line.pair[1 - line.side],
        context,
        terms: settings.terms,
        politeness: settings.politeness,
        model: settings.model,
      }),
    });
    if (reply.status === 401) return location.reload(); // signed out: shows the sign-in page
    if (!reply.ok) throw new Error(sayError(await reply.json()));
    let out = '';
    let finished = false;
    for await (const msg of jsonLines(reply.body)) {
      if (msg.error) throw new Error(sayError(msg));
      if (msg.done) finished = true;
      if (msg.text) {
        out += msg.text;
        line.out = out.trimStart();
        keepingPlace(() => paint(line));
        shareTranslation(line);
      }
    }
    if (!finished) throw new Error(t('interrupted'));
    line.out = line.out.trim();
    line.state = 'done';
  } catch (err) {
    if (abort.signal.aborted) return;
    line.state = 'failed';
    line.out = '';
    line.problem = err instanceof TypeError ? t('serverSilent') : err.message;
  }
  keepingPlace(() => paint(line));
  shareTranslation(line);
  saveLines();
}

async function* jsonLines(body) {
  const reader = body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    buffer += value;
    const parts = buffer.split('\n');
    buffer = parts.pop();
    for (const part of parts) if (part) yield JSON.parse(part);
  }
}

/* ---------- Drawing ---------- */

const cells = new Map(); // line → [cell on side a, cell on side b]
const lineOf = new WeakMap(); // and back again
// What each line and cell last looked like on screen. Redrawing text that hasn't
// changed still makes the browser lay it all out again, which in a long
// conversation is most of the work a busy page does.
const painted = new WeakMap(); // line → what was drawn
const rows = new WeakMap(); // cell → its grid row
// Only the latest lines are on the page, however long the conversation, so
// keeping it up to date costs the same at line 2,000 as at line 20. Scrolling
// up to the top brings in earlier ones.
const PAGE = 120;
let shownCount = PAGE;
const viewNow = () => (room ?? settings).view;
/** In the line-by-line view: does this side's cell come first? The original does, unless asked otherwise. */
const isFirst = (line, s) => (s === line.side) !== settings.translationFirst;
const live = document.createElement('p');
live.className = 'cell live';
live.ariaHidden = 'true';
// With one language showing, this stands in for words being spoken in the other.
const unseen = document.createElement('p');
unseen.className = 'cell waiting unseen';
unseen.ariaHidden = 'true';

/** Put every line's cells in order, adding and removing as needed. */
function layOut() {
  const all = everyLine().slice(-shownCount);
  const current = new Set(all);
  for (const [line, pair] of cells) {
    if (current.has(line)) continue;
    pair.forEach((cell) => cell.remove());
    cells.delete(line);
    painted.delete(line);
  }
  // Row 1 is empty space. Line by line, each line takes two rows.
  const stacked = viewNow() === 'lines';
  all.forEach((line, i) => {
    if (!cells.has(line)) {
      const pair = [document.createElement('div'), document.createElement('div')];
      pair.forEach((cell) => lineOf.set(cell, line));
      cells.set(line, pair);
      painted.delete(line);
    }
    cells.get(line).forEach((cell, s) => {
      if (sides[s].children[i] !== cell) sides[s].insertBefore(cell, sides[s].children[i] ?? null);
      const row = stacked ? 2 + 2 * i + (isFirst(line, s) ? 0 : 1) : i + 2;
      if (rows.get(cell) !== row) {
        cell.style.gridRow = row;
        rows.set(cell, row);
      }
    });
    paint(line);
  });
  const end = stacked ? 2 + 2 * all.length : all.length + 2;
  live.style.gridRow = end;
  unseen.style.gridRow = stacked ? end + 1 : end;
  showHints();
}

function paint(line) {
  const pair = cells.get(line);
  if (!pair) return;
  const look = [line.text, line.out, line.state, line.problem, line.reveal, line.side, line.pair, settings.translationFirst, room?.me].join('\u0001');
  if (painted.get(line) === look) return;
  painted.set(line, look);
  const said = pair[line.side];
  const told = pair[1 - line.side];
  const from = `from-${'ab'[line.side]}`;
  const place = (s) => (isFirst(line, s) ? 'first' : 'second');
  said.className = `cell said ${from} ${place(line.side)}`;
  said.lang = LANGUAGES[line.pair[line.side]].tag;
  said.textContent = line.text;

  const waiting = line.state === 'waiting' && !line.out;
  told.className = `cell told ${from} ${place(1 - line.side)}${waiting ? ' waiting' : ''}`;
  told.lang = LANGUAGES[line.pair[1 - line.side]].tag;
  if (line.state === 'failed') {
    const problem = document.createElement('span');
    problem.className = 'problem';
    problem.lang = LANGUAGES[language()].tag;
    if (room?.me === 1) {
      problem.append(t('failed'));
    } else {
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.textContent = t('tryAgain');
      retry.onclick = () => translate(line);
      problem.append(`${t('failed')} ${line.problem} `, document.createElement('br'), retry);
    }
    told.replaceChildren(problem);
  } else {
    told.textContent = line.out;
  }
  // Tapped, with one language showing: the other language underneath.
  if (line.reveal) {
    addOther(said, line.out, told.lang);
    if (line.state !== 'failed') addOther(told, line.text, said.lang);
  }
}

function addOther(cell, text, lang) {
  if (!text) return;
  const other = document.createElement('span');
  other.className = 'other';
  other.lang = lang;
  other.textContent = text;
  cell.append(other);
}

/* Tapping a line. With one language showing, it shows the line in the other
   language. Split, it lights up the matching line on the other side, and on a
   phone, where each half scrolls by itself, brings it into view. */
let picked = null;
$('talk').addEventListener('click', (e) => {
  if (e.target.closest('button') || String(getSelection()).trim()) return;
  const cell = e.target.closest('.cell');
  const line = cell && lineOf.get(cell);
  if (!line || !cells.has(line)) return;
  const view = viewNow();
  if (view === 'a' || view === 'b') {
    line.reveal = !line.reveal;
    keepingPlace(() => paint(line));
  } else if (view === 'both') {
    pick(line, cell);
  }
});

function pick(line, cell) {
  if (picked) unpick();
  const pair = cells.get(line);
  const other = pair[1 - pair.indexOf(cell)];
  const pane = other.parentElement;
  const separate = getComputedStyle(pane).overflowY === 'auto';
  const following = separate && atNewest(pane);
  pair.forEach((c) => c.setAttribute('data-picked', ''));
  if (separate) other.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  picked = { pair, pane, following, timer: setTimeout(unpick, 3000) };
}
function unpick() {
  clearTimeout(picked.timer);
  picked.pair.forEach((c) => c.removeAttribute('data-picked'));
  if (picked.following) showNewest(picked.pane); // back to following the conversation
  picked = null;
}

/** The words still being spoken, and a sign of any being spoken out of sight. */
let liveText = '';
function showLive(text = liveText) {
  liveText = text;
  const side = room ? room.me : detectSide(text, settings.pair, everyLine().at(-1)?.side ?? 0);
  if (text) {
    live.textContent = text;
    live.lang = LANGUAGES[currentPair()[side]].tag;
    if (sides[side].lastElementChild !== live) sides[side].append(live);
  } else {
    live.remove();
  }
  // Out of sight means in the hidden language, or into the other phone.
  const waiting = room?.theyTalk ? sides[room.me] : text ? sides[1 - side] : null;
  if (!waiting) unseen.remove();
  else if (waiting.lastElementChild !== unseen) waiting.append(unseen);
  showHints();
}

function showHints() {
  document.querySelectorAll('.hint').forEach((el) => el.remove());
  if (cells.size || live.isConnected || unseen.isConnected) return;
  sides.forEach((side, s) => {
    const code = currentPair()[s];
    const { tag, hint } = LANGUAGES[code];
    const el = document.createElement('p');
    el.className = 'cell hint';
    el.lang = tag;
    el.textContent = room ? WORDS[code][micWord()] : hint;
    el.style.gridRow = viewNow() === 'lines' ? 2 + s : 2;
    side.append(el);
  });
}

/** Follow the newest line, unless someone has scrolled up to reread. */
const scrollers = [$('talk'), ...sides];
const atNewest = (el) => el.scrollHeight - el.scrollTop - el.clientHeight < 80;
const showNewest = (el) => { el.scrollTop = el.scrollHeight; };
function keepingPlace(draw) {
  const followers = scrollers.filter(atNewest);
  // Back at the newest line everywhere: earlier lines brought in by scrolling up can go again.
  if (shownCount > PAGE && scrollers.every((el) => !el.clientHeight || followers.includes(el))) shownCount = PAGE;
  draw();
  followers.forEach(showNewest);
}
// Turning the phone round changes the page before any code can look, so keep note as people scroll.
const reading = new Set();
for (const el of scrollers) {
  el.addEventListener('scroll', () => {
    if (atNewest(el)) reading.delete(el); else reading.add(el);
    if (el.scrollTop < 300 && everyLine().length > shownCount) showEarlier();
  }, { passive: true });
}

/** Bring in earlier lines above, without moving what's in view. */
function showEarlier() {
  const before = scrollers.map((el) => [el, el.scrollHeight, atNewest(el)]);
  shownCount += PAGE;
  layOut();
  for (const [el, height, newest] of before) {
    if (newest) showNewest(el);
    else el.scrollTop += el.scrollHeight - height;
  }
}
window.addEventListener('resize', () => scrollers.filter((el) => !reading.has(el)).forEach(showNewest));

/* ---------- Listening ---------- */

let state = 'stopped';
let wakeLock = null;

function setStatus(message = '', isProblem = false) {
  keepingPlace(() => {
    $('status').textContent = message;
    $('status').hidden = !message;
    $('status').classList.toggle('problem', isProblem);
  });
}

const listener = new Listener({
  partial: onPartial,
  commit: onCommit,
  level(level) {
    // Speech sits around 0.02 to 0.2. The square root spreads that over the ring.
    $('mic').style.setProperty('--level', Math.min(1, Math.sqrt(level) * 1.8).toFixed(2));
  },
  notice(message) {
    setStatus(message);
    console.warn(message);
    setTimeout(() => { if ($('status').textContent === message) setStatus(); }, 8000);
  },
  headers: () => (room?.me === 1 ? { 'x-room': room.code } : {}),
  signedOut() {
    if (room?.me === 1) roomStatus(); // the host has gone: they may come back
    else location.reload(); // shows the sign-in page
  },
  state(next, message, cause) {
    // A "listening" that follows a notice shouldn't wipe the notice.
    const noticeShowing = next === 'listening' && state === 'connecting' && !$('status').hidden;
    state = next;
    document.body.className = next;
    const on = next !== 'stopped';
    if (room) {
      if (next === 'stopped') $('mic').style.setProperty('--level', 0);
      if (next === 'stopped' && message) {
        stopTalking();
        setStatus(room.me === 1 ? words()[cause] ?? message : message, true);
      } else if (next === 'reconnecting') setStatus(words().reconnecting);
      else roomStatus();
      if (!on) showLive('');
      return;
    }
    $('mic').ariaLabel = t(on ? 'stopListening' : 'startListening');
    if (next === 'reconnecting') setStatus(t('reconnectingTalk', message));
    else if (next === 'stopped' && message) setStatus(message, true);
    else if (!noticeShowing) setStatus();
    if (!on) showLive('');
    keepAwake(on);
  },
});

function startListening() {
  if (config.loaded && !config.services.length) return setStatus(configProblem(), true);
  setStatus();
  if (session?.ended) beginSession('one');
  return listener.start(sessionOptions());
}
const sessionOptions = () => ({
  // In a two-device session, both phones use the host's choice.
  service: room ? room.service ?? 'scribe' : settings.service || config.services[0]?.id || 'scribe',
  deviceId: settings.deviceId,
  pause: settings.pause,
  keyterms: keyterms(settings.terms),
  onCall: room?.mode === 'remote',
  // Own phone, own language. Both when both microphones stay on, so the other person comes out in their own script.
  languages: room ? [room.pair[room.me], ...(room.mode === 'open' ? [room.pair[1 - room.me]] : [])] : [...settings.pair],
});
/** Scribe fixes these when a session opens, so a change means opening a new one. */
async function changeSession(change) {
  const before = JSON.stringify(sessionOptions());
  change();
  saveSettings();
  if (room || !listener.active || before === JSON.stringify(sessionOptions())) return;
  await listener.stop();
  startListening();
}
const toggle = () => (listener.active ? listener.stop() : startListening());

async function keepAwake(on) {
  try {
    if (on) wakeLock ??= await navigator.wakeLock?.request('screen');
    else { await wakeLock?.release(); wakeLock = null; }
  } catch { wakeLock = null; }
}
document.addEventListener('visibilitychange', () => {
  // The system drops the lock whenever the page is hidden.
  wakeLock = null;
  if (document.visibilityState === 'hidden') upload();
  else startAfreshIfStale();
  if (document.visibilityState !== 'visible' || !(room || listener.active)) return;
  keepAwake(true);
  listener.wake();
});

const byHand = () => room?.mode === 'person'; // hold to talk
const micWord = () => ({ person: 'hold', open: 'open' })[room.mode] ?? 'tap';
$('mic').onclick = () => { if (!byHand()) toggle(); };
document.addEventListener('keydown', (e) => {
  if (e.code !== 'Space' || document.querySelector('dialog[open]')) return;
  if (e.target.closest('button, select, input, textarea') && !(byHand() && e.target === $('mic'))) return;
  e.preventDefault();
  if (e.repeat) return;
  if (byHand()) pressMic();
  else toggle();
});
document.addEventListener('keyup', (e) => {
  if (e.code !== 'Space' || !byHand()) return;
  if (e.target === $('mic')) e.preventDefault();
  letGoMic();
});

/* ---------- Display ---------- */

const night = matchMedia('(prefers-color-scheme: dark)');
night.addEventListener?.('change', () => showDisplay());
const narrow = matchMedia('(max-width: 720px)');
const CUSTOM = { aBg: '--a-bg', aText: '--a-text', bBg: '--b-bg', bText: '--b-text', accent: '--accent' };
const percent = (n) => `${Math.round(n * 100)}%`;
let laidOut = '';

/** Put the display settings on screen. Style.css does the rest from these class names and variables. */
function showDisplay() {
  const s = settings;
  const { view, swapped } = room ?? s; // each linked phone starts in its owner's language
  const theme = s.theme === 'auto' ? (night.matches ? 'dark' : 'navy') : s.theme;
  const custom = theme === 'custom' && s.custom;
  keepingPlace(() => {
    root.classList.toggle('only-a', view === 'a');
    root.classList.toggle('only-b', view === 'b');
    root.classList.toggle('lines', view === 'lines');
    root.classList.toggle('column', view !== 'both');
    root.classList.toggle('swapped', view === 'both' && swapped);
    root.classList.toggle('flip', view === 'both' && s.flip);
    root.classList.toggle('no-bold', !s.bold);
    root.classList.toggle('no-live', !s.liveWords);
    root.dataset.theme = custom ? 'custom' : theme === 'custom' ? 'navy' : theme;
    for (const [key, name] of Object.entries(CUSTOM)) {
      if (custom) root.style.setProperty(name, custom[key]);
      else root.style.removeProperty(name);
    }
    // The clock on an iPhone is white, so the strip behind it takes the darkest colour.
    if (custom) root.style.setProperty('--bar', Object.values(custom).sort((x, y) => luminance(x) - luminance(y))[0]);
    else root.style.removeProperty('--bar');
    root.style.colorScheme = custom ? (luminance(custom.aBg) < 0.2 ? 'dark' : 'light') : '';
    root.style.setProperty('--size', s.size);
    root.style.setProperty('--leading', s.leading);
    root.style.setProperty('--gap', s.gap);
    const layout = `${view} ${s.translationFirst}`;
    if (layout !== laidOut) { laidOut = layout; layOut(); }
  });
  // The browser's own bar, on phones that colour it, matches the top of the page.
  const top = getComputedStyle(root).getPropertyValue(narrow.matches && view === 'both' ? '--two-bg' : '--one-bg').trim();
  document.querySelector('meta[name=theme-color]').content = top || '#16225a';

  document.querySelector(`[name=view][value=${view}]`).checked = true;
  document.querySelector(`[name=theme][value=${s.theme}]`).checked = true;
  for (const [id, value] of [['size', s.size], ['leading', s.leading], ['gap', s.gap]]) {
    $(id).value = value;
    $(`${id}-value`).textContent = percent(value);
  }
  $('first').checked = s.translationFirst;
  $('flip').checked = s.flip;
  $('bold').checked = s.bold;
  $('live-words').checked = s.liveWords;
  showColours();

  const other = LANGUAGES[currentPair()[view === 'a' ? 1 : 0]].label;
  $('swap').title = { both: t('swapSides'), lines: t('swapOrder') }[view] ?? t('showLanguage', other);
  $('swap').ariaLabel = $('swap').title;
}

function changeDisplay({ view, swapped, ...rest }) {
  const look = room ?? settings;
  look.view = view ?? look.view;
  look.swapped = swapped ?? look.swapped;
  Object.assign(settings, rest);
  saveSettings();
  showDisplay();
}

// Split, swap exchanges the sides. With one language showing, it shows the other.
// Line by line, it puts the translation first, or back second.
$('swap').onclick = () => {
  const { view, swapped } = room ?? settings;
  if (view === 'both') changeDisplay({ swapped: !swapped });
  else if (view === 'lines') changeDisplay({ translationFirst: !settings.translationFirst });
  else changeDisplay({ view: view === 'a' ? 'b' : 'a' });
};
document.querySelectorAll('[name=view]').forEach((radio) => { radio.onchange = () => changeDisplay({ view: radio.value }); });
for (const id of ['size', 'leading', 'gap']) $(id).oninput = () => changeDisplay({ [id]: Number($(id).value) });
$('first').onchange = () => changeDisplay({ translationFirst: $('first').checked });
$('flip').onchange = () => changeDisplay({ flip: $('flip').checked });
$('bold').onchange = () => changeDisplay({ bold: $('bold').checked });
$('live-words').onchange = () => changeDisplay({ liveWords: $('live-words').checked });
$('reset-display').onclick = () => changeDisplay({ ...LOOK, view: room ? 'ab'[room.me] : LOOK.view });

/* Colours */

document.querySelectorAll('[name=theme]').forEach((radio) => {
  radio.onchange = () => {
    // Custom starts from whatever is showing now.
    const custom = settings.custom ?? Object.fromEntries(
      Object.entries(CUSTOM).map(([key, name]) => [key, hex(getComputedStyle(root).getPropertyValue(name))]),
    );
    changeDisplay({ theme: radio.value, custom });
  };
});
document.querySelectorAll('[data-colour]').forEach((input) => {
  input.oninput = () => changeDisplay({ custom: { ...settings.custom, [input.dataset.colour]: input.value } });
});

function showColours() {
  const custom = settings.custom;
  $('custom-colours').hidden = settings.theme !== 'custom';
  if (custom) {
    for (const [key, name] of Object.entries(CUSTOM)) $('custom-swatch').style.setProperty(name, custom[key]);
    document.querySelectorAll('[data-colour]').forEach((input) => { input.value = custom[input.dataset.colour]; });
  }
  const hard = settings.theme === 'custom' && custom && Math.min(contrast(custom.aText, custom.aBg), contrast(custom.bText, custom.bBg)) < 4.5;
  $('hard').hidden = !hard;
}

/** #abc, #aabbcc or rgb(…) as #aabbcc, which is all a colour picker takes. */
function hex(colour) {
  const c = colour.trim();
  if (/^#[\da-f]{6}$/i.test(c)) return c.toLowerCase();
  if (/^#[\da-f]{3}$/i.test(c)) return `#${[...c.slice(1)].map((d) => d + d).join('')}`.toLowerCase();
  const rgb = c.match(/\d+/g);
  return rgb ? `#${rgb.slice(0, 3).map((n) => Number(n).toString(16).padStart(2, '0')).join('')}` : '#000000';
}
function luminance(colour) {
  const value = hex(colour);
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(value.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
/** WCAG contrast ratio: 4.5 or more reads comfortably. */
function contrast(x, y) {
  const [light, dark] = [luminance(x), luminance(y)].sort((p, q) => q - p);
  return (light + 0.05) / (dark + 0.05);
}

/* Tabs */

const tabs = [...document.querySelectorAll('#display [role=tab]')];
function openTab(tab) {
  for (const t of tabs) {
    const on = t === tab;
    t.setAttribute('aria-selected', String(on));
    t.tabIndex = on ? 0 : -1;
    $(t.getAttribute('aria-controls')).hidden = !on;
  }
}
tabs.forEach((tab, i) => {
  tab.onclick = () => openTab(tab);
  tab.onkeydown = (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const next = tabs[(i + step + tabs.length) % tabs.length];
    openTab(next);
    next.focus();
  };
});

/** The whole app in one language: the owner's choice, or the guest's language. */
function speak(lang) {
  setLanguage(lang);
  root.lang = LANGUAGES[language()].tag;
  for (const el of document.querySelectorAll('[data-t]')) el.textContent = t(el.dataset.t);
  for (const el of document.querySelectorAll('[data-t-label]')) el.ariaLabel = t(el.dataset.tLabel);
  $('or-open').replaceChildren(...around('orOpen', 'address', make('b', { id: 'join-where', textContent: `${location.host}/join` })));
  const [a, b] = currentPair().map((code) => LANGUAGES[code].label);
  document.querySelectorAll('[data-colour]').forEach((input) => {
    const key = input.dataset.colour;
    input.ariaLabel = key === 'accent' ? t('microphone') : `${key[0] === 'a' ? a : b}: ${t(key.endsWith('Bg') ? 'background' : 'textColour')}`;
  });
  $('fill').textContent = t(document.fullscreenElement ? 'showBars' : 'hideBars');
  $('mic').ariaLabel = room ? t(micWord()) : t(listener.active ? 'stopListening' : 'startListening');
  showPause();
  if (config.loaded) { showModels(); showServices(); }
  showDisplay();
}

$('fill').hidden = !document.fullscreenEnabled; // iPhones can't, but the home-screen app has no bars anyway
$('fill').onclick = () => {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen().catch(() => {});
};
document.addEventListener('fullscreenchange', () => {
  $('fill').textContent = t(document.fullscreenElement ? 'showBars' : 'hideBars');
});

/* ---------- What the server offers ---------- */

let config = { loaded: false, services: [], models: [], problem: '' };
let loading = null; // so that two callers share one attempt
const loadConfig = () => (loading ??= askServer().finally(() => { loading = null; }));

/** Asks which keys are set up. A hiccup here must not break the page, so it tries again. */
async function askServer() {
  for (let attempt = 0; !config.loaded && attempt < 4; attempt++) {
    if (attempt) await new Promise((r) => setTimeout(r, 700 * attempt));
    try {
      const reply = await fetch('/api/config');
      // Just after a key changes, some servers can still be running the old setup.
      if (reply.ok) config = { ...(await reply.json()), loaded: true };
    } catch { /* offline for a moment */ }
  }
  showModels();
  showServices();
  $('two-devices').hidden = !config.rooms;
  if (!config.loaded) setStatus(t('cantReachServer'), true);
  else if (config.problem) setStatus(configProblem(), true);
}

/** A key that isn't set up yet, in the reader's language. */
function configProblem() {
  return sayError({ error: config.problem, code: config.missing && 'missingKey', who: config.missing, local: config.local });
}

function showServices() {
  const { services, loaded } = config;
  const empty = t(loaded ? 'noTranscriptionKey' : 'cantLoadList');
  const named = ({ id, label, model }) => new Option(label || `${t('custom')}: ${model}`, id);
  $('service').replaceChildren(...(services.length ? services.map(named) : [new Option(empty, '')]));
  if (services.length && !services.some((s) => s.id === settings.service)) settings.service = services[0].id;
  $('service').value = services.length ? settings.service : '';
  $('custom-note').hidden = $('service').value !== 'custom';
}
$('service').onchange = () => { $('custom-note').hidden = $('service').value !== 'custom'; };

function showModels() {
  const { models, loaded } = config;
  const empty = t(loaded ? 'noTranslationKey' : 'cantLoadList');
  $('model').replaceChildren(...(models.length ? models.map(({ id, label }) => new Option(label, id)) : [new Option(empty, '')]));
  if (models.length && !models.some((m) => m.id === settings.model)) settings.model = models[0].id;
  $('model').value = models.length ? settings.model : '';
}

/* ---------- Languages, saving, settings ---------- */

const langSelects = [$('lang-a'), $('lang-b')];
for (const [s, select] of langSelects.entries()) {
  for (const [code, { label, tag }] of Object.entries(LANGUAGES)) {
    const option = new Option(label, code);
    option.lang = tag;
    select.add(option);
  }
  select.onchange = () => {
    changeSession(() => {
      // Choosing the other side's language swaps the two.
      if (select.value === settings.pair[1 - s]) settings.pair.reverse();
      else settings.pair[s] = select.value;
    });
    showPair();
    showDisplay();
  };
}
function showPair() {
  langSelects.forEach((select, s) => { select.value = currentPair()[s]; select.disabled = Boolean(room); });
  sides.forEach((side, s) => {
    const { label, sample, tag } = LANGUAGES[currentPair()[s]];
    side.ariaLabel = label;
    const choice = document.querySelector(`[name=view][value=${'ab'[s]}]`).parentElement;
    choice.lang = tag;
    choice.querySelector('.thumb').textContent = sample;
    choice.querySelector('.name').textContent = label;
    // The previews of the line-by-line view and the colours use both languages.
    for (const el of document.querySelectorAll(`.thumb-lines i:nth-child(${s + 1}), .swatch i:nth-child(${s + 1})`)) {
      el.textContent = sample;
      el.lang = tag;
    }
    $(`colour-${'ab'[s]}-name`).textContent = label;
    $(`colour-${'ab'[s]}-name`).lang = tag;
  });
  showHints();
}

$('open-settings').onclick = async () => {
  if (config.models.length && config.services.length) { showModels(); showServices(); }
  else { // keys may have been added since the page opened
    config.loaded = false;
    $('model').replaceChildren(new Option(t('loading'), ''));
    $('service').replaceChildren(new Option(t('loading'), ''));
    loadConfig();
  }
  $('ui').value = language();
  $('politeness').value = settings.politeness;
  $('pause').value = settings.pause;
  $('terms').value = settings.terms;
  showPause();
  $('settings').showModal();

  const devices = (await navigator.mediaDevices?.enumerateDevices().catch(() => [])) ?? [];
  // Names stay hidden until the microphone has been allowed once.
  const mics = devices.filter((d) => d.kind === 'audioinput' && d.label && !['default', 'communications'].includes(d.deviceId));
  $('device').replaceChildren(new Option(t('defaultMic'), ''), ...mics.map((d) => new Option(d.label, d.deviceId)));
  $('device').value = settings.deviceId;
  if ($('device').selectedIndex < 0) $('device').value = '';
};

function showPause() { $('pause-value').textContent = t('seconds', Number($('pause').value || settings.pause).toFixed(1)); }
$('pause').oninput = showPause;

// The app's own language. Unless chosen, the device's.
for (const [code, { label, tag }] of Object.entries(LANGUAGES)) {
  const option = new Option(label, code);
  option.lang = tag;
  $('ui').add(option);
}
$('ui').onchange = () => {
  settings.ui = $('ui').value;
  saveSettings();
  speak(settings.ui);
};

$('settings').addEventListener('close', () => {
  changeSession(() => Object.assign(settings, {
    service: $('service').value || settings.service,
    deviceId: $('device').value,
    model: $('model').value || settings.model,
    politeness: $('politeness').value,
    pause: Number($('pause').value),
    terms: $('terms').value.trim(),
  }));
});
// A click on the backdrop closes it.
$('settings').addEventListener('click', (e) => { if (e.target === $('settings')) $('settings').close(); });

/* ---------- Two devices ---------- */

// Both phones hold the same lines, on the same sides: the host's speech is side
// 0 and the guest's side 1. Each shows its owner's language unless told otherwise.

const words = () => WORDS[language()];

function deviceId() {
  let id = store.get('device', '');
  if (!id) {
    id = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
    store.set('device', id);
  }
  return id;
}

async function enterRoom({ code, me, langs, mode, service }) {
  if (listener.active) await listener.stop();
  room = {
    code, me, mode, service, pair: langs, view: 'ab'[me], swapped: false,
    here: [me === 0, me === 1], offline: false,
    talking: false, claiming: false, locked: false, theyTalk: false,
  };
  root.classList.add('linked', mode);
  $('mic').ariaLabel = t(micWord());
  showPair();
  showDisplay();
  keepAwake(true);
  room.link = new Link({
    code, device: deviceId(), lang: langs[me],
    on: {
      hello: onHello,
      here: onHere,
      talk: onTalk,
      line(msg) { if (msg.side === room.me) return; mergeLine(msg); keepingPlace(() => { layOut(); showLive(); }); saveLines(); },
      drop({ id }) {
        // Only the other person's lines can be taken away from here.
        lines = lines.filter((line) => line.id !== id || line.side === room.me || line.abort?.abort());
        keepingPlace(layOut);
        saveLines();
      },
      out({ id, text, done, failed }) {
        const line = everyLine().find((l) => l.id === id);
        if (!line || room.me === 0) return; // translations only ever come from the host
        line.out = text;
        line.state = failed ? 'failed' : done ? 'done' : 'waiting';
        keepingPlace(() => paint(line));
      },
      offline() { room.offline = true; room.theyTalk = false; showLive(); roomStatus(); },
      over: leaveRoom,
    },
  });
  roomStatus();
}

function leaveRoom(why) {
  const { link, me, pair } = room;
  link.close();
  listener.close();
  room = null;
  root.classList.remove('linked', 'person', 'open', 'remote', 'mic-locked');
  clearInterval(quietWatch);
  document.body.className = '';
  keepAwake(false);
  if (me === 1) {
    lines = [];
    segment = new Segment(newLine);
    layOut();
    showJoin(WORDS[pair[1]][why], pair[1]);
    return;
  }
  store.set('room', null);
  session.ended = true; // whatever is said next is a new conversation
  saveLines();
  if ($('sessions').open) $('sessions').close();
  $('mic').ariaLabel = t('startListening');
  showLive('');
  showPair();
  showDisplay();
  const note = t(why === 'elsewhere' ? 'elsewhere' : 'sessionEnded');
  setStatus(note);
  setTimeout(() => { if ($('status').textContent === note) setStatus(); }, 5000);
}

function onHello({ me, langs, mode, service, here, lines: theirs, now: serverNow }) {
  // Off by the time the message took to arrive, but that's the same for both phones.
  if (Number.isFinite(serverNow)) room.clock = serverNow - Date.now();
  Object.assign(room, { me, mode, pair: langs, offline: false, service: service ?? room.service });
  showPair();
  for (const line of theirs) mergeLine(line);
  // The server has everything, whatever this phone missed, with the time each was said.
  const order = new Map(theirs.map(({ id, at }) => [id, at]));
  const when = (line) => (line.code === room.code ? order.get(line.id) ?? line.at : -Infinity);
  lines.sort((a, b) => when(a) - when(b));
  keepingPlace(() => { layOut(); showLive(); });
  saveLines();
  onHere({ here });
}

function onHere({ here, langs }) {
  const arrived = here[1 - room.me] && !room.here[1 - room.me];
  room.here = here;
  if (langs) { room.pair = langs; showPair(); }
  if (!here[1 - room.me]) { room.theyTalk = false; showLive(); }
  if (arrived && $('sessions').open && onPage('code')) $('sessions').close();
  roomStatus();
}

function roomStatus() {
  if (room.offline) setStatus(words().reconnecting);
  else if (!room.here[1 - room.me]) setStatus(words().away);
  else if (room.locked) setStatus(words().locked);
  else if (Date.now() < room.noteUntil) setStatus(room.note);
  else setStatus();
}

/** A message that stays a few seconds, whatever else happens. */
function roomNote(note) {
  Object.assign(room, { note, noteUntil: Date.now() + 3500 });
  roomStatus();
  setTimeout(() => { if (room) roomStatus(); }, 3600);
}

/** Bring in a line from the other phone, or one of ours that this phone has forgotten. */
function mergeLine({ id, side, text, at, out = '', failed = 0 }) {
  let line = everyLine().find((l) => l.id === id);
  if (segment.lines.includes(line)) return; // still being said here: ours is newer
  if (!line) {
    line = { id, at, side, pair: [...room.pair], code: room.code, text, out: '', state: 'new', shared: text };
    place(line);
  } else if (line.text !== text) {
    Object.assign(line, { text, out: '', state: 'new' });
  }
  if (out) Object.assign(line, { out, state: 'done' });
  else if (room.me === 1) line.state = failed ? 'failed' : 'waiting';
  else if (line.state === 'done') shareTranslation(line);
  else if (!failed) translate(line);
}

/** Tell the other phone about lines that are new here, changed or gone. */
function shareLines(before, now) {
  for (const line of before) if (!now.includes(line) && line.shared) room.link.send({ t: 'drop', id: line.id });
  for (const line of now) {
    if (line.shared === line.text) continue;
    line.shared = line.text;
    room.link.send({ t: 'line', id: line.id, text: line.text, at: line.at });
  }
}

function shareTranslation(line) {
  if (room?.me !== 0 || line.code !== room.code) return;
  const msg = { t: 'out', id: line.id, text: line.out, done: line.state === 'done', failed: line.state === 'failed' };
  if (msg.done || msg.failed) return room.link.send(msg);
  if (Date.now() - (line.lastShared ?? 0) < 200) return; // it arrives a few letters at a time
  line.lastShared = Date.now();
  room.link.sendNow(msg);
}

/* Hold to talk. A quick tap keeps it on instead, until the next tap or until
   the speaker has been quiet a moment. One person at a time: pressing while
   the other is talking takes over from them. */

const TAP = 350;
const LOCK_QUIET = 2000; // a microphone that's staying on turns off after this long without its speaker's voice
const LOCK_START = 4000; // or this long after the tap, if they haven't started talking
let pressedAt = 0;
let quietWatch;

function pressMic() {
  if (room.locked) return stopTalking();
  pressedAt = Date.now();
  if (room.talking) return;
  room.talking = true;
  room.claiming = room.link.sendNow({ t: 'talk', on: true });
  navigator.vibrate?.(12);
  listener.press(sessionOptions());
}

function letGoMic() {
  if (!room || !pressedAt) return;
  const tapped = Date.now() - pressedAt < TAP;
  pressedAt = 0;
  if (!tapped || !room.talking) return stopTalking();
  room.locked = true;
  root.classList.add('mic-locked');
  roomStatus();
  clearInterval(quietWatch);
  quietWatch = setInterval(() => {
    const { quiet, spoke } = listener.silence();
    if (quiet <= (spoke ? LOCK_QUIET : LOCK_START)) return;
    stopTalking();
    roomNote(words().quietOff);
  }, 100);
}

function stopTalking() {
  clearInterval(quietWatch);
  root.classList.remove('mic-locked');
  if (!room?.talking) return;
  room.talking = room.locked = room.claiming = false;
  room.link.sendNow({ t: 'talk', on: false });
  listener.release();
  roomStatus();
}

function onTalk({ side, on }) {
  if (side === room.me) { // our own message, back from the server
    room.claiming = false;
    return;
  }
  room.theyTalk = on;
  // If we pressed at the same moment, whoever reached the server last has the floor.
  if (on && byHand() && room.talking && !room.claiming) stopTalking();
  keepingPlace(() => showLive());
}

$('mic').addEventListener('pointerdown', (e) => {
  if (!byHand() || e.button) return;
  e.preventDefault();
  $('mic').setPointerCapture(e.pointerId);
  pressMic();
  listener.wake();
});
for (const end of ['pointerup', 'pointercancel']) {
  $('mic').addEventListener(end, () => { if (byHand()) { letGoMic(); listener.wake(); } });
}
$('mic').addEventListener('contextmenu', (e) => { if (byHand()) e.preventDefault(); }); // a long press isn't a right-click

/* The guest's side: one screen to choose a language, then straight in */

let joinLang = 'en'; // the join screen's language, before anyone has chosen one
function showJoin(ending, lang) {
  const [code, theirs, host, mode] = joining;
  const usable = /^[\w-]{22}$/.test(code) && LANGUAGES[theirs] && LANGUAGES[host];
  const choosing = usable && !ending;
  joinLang = lang ?? (choosing ? theirs : deviceLanguage());
  const w = WORDS[joinLang];
  $('join').hidden = false;
  $('join').lang = LANGUAGES[joinLang].tag;
  // No code yet: a box to type one. A code that's over: say so, and the box for the next.
  $('join-note').textContent = ending ?? (choosing ? w.choose : code ? w.ended : '');
  $('join-note').hidden = !$('join-note').textContent;
  $('join-saved').textContent = choosing ? w.saved : '';
  $('join-languages').replaceChildren();
  $('join-code').hidden = choosing;
  if (!choosing) {
    $('join-digits-label').textContent = w.enterCode;
    $('join-go').textContent = w.join;
    $('join-problem').hidden = true;
    if (!ending) $('join-digits').focus();
    return;
  }
  for (const lang of [theirs, ...Object.keys(LANGUAGES).filter((l) => l !== theirs && l !== host)]) {
    const button = document.createElement('button');
    button.type = 'button';
    button.lang = LANGUAGES[lang].tag;
    button.textContent = LANGUAGES[lang].label;
    button.onclick = () => {
      $('join').hidden = true;
      speakGuests(lang);
      enterRoom({ code, me: 1, langs: [host, lang], mode: ['remote', 'open'].includes(mode) ? mode : 'person' });
      if (byHand()) listener.prepare(sessionOptions()); // asks for the microphone now, not mid-sentence
    };
    $('join-languages').append(button);
  }
}

let looking = false;
async function joinWithCode() {
  const short = $('join-digits').value.replace(/\D/g, '');
  if (short.length !== 6 || looking) return;
  looking = true;
  $('join-problem').hidden = true;
  let problem = 'noServer';
  try {
    const reply = await fetch('/api/join', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ short }) });
    if (reply.ok) {
      const { code, langs, mode } = await reply.json();
      joining.splice(0, Infinity, code, langs[1], langs[0], mode);
      history.replaceState(null, '', `/join#${joining.join('.')}`);
      $('join-digits').value = '';
      return showJoin();
    }
    problem = reply.status === 429 ? 'tooMany' : 'wrongCode';
  } catch { /* offline */ } finally {
    looking = false;
  }
  $('join-problem').textContent = WORDS[joinLang][problem];
  $('join-problem').hidden = false;
  $('join-digits').select();
}
$('join-code').onsubmit = (e) => { e.preventDefault(); joinWithCode(); };
$('join-digits').oninput = () => {
  const digits = $('join-digits').value.replace(/\D/g, '').slice(0, 6);
  if (digits !== $('join-digits').value) $('join-digits').value = digits;
  if (digits.length === 6) joinWithCode(); // no need to press Join
};

/** Everything a guest sees, in their language. */
const speakGuests = speak;

/* ---------- Sessions: what's being said now, and everything said before ---------- */

const STALE = 3 * 60 * 60_000; // come back later than this and it's a new conversation

const plain = ({ id, at, side, pair, code, text, out, state, saved }) => ({ id, at, side, pair, code, text, out, state, saved });
const settled = (line) => line.state === 'done' || line.state === 'failed';
const signature = (line, n) => `${n} ${line.text} ${line.out}`; // changes whenever there's something new to save

let session = null;  // { id, started, kind, ended }
let leftovers = [];  // earlier sessions with lines still to save: { session, lines }

/** Keeps a copy in the browser straight away, and sends it to the server shortly after. */
function saveLines() {
  if (joining) return; // nothing said stays behind on a guest's device
  store.set('session', session);
  store.set('lines', lines.map(plain));
  store.set('leftovers', leftovers.map((past) => ({ session: past.session, lines: past.lines.map(plain) })));
  uploadSoon();
}

let uploading = false;
let uploadTimer;
function uploadSoon(ms = 1500) {
  clearTimeout(uploadTimer);
  uploadTimer = setTimeout(upload, ms);
}
async function upload() {
  if (joining || uploading) return;
  const unsaved = (past) => past.lines.map((line, n) => ({ line, n })).filter(({ line, n }) => settled(line) && line.saved !== signature(line, n)).slice(0, 50);
  const next = [...leftovers, { session, lines }].find((past) => unsaved(past).length);
  if (!next) {
    leftovers = leftovers.filter((past) => !past.lines.every(settled));
    return;
  }
  const batch = unsaved(next).map(({ line, n }) => ({ line, n, sent: signature(line, n) }));
  uploading = true;
  let ok = false;
  try {
    const body = JSON.stringify({
      started: next.lines[0].at,
      kind: next.session.kind,
      lines: batch.map(({ line, n }) => ({ id: line.id, n, at: line.at, side: line.side, pair: line.pair, text: line.text, out: line.out })),
    });
    const reply = await fetch(`/api/sessions/${next.session.id}`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body, keepalive: body.length < 20_000, // finishes even if the page closes
    });
    ok = reply.ok;
  } catch { /* offline: the browser's copy is safe, so try again later */ }
  uploading = false;
  if (ok) {
    for (const { line, sent } of batch) line.saved = sent;
    saveLines();
    uploadSoon(50);
  } else uploadSoon(15_000);
}

/** Put the current conversation away and start an empty one. */
function beginSession(kind) {
  setAside();
  session = { id: crypto.randomUUID(), started: Date.now(), kind };
  lines = [];
  segment = new Segment(newLine);
  saveLines();
  keepingPlace(layOut);
  showLive('');
}
/** Coming back hours later is a new conversation, not more of the last one. */
function startAfreshIfStale() {
  if (joining || room || listener.active || !lines.length) return;
  if (Date.now() - lines.at(-1).at > STALE) beginSession('one');
}
function setAside() {
  if (lines.some((line, n) => line.saved !== signature(line, n))) leftovers.push({ session, lines });
}

/* The panel: the list, a new session, the code to join one, and an old one */

const pages = [...document.querySelectorAll('[data-page]')];
const onPage = (name) => !pages.find((p) => p.dataset.page === name).hidden;
function turnTo(name) {
  for (const p of pages) p.hidden = p.dataset.page !== name;
  $('sessions').scrollTop = 0;
}

$('open-sessions').onclick = () => { showList(); $('sessions').showModal(); };
$('sessions').addEventListener('click', (e) => { if (e.target === $('sessions')) $('sessions').close(); });
for (const button of document.querySelectorAll('#sessions .close')) button.onclick = () => $('sessions').close();
for (const button of document.querySelectorAll('#sessions .to-list')) button.onclick = showList;

const locale = () => LANGUAGES[language()].tag;
const clock = (time) => new Date(time).toLocaleTimeString(locale(), { hour: 'numeric', minute: '2-digit' });
function day(time) {
  const date = new Date(time);
  const daysAgo = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(time).setHours(0, 0, 0, 0)) / 86_400_000);
  if (daysAgo === 0) return t('today');
  if (daysAgo === 1) return t('yesterday');
  const sameYear = date.getFullYear() === new Date().getFullYear();
  return date.toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long', ...(!sameYear && { year: 'numeric' }) });
}
const KINDS = { person: 'kindPerson', open: 'kindOpen', remote: 'kindRemote' };
const listed = (...parts) => parts.filter(Boolean).join(t('comma'));
const about = ({ kind, count }) => listed(t('lineCount', count), KINDS[kind] && t(KINDS[kind]));

function make(tag, props, ...children) {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...children);
  return el;
}

async function showList() {
  turnTo('list');
  $('room-now').hidden = !room;
  if (room) $('room-now-text').textContent = t(room.here[1] ? 'twoConnected' : 'waitingOther');
  if (!$('past-list').children.length) $('past-list').replaceChildren(make('p', { className: 'help', textContent: t('loading') }));
  await upload();
  let sessions;
  try {
    const reply = await fetch('/api/sessions');
    if (reply.status === 401) return location.reload();
    if (!reply.ok) throw new Error();
    ({ sessions } = await reply.json());
  } catch {
    $('past-list').replaceChildren(make('p', { className: 'help', textContent: t('cantLoadSessions') }));
    return;
  }
  const list = [];
  let heading = '';
  for (const past of sessions) {
    if (day(past.started) !== heading) {
      heading = day(past.started);
      list.push(make('h2', { textContent: heading }));
    }
    const now = past.id === session.id && lines.length && t('onScreen');
    list.push(make('button', { type: 'button', className: 'past', onclick: () => showPast(past.id) },
      make('b', { textContent: past.first }),
      make('span', { textContent: listed(clock(past.started), about(past), now) })));
  }
  if (!list.length) list.push(make('p', { className: 'help', textContent: t('nothingSaved') }));
  $('past-list').replaceChildren(...list);
}

let past = null; // the old session being read
async function showPast(id) {
  let found;
  try {
    const reply = await fetch(`/api/sessions/${id}`);
    found = await reply.json();
    if (!reply.ok) throw new Error();
  } catch { return showList(); }
  past = found;
  $('past-title').textContent = listed(day(past.started), clock(past.started));
  $('past-about').textContent = about({ kind: past.kind, count: past.lines.length });
  $('past-lines').replaceChildren(...past.lines.map(({ at, side, pair, text, out }) => make('li', {},
    make('time', { textContent: clock(at) }),
    make('p', { lang: LANGUAGES[pair[side]].tag, textContent: text }),
    make('p', { lang: LANGUAGES[pair[1 - side]].tag, textContent: out || t('notTranslated') }))));
  $('past-delete').classList.remove('sure');
  $('past-delete').textContent = t('delete');
  $('past-continue').hidden = past.id === session.id;
  turnTo('past');
}

$('past-delete').onclick = async () => {
  if (!$('past-delete').classList.contains('sure')) {
    $('past-delete').classList.add('sure');
    $('past-delete').textContent = t('deleteSure');
    return;
  }
  if (past.id === session.id) {
    if (room) { room.link.sendNow({ t: 'end' }); leaveRoom('ended'); }
    if (listener.active) await listener.stop();
    everyLine().forEach((line) => line.abort?.abort());
    lines = []; // so that putting it away doesn't save it again
    segment = new Segment(newLine);
    beginSession('one');
  }
  leftovers = leftovers.filter((other) => other.session.id !== past.id);
  await fetch(`/api/sessions/${past.id}`, { method: 'DELETE' }).catch(() => {});
  if (!$('sessions').open) $('sessions').showModal();
  setStatus();
  showList();
};

$('past-continue').onclick = async () => {
  if (room) { room.link.sendNow({ t: 'end' }); leaveRoom('ended'); }
  if (listener.active) await listener.stop();
  setAside();
  session = { id: past.id, started: past.started, kind: past.kind };
  lines = past.lines.map((line, n) => ({ ...line, state: line.out ? 'done' : 'failed', problem: '', saved: signature(line, n) }));
  segment = new Segment(newLine);
  saveLines();
  layOut();
  showLive('');
  $('sessions').close();
  setStatus();
  for (const el of scrollers) showNewest(el);
};

$('past-download').onclick = () => {
  const two = (n) => String(n).padStart(2, '0');
  const start = new Date(past.started);
  const date = `${start.getFullYear()}-${two(start.getMonth() + 1)}-${two(start.getDate())}`;
  const body = past.lines.map(({ at, side, pair, text, out }) => {
    const d = new Date(at);
    const time = [d.getHours(), d.getMinutes(), d.getSeconds()].map(two).join(':');
    const [from, to] = [pair[side], pair[1 - side]].map((code) => LANGUAGES[code].label);
    return `**${time} ${from}:** ${text}  \n${to}: ${out || t('notTranslated')}\n`;
  }).join('\n');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([`# ${t('conversation', date)}\n\n${body}`], { type: 'text/markdown' }));
  link.download = `conversation-${date}-${two(start.getHours())}${two(start.getMinutes())}.md`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
};

/* Starting one */

for (const id of ['mine', 'theirs']) {
  for (const [code, { label }] of Object.entries(LANGUAGES)) $(id).add(new Option(label, code));
}
const chosen = (name) => document.querySelector(`[name=${name}]:checked`).value;
document.querySelectorAll('[name=devices]').forEach((radio) => { radio.onchange = () => { $('where').hidden = chosen('devices') === 'one'; }; });

$('new-session').onclick = () => {
  document.querySelector('[name=devices][value=one]').checked = true; // always the default
  $('where').hidden = true;
  $('new-problem').hidden = true;
  $('new-note').hidden = !room;
  [$('mine').value, $('theirs').value] = settings.pair;
  turnTo('new');
};

$('start-session').onclick = async () => {
  const problem = (text) => { $('new-problem').textContent = text; $('new-problem').hidden = false; };
  const langs = [$('mine').value, $('theirs').value];
  const mode = chosen('where');
  const { service } = sessionOptions();
  if (langs[0] === langs[1]) return problem(t('twoLanguages'));

  let code;
  if (chosen('devices') === 'two') {
    $('start-session').disabled = true;
    try {
      const reply = await fetch('/api/room', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ device: deviceId(), langs, mode, service }),
      });
      if (reply.status === 401) return location.reload();
      const answer = await reply.json();
      if (!reply.ok) throw new Error(sayError(answer));
      ({ code } = answer);
    } catch (err) {
      return problem(t('cantStart', err instanceof TypeError ? t('checkConnection') : err.message));
    } finally {
      $('start-session').disabled = false;
    }
  }

  if (room) { room.link.sendNow({ t: 'end' }); leaveRoom('ended'); }
  if (listener.active) await listener.stop();
  settings.pair = langs;
  saveSettings();
  beginSession(code ? mode : 'one');
  showPair();
  showDisplay();
  setStatus();
  if (!code) return $('sessions').open && $('sessions').close();
  store.set('room', { code, langs, mode, service });
  await enterRoom({ code, me: 0, langs, mode, service });
  showCode();
  if (!$('sessions').open) $('sessions').showModal();
};

$('end-room').onclick = () => { room.link.sendNow({ t: 'end' }); leaveRoom('ended'); };

const joinAddress = () => `${location.origin}/join#${[room.code, room.pair[1], room.pair[0], room.mode].join('.')}`;
async function showCode() {
  turnTo('code');
  $('short-code').textContent = '';
  newShortCode();
  const { encode } = await import('./vendor/uqr.js');
  const { data, size } = encode(joinAddress(), { ecc: 'M', border: 2 });
  const squares = data.flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : ''))).join('');
  $('qr').innerHTML = `<svg viewBox="0 0 ${size} ${size}" role="img" aria-label="${t('qrCode')}"><path d="${squares}"/></svg>`;
}
$('show-code').onclick = showCode;

/** Every time the code page opens, a new number: the last one may have been used. */
async function newShortCode() {
  const { code } = room;
  let shown = t('noNumber');
  try {
    const reply = await fetch('/api/join-code', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code }) });
    if (reply.status === 401) return location.reload();
    const { short } = await reply.json();
    if (reply.ok) shown = `${short.slice(0, 3)} ${short.slice(3)}`;
  } catch { /* offline: the message above */ }
  if (room?.code === code && onPage('code')) {
    $('short-code').textContent = shown;
    $('short-code').classList.toggle('failed', !/^\d/.test(shown));
  }
}
$('copy-link').onclick = async () => {
  try {
    await navigator.clipboard.writeText(joinAddress());
    $('copy-link').textContent = t('copied');
  } catch { $('copy-link').textContent = t('cantCopy'); }
  setTimeout(() => { $('copy-link').textContent = t('copyLink'); }, 2000);
};

/* ---------- Start ---------- */

function restore(saved) {
  const good = (saved ?? []).filter((l) => l?.pair?.every((code) => LANGUAGES[code]));
  for (const line of good) {
    if (!settled(line)) Object.assign(line, { state: 'failed', problem: '' }); // the page closed before it finished
  }
  return good;
}

showDisplay(); // colours first, so the guest's join screen has them too
if (joining) {
  root.classList.add('guest');
  speak(deviceLanguage()); // until they choose theirs
  showJoin();
} else {
  speak(settings.ui || deviceLanguage());
  const unfinished = store.get('room', null);
  lines = restore(store.get('lines', []));
  leftovers = store.get('leftovers', []).map((past) => ({ ...past, lines: restore(past.lines) }));
  session = store.get('session', null) ?? { id: crypto.randomUUID(), started: lines[0]?.at ?? Date.now(), kind: 'one' };
  if (!unfinished) startAfreshIfStale();
  saveLines();
  showPair();
  layOut();
  showDisplay();
  scrollers.forEach(showNewest); // open at the newest line
  loadConfig();
  if (unfinished) enterRoom({ ...unfinished, me: 0 });
}
