import test from 'node:test';
import assert from 'node:assert/strict';
import { Segment, detectSide, key, keyterms, splitSentences } from '../public/text.js';

const split = (t) => splitSentences(t).map((s) => s.trim());
const enja = ['en', 'ja'];

test('splits English', () => {
  assert.deepEqual(split('I finished work at six today. Where should we meet tonight?'), ['I finished work at six today.', 'Where should we meet tonight?']);
  assert.deepEqual(split('Mr. Tanaka said it costs 3.5 million yen. That is too much for us!'), ['Mr. Tanaka said it costs 3.5 million yen.', 'That is too much for us!']);
  assert.deepEqual(split('So I was thinking... maybe we could go there at 5 p.m. tomorrow'), ['So I was thinking... maybe we could go there at 5 p.m. tomorrow']);
});

test('splits Japanese', () => {
  assert.deepEqual(split('今日は六時に仕事が終わりました。どこで会いましょうか？'), ['今日は六時に仕事が終わりました。', 'どこで会いましょうか？']);
  assert.deepEqual(split('彼は「もう帰ります。」と言って出て行きました。それから連絡がありません。').at(-1), 'それから連絡がありません。');
});

test('keeps short replies with what follows', () => {
  assert.deepEqual(split('Yeah. OK. So tomorrow works for me.'), ['Yeah. OK. So tomorrow works for me.']);
  assert.deepEqual(split('はい。そうですね。明日なら大丈夫です。'), ['はい。そうですね。', '明日なら大丈夫です。']);
  assert.deepEqual(split('Right. わかりました、明日行きます。'), ['Right.', 'わかりました、明日行きます。']);
});

test('drops pieces with no words', () => assert.deepEqual(split('…。 ?!'), []));

test('joining the pieces gives the text back', () => {
  const t = 'Nice to meet you. My name is Kenji. 東京から来ました。よろしくお願いします！ How are you?';
  assert.equal(splitSentences(t).join(''), t);
});

test('knows which side a line belongs to', () => {
  assert.equal(detectSide('Where should we meet?', enja), 0);
  assert.equal(detectSide('どこで会いましょうか', enja), 1);
  assert.equal(detectSide('Claude Codeを使ってます', enja), 1);
  assert.equal(detectSide('I said ありがとう to her yesterday', enja), 0);
  assert.equal(detectSide('了解', enja), 1);
  assert.equal(detectSide('Where should we meet?', ['ja', 'en']), 1);
  assert.equal(detectSide('1234', enja, 1), 1);
  assert.equal(detectSide('你好吗', ['ja', 'zh']), 1);
  assert.equal(detectSide('元気ですか', ['zh', 'ja']), 1);
  assert.equal(detectSide('안녕하세요', ['en', 'ko']), 1);
});

const make = (text) => ({ text });

test('a long speech is translated before it ends', () => {
  const s = new Segment(make);
  assert.equal(s.update('I finished work at six.'), 'I finished work at six.');
  assert.equal(s.lines.length, 0, 'the last sentence may still be changing');
  s.update('I finished work at six today. Where should');
  assert.equal(s.lines.length, 0, 'seen only once');
  assert.equal(s.update('I finished work at six today. Where should we meet'), 'Where should we meet');
  assert.deepEqual(s.lines.map((l) => l.text), ['I finished work at six today.']);
});

test('final text keeps unchanged lines and redoes the rest', () => {
  const s = new Segment(make);
  s.update('I finished work at six today. Let us meet at the station gate. And then');
  s.update('I finished work at six today. Let us meet at the station gate. And then');
  const [first, second] = s.lines;
  s.finish('I finished work at six today! Let us meet at the station cafe. And then we eat.');
  assert.equal(s.lines.length, 3);
  assert.equal(s.lines[0], first);
  assert.equal(first.text, 'I finished work at six today!');
  assert.notEqual(s.lines[1], second);
});

test('a wobble in the guess does not drop a finished line', () => {
  const s = new Segment(make);
  s.update('I finished work at six today. Where should');
  s.update('I finished work at six today. Where should we');
  const [line] = s.lines;
  s.update('I finished work at sixty. Where should we');
  assert.deepEqual(s.lines, [line]);
});

test('empty final text keeps what was heard', () => {
  const s = new Segment(make);
  s.update('I finished work at six today. Where should');
  s.update('I finished work at six today. Where should we');
  s.finish('');
  assert.equal(s.lines.length, 1);
});

test('keyterms', () => {
  assert.deepEqual(keyterms('Kenji = ケンジ\n\nShinjuku Gyoen\nKenji'), ['Kenji', 'ケンジ', 'Shinjuku Gyoen']);
  assert.equal(keyterms(Array.from({ length: 150 }, (_, i) => `t${i}`).join('\n')).length, 100);
  assert.equal(key(' Hello, World! '), 'helloworld');
});
