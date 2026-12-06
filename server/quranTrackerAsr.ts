import fs from 'node:fs';
import path from 'node:path';
import {env, pipeline} from '@huggingface/transformers';

export const QURAN_WHISPER_SOURCE_MODEL = 'tarteel-ai/whisper-base-ar-quran';
export const QURAN_WHISPER_ONNX_REPO = 'eventhorizon0/tarteel-ai-onnx-whisper-base-ar-quran';
export const TARGET_SAMPLE_RATE = 16000;
export const MAX_WINDOW_SAMPLES = TARGET_SAMPLE_RATE * 3.2; // Legacy upper-bound export
export const MAX_RING_BUFFER_SAMPLES = TARGET_SAMPLE_RATE * 6.5; // Legacy ring-bound export
export const OVERLAP_TAIL_SAMPLES = TARGET_SAMPLE_RATE * 0.75; // Legacy overlap export
const STREAM_WINDOW_SAMPLES = Math.round(TARGET_SAMPLE_RATE * 2.1); // Low-latency 2.1s decode slice
const STREAM_RING_BUFFER_SAMPLES = Math.round(TARGET_SAMPLE_RATE * 5.0);
const STREAM_OVERLAP_SAMPLES = Math.round(TARGET_SAMPLE_RATE * 0.5);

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

export interface StreamingAsrTranscriptEvent {
  type: 'transcript' | 'vad_skip' | 'status' | 'error';
  seq: number;
  transcript?: string;
  latencyMs?: number;
  windowStartMs?: number;
  windowEndMs?: number;
  vad?: VadDiagnostics;
  ready?: boolean;
  loading?: boolean;
  error?: string;
}

interface AsrPipelineFn {
  (audio: Float32Array, options?: Record<string, unknown>): Promise<{text?: string}>;
}

let asrPipelinePromise: Promise<AsrPipelineFn> | null = null;
let asrReady = false;
let asrLoading = false;
let asrProgress: number | null = null;
let asrLoadedBytes: number | undefined;
let asrTotalBytes: number | undefined;
let lastLoadError: string | null = null;

type LoadProgressListener = (status: {
  ready: boolean;
  loading: boolean;
  progress: number | null;
  loadedBytes?: number;
  totalBytes?: number;
}) => void;
const loadProgressListeners = new Set<LoadProgressListener>();

export function subscribeQuranAsrLoadProgress(listener: LoadProgressListener): () => void {
  loadProgressListeners.add(listener);
  return () => {
    loadProgressListeners.delete(listener);
  };
}

function notifyLoadProgress(): void {
  const snapshot = {
    ready: asrReady,
    loading: asrLoading,
    progress: asrProgress,
    loadedBytes: asrLoadedBytes,
    totalBytes: asrTotalBytes,
  };
  for (const listener of loadProgressListeners) {
    try {
      listener(snapshot);
    } catch {
      // Ignore closed client listener errors
    }
  }
}

// Configure HuggingFace cache strictly inside server workspace cache directory
env.cacheDir = path.resolve(process.cwd(), '.mushaf-cache', 'hf-models');
env.allowLocalModels = true;

export function getQuranAsrStatus(): {
  ready: boolean;
  loading: boolean;
  progress: number | null;
  loadedBytes?: number;
  totalBytes?: number;
  model: string;
  onnxRepo: string;
  error: string | null;
} {
  return {
    ready: asrReady,
    loading: asrLoading,
    progress: asrProgress,
    loadedBytes: asrLoadedBytes,
    totalBytes: asrTotalBytes,
    model: QURAN_WHISPER_SOURCE_MODEL,
    onnxRepo: QURAN_WHISPER_ONNX_REPO,
    error: lastLoadError,
  };
}

