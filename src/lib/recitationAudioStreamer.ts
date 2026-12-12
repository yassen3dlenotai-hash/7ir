import type {MemorizationPassage} from '@tilawa/core';
import type {PreparedMicrophone} from '@tilawa/core/web';
import type {WorkerInMessage, WorkerOutMessage} from '../workers/tilawaRecitationWorker';

/**
 * Low-latency real-time Quran word tracker powered by Tilawa v2 (@tilawa/core)
 * executing inside a dedicated background Web Worker.
 *
 * - ONNX Zipformer2 CTC inference + VAD + Viterbi alignment run 100% off the UI thread.
 * - Prefers 16kHz AudioContext when hardware permits so WebAudio resamples natively in C++.
 * - AudioWorklet batches ~80ms chunks to minimize IPC wakeups without adding perceptible lag.
 */

export type TrackerConnectionStatus =
  | 'idle'
  | 'connecting'
  | 'loading_model'
  | 'listening'
  | 'error';

export interface TrackerWordRefPayload {
  surah: number;
  ayah: number;
  word: number; // 1-based word index inside the ayah (Tilawa ref-v3)
  state: 'acquiring' | 'locked' | 'ambiguous' | 'lost';
  spanStart?: {surah: number; ayah: number; word: number};
}

export interface TrackerTranscriptMessage {
  type: 'transcript' | 'vad_skip' | 'status' | 'error';
  seq: number;
  transcript?: string;
  wordRef?: TrackerWordRefPayload;
  latencyMs?: number;
  windowStartMs?: number;
  windowEndMs?: number;
  ready?: boolean;
  loading?: boolean;
  progress?: number;
  loadedBytes?: number;
  totalBytes?: number;
  model?: string;
  onnxRepo?: string;
  error?: string;
}

export interface RecitationStartOptions {
  tasmeePassage?: MemorizationPassage;
}

export function computeWorkletChunkSize(sampleRate: number): number {
  const safeRate = Number.isFinite(sampleRate) && sampleRate > 0 ? sampleRate : 48000;
  return Math.max(512, Math.round(safeRate * 0.06));
}

export function downsampleFloat32ToInt16(
  input: Float32Array,
  inputSampleRate: number,
  targetSampleRate = 16000
): Int16Array {
  if (input.length === 0) return new Int16Array(0);

  let floatOut: Float32Array;
  if (Math.abs(inputSampleRate - targetSampleRate) < 10) {
    floatOut = input;
  } else {
    const ratio = inputSampleRate / targetSampleRate;
    const outLength = Math.max(1, Math.floor(input.length / ratio));
    floatOut = new Float32Array(outLength);
    for (let i = 0; i < outLength; i++) {
      const start = Math.floor(i * ratio);
      const end = Math.min(input.length, Math.floor((i + 1) * ratio));
      let sum = 0;
      let count = 0;
      for (let j = start; j < end; j++) {
        sum += input[j];
        count++;
      }
      floatOut[i] = count > 0 ? sum / count : input[Math.min(start, input.length - 1)];
    }
  }

  const out = new Int16Array(floatOut.length);
  for (let i = 0; i < floatOut.length; i++) {
    const s = Math.max(-1, Math.min(1, floatOut[i]));
    out[i] = s < 0 ? Math.round(s * 32768) : Math.round(s * 32767);
  }
  return out;
}

export interface RecitationAudioStreamerCallbacks {
  onStatusChange: (status: TrackerConnectionStatus) => void;
  onProgress?: (info: {progress: number | null; loadedBytes?: number; totalBytes?: number}) => void;
  onTranscript: (msg: TrackerTranscriptMessage) => void;
  onAudioLevel: (level01: number) => void;
  onError: (message: string) => void;
}

