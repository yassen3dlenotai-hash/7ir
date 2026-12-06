import {env, pipeline} from '@huggingface/transformers';
import {
  conditionSpeechWindow,
  evaluateAudioBufferVad,
  int16ArrayToFloat32,
  MAX_RING_BUFFER_SAMPLES,
  MAX_WINDOW_SAMPLES,
  OVERLAP_TAIL_SAMPLES,
  TARGET_SAMPLE_RATE,
} from '../lib/quranAudioVad';

export const QURAN_WHISPER_SOURCE_MODEL = 'tarteel-ai/whisper-base-ar-quran';
export const QURAN_WHISPER_ONNX_REPO = 'Mustanad/whisper-base-ar-quran-onnx';

// Static hosting (GitHub Pages / Netlify / offline PWA): download ONNX weights from HuggingFace CDN
// once and persist cleanly inside browser Cache API across sessions.
env.allowLocalModels = false;
env.useBrowserCache = true;
if (typeof self !== 'undefined' && !self.crossOriginIsolated && env.backends?.onnx?.wasm) {
  env.backends.onnx.wasm.numThreads = 1;
}

interface WorkerScopeLike {
  postMessage(message: unknown): void;
}

const workerScope = self as unknown as WorkerScopeLike;

function postWorkerMessage(payload: Record<string, unknown>): void {
  workerScope.postMessage(payload);
}

interface AsrPipelineFn {
  (audio: Float32Array, options?: Record<string, unknown>): Promise<{text?: string}>;
}

let asrPipelinePromise: Promise<AsrPipelineFn> | null = null;
let buffer = new Float32Array(0);
let totalSamplesReceived = 0;
let windowOffsetSamples = 0;
let lastInferredEndSamples = 0;
let seq = 0;
let inFlight = false;
let pendingTrigger = false;
let pauseTimer: number | null = null;

async function ensureBrowserAsrLoaded(): Promise<AsrPipelineFn> {
  if (asrPipelinePromise) return asrPipelinePromise;

  if (typeof self !== 'undefined' && !self.crossOriginIsolated && env.backends?.onnx?.wasm) {
    env.backends.onnx.wasm.numThreads = 1;
  }

  postWorkerMessage({
    type: 'status',
    seq: 0,
    ready: false,
    loading: true,
    progress: 0,
    model: QURAN_WHISPER_SOURCE_MODEL,
    onnxRepo: QURAN_WHISPER_ONNX_REPO,
  });

  asrPipelinePromise = (async () => {
    let lastProgress = -1;
    let lastEmitAt = 0;

    try {
      // Mustanad/whisper-base-ar-quran-onnx is an 8-bit dynamic QUInt8 ONNX export of
      // tarteel-ai/whisper-base-ar-quran. It must run on WASM (WebGPU corrupts 8-bit quantized ops)
      // and must not pass language/task overrides.
      const loaded = (await pipeline(
        'automatic-speech-recognition',
        QURAN_WHISPER_ONNX_REPO,
        {
          dtype: 'q8',
          device: 'wasm',
          progress_callback: (info: {
            status?: string;
            progress?: number;
            loaded?: number;
            total?: number;
          }) => {
            if (info?.status !== 'progress_total' && info?.status !== 'progress') return;
            const rawPct = typeof info.progress === 'number' ? info.progress : 0;
            const pct = Math.max(0, Math.min(99, Math.round(rawPct)));
            const now = Date.now();
            if (pct === lastProgress && now - lastEmitAt < 250) return;
            if (pct !== lastProgress || now - lastEmitAt >= 250) {
              lastProgress = pct;
              lastEmitAt = now;
              postWorkerMessage({
                type: 'status',
                seq: 0,
                ready: false,
                loading: true,
                progress: pct,
                loadedBytes: typeof info.loaded === 'number' ? info.loaded : undefined,
                totalBytes: typeof info.total === 'number' ? info.total : undefined,
                model: QURAN_WHISPER_SOURCE_MODEL,
                onnxRepo: QURAN_WHISPER_ONNX_REPO,
              });
            }
          },
        }
      )) as unknown as AsrPipelineFn;

      try {
        await loaded(new Float32Array(TARGET_SAMPLE_RATE), {
          max_new_tokens: 8,
          num_beams: 1,
          do_sample: false,
        });
      } catch {
        // Ignore warmup failure
      }

      postWorkerMessage({
        type: 'status',
        seq: 0,
        ready: true,
        loading: false,
        progress: 100,
        model: QURAN_WHISPER_SOURCE_MODEL,
        onnxRepo: QURAN_WHISPER_ONNX_REPO,
      });
      return loaded;
    } catch (err) {
      asrPipelinePromise = null;
      throw err instanceof Error ? err : new Error('تعذر تحميل نموذج التتبع داخل المتصفح.');
    }
  })();

  return asrPipelinePromise;
}

function resetStreamState(): void {
  buffer = new Float32Array(0);
  totalSamplesReceived = 0;
  windowOffsetSamples = 0;
  lastInferredEndSamples = 0;
  if (pauseTimer !== null) {
    self.clearTimeout(pauseTimer);
    pauseTimer = null;
  }
}

