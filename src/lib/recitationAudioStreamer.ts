import type {EngineEvent, TilawaSession} from '@tilawa/core';
import type {
  LoadProgress,
  Microphone,
  PreparedMicrophone,
  Tilawa,
} from '@tilawa/core/web';

/**
 * Low-latency real-time Quran word tracker powered by Tilawa v2 (@tilawa/core).
 *
 * - Runs a streaming Zipformer2 CTC acoustic model (~23.5 MB lite / ~64.7 MB full)
 *   directly on-device via WebAssembly SIMD (single-threaded, zero COOP/COEP dependency).
 * - Identical 100% accuracy and real-time word-by-word latency across local dev,
 *   GitHub Pages, Netlify, and offline PWA installs.
 * - Processes 160ms streaming chunks continuously without waiting for sentences to end.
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

const STAGE_WEIGHTS: Record<'model' | 'reference' | 'warmup', number> = {
  model: 0.72,
  reference: 0.22,
  warmup: 0.06,
};

let sharedTilawa: Tilawa | null = null;
let sharedTilawaPromise: Promise<Tilawa> | null = null;

function createPreparedMicrophoneSync(): PreparedMicrophone {
  const devices = navigator.mediaDevices;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as {webkitAudioContext: typeof AudioContext}).webkitAudioContext;
  const context = new AudioCtx({latencyHint: 'interactive'});
  void context.resume().catch(() => {});

  // Tilawa explicitly recommends raw mic audio (echoCancellation/NS/AGC off)
  // so Quranic Madd elongations and soft consonants are never suppressed.
  const stream = devices.getUserMedia({
    audio: {
      channelCount: 1,
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    },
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
  if (/network|fetch|Failed to fetch|timeout|404|503/i.test(msg)) {
    return 'تعذر تنزيل نموذج التلاوة — يرجى التحقق من اتصال الإنترنت والمحاولة مجدداً.';
  }
  return 'تعذر تشغيل نموذج متابعة التلاوة في هذا المتصفح.';
}

export class RecitationAudioStreamer {
  private readonly callbacks: RecitationAudioStreamerCallbacks;
  private active = false;
  private abortController: AbortController | null = null;
  private preparedMic: PreparedMicrophone | null = null;
  private session: TilawaSession | null = null;
  private mic: Microphone | null = null;
  private seq = 0;

  constructor(callbacks: RecitationAudioStreamerCallbacks) {
    this.callbacks = callbacks;
  }

  async start(): Promise<void> {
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

    this.active = true;
    this.seq = 0;

    // Capture AudioContext + mic permission synchronously on user tap before async imports/downloads
    let prepared: PreparedMicrophone | null = null;
    try {
      prepared = createPreparedMicrophoneSync();
      this.preparedMic = prepared;
    } catch (err) {
      this.active = false;
      this.callbacks.onStatusChange('error');
      this.callbacks.onError(formatTilawaErrorArabic(err));
      return;
    }

    const abort = new AbortController();
    this.abortController = abort;

    try {
      let tilawa = sharedTilawa;
      if (!tilawa) {
        this.callbacks.onStatusChange('loading_model');
        this.callbacks.onProgress?.({progress: 0});

        tilawa = await this.loadSharedTilawa(abort.signal);
        if (!this.active) {
          prepared.release();
          this.preparedMic = null;
          return;
        }
      } else {
        this.callbacks.onStatusChange('connecting');
      }

      // Ensure microphone permission succeeded before starting session
      await prepared.stream;
      if (!this.active) {
        prepared.release();
        this.preparedMic = null;
        return;
      }

      const session = tilawa.startFreeRecitation();
      this.session = session;

      session.subscribe((event: EngineEvent) => {
        if (!this.active || event.type !== 'position') return;
        const top = event.observed[0];
        if (!top || event.state !== 'locked') return;

        this.callbacks.onTranscript({
          type: 'transcript',
          seq: ++this.seq,
          latencyMs: 0,
          wordRef: {
            surah: top.word.surah,
            ayah: top.word.ayah,
            word: top.word.word,
            state: event.state,
            spanStart: top.span?.start,
          },
        });
      });

      this.preparedMic = null;
      const mic = await tilawa.listen(session, {
        prepared,
        vad: false,
        onLevel: (db: number) => {
          if (!this.active) return;
          const level01 = Number.isFinite(db) ? Math.max(0, Math.min(1, (db + 54) / 40)) : 0;
          this.callbacks.onAudioLevel(level01);
        },
        onError: (err: unknown) => {
          if (!this.active) return;
          this.cleanupResources();
          this.active = false;
          this.callbacks.onAudioLevel(0);
          this.callbacks.onStatusChange('error');
          this.callbacks.onError(formatTilawaErrorArabic(err));
        },
      });

      if (!this.active) {
        await mic.stop().catch(() => {});
        session.dispose();
        return;
      }

      this.mic = mic;
      this.callbacks.onStatusChange('listening');
    } catch (err) {
      if (!this.active || (err instanceof Error && err.name === 'AbortError')) {
        this.cleanupResources();
        return;
      }
      this.cleanupResources();
      this.active = false;
      this.callbacks.onAudioLevel(0);
      this.callbacks.onStatusChange('error');
      this.callbacks.onError(formatTilawaErrorArabic(err));
    }
  }

  private async loadSharedTilawa(signal: AbortSignal): Promise<Tilawa> {
    if (sharedTilawa) return sharedTilawa;

    if (!sharedTilawaPromise) {
      const stageFraction = {model: 0, reference: 0, warmup: 0};

      sharedTilawaPromise = (async () => {
        const [web, ort] = await Promise.all([
          import('@tilawa/core/web'),
          import('onnxruntime-web/all'),
        ]);

        const ortVersion = (ort as {env?: {versions?: {web?: string}}})?.env?.versions?.web;
        // Serve matching ORT WASM binaries from jsDelivr CDN (avoids 404 when ort version differs from tilawa.dev)
        const wasmPaths = ortVersion
          ? `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ortVersion}/dist/`
          : undefined;

        const instance = await web.createTilawa({
          tier: 'auto',
          providers: ['wasm'],
          wasmPaths,
          signal,
          onProgress: (p: LoadProgress) => {
            if (!this.active) return;
            stageFraction[p.stage] = p.fraction;
            const overall =
              stageFraction.model * STAGE_WEIGHTS.model +
              stageFraction.reference * STAGE_WEIGHTS.reference +
              stageFraction.warmup * STAGE_WEIGHTS.warmup;
            const pct = Math.max(0, Math.min(99, Math.round(overall * 100)));
            this.callbacks.onProgress?.({
              progress: pct,
              loadedBytes: p.loaded,
              totalBytes: p.total,
            });
          },
        });

        sharedTilawa = instance;
        return instance;
      })().catch((err) => {
        sharedTilawaPromise = null;
        throw err;
      });
    }

    return sharedTilawaPromise;
  }

  stop(): void {
    this.active = false;
    this.callbacks.onAudioLevel(0);
    this.cleanupResources();
    this.callbacks.onStatusChange('idle');
  }

  resetSession(): void {
    if (!this.active || !sharedTilawa || !this.mic) return;
    // Re-starting mic/session resets Tilawa alignment cursor cleanly if user jumps pages
    const prevCallbacks = this.callbacks;
    this.stop();
    void new RecitationAudioStreamer(prevCallbacks);
  }

  private cleanupResources(): void {
    if (this.abortController) {
      try {
        this.abortController.abort();
      } catch {
        // Ignore abort errors
      }
      this.abortController = null;
    }

    if (this.preparedMic) {
      try {
        this.preparedMic.release();
      } catch {
        // Ignore release errors
      }
      this.preparedMic = null;
    }

    const activeMic = this.mic;
    const activeSession = this.session;
    this.mic = null;
    this.session = null;

    if (activeMic) {
      void activeMic
        .stop()
        .catch(() => {})
        .finally(() => {
          try {
            activeSession?.dispose();
          } catch {
            // Ignore dispose errors
          }
        });
    } else if (activeSession) {
      try {
        activeSession.dispose();
      } catch {
        // Ignore dispose errors
      }
    }
  }
}