export async function ensureQuranAsrLoaded(): Promise<AsrPipelineFn> {
  if (asrPipelinePromise) {
    return asrPipelinePromise;
  }
  asrLoading = true;
  asrProgress = 0;
  asrLoadedBytes = undefined;
  asrTotalBytes = undefined;
  lastLoadError = null;
  notifyLoadProgress();

  asrPipelinePromise = (async () => {
    let lastEmitAt = 0;
    try {
      // Optional private HuggingFace token stays strictly server-side if provided
      if (process.env.HF_TOKEN && !process.env.HF_ACCESS_TOKEN) {
        process.env.HF_ACCESS_TOKEN = process.env.HF_TOKEN;
      }

      const localModelDir = path.resolve(
        process.cwd(),
        '.mushaf-cache',
        'hf-models',
        ...QURAN_WHISPER_ONNX_REPO.split('/')
      );
      const hasLocalQuantizedCache =
        fs.existsSync(path.join(localModelDir, 'config.json')) &&
        fs.existsSync(path.join(localModelDir, 'onnx', 'encoder_model_quantized.onnx')) &&
        fs.existsSync(path.join(localModelDir, 'onnx', 'decoder_model_merged_quantized.onnx'));

      const progressCallback = (info: {
        status?: string;
        progress?: number;
        loaded?: number;
        total?: number;
      }) => {
        if (info?.status !== 'progress_total' && info?.status !== 'progress') return;
        const pct = Math.max(0, Math.min(99, Math.round(info.progress ?? 0)));
        const now = Date.now();
        if (pct === asrProgress && now - lastEmitAt < 250) return;
        asrProgress = pct;
        asrLoadedBytes = typeof info.loaded === 'number' ? info.loaded : asrLoadedBytes;
        asrTotalBytes = typeof info.total === 'number' ? info.total : asrTotalBytes;
        lastEmitAt = now;
        notifyLoadProgress();
      };

      const loadPipeline = async (localOnly: boolean): Promise<AsrPipelineFn> =>
        (await pipeline('automatic-speech-recognition', QURAN_WHISPER_ONNX_REPO, {
          dtype: 'q8',
          device: 'cpu',
          local_files_only: localOnly,
          progress_callback: progressCallback,
        })) as unknown as AsrPipelineFn;

      let loaded: AsrPipelineFn | null = null;
      if (hasLocalQuantizedCache) {
        try {
          loaded = await loadPipeline(true);
        } catch {
          loaded = null;
        }
      }

      if (!loaded) {
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            loaded = await loadPipeline(false);
            break;
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err ?? '');
            if (attempt < 2 && /rate\s*exceeded|429|too many requests/i.test(msg)) {
              await new Promise((resolve) => setTimeout(resolve, 1200 * (attempt + 1)));
              continue;
            }
            throw err;
          }
        }
      }

      if (!loaded) {
        throw new Error('Failed to load Whisper Quran model');
      }

      // Warmup 1s silent pass once so first spoken word doesn't incur JIT/graph setup delay
      try {
        await loaded(new Float32Array(TARGET_SAMPLE_RATE), {
          max_new_tokens: 8,
          num_beams: 1,
          do_sample: false,
        });
      } catch {
        // Ignore warmup failure
      }

      asrReady = true;
      asrLoading = false;
      asrProgress = 100;
      notifyLoadProgress();
      return loaded;
    } catch (err) {
      asrLoading = false;
      asrReady = false;
      asrProgress = null;
      asrPipelinePromise = null;
      const rawMsg = err instanceof Error ? err.message : 'Failed to load Whisper Quran model';
      lastLoadError = /rate\s*exceeded|429|too many requests/i.test(rawMsg)
        ? 'تم تجاوز حد الطلبات مؤقتاً أثناء تحميل النموذج — يرجى المحاولة بعد قليل.'
        : rawMsg;
      notifyLoadProgress();
      throw err;
    }
  })();

  return asrPipelinePromise;
}

/**
 * Lightweight acoustic Voice Activity Detection & anti-hallucination gate.
 * Prevents Whisper from ever hallucinating words (e.g. "والمؤمنين") on silence or mic hiss.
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
  // Cap reference noise floor so continuous sustained voiced speech (e.g. Madd with no silent gaps)
  // doesn't inflate the speech threshold above speech RMS itself.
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

  // If stationary broadband noise raises rawFloor high with flat crest factor & high ZCR, treat as noise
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

  // Broadband stationary mic hiss / fan noise has very high ZCR with flat crest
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
 * 2. 85 Hz 1st-order high-pass filter (removes breath thumps, AC hum, chassis handling noise)
 * 3. Smooth RMS leveling toward ~0.105 with soft-knee limiter (lifts quiet soft consonants cleanly)
 */
export function conditionSpeechWindow(samples: Float32Array, vad: VadDiagnostics): Float32Array {
  if (!vad.isSpeech || samples.length === 0) return samples;
  const n = samples.length;

  let mean = 0;
  for (let i = 0; i < n; i++) mean += samples[i];
  mean /= n;

  // High-pass @ ~85 Hz at 16 kHz -> alpha = 0.967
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
    // Soft-knee limiter above 0.84 to preserve vocal harmonics without hard clipping
    const absV = v < 0 ? -v : v;
    if (absV > 0.84) {
      const sign = v < 0 ? -1 : 1;
      v = sign * (0.84 + 0.14 * Math.tanh((absV - 0.84) / 0.18));
    }
    out[i] = v;
  }
  return out;
}

