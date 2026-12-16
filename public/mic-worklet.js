// Runs on the audio thread: takes the microphone at whatever rate the device
// uses, resamples to the 16 kHz Scribe wants, and posts 100 ms at a time.

const OUT_RATE = 16000;
const CHUNK = OUT_RATE / 10;
const PHASES = 256;

/** Windowed-sinc resampler. The filter stops frequencies above 8 kHz folding back as noise. */
class Resampler {
  constructor(inRate) {
    this.ratio = inRate / OUT_RATE;
    this.half = Math.ceil(16 * Math.max(1, this.ratio));
    const taps = this.half * 2;
    const cutoff = (0.45 * Math.min(OUT_RATE, inRate)) / inRate;
    this.kernels = Array.from({ length: PHASES }, (_, p) => {
      const kernel = new Float32Array(taps);
      let sum = 0;
      for (let j = 0; j < taps; j++) {
        const d = j - this.half + 1 - p / PHASES;
        const x = 2 * Math.PI * cutoff * d;
        const sinc = x === 0 ? 1 : Math.sin(x) / x;
        const window = Math.abs(d) >= this.half ? 0 : 0.5 + 0.5 * Math.cos((Math.PI * d) / this.half);
        sum += kernel[j] = sinc * window;
      }
      return kernel.map((v) => v / sum);
    });
    this.tail = new Float32Array(this.half - 1);
    this.pos = this.half - 1;
  }

  push(input, emit) {
    const buf = new Float32Array(this.tail.length + input.length);
    buf.set(this.tail);
    buf.set(input, this.tail.length);
    const { half } = this;
    while (Math.floor(this.pos) + half < buf.length) {
      const i = Math.floor(this.pos);
      const kernel = this.kernels[Math.floor((this.pos - i) * PHASES)];
      let sum = 0;
      for (let j = 0, k = i - half + 1; j < kernel.length; j++, k++) sum += buf[k] * kernel[j];
      emit(sum);
      this.pos += this.ratio;
    }
    const drop = Math.min(buf.length, Math.max(0, Math.floor(this.pos) - half + 1));
    this.tail = buf.slice(drop);
    this.pos -= drop;
  }
}

class MicProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.resampler = sampleRate === OUT_RATE ? null : new Resampler(sampleRate);
    this.chunk = new Int16Array(CHUNK);
    this.filled = 0;
    this.energy = 0;
    this.emit = this.emit.bind(this);
  }

  emit(sample) {
    const s = Math.max(-1, Math.min(1, sample));
    this.chunk[this.filled++] = s < 0 ? s * 0x8000 : s * 0x7fff;
    this.energy += s * s;
    if (this.filled === CHUNK) {
      const pcm = this.chunk;
      this.port.postMessage({ pcm, level: Math.sqrt(this.energy / CHUNK) }, [pcm.buffer]);
      this.chunk = new Int16Array(CHUNK);
      this.filled = 0;
      this.energy = 0;
    }
  }

  process([input]) {
    const samples = input?.[0];
    if (samples) {
      if (this.resampler) this.resampler.push(samples, this.emit);
      else samples.forEach(this.emit);
    }
    return true;
  }
}

registerProcessor('mic', MicProcessor);
