# Tsuyaku 通訳

Live speech translation in the browser. Talk, and each sentence appears on
screen in both languages a moment later: English, Japanese, Simplified
Chinese, Traditional Chinese and Korean. The app itself speaks all five too.

![Tsuyaku on a desktop: English on the left, Japanese on the right, with the microphone between them](docs/desktop.png)

- **Transcription** streamed live from the microphone by
  [ElevenLabs Scribe](https://elevenlabs.io/speech-to-text),
  [Soniox](https://soniox.com), [Deepgram](https://deepgram.com) or
  [AssemblyAI](https://www.assemblyai.com), or sentence by sentence by any
  server with OpenAI's transcription API: OpenAI itself, Groq, or your own Whisper.
- **Translation** by Claude, Gemini, or a model you run yourself. Each
  sentence is translated with the lines before it, so pronouns and the
  subjects Japanese leaves out come out right.
- **One device** for both people, or **two devices** linked by a QR code or
  a 6-digit number, each showing their owner's language. In the same room,
  hold to talk, or leave both microphones on: each device keeps only its own
  speaker's language.
- **Every conversation is saved**, to read again, download or continue.
- **The display is yours to set:** split, one language, or line by line,
  with text size, spacing, and light, dark or custom colours.
- **Menus in five languages:** the app follows the device's language, or the
  one you choose in Settings. The other person sees everything in theirs.

![Three phone screens: split view, line by line, and dark mode in Japanese only](docs/phones.png)

## What you need

- [Node.js](https://nodejs.org) 20.12 or newer
- At least one way to transcribe:
  - an [ElevenLabs API key](https://elevenlabs.io/app/settings/api-keys) with
    Speech to Text access, or
  - a [Soniox](https://console.soniox.com), [Deepgram](https://console.deepgram.com)
    or [AssemblyAI](https://www.assemblyai.com/dashboard/api-keys) key, or
  - a server with OpenAI's `/audio/transcriptions`: an
    [OpenAI key](https://platform.openai.com/api-keys), Groq, or Whisper
    running yourself
- At least one way to translate:
  - a [Claude API key](https://platform.claude.com/settings/keys), or
  - a [Gemini API key](https://aistudio.google.com/apikey), or
  - a model running on your own computer with an OpenAI-style API, such as
    LM Studio or Ollama (only when Tsuyaku runs on your computer too)
- To use it on a phone: a free [Cloudflare](https://dash.cloudflare.com/sign-up) account

The transcription and translation services charge for what you use. Check
their pricing pages. A two-device session transcribes on both devices, so it
uses roughly twice the transcription.

## Run it on your computer

```sh
git clone https://github.com/Fezzo753/tsuyaku.git
cd tsuyaku
cp .env.example .env        # in PowerShell: Copy-Item .env.example .env
```

Open `.env` in a text editor and fill in at least one transcription key and
one translation key. Remove the `#` in front of each line you fill in. Then:

```sh
node server.mjs
```

Open <http://localhost:4477>, press the microphone (or the space bar) and
start talking. There's nothing to install: the app uses only what comes with
Node.

This version has no password, so it only accepts connections from the same
computer. Transcripts are saved in the `sessions` folder.

> To use it from a phone without Cloudflare: if you use Tailscale, run
> `tailscale serve --bg 4477` and open the `https://….ts.net` address it
> prints on your phone. Don't use `tailscale funnel`, which would put the
> app, and your API credit, on the public internet.

## Host it on Cloudflare, for phones and two-device sessions

This puts the app at an https address you can open anywhere, behind a password
you choose. Cloudflare's free plan should be enough for personal use.

1. **Sign in to Cloudflare** from the `tsuyaku` folder:

   ```sh
   npx wrangler login
   ```

2. **Create the database** that stores your transcripts:

   ```sh
   npx wrangler d1 create tsuyaku
   ```

   If it offers to add the database to your configuration, answer **no**.
   Copy the `database_id` it prints and paste it into `wrangler.jsonc`, in
   place of `PASTE-YOUR-DATABASE-ID-HERE`.

3. **Choose the address.** As it stands, the app goes to
   `https://tsuyaku.<your-subdomain>.workers.dev`. To use a domain you already
   have on Cloudflare, follow the note above `"routes"` in `wrangler.jsonc`.

4. **Set the password and keys.** Fill in `.env` as described above, and also
   set `APP_PASSWORD` to 12 characters or more. Then send it to Cloudflare:

   ```sh
   npx wrangler secret bulk .env
   ```

5. **Deploy:**

   ```sh
   npx wrangler deploy
   ```

   It prints the address. Open it and sign in with your password. You stay
   signed in on that device for 90 days.

6. **On a phone**, open the address and add it to the home screen (in Chrome:
   menu, then *Add to Home screen*; in Safari: *Share*, then *Add to Home
   Screen*). It then opens full screen like an app.

To update later, pull the new code and run `npx wrangler deploy` again. To
change the password or a key, edit `.env` and run `npx wrangler secret bulk
.env` again. Changing the password signs every device out.

## Using it

**One device.** Press the microphone and talk. Each language gets its own side
of the screen, and whatever either person says appears on both sides, so
nobody has to switch anything.

**Two devices.** Open **Sessions**, then **New session**, then **Two devices**.
Choose how you'll talk, pick both languages, and the other person scans the QR
code with their phone's camera. Or they open your address, tap **Join
someone's conversation** and type the 6-digit number under the QR code. They
don't need your password, and their screen appears in their language.

- **In person, hold to talk:** hold the microphone while you talk, so the two
  phones don't both pick up the same voice. For a long stretch, tap it
  instead: it stays on until you tap again, or until you've been quiet for 2
  seconds.
- **In person, microphones on:** both stay on, and each phone keeps only its
  owner's language, leaving the other voice to the other phone. A word you say
  in the other person's language goes to their phone as if they'd said it.
- **Remote:** both microphones stay on. If you're also on a call, use
  headphones.

**Display.** Choose split, one language full screen, or line by line, which
shows each sentence with its translation underneath. In a one-language view,
tap a line to see what was actually said. You can also change the text size,
line height, spacing and colours, including dark mode.

**Settings.** Choose the app's language, the microphone, the transcription
service and translation model, how polite Japanese and Korean translations
should be, how long a pause ends a sentence, and names or terms to get right.
In names and terms, `Kenji = ケンジ` fixes how a name is translated. Some
services, ElevenLabs among them, charge more while this list has anything in
it. In a two-device session, both devices use the transcription service the
host chose.

**Sessions.** Everything said is saved. Open a past session to read it,
download it as a Markdown file, continue it or delete it.

## Privacy and consent

- Audio goes to the transcription service you choose, and the text to the
  translation service you choose.
- Transcripts are kept in your own Cloudflare D1 database, or in the
  `sessions` folder when the app runs on your computer.
- Before a two-device session starts, the other person's screen tells them,
  in their language, that the conversation is transcribed and saved by the
  person who invited them.

In many places it's illegal to record a conversation without everyone's
consent. Ask first.

## Security

- **API keys stay on the server.** The browser gets a short-lived token for
  each transcription session, and sends text to the server to translate. With
  a custom transcription server, audio goes through Tsuyaku's server too.
- **The Cloudflare version needs your password for everything.** Sign-in is
  limited to 5 attempts a minute from one address.
- **The other person in a two-device session can only transcribe.** They can
  do that only while your device is in the session, and can start
  transcribing at most 30 times a minute. A session ends when you end it, when
  you start another, or when your device has been away for 30 minutes.
- **A join number works once, within 30 minutes,** and one address can try
  at most 10 a minute.
- **The version on your computer listens on 127.0.0.1 only**, and refuses
  requests from other websites.

## Changing it

| File | What it does |
| --- | --- |
| `server.mjs` | Runs it on your computer |
| `worker.mjs` | Runs it on Cloudflare, behind a password |
| `api.mjs` | Shared by both. Keeps the API keys away from the browser |
| `translate.mjs` | The translation models and the interpreter's instructions |
| `history.mjs`, `history-files.mjs` | Saved sessions, on Cloudflare or on your computer |
| `stt.mjs` | The transcription services: tokens, and passing audio to a custom server |
| `room.mjs`, `public/room.js` | Two-device sessions |
| `joincodes.mjs` | The 6-digit numbers for joining one |
| `public/listener.js` | Microphone, hold to talk, reconnecting |
| `public/services.js` | Talking to each transcription service |
| `public/mic-worklet.js` | Converts microphone audio to 16 kHz |
| `public/text.js` | Splitting speech into sentences, and telling the languages apart |
| `public/words.js` | Everything the app says, in all five languages |
| `public/app.js` | The screen |

- **Another translation model:** add a line to `MODELS` in `translate.mjs`.
  Anything with an OpenAI-style `/chat/completions` endpoint works.
- **Another transcription service:** add it to `SERVICES` in `stt.mjs` (how
  to get a token) and in `public/services.js` (its messages). Soniox, Deepgram
  and AssemblyAI were built from their documentation and tested against
  stand-ins, so if one misbehaves, that's the place to look. Their models can
  be changed with `SONIOX_MODEL`, `DEEPGRAM_MODEL` and `ASSEMBLYAI_MODEL`.
- **Another language:** it's listed in `public/text.js`, `translate.mjs`,
  `room.mjs` and `history.mjs`, and everything the app says needs a column in
  `public/words.js`.

`npm test` runs the tests.

## Licence

MIT, see [LICENSE](LICENSE). It includes the
[Atkinson Hyperlegible Next](https://www.brailleinstitute.org/freefont/) font,
under the SIL Open Font License (`public/fonts/OFL.txt`), and
[uqr](https://github.com/unjs/uqr) for QR codes, under the MIT License
(`public/vendor/uqr-LICENSE.txt`).