// Lightweight batched AudioWorklet: accumulates ~60ms frames and reports RMS ~12Hz
// so main-thread <-> worker IPC overhead stays minimal with crisp latency.
const BATCHED_TAP_WORKLET_CODE = `
registerProcessor("boslah-tilawa-tap", class extends AudioWorkletProcessor {
  constructor() {
    super();
    this.chunkSize = Math.max(512, Math.round(sampleRate * 0.06));
    this.buf = new Float32Array(this.chunkSize);
    this.offset = 0;
    this.levelAcc = 0;
    this.levelN = 0;
    this.levelInterval = Math.max(1024, Math.round(sampleRate / 12));
  }
  process(inputs) {
    const c = inputs[0] && inputs[0][0];
    if (!c || c.length === 0) return true;
    for (let i = 0; i < c.length; i++) {
      const v = c[i];
      this.levelAcc += v * v;
      this.buf[this.offset++] = v;
      if (this.offset === this.chunkSize) {
        const out = this.buf;
        this.buf = new Float32Array(this.chunkSize);
        this.offset = 0;
        this.port.postMessage({ type: "audio", samples: out }, [out.buffer]);
      }
    }
    this.levelN += c.length;
    if (this.levelN >= this.levelInterval) {
      const db = 10 * Math.log10(this.levelAcc / this.levelN + 1e-12);
      this.levelAcc = 0;
      this.levelN = 0;
      this.port.postMessage({ type: "level", db });
    }
    return true;
  }
});
`;

let sharedWorker: Worker | null = null;
let sharedModelReady = false;
let nextRequestId = 1;
let nextSessionId = 1;

function detectAutoWebTier(): 'lite' | 'full' {
  if (typeof navigator === 'undefined') return 'lite';
  const nav = navigator as Navigator & {
    deviceMemory?: number;
    userAgentData?: {mobile?: boolean};
  };
  if (typeof nav.deviceMemory === 'number' && nav.deviceMemory < 4) return 'lite';
  const ua = nav.userAgent ?? '';
  const isAppleMobile =
    /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && (nav.maxTouchPoints ?? 0) > 1);
  if (isAppleMobile) return 'lite';
  const isMobile = nav.userAgentData?.mobile ?? /Android|Mobile/i.test(ua);
  return isMobile ? 'lite' : 'full';
}

async function resolveBundledWasmAssets(): Promise<{
  wasmUrl?: string;
  mjsUrl?: string;
}> {
  return {};
}

function getSharedWorker(): Worker {
  if (!sharedWorker) {
    sharedWorker = new Worker(new URL('../workers/tilawaRecitationWorker.ts', import.meta.url), {
      type: 'module',
    });
  }
  return sharedWorker;
}

let backgroundPreloadStarted = false;

export async function preloadRecitationModel(): Promise<boolean> {
  if (sharedModelReady) return true;
  if (backgroundPreloadStarted) return false;
  if (typeof Worker === 'undefined') return false;
  backgroundPreloadStarted = true;

  try {
    const worker = getSharedWorker();
    const requestId = nextRequestId++;
    const {wasmUrl: bundledWasmUrl, mjsUrl: bundledMjsUrl} = await resolveBundledWasmAssets();

    return await new Promise<boolean>((resolve) => {
      const onInitMessage = (ev: MessageEvent<WorkerOutMessage>) => {
        const m = ev.data;
        if (m.type === 'ready' && m.requestId === requestId) {
          sharedModelReady = true;
          worker.removeEventListener('message', onInitMessage);
          resolve(true);
        } else if (m.type === 'error' && m.requestId === requestId) {
          worker.removeEventListener('message', onInitMessage);
          backgroundPreloadStarted = false;
          resolve(false);
        }
      };
      worker.addEventListener('message', onInitMessage);
      const initMsg: WorkerInMessage = {
        type: 'init',
        requestId,
        tier: detectAutoWebTier(),
        bundledWasmUrl,
        bundledMjsUrl,
      };
      worker.postMessage(initMsg);
    });
  } catch {
    backgroundPreloadStarted = false;
    return false;
  }
}

