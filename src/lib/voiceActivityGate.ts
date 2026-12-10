/**
 * Lightweight adaptive noise-floor Energy VAD operating in 20ms frames at any sample rate.
 * Gates pure silence/breathing pauses before Zipformer2 ONNX inference while retaining
 * generous pre-roll (320ms) and trailing hangover (4200ms) so soft consonants and
 * Madd elongations are never clipped.
 */
export class AdaptiveEnergyVad {
  private floorDb = -60;
  private speaking = false;
  private silentMs = 0;
  private preRoll: Float32Array[] = [];
  private tail = new Float32Array(0);
  private lastSampleRate = 0;

  private readonly marginDb: number;
  private readonly hangMs: number;
  private readonly preRollMs: number;

  constructor(options: {marginDb?: number; hangMs?: number; preRollMs?: number} = {}) {
    this.marginDb = options.marginDb ?? 9.5;
    this.hangMs = options.hangMs ?? 4200;
    this.preRollMs = options.preRollMs ?? 320;
  }

  get isSpeaking(): boolean {
    return this.speaking;
  }

  reset(): void {
    this.floorDb = -60;
    this.speaking = false;
    this.silentMs = 0;
    this.preRoll = [];
    this.tail = new Float32Array(0);
    this.lastSampleRate = 0;
  }

  push(samples: Float32Array, sampleRate: number): Float32Array {
    if (samples.length === 0) return samples;
    if (this.lastSampleRate !== 0 && this.lastSampleRate !== sampleRate) {
      this.preRoll = [];
      this.tail = new Float32Array(0);
    }
    this.lastSampleRate = sampleRate;

    const frameLen = Math.max(160, Math.round(sampleRate * 0.02));
    const frameMs = (frameLen / sampleRate) * 1000;

    const buf = new Float32Array(this.tail.length + samples.length);
    buf.set(this.tail);
    buf.set(samples, this.tail.length);

    const outFrames: Float32Array[] = [];
    let off = 0;
    for (; off + frameLen <= buf.length; off += frameLen) {
      const f = buf.subarray(off, off + frameLen);
      let energy = 0;
      for (let i = 0; i < f.length; i++) {
        energy += f[i] * f[i];
      }
      const db = 10 * Math.log10(energy / f.length + 1e-12);
      const loud = db > this.floorDb + this.marginDb;
      if (!loud) {
        this.floorDb += (db - this.floorDb) * (db < this.floorDb ? 0.2 : 0.01);
      }

      if (loud) {
        if (!this.speaking && this.preRoll.length > 0) {
          outFrames.push(...this.preRoll);
        }
        this.preRoll = [];
        this.speaking = true;
        this.silentMs = 0;
      } else if (this.speaking) {
        this.silentMs += frameMs;
        if (this.silentMs > this.hangMs) {
          this.speaking = false;
        }
      }

      if (this.speaking) {
        outFrames.push(f.slice());
      } else {
        this.preRoll.push(f.slice());
        while (this.preRoll.length * frameMs > this.preRollMs) {
          this.preRoll.shift();
        }
      }
    }

    this.tail = buf.slice(off);
    if (outFrames.length === 0) return new Float32Array(0);

    let totalLen = 0;
    for (const f of outFrames) totalLen += f.length;
    const res = new Float32Array(totalLen);
    let writePos = 0;
    for (const f of outFrames) {
      res.set(f, writePos);
      writePos += f.length;
    }
    return res;
  }
}
