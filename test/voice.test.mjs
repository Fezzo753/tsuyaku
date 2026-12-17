import test from 'node:test';
import assert from 'node:assert/strict';
import { VoiceMeter } from '../public/listener.js';

// Loudness of 100 ms chunks: a quiet room is about 0.002, someone talking into the phone 0.05 to 0.2.
const feed = (meter, level, seconds, owner = true) => {
  let voiced = 0;
  for (let i = 0; i < seconds * 10; i++) voiced += meter.hear(level, owner);
  return voiced / (seconds * 10);
};

test('a quiet room is not a voice, and talking is', () => {
  const m = new VoiceMeter();
  assert.equal(feed(m, 0.002, 2), 0);
  assert.equal(feed(m, 0.1, 2), 1);
  assert.equal(feed(m, 0.002, 1), 0);
});

test('steady cafe noise is not a voice, but talking over it is', () => {
  const m = new VoiceMeter();
  assert.equal(feed(m, 0.025, 5), 0);
  assert.equal(feed(m, 0.12, 2), 1);
});

test('the other person across the table does not count once the owner has talked', () => {
  const m = new VoiceMeter();
  feed(m, 0.003, 1);
  feed(m, 0.15, 3); // owner holding the microphone
  assert.equal(feed(m, 0.035, 2, true), 0);
  assert.equal(feed(m, 0.13, 1), 1); // the owner again
});

test('a quieter owner is learned rather than shut out for good', () => {
  const m = new VoiceMeter();
  feed(m, 0.003, 1);
  feed(m, 0.2, 3);
  feed(m, 0.05, 6); // phone moved further away
  assert.equal(feed(m, 0.05, 1), 1);
});

test('a new microphone relearns the room', () => {
  const m = new VoiceMeter();
  feed(m, 0.04, 3);
  m.restart();
  assert.equal(feed(m, 0.002, 1), 0);
  assert.equal(feed(m, 0.03, 1), 1);
});
