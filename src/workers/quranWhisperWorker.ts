import {env, pipeline} from '@huggingface/transformers';
import {
  conditionSpeechWindow,
  evaluateAudioBufferVad,
  int16ArrayToFloat32,
  TARGET_SAMPLE_RATE,
} from '../lib/quranAudioVad';

export const QURAN_WHISPER_SOURCE_MODEL = 'tarteel-ai/whisper-base-ar-quran';
export const QURAN_WHISPER_ONNX_REPO = 'eventhorizon0/tarteel-ai-onnx-whisper-base-ar-quran';

// Tighter real-time browser streaming window so single-threaded WASM decodes fast without falling behind
const BROWSER_MAX_WINDOW_SAMPLES = Math.round(TARGET_SAMPLE_RATE * 2.0);
const BROWSER_OVERLAP_SAMPLES = Math.round(TARGET_SAMPLE_RATE * 0.5);
const BROWSER_RING_BUFFER_SAMPLES = Math.round(TARGET_SAMPLE_RATE * 5.0);

function configureWasmBackend(): void {
  env.allowLocalModels = false;
  env.useBrowserCache = true;
  const wasm = env.backends?.onnx?.wasm;
  if (wasm) {
    wasm.simd = true;
    wasm.proxy = false;
    if (typeof self !== 'undefined' && !self.crossOriginIsolated) {
      wasm.numThreads = 1;
    }
  }
}

configureWasmBackend();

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
let pcmQueue: Float32Array[] = [];
let pcmQueueSamples = 0;
let windowOffsetSamples = 0;
let totalSamplesReceived = 0;
let lastInferredEndSamples = 0;
let seq = 0;
let inFlight = false;
let pendingTrigger = false;
let pauseTimer: number | null = null;

function compactQueueIntoContiguous(): Float32Array {
  if (pcmQueue.length === 0) return new Float32Array(0);
  if (pcmQueue.length === 1) return pcmQueue[0];
  const merged = new Float32Array(pcmQueueSamples);
  let off = 0;
  for (const chunk of pcmQueue) {
    merged.set(chunk, off);
    off += chunk.length;
  }
  pcmQueue = [merged];
  return merged;
}

function dropSamplesFromQueueFront(dropCount: number): void {
  if (dropCount <= 0) return;
  let remaining = dropCount;
  while (remaining > 0 && pcmQueue.length > 0) {
    const head = pcmQueue[0];
    if (head.length <= remaining) {
      pcmQueue.shift();
      pcmQueueSamples -= head.length;
      windowOffsetSamples += head.length;
      remaining -= head.length;
    } else {
      pcmQueue[0] = head.subarray(remaining);
      pcmQueueSamples -= remaining;
      windowOffsetSamples += remaining;
      remaining = 0;
    }
  }
}

/**
 * Lightweight edge silence trimmer preserving ~160ms lead/tail padding and >= 0.45s minimum
 * so Whisper does not waste WASM decoder iterations on silence.
 */
function trimSpeechEdges(samples: Float32Array): Float32Array {
  const minSamples = Math.round(TARGET_SAMPLE_RATE * 0.45);
  if (samples.length <= minSamples) return samples;

  const frameSize = 320; // 20ms at 16kHz
  const padSamples = Math.round(TARGET_SAMPLE_RATE * 0.16);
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

async function ensureBrowserAsrLoaded(): Promise<AsrPipelineFn> {
  if (asrPipelinePromise) return asrPipelinePromise;

  configureWasmBackend();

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
      let loaded: AsrPipelineFn | null = null;
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          // Mustanad/whisper-base-ar-quran-onnx is an 8-bit dynamic QUInt8 ONNX export of
          // tarteel-ai/whisper-base-ar-quran. It must run on WASM (WebGPU corrupts 8-bit quantized ops)
          // and must not pass language/task overrides.
          loaded = (await pipeline(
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
                const st = info?.status;
                if (
                  st !== 'progress_total' &&
                  st !== 'progress' &&
                  st !== 'initiate' &&
                  st !== 'download' &&
                  st !== 'done'
                ) {
                  return;
                }
                const rawPct =
                  st === 'initiate' || st === 'download'
                    ? Math.max(0, lastProgress)
                    : typeof info.progress === 'number'
                      ? info.progress
                      : lastProgress >= 0
                        ? lastProgress
                        : 0;
                const pct = Math.max(0, Math.min(99, Math.round(rawPct)));
                const now = Date.now();
                if (pct === lastProgress && now - lastEmitAt < 250) return;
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
              },
            }
          )) as unknown as AsrPipelineFn;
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

      if (!loaded) {
        throw new Error('تعذر تحميل أو تشغيل نموذج التتبع داخل المتصفح.');
      }

      await loaded(new Float32Array(TARGET_SAMPLE_RATE), {
        max_new_tokens: 8,
        num_beams: 1,
        do_sample: false,
        return_timestamps: false,
      });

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
      const rawMsg = err instanceof Error ? err.message : '';
      if (/rate\s*exceeded|429|too many requests/i.test(rawMsg)) {
        throw new Error('تم تجاوز حد الطلبات مؤقتاً أثناء تحميل النموذج — انتظر لحظة وأعد المحاولة.');
      }
      throw err instanceof Error ? err : new Error('تعذر تحميل أو تشغيل نموذج التتبع داخل المتصفح.');
    }
  })();

  return asrPipelinePromise;
}