function createPreparedMicrophoneSync(): PreparedMicrophone {
  const devices = navigator.mediaDevices;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as {webkitAudioContext: typeof AudioContext}).webkitAudioContext;

  let context: AudioContext;
  try {
    context = new AudioCtx({sampleRate: 16000, latencyHint: 'interactive'});
  } catch {
    context = new AudioCtx({latencyHint: 'interactive'});
  }
  void context.resume().catch(() => {});

  // Tilawa explicitly recommends raw mic audio (echoCancellation/NS/AGC off)
  // so Quranic Madd elongations and soft consonants are never suppressed.
  // Fall back to `{audio: true}` if strict constraints reject on certain Android mics.
  const stream = devices
    .getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    })
    .catch((err: unknown) => {
      const name = err instanceof Error ? err.name : '';
      if (name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError') {
        return devices.getUserMedia({audio: true});
      }
      throw err;
    });
  stream.catch(() => {});

  let released = false;
  return {
    context,
    stream,
    release() {
      if (released) return;
      released = true;
      void stream.then((s) => s.getTracks().forEach((t) => t.stop()), () => {});
      void context.close().catch(() => {});
    },
  };
}

function formatTilawaErrorArabic(err: unknown): string {
  const reason = (err as {reason?: string})?.reason;
  if (reason === 'denied') {
    return 'يرجى السماح بالوصول إلى الميكروفون لمتابعة التلاوة.';
  }
  if (reason === 'insecure-context') {
    return 'يتطلب الميكروفون فتح التطبيق عبر اتصال آمن (HTTPS).';
  }
  if (reason === 'unavailable') {
    return 'تعذر العثور على ميكروفون متاح في هذا الجهاز.';
  }
  const msg = err instanceof Error ? err.message : String(err ?? '');
  if (/NotAllowedError|PermissionDeniedError|Permission denied/i.test(msg)) {
    return 'يرجى السماح بالوصول إلى الميكروفون لمتابعة التلاوة.';
  }
  if (/AudioWorklet|worklet|MediaStream/i.test(msg)) {
    return 'تعذر تهيئة مسار الصوت في المتصفح — أعد المحاولة أو حدّث المتصفح.';
  }
  if (/network|fetch|Failed to fetch|timeout|404|503|Checksum|Truncated/i.test(msg)) {
    return 'تعذر تنزيل نموذج التلاوة — يرجى التحقق من اتصال الإنترنت والمحاولة مجدداً.';
  }
  if (/Out of memory|OOM|budget|quota/i.test(msg)) {
    return 'ذاكرة المتصفح غير كافية لتشغيل النموذج الصوتي حالياً.';
  }
  return 'تعذر تشغيل نموذج متابعة التلاوة في هذا المتصفح.';
}

export class RecitationAudioStreamer {
  private readonly callbacks: RecitationAudioStreamerCallbacks;
  private active = false;
  private preparedMic: PreparedMicrophone | null = null;
  private audioCtx: AudioContext | null = null;
  private mediaStream: MediaStream | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private activeRequestId = 0;
  private activeSessionId = 0;
  private workerListener: ((ev: MessageEvent<WorkerOutMessage>) => void) | null = null;
  private seq = 0;

  constructor(callbacks: RecitationAudioStreamerCallbacks) {
    this.callbacks = callbacks;
  }

  get isActive(): boolean {
    return this.active;
  }

  /**
   * Re-anchors an already-active audio stream onto a new passage (or switches between
   * Tasmee memorization mode and free recitation) with zero audio/model reload.
   */
  updateSessionMode(options?: RecitationStartOptions): boolean {
    if (!this.active || !sharedWorker || !sharedModelReady || !this.audioCtx || !this.workletNode) {
      return false;
    }

    const oldSid = this.activeSessionId;
    if (oldSid > 0) {
      sharedWorker.postMessage({
        type: 'end_session',
        sessionId: oldSid,
      } satisfies WorkerInMessage);
    }

    const newSid = nextSessionId++;
    this.activeSessionId = newSid;
    this.seq = 0;

    sharedWorker.postMessage({
      type: 'start_session',
      sessionId: newSid,
      tasmeePassage: options?.tasmeePassage,
    } satisfies WorkerInMessage);

    return true;
  }

  async start(options?: RecitationStartOptions): Promise<void> {
    if (this.active) return;

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      const msg = 'الميكروفون غير مدعوم في هذا المتصفح.';
      this.callbacks.onStatusChange('error');
      this.callbacks.onError(msg);
      return;
    }

    if (typeof Worker === 'undefined') {
      const msg = 'تعذر تشغيل نموذج متابعة التلاوة في هذا المتصفح.';
      this.callbacks.onStatusChange('error');
      this.callbacks.onError(msg);
      return;
    }