function scheduleInference(): void {
  if (inFlight) {
    pendingTrigger = true;
    return;
  }
  void runCycle();
}

async function runCycle(): Promise<void> {
  if (inFlight) return;
  inFlight = true;
  pendingTrigger = false;

  const desiredStartSample =
    lastInferredEndSamples > 0
      ? Math.max(windowOffsetSamples, lastInferredEndSamples - OVERLAP_TAIL_SAMPLES)
      : windowOffsetSamples;

  const relStart = Math.max(0, Math.min(buffer.length, desiredStartSample - windowOffsetSamples));
  const relEnd = Math.min(buffer.length, relStart + MAX_WINDOW_SAMPLES);
  const snapshot = buffer.slice(relStart, relEnd);

  const startSample = windowOffsetSamples + relStart;
  const endSample = windowOffsetSamples + relEnd;
  const startMs = Math.round((startSample / TARGET_SAMPLE_RATE) * 1000);
  const endMs = Math.round((endSample / TARGET_SAMPLE_RATE) * 1000);
  lastInferredEndSamples = endSample;

  try {
    const vad = evaluateAudioBufferVad(snapshot);
    if (!vad.isSpeech) {
      postWorkerMessage({
        type: 'vad_skip',
        seq: ++seq,
        windowStartMs: startMs,
        windowEndMs: endMs,
      });
    } else {
      const transcriber = await ensureBrowserAsrLoaded();
      const conditioned = conditionSpeechWindow(snapshot, vad);
      const t0 = Date.now();
      const res = await transcriber(conditioned, {
        max_new_tokens: 28,
        num_beams: 1,
        do_sample: false,
      });
      const latencyMs = Date.now() - t0;
      const transcript = typeof res?.text === 'string' ? res.text.trim() : '';

      if (!transcript) {
        postWorkerMessage({
          type: 'vad_skip',
          seq: ++seq,
          windowStartMs: startMs,
          windowEndMs: endMs,
        });
      } else {
        postWorkerMessage({
          type: 'transcript',
          seq: ++seq,
          transcript,
          latencyMs,
          windowStartMs: startMs,
          windowEndMs: endMs,
        });
      }
    }

    const safeKeepFromSample = Math.max(windowOffsetSamples, endSample - OVERLAP_TAIL_SAMPLES);
    const drop = safeKeepFromSample - windowOffsetSamples;
    if (drop > 0 && drop < buffer.length) {
      buffer = buffer.slice(drop);
      windowOffsetSamples += drop;
    }
  } catch (err) {
    postWorkerMessage({
      type: 'error',
      seq: ++seq,
      error: err instanceof Error ? err.message : 'تعذر تحليل التلاوة داخل المتصفح.',
    });
  } finally {
    inFlight = false;
    const bufferedEndSample = windowOffsetSamples + buffer.length;
    const unreadTail = bufferedEndSample - lastInferredEndSamples;
    if (pendingTrigger || unreadTail >= TARGET_SAMPLE_RATE * 0.4) {
      pendingTrigger = false;
      void runCycle();
    }
  }
}

self.onmessage = (ev: MessageEvent<{type: string; pcmBuffer?: ArrayBuffer}>) => {
  const msg = ev.data;
  if (!msg) return;

  if (msg.type === 'warmup') {
    void ensureBrowserAsrLoaded().catch((err) => {
      postWorkerMessage({
        type: 'error',
        seq: ++seq,
        error: err instanceof Error ? err.message : 'تعذر تحميل النموذج الصوتي.',
      });
    });
    return;
  }

  if (msg.type === 'reset') {
    resetStreamState();
    return;
  }

  if (msg.type === 'flush') {
    if (buffer.length >= TARGET_SAMPLE_RATE * 0.3) {
      scheduleInference();
    }
    return;
  }

  if (msg.type === 'pcm' && msg.pcmBuffer instanceof ArrayBuffer) {
    const int16 = new Int16Array(msg.pcmBuffer);
    const incoming = int16ArrayToFloat32(int16);
    if (incoming.length === 0) return;

    const merged = new Float32Array(buffer.length + incoming.length);
    merged.set(buffer, 0);
    merged.set(incoming, buffer.length);
    totalSamplesReceived += incoming.length;

    if (merged.length > MAX_RING_BUFFER_SAMPLES) {
      const drop = merged.length - MAX_RING_BUFFER_SAMPLES;
      buffer = merged.slice(drop);
      windowOffsetSamples += drop;
    } else {
      buffer = merged;
    }

    if (pauseTimer !== null) {
      self.clearTimeout(pauseTimer);
    }
    pauseTimer = self.setTimeout(() => {
      pauseTimer = null;
      if (buffer.length >= TARGET_SAMPLE_RATE * 0.35) {
        scheduleInference();
      }
    }, 150);

    const newSamplesSinceLast = totalSamplesReceived - lastInferredEndSamples;
    const isInitialBurst =
      lastInferredEndSamples === 0 && buffer.length >= TARGET_SAMPLE_RATE * 0.55;
    const isSteadyStep = newSamplesSinceLast >= TARGET_SAMPLE_RATE * 0.48;

    if (isInitialBurst || isSteadyStep) {
      scheduleInference();
    }
  }
};
