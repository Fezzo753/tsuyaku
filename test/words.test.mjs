import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { WORDS, deviceLanguage, sayError, setLanguage, t } from '../public/words.js';
import { LANGUAGES } from '../public/text.js';

const english = WORDS.en;
const read = (file) => readFileSync(new URL(`../public/${file}`, import.meta.url), 'utf8');

test('every phrase is in every language, the same shape', () => {
  assert.deepEqual(Object.keys(WORDS), Object.keys(LANGUAGES));
  for (const [lang, words] of Object.entries(WORDS)) {
    for (const [key, phrase] of Object.entries(english)) {
      assert.ok(words[key], `${lang} has no ${key}`);
      assert.equal(typeof words[key], typeof phrase, `${lang} ${key}`);
      if (typeof phrase === 'string') {
        for (const gap of phrase.match(/\{\w+\}/g) ?? []) assert.ok(words[key].includes(gap), `${lang} ${key} needs ${gap}`);
      } else {
        assert.equal(typeof words[key]('1', 'x'), 'string', `${lang} ${key}`);
      }
    }
  }
});

test('every label the page and code use exists', () => {
  const page = read('index.html') + read('login.html');
  for (const [, key] of page.matchAll(/data-t(?:-label)?="(\w+)"/g)) assert.ok(english[key], `index.html uses ${key}`);
  for (const file of ['app.js', 'listener.js', 'services.js', 'login.js']) {
    for (const [, key] of read(file).matchAll(/\bt\('(\w+)'/g)) assert.ok(english[key], `${file} uses ${key}`);
  }
});

test('server errors come out in the reader’s language', () => {
  setLanguage('ja');
  assert.equal(t('seconds', '1.0'), '1.0秒');
  assert.equal(sayError({ error: 'Deepgram took too long to answer.', code: 'slow', who: 'Deepgram' }), 'Deepgramの応答に時間がかかりすぎました。');
  assert.equal(sayError({ error: 'Something new' }), 'Something new', 'without a code, as it came');
  assert.match(sayError({ code: 'missingKey', who: 'SONIOX_API_KEY', local: true }), /\.env ファイルに SONIOX_API_KEY/);
  setLanguage('en');
});

test('the device’s language, when it’s one of ours', () => {
  assert.equal(deviceLanguage(['ko-KR']), 'ko');
  assert.equal(deviceLanguage(['zh-TW', 'en']), 'zh-Hant');
  assert.equal(deviceLanguage(['zh-Hant-HK']), 'zh-Hant');
  assert.equal(deviceLanguage(['zh-CN']), 'zh');
  assert.equal(deviceLanguage(['fr-FR', 'ja-JP']), 'ja');
  assert.equal(deviceLanguage(['de']), 'en');
});