function trimSpeechEdges(samples: Float32Array): Float32Array {
  const minSamples = Math.round(TARGET_SAMPLE_RATE * 0.42);
  if (samples.length <= minSamples) return samples;

  const frameSize = 320; // 20ms at 16kHz
  const padSamples = Math.round(TARGET_SAMPLE_RATE * 0.14);
  let firstActive = -1;
  let lastActive = -1;

  for (let off = 0; off + frameSize <= samples.length; off += frameSize) {
    let sq = 0;
    for (let j = 0; j < frameSize; j++) {
      const s = samples[off + j];
      sq += s * s;
    }
    const rms = Math.sqrt(sq / frameSize);
    if (rms >= 0.0065) {
      if (firstActive < 0) firstActive = off;
      lastActive = off + frameSize;
    }
  }

  if (firstActive < 0) return samples;

  let start = Math.max(0, firstActive - padSamples);
  let end = Math.min(samples.length, lastActive + padSamples);
  if (end - start < minSamples) {
    const deficit = minSamples - (end - start);
    const addBefore = Math.floor(deficit / 2);
    start = Math.max(0, start - addBefore);
    end = Math.min(samples.length, start + minSamples);
    if (end - start < minSamples) {
      start = Math.max(0, end - minSamples);
    }
  }
  return start === 0 && end === samples.length ? samples : samples.slice(start, end);
}

export async function transcribeQuranAudioWindow(samples: Float32Array): Promise<{
  transcript: string;
  latencyMs: number;
  vad: VadDiagnostics;
}> {
  const trimmed = trimSpeechEdges(samples);
  const vad = evaluateAudioBufferVad(trimmed);
  if (!vad.isSpeech) {
    return {
      transcript: '',
      latencyMs: 0,
      vad,
    };
  }

  const transcriber = await ensureQuranAsrLoaded();
  const conditioned = conditionSpeechWindow(trimmed, vad);
  const t0 = Date.now();
  const res = await transcriber(conditioned, {
    max_new_tokens: 16,
    num_beams: 1,
    do_sample: false,
    return_timestamps: false,
  });
  const latencyMs = Date.now() - t0;

  return {
    transcript: typeof res?.text === 'string' ? res.text.trim() : '',
    latencyMs,
    vad,
  };
}

export function int16BufferToFloat32(buf: Buffer): Float32Array {
  const sampleCount = Math.floor(buf.byteLength / 2);
  const out = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    out[i] = buf.readInt16LE(i * 2) / 32768;
  }
  return out;
}

/**
 * Bounded per-connection streaming ASR session.
 * Maintains a sliding rolling speech buffer (max ~4.6s) and ensures at most one inference
 * runs concurrently while queuing the latest frames for immediate follow-up execution.
 */
export class StreamingQuranAsrSession {
  private pcmQueue: Float32Array[] = [];
  private pcmQueueSamples = 0;
  private totalSamplesReceived = 0;
  private windowOffsetSamples = 0;
  private lastInferredEndSamples = 0;
  private seq = 0;
  private closed = false;
  private inFlight = false;
  private pendingTrigger = false;
  private pauseTimer: NodeJS.Timeout | null = null;
  private readonly emit: (event: StreamingAsrTranscriptEvent) => void;

  constructor(emit: (event: StreamingAsrTranscriptEvent) => void) {
    this.emit = emit;
  }

  private compactQueueIntoContiguous(): Float32Array {
    if (this.pcmQueue.length === 0) return new Float32Array(0);
    if (this.pcmQueue.length === 1) return this.pcmQueue[0];
    const merged = new Float32Array(this.pcmQueueSamples);
    let off = 0;
    for (const chunk of this.pcmQueue) {
      merged.set(chunk, off);
      off += chunk.length;
    }
    this.pcmQueue = [merged];
    return merged;
  }

  private dropSamplesFromQueueFront(dropCount: number): void {
    if (dropCount <= 0) return;
    let remaining = dropCount;
    while (remaining > 0 && this.pcmQueue.length > 0) {
      const head = this.pcmQueue[0];
      if (head.length <= remaining) {
        this.pcmQueue.shift();
        this.pcmQueueSamples -= head.length;
        this.windowOffsetSamples += head.length;
        remaining -= head.length;
      } else {
        this.pcmQueue[0] = head.subarray(remaining);
        this.pcmQueueSamples -= remaining;
        this.windowOffsetSamples += remaining;
        remaining = 0;
      }
    }
  }

  reset(): void {
    this.pcmQueue = [];
    this.pcmQueueSamples = 0;
    this.totalSamplesReceived = 0;
    this.windowOffsetSamples = 0;
    this.lastInferredEndSamples = 0;
    if (this.pauseTimer) {
      clearTimeout(this.pauseTimer);
      this.pauseTimer = null;
    }
  }

  close(): void {
    this.closed = true;
    this.reset();
  }

