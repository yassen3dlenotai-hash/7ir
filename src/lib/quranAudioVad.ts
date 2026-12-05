export const TARGET_SAMPLE_RATE = 16000;
export const MAX_WINDOW_SAMPLES = TARGET_SAMPLE_RATE * 3.2;
export const MAX_RING_BUFFER_SAMPLES = TARGET_SAMPLE_RATE * 6.5;
export const OVERLAP_TAIL_SAMPLES = TARGET_SAMPLE_RATE * 0.75;

export interface VadDiagnostics {
  isSpeech: boolean;
  reason: 'ok' | 'too_short' | 'silence' | 'noise';
  durationMs: number;
  activeSpeechMs: number;
  rms: number;
  peak: number;
  snrDb: number;
  zcr: number;
}

export function int16ArrayToFloat32(samples: Int16Array): Float32Array {
  const out = new Float32Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    out[i] = samples[i] / 32768;
  }
  return out;
}

/**
 * Lightweight acoustic Voice Activity Detection & anti-hallucination gate.
 * Prevents Whisper from hallucinating words (e.g. "والمؤمنين") on silence or mic hiss.
 */
export function evaluateAudioBufferVad(samples: Float32Array): VadDiagnostics {
  const n = samples.length;
  const durationMs = Math.round((n / TARGET_SAMPLE_RATE) * 1000);
  if (n < TARGET_SAMPLE_RATE * 0.28) {
    return {
      isSpeech: false,
      reason: 'too_short',
      durationMs,
      activeSpeechMs: 0,
      rms: 0,
      peak: 0,
      snrDb: 0,
      zcr: 0,
    };
  }

  let sumSq = 0;
  let peak = 0;
  let zeroCrossings = 0;
  let prev = samples[0];

  for (let i = 0; i < n; i++) {
    const s = samples[i];
    sumSq += s * s;
    const abs = s < 0 ? -s : s;
    if (abs > peak) peak = abs;
    if ((s >= 0 && prev < 0) || (s < 0 && prev >= 0)) {
      zeroCrossings++;
    }
    prev = s;
  }

  const rms = Math.sqrt(sumSq / n);
  const zcr = zeroCrossings / Math.max(1, n - 1);

  const frameSize = 320; // 20ms at 16kHz
  const frameRmsList: number[] = [];
  for (let off = 0; off + frameSize <= n; off += frameSize) {
    let fSq = 0;
    for (let j = 0; j < frameSize; j++) {
      const v = samples[off + j];
      fSq += v * v;
    }
    frameRmsList.push(Math.sqrt(fSq / frameSize));
  }

  const sortedFrames = [...frameRmsList].sort((a, b) => a - b);
  const floorIdx = Math.max(0, Math.floor(sortedFrames.length * 0.18));
  const rawFloor = sortedFrames[floorIdx] ?? 0.001;
  const effectiveFloor = Math.min(rawFloor, 0.015);
  const speechThreshold = Math.max(0.0075, effectiveFloor * 2.0);

  let activeFrames = 0;
  let activeSumSq = 0;
  for (const fr of frameRmsList) {
    if (fr >= speechThreshold) {
      activeFrames++;
      activeSumSq += fr * fr;
    }
  }

  const activeSpeechMs = activeFrames * 20;
  const activeRms = activeFrames > 0 ? Math.sqrt(activeSumSq / activeFrames) : rms;
  const snrDb = 20 * Math.log10(Math.max(activeRms, 1e-6) / Math.max(effectiveFloor, 1e-6));
  const crestFactor = peak / Math.max(rms, 1e-6);

  if (rawFloor > 0.02 && crestFactor < 2.3 && zcr > 0.25) {
    return {
      isSpeech: false,
      reason: 'noise',
      durationMs,
      activeSpeechMs: 0,
      rms: Number(rms.toFixed(5)),
      peak: Number(peak.toFixed(4)),
      snrDb: 0,
      zcr: Number(zcr.toFixed(3)),
    };
  }

  if (peak < 0.015 || activeSpeechMs < 120 || activeRms < 0.0065) {
    return {
      isSpeech: false,
      reason: 'silence',
      durationMs,
      activeSpeechMs,
      rms: Number(rms.toFixed(5)),
      peak: Number(peak.toFixed(4)),
      snrDb: Number(snrDb.toFixed(1)),
      zcr: Number(zcr.toFixed(3)),
    };
  }

  if (zcr > 0.36 && snrDb < 8) {
    return {
      isSpeech: false,
      reason: 'noise',
      durationMs,
      activeSpeechMs,
      rms: Number(rms.toFixed(5)),
      peak: Number(peak.toFixed(4)),
      snrDb: Number(snrDb.toFixed(1)),
      zcr: Number(zcr.toFixed(3)),
    };
  }

  return {
    isSpeech: true,
    reason: 'ok',
    durationMs,
    activeSpeechMs,
    rms: Number(rms.toFixed(5)),
    peak: Number(peak.toFixed(4)),
    snrDb: Number(snrDb.toFixed(1)),
    zcr: Number(zcr.toFixed(3)),
  };
}

/**
 * Conditions microphone audio for clearer Whisper Quran recognition:
 * 1. DC-offset removal
 * 2. 85 Hz 1st-order high-pass filter
 * 3. Smooth RMS leveling toward ~0.105 with soft-knee limiter
 */
export function conditionSpeechWindow(samples: Float32Array, vad: VadDiagnostics): Float32Array {
  if (!vad.isSpeech || samples.length === 0) return samples;
  const n = samples.length;

  let mean = 0;
  for (let i = 0; i < n; i++) mean += samples[i];
  mean /= n;

  const hpAlpha = 0.967;
  const filtered = new Float32Array(n);
  let prevIn = samples[0] - mean;
  let prevOut = prevIn;
  filtered[0] = prevIn;
  let postSqSum = prevOut * prevOut;

  for (let i = 1; i < n; i++) {
    const x = samples[i] - mean;
    const y = hpAlpha * (prevOut + x - prevIn);
    prevIn = x;
    prevOut = y;
    filtered[i] = y;
    postSqSum += y * y;
  }

  const postRms = Math.sqrt(postSqSum / n);
  const activeRatio = Math.max(0.25, Math.min(1, vad.activeSpeechMs / Math.max(1, vad.durationMs)));
  const estSpeechRms = postRms / Math.sqrt(activeRatio);
  const targetSpeechRms = 0.105;
  const gain = Math.max(0.55, Math.min(6.5, targetSpeechRms / Math.max(estSpeechRms, 0.008)));

  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let v = filtered[i] * gain;
    const absV = v < 0 ? -v : v;
    if (absV > 0.84) {
      const sign = v < 0 ? -1 : 1;
      v = sign * (0.84 + 0.14 * Math.tanh((absV - 0.84) / 0.18));
    }
    out[i] = v;
  }
  return out;
}
