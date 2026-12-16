import test from 'node:test';
import assert from 'node:assert/strict';

let Mic;
globalThis.AudioWorkletProcessor = class { port = { postMessage: (m) => this.out.push(...m.pcm) }; out = []; };
globalThis.registerProcessor = (_, cls) => { Mic = cls; };

async function resample(rate, hz) {
  globalThis.sampleRate = rate;
  if (!Mic) await import('../public/mic-worklet.js');
  const mic = new Mic();
  for (let n = 0; n + 128 <= rate; n += 128) {
    mic.process([[Float32Array.from({ length: 128 }, (_, i) => 0.5 * Math.sin((2 * Math.PI * hz * (n + i)) / rate))]]);
  }
  return mic.out.map((v) => v / 32768);
}
const loudness = (x) => Math.sqrt(x.slice(1600).reduce((s, v) => s + v * v, 0) / (x.length - 1600));
const crossings = (x) => x.slice(1600).reduce((n, v, i, a) => n + (i && a[i - 1] < 0 && v >= 0 ? 1 : 0), 0) / ((x.length - 1600) / 16000);

for (const rate of [48000, 44100, 16000, 8000]) {
  test(`${rate} Hz microphone comes out at 16 kHz with the pitch intact`, async () => {
    const out = await resample(rate, 1000);
    assert.ok(out.length >= 14400 && out.length <= 16000, `${out.length} samples`);
    assert.ok(Math.abs(crossings(out) - 1000) < 5);
    assert.ok(Math.abs(loudness(out) - 0.3535) < 0.01);
  });
}

test('sound above 8 kHz is filtered out instead of folding back', async () => {
  assert.ok(loudness(await resample(48000, 11000)) < 0.002);
});