  pushInt16Pcm(pcmChunk: Buffer): void {
    if (this.closed || pcmChunk.byteLength < 2) return;
    const incoming = int16BufferToFloat32(pcmChunk);
    if (incoming.length === 0) return;

    this.pcmQueue.push(incoming);
    this.pcmQueueSamples += incoming.length;
    this.totalSamplesReceived += incoming.length;

    if (this.pcmQueueSamples > STREAM_RING_BUFFER_SAMPLES) {
      this.dropSamplesFromQueueFront(this.pcmQueueSamples - STREAM_RING_BUFFER_SAMPLES);
    }

    // Schedule fast micro-pause flush if user pauses briefly mid-Ayah
    if (this.pauseTimer) {
      clearTimeout(this.pauseTimer);
    }
    this.pauseTimer = setTimeout(() => {
      this.pauseTimer = null;
      if (!this.closed && this.pcmQueueSamples >= TARGET_SAMPLE_RATE * 0.3) {
        this.scheduleInference();
      }
    }, 120);

    const newSamplesSinceLast = this.totalSamplesReceived - this.lastInferredEndSamples;
    const isInitialBurst =
      this.lastInferredEndSamples === 0 && this.pcmQueueSamples >= TARGET_SAMPLE_RATE * 0.42;
    const isSteadyStep = newSamplesSinceLast >= TARGET_SAMPLE_RATE * 0.38;

    if (isInitialBurst || isSteadyStep) {
      this.scheduleInference();
    }
  }

  flushNow(): void {
    if (this.closed || this.pcmQueueSamples < TARGET_SAMPLE_RATE * 0.28) return;
    this.scheduleInference();
  }

  private scheduleInference(): void {
    if (this.closed) return;
    if (this.inFlight) {
      this.pendingTrigger = true;
      return;
    }
    void this.runCycle();
  }

  private async runCycle(): Promise<void> {
    if (this.closed || this.inFlight) return;
    this.inFlight = true;
    this.pendingTrigger = false;

    const contiguous = this.compactQueueIntoContiguous();
    const bufferedEndSample = this.windowOffsetSamples + contiguous.length;

    // Decode from previous tail, jumping forward to live speech if CPU fell >2.2s behind
    let desiredStartSample =
      this.lastInferredEndSamples > 0
        ? Math.max(this.windowOffsetSamples, this.lastInferredEndSamples - STREAM_OVERLAP_SAMPLES)
        : this.windowOffsetSamples;

    if (bufferedEndSample - this.lastInferredEndSamples > TARGET_SAMPLE_RATE * 2.2) {
      desiredStartSample = Math.max(
        this.windowOffsetSamples,
        bufferedEndSample - STREAM_WINDOW_SAMPLES
      );
    }

    const relStart = Math.max(0, Math.min(contiguous.length, desiredStartSample - this.windowOffsetSamples));
    const relEnd = Math.min(contiguous.length, relStart + STREAM_WINDOW_SAMPLES);
    const snapshot = contiguous.slice(relStart, relEnd);

    const startSample = this.windowOffsetSamples + relStart;
    const endSample = this.windowOffsetSamples + relEnd;
    const startMs = Math.round((startSample / TARGET_SAMPLE_RATE) * 1000);
    const endMs = Math.round((endSample / TARGET_SAMPLE_RATE) * 1000);
    this.lastInferredEndSamples = endSample;

    try {
      const result = await transcribeQuranAudioWindow(snapshot);
      if (this.closed) return;

      const nextSeq = ++this.seq;
      if (!result.vad.isSpeech || !result.transcript) {
        this.emit({
          type: 'vad_skip',
          seq: nextSeq,
          windowStartMs: startMs,
          windowEndMs: endMs,
          vad: result.vad,
        });
      } else {
        this.emit({
          type: 'transcript',
          seq: nextSeq,
          transcript: result.transcript,
          latencyMs: result.latencyMs,
          windowStartMs: startMs,
          windowEndMs: endMs,
          vad: result.vad,
        });
      }

      const safeKeepFromSample = Math.max(
        this.windowOffsetSamples,
        endSample - STREAM_OVERLAP_SAMPLES
      );
      const drop = safeKeepFromSample - this.windowOffsetSamples;
      if (drop > 0) {
        this.dropSamplesFromQueueFront(drop);
      }
    } catch (err) {
      if (!this.closed) {
        this.emit({
          type: 'error',
          seq: ++this.seq,
          error: err instanceof Error ? err.message : 'ASR inference failed',
        });
      }
    } finally {
      this.inFlight = false;
      const latestEndSample = this.windowOffsetSamples + this.pcmQueueSamples;
      const unreadTail = latestEndSample - this.lastInferredEndSamples;
      if ((this.pendingTrigger || unreadTail >= TARGET_SAMPLE_RATE * 0.36) && !this.closed) {
        this.pendingTrigger = false;
        void this.runCycle();
      }
    }
  }
}