    this.active = true;
    this.seq = 0;

    // Capture AudioContext + mic permission synchronously on user tap before async imports/downloads
    let prepared: PreparedMicrophone | null = null;
    try {
      prepared = createPreparedMicrophoneSync();
      this.preparedMic = prepared;
    } catch (err) {
      console.error('Boslah microphone init failed:', err);
      this.active = false;
      this.callbacks.onStatusChange('error');
      this.callbacks.onError(formatTilawaErrorArabic(err));
      return;
    }

    const requestId = nextRequestId++;
    const sessionId = nextSessionId++;
    this.activeRequestId = requestId;
    this.activeSessionId = sessionId;

    const worker = getSharedWorker();

    try {
      if (!sharedModelReady) {
        this.callbacks.onStatusChange('loading_model');
        this.callbacks.onProgress?.({progress: 0});
      } else {
        this.callbacks.onStatusChange('connecting');
      }

      const {wasmUrl: bundledWasmUrl, mjsUrl: bundledMjsUrl} = await resolveBundledWasmAssets();
      if (!this.active) {
        prepared.release();
        this.preparedMic = null;
        return;
      }

      // Initialize Tilawa engine inside the background Web Worker
      await new Promise<void>((resolve, reject) => {
        const onInitMessage = (ev: MessageEvent<WorkerOutMessage>) => {
          const m = ev.data;
          if (!this.active) {
            worker.removeEventListener('message', onInitMessage);
            worker.removeEventListener('error', onWorkerError);
            reject(new DOMException('Aborted', 'AbortError'));
            return;
          }
          if (m.type === 'progress' && m.requestId === requestId) {
            this.callbacks.onProgress?.({
              progress: m.progress,
              loadedBytes: m.loadedBytes,
              totalBytes: m.totalBytes,
            });
          } else if (m.type === 'ready' && m.requestId === requestId) {
            sharedModelReady = true;
            worker.removeEventListener('message', onInitMessage);
            worker.removeEventListener('error', onWorkerError);
            resolve();
          } else if (m.type === 'error' && m.requestId === requestId) {
            worker.removeEventListener('message', onInitMessage);
            worker.removeEventListener('error', onWorkerError);
            reject(new Error(m.message));
          }
        };

        const onWorkerError = (err: ErrorEvent) => {
          worker.removeEventListener('message', onInitMessage);
          worker.removeEventListener('error', onWorkerError);
          reject(new Error(err.message || 'Tilawa worker error'));
        };

        worker.addEventListener('message', onInitMessage);
        worker.addEventListener('error', onWorkerError);

        const initMsg: WorkerInMessage = {
          type: 'init',
          requestId,
          tier: detectAutoWebTier(),
          bundledWasmUrl,
          bundledMjsUrl,
        };
        worker.postMessage(initMsg);
      });

      if (!this.active) {
        prepared.release();
        this.preparedMic = null;
        return;
      }

      const stream = await prepared.stream;
      const ctx = prepared.context;
      if (!this.active) {
        prepared.release();
        this.preparedMic = null;
        return;
      }

      this.preparedMic = null;
      this.audioCtx = ctx;
      this.mediaStream = stream;

      if (ctx.state === 'suspended') {
        await ctx.resume().catch(() => {});
      }

      const workletBlobUrl = URL.createObjectURL(
        new Blob([BATCHED_TAP_WORKLET_CODE], {type: 'application/javascript'})
      );
      try {
        await ctx.audioWorklet.addModule(workletBlobUrl);
      } finally {
        URL.revokeObjectURL(workletBlobUrl);
      }

      if (!this.active) {
        this.cleanupResources();
        return;
      }

      // Attach live session listener to worker using `this.activeSessionId` so seamless
      // session transitions (`updateSessionMode`) route cleanly.
      const onSessionMessage = (ev: MessageEvent<WorkerOutMessage>) => {
        if (!this.active) return;
        const m = ev.data;
        const curSid = this.activeSessionId;
        if (m.type === 'position' && m.sessionId === curSid) {
          this.callbacks.onTranscript({
            type: 'transcript',
            seq: ++this.seq,
            latencyMs: 0,
            wordRef: {
              surah: m.surah,
              ayah: m.ayah,
              word: m.word,
              state: m.state,
              spanStart: m.spanStart,
            },
          });
        } else if (m.type === 'error' && m.sessionId === curSid) {
          console.error('Boslah Tilawa worker session error:', m.message);
          const err = new Error(m.message);
          this.cleanupResources();
          this.active = false;
          this.callbacks.onAudioLevel(0);
          this.callbacks.onStatusChange('error');
          this.callbacks.onError(formatTilawaErrorArabic(err));
        }
      };
      this.workerListener = onSessionMessage;
      worker.addEventListener('message', onSessionMessage);

      const startMsg: WorkerInMessage = {
        type: 'start_session',
        sessionId: this.activeSessionId,
        tasmeePassage: options?.tasmeePassage,
      };
      worker.postMessage(startMsg);

      const source = ctx.createMediaStreamSource(stream);
      const tap = new AudioWorkletNode(ctx, 'boslah-tilawa-tap');
      this.workletNode = tap;

      const sampleRate = ctx.sampleRate;
      tap.port.onmessage = (
        ev: MessageEvent<{type: 'audio'; samples: Float32Array} | {type: 'level'; db: number}>
      ) => {
        if (!this.active) return;
        const msg = ev.data;
        if (msg.type === 'level') {
          const level01 = Number.isFinite(msg.db)
            ? Math.max(0, Math.min(1, (msg.db + 54) / 40))
            : 0;
          this.callbacks.onAudioLevel(level01);
          return;
        }
        if (msg.type === 'audio' && msg.samples.length > 0 && this.activeSessionId > 0) {
          const audioMsg: WorkerInMessage = {
            type: 'audio',
            sessionId: this.activeSessionId,
            sampleRate,
            samples: msg.samples,
          };
          worker.postMessage(audioMsg, [msg.samples.buffer]);
        }
      };

      source.connect(tap);
      const mute = ctx.createGain();
      mute.gain.value = 0;
      tap.connect(mute).connect(ctx.destination);

      this.callbacks.onStatusChange('listening');
    } catch (err) {
      if (!this.active || (err instanceof Error && err.name === 'AbortError')) {
        this.cleanupResources();
        return;
      }
      console.error('Boslah Tilawa worker start error:', err);
      this.cleanupResources();
      this.active = false;
      this.callbacks.onAudioLevel(0);
      this.callbacks.onStatusChange('error');
      this.callbacks.onError(formatTilawaErrorArabic(err));
    }
  }

  stop(): void {
    this.active = false;
    this.callbacks.onAudioLevel(0);
    this.cleanupResources();
    this.callbacks.onStatusChange('idle');
  }

  resetSession(): void {
    if (!this.active) return;
    this.stop();
  }

  private cleanupResources(): void {
    if (sharedWorker) {
      if (this.activeRequestId > 0 && !sharedModelReady) {
        sharedWorker.postMessage({
          type: 'abort_init',
          requestId: this.activeRequestId,
        } satisfies WorkerInMessage);
      }
      if (this.activeSessionId > 0) {
        sharedWorker.postMessage({
          type: 'end_session',
          sessionId: this.activeSessionId,
        } satisfies WorkerInMessage);
      }
      if (this.workerListener) {
        sharedWorker.removeEventListener('message', this.workerListener);
        this.workerListener = null;
      }
    }
    this.activeRequestId = 0;
    this.activeSessionId = 0;

    if (this.workletNode) {
      try {
        this.workletNode.port.onmessage = null;
        this.workletNode.disconnect();
      } catch {
        // Ignore disconnect errors
      }
      this.workletNode = null;
    }

    if (this.preparedMic) {
      try {
        this.preparedMic.release();
      } catch {
        // Ignore release errors
      }
      this.preparedMic = null;
    }

    if (this.mediaStream) {
      try {
        this.mediaStream.getTracks().forEach((t) => t.stop());
      } catch {
        // Ignore track stop errors
      }
      this.mediaStream = null;
    }

    if (this.audioCtx) {
      const ctx = this.audioCtx;
      this.audioCtx = null;
      void ctx.close().catch(() => {});
    }
  }
}