function resetStreamState(): void {
  pcmQueue = [];
  pcmQueueSamples = 0;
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

  const contiguous = compactQueueIntoContiguous();
  const bufferedEndSample = windowOffsetSamples + contiguous.length;

  let desiredStartSample =
    lastInferredEndSamples > 0
      ? Math.max(windowOffsetSamples, lastInferredEndSamples - BROWSER_OVERLAP_SAMPLES)
      : windowOffsetSamples;

  // Live backlog catch-up: if single-threaded WASM fell >2.2s behind, jump straight to live speech
  if (bufferedEndSample - lastInferredEndSamples > TARGET_SAMPLE_RATE * 2.2) {
    desiredStartSample = Math.max(
      windowOffsetSamples,
      bufferedEndSample - BROWSER_MAX_WINDOW_SAMPLES
    );
  }

  const relStart = Math.max(0, Math.min(contiguous.length, desiredStartSample - windowOffsetSamples));
  const relEnd = Math.min(contiguous.length, relStart + BROWSER_MAX_WINDOW_SAMPLES);
  const rawSnapshot = contiguous.slice(relStart, relEnd);

  const startSample = windowOffsetSamples + relStart;
  const endSample = windowOffsetSamples + relEnd;
  const startMs = Math.round((startSample / TARGET_SAMPLE_RATE) * 1000);
  const endMs = Math.round((endSample / TARGET_SAMPLE_RATE) * 1000);
  lastInferredEndSamples = endSample;

  try {
    const trimmed = trimSpeechEdges(rawSnapshot);
    const vad = evaluateAudioBufferVad(trimmed);
    if (!vad.isSpeech) {
      postWorkerMessage({
        type: 'vad_skip',
        seq: ++seq,
        windowStartMs: startMs,
        windowEndMs: endMs,
      });
    } else {
      const transcriber = await ensureBrowserAsrLoaded();
      const conditioned = conditionSpeechWindow(trimmed, vad);
      const t0 = Date.now();
      const res = await transcriber(conditioned, {
        max_new_tokens: 16,
        num_beams: 1,
        do_sample: false,
        return_timestamps: false,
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

    const safeKeepFromSample = Math.max(windowOffsetSamples, endSample - BROWSER_OVERLAP_SAMPLES);
    const drop = safeKeepFromSample - windowOffsetSamples;
    if (drop > 0) {
      dropSamplesFromQueueFront(drop);
    }
  } catch (err) {
    postWorkerMessage({
      type: 'error',
      seq: ++seq,
      error: err instanceof Error ? err.message : 'تعذر تحليل التلاوة داخل المتصفح.',
    });
  } finally {
    inFlight = false;
    const latestEndSample = windowOffsetSamples + pcmQueueSamples;
    const unreadTail = latestEndSample - lastInferredEndSamples;
    if (unreadTail >= TARGET_SAMPLE_RATE * 0.40 || pendingTrigger) {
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
    if (pcmQueueSamples >= TARGET_SAMPLE_RATE * 0.28) {
      scheduleInference();
    }
    return;
  }

  if (msg.type === 'pcm' && msg.pcmBuffer instanceof ArrayBuffer) {
    const int16 = new Int16Array(msg.pcmBuffer);
    const incoming = int16ArrayToFloat32(int16);
    if (incoming.length === 0) return;

    pcmQueue.push(incoming);
    pcmQueueSamples += incoming.length;
    totalSamplesReceived += incoming.length;

    if (pcmQueueSamples > BROWSER_RING_BUFFER_SAMPLES) {
      dropSamplesFromQueueFront(pcmQueueSamples - BROWSER_RING_BUFFER_SAMPLES);
    }

    if (pauseTimer !== null) {
      self.clearTimeout(pauseTimer);
    }
    pauseTimer = self.setTimeout(() => {
      pauseTimer = null;
      if (pcmQueueSamples >= TARGET_SAMPLE_RATE * 0.30) {
        scheduleInference();
      }
    }, 130);

    const newSamplesSinceLast = totalSamplesReceived - lastInferredEndSamples;
    const isInitialBurst =
      lastInferredEndSamples === 0 && pcmQueueSamples >= TARGET_SAMPLE_RATE * 0.48;
    const isSteadyStep = newSamplesSinceLast >= TARGET_SAMPLE_RATE * 0.44;

    if (isInitialBurst || isSteadyStep) {
      scheduleInference();
    }
  }
};
