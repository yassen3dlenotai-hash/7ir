import type {EngineEvent, MemorizationPassage, TilawaSession} from '@tilawa/core';
import type {LoadProgress, Tilawa} from '@tilawa/core/web';
import {AdaptiveEnergyVad} from '../lib/voiceActivityGate';

export type WorkerInMessage =
  | {
      type: 'init';
      requestId: number;
      tier: 'lite' | 'full';
      bundledWasmUrl?: string;
      bundledMjsUrl?: string;
    }
  | {
      type: 'abort_init';
      requestId: number;
    }
  | {
      type: 'start_session';
      sessionId: number;
      tasmeePassage?: MemorizationPassage;
    }
  | {
      type: 'audio';
      sessionId: number;
      sampleRate: number;
      samples: Float32Array;
    }
  | {
      type: 'end_session';
      sessionId: number;
    };

export type WorkerOutMessage =
  | {
      type: 'progress';
      requestId: number;
      progress: number;
      loadedBytes?: number;
      totalBytes?: number;
    }
  | {
      type: 'ready';
      requestId: number;
      cached: boolean;
    }
  | {
      type: 'session_started';
      sessionId: number;
    }
  | {
      type: 'position';
      sessionId: number;
      surah: number;
      ayah: number;
      word: number;
      state: 'acquiring' | 'locked' | 'ambiguous' | 'lost';
      spanStart?: {surah: number; ayah: number; word: number};
    }
  | {
      type: 'error';
      requestId?: number;
      sessionId?: number;
      message: string;
    };

const STAGE_WEIGHTS: Record<'model' | 'reference' | 'warmup', number> = {
  model: 0.72,
  reference: 0.22,
  warmup: 0.06,
};

let tilawaInstance: Tilawa | null = null;
let tilawaLoadPromise: Promise<Tilawa> | null = null;
let loadAbortController: AbortController | null = null;

let activeSession: TilawaSession | null = null;
let activeSessionId = 0;
let activeSessionIsTasmee = false;

interface PendingAudioChunk {
  samples: Float32Array;
  sampleRate: number;
}
let audioPushInFlight = false;
let pendingAudioChunks: PendingAudioChunk[] = [];
const MAX_QUEUED_AUDIO_SECONDS = 2.5;

const workerVad = new AdaptiveEnergyVad({
  marginDb: 9.5,
  hangMs: 4200,
  preRollMs: 320,
});

function post(msg: WorkerOutMessage): void {
  self.postMessage(msg);
}

function getOptimalWasmThreadCount(): number {
  const hc = typeof self.navigator !== 'undefined' ? self.navigator.hardwareConcurrency : 4;
  if (typeof hc !== 'number' || !Number.isFinite(hc) || hc <= 2) return 2;
  return Math.min(4, Math.max(2, Math.floor(hc / 2)));
}

async function ensureTilawaLoaded(
  requestId: number,
  tier: 'lite' | 'full',
  bundledWasmUrl?: string,
  bundledMjsUrl?: string
): Promise<Tilawa> {
  if (tilawaInstance) return tilawaInstance;

  if (!tilawaLoadPromise) {
    const abort = new AbortController();
    loadAbortController = abort;

    const stageFraction = {model: 0, reference: 0, warmup: 0};
    const stageLoaded = {model: 0, reference: 0};
    const stageTotal = {model: 0, reference: 0};
    let maxPct = 0;
    let warmupTimer: ReturnType<typeof setInterval> | null = null;

    const clearWarmupTimer = () => {
      if (warmupTimer !== null) {
        clearInterval(warmupTimer);
        warmupTimer = null;
      }
    };

    const emitSnapshot = () => {
      const overall =
        stageFraction.model * STAGE_WEIGHTS.model +
        stageFraction.reference * STAGE_WEIGHTS.reference +
        stageFraction.warmup * STAGE_WEIGHTS.warmup;
      const pct = Math.max(maxPct, Math.min(99, Math.round(overall * 100)));
      maxPct = pct;

      const hasModelBytes = stageTotal.model > 0;
      const loadedBytes = hasModelBytes
        ? stageLoaded.model + stageLoaded.reference
        : undefined;
      const totalBytes = hasModelBytes
        ? stageTotal.model + stageTotal.reference
        : undefined;

      post({
        type: 'progress',
        requestId,
        progress: pct,
        loadedBytes,
        totalBytes,
      });
    };

    const startWarmupTicker = () => {
      if (warmupTimer !== null || stageFraction.warmup >= 1) return;
      stageFraction.warmup = Math.max(stageFraction.warmup, 0.14);
      emitSnapshot();
      warmupTimer = setInterval(() => {
        if (abort.signal.aborted || stageFraction.warmup >= 0.94) {
          clearWarmupTimer();
          return;
        }
        stageFraction.warmup = Math.min(0.92, stageFraction.warmup + (0.94 - stageFraction.warmup) * 0.24);
        emitSnapshot();
      }, 140);
    };

    tilawaLoadPromise = (async () => {
      const [web, ort] = await Promise.all([
        import('@tilawa/core/web'),
        import('onnxruntime-web/all'),
      ]);

      const ortModule = (ort as {default?: unknown}).default ?? ort;
      const ortEnv = (ortModule as {
        env?: {
          versions?: {web?: string};
          wasm?: {simd?: boolean; proxy?: boolean; wasmPaths?: unknown};
        };
      })?.env;

      if (ortEnv?.wasm) {
        ortEnv.wasm.simd = true;
        // Already running inside a dedicated module Worker; disable extra worker-proxy hop
        ortEnv.wasm.proxy = false;
      }

      const ortVersion = ortEnv?.versions?.web;
      const cdnWasmPaths = ortVersion
        ? `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ortVersion}/dist/`
        : undefined;

      const wasmCandidates: Array<string | {wasm: string; mjs?: string} | undefined> = [];
      if (bundledWasmUrl && bundledMjsUrl) {
        wasmCandidates.push({wasm: bundledWasmUrl, mjs: bundledMjsUrl});
      } else if (bundledWasmUrl) {
        wasmCandidates.push({wasm: bundledWasmUrl});
      }
      if (cdnWasmPaths) wasmCandidates.push(cdnWasmPaths);
      if (wasmCandidates.length === 0) wasmCandidates.push(undefined);

      const emitProgress = (p: LoadProgress) => {
        stageFraction[p.stage] = Math.max(stageFraction[p.stage], p.fraction);
        if (p.stage === 'model' || p.stage === 'reference') {
          stageLoaded[p.stage] = Math.max(stageLoaded[p.stage], p.loaded);
          if (p.total > 0) {
            stageTotal[p.stage] = p.total;
          }
        }
        if (stageFraction.model >= 1 && stageFraction.reference >= 1 && stageFraction.warmup < 1) {
          startWarmupTicker();
          return;
        }
        emitSnapshot();
      };

      const wasmThreads = getOptimalWasmThreadCount();
      let lastErr: unknown = null;
      for (const candidate of wasmCandidates) {
        if (abort.signal.aborted) {
          throw new DOMException('Aborted', 'AbortError');
        }
        try {
          const instance = await web.createTilawa({
            tier,
            providers: ['wasm'],
            threads: wasmThreads,
            wasmPaths: candidate as string | undefined,
            signal: abort.signal,
            onProgress: emitProgress,
          });
          clearWarmupTimer();
          stageFraction.warmup = 1;
          post({
            type: 'progress',
            requestId,
            progress: 100,
            loadedBytes: stageTotal.model > 0 ? stageTotal.model + stageTotal.reference : undefined,
            totalBytes: stageTotal.model > 0 ? stageTotal.model + stageTotal.reference : undefined,
          });
          tilawaInstance = instance;
          return instance;
        } catch (err) {
          clearWarmupTimer();
          lastErr = err;
          if (err instanceof Error && err.name === 'AbortError') {
            throw err;
          }
        }
      }

      throw lastErr ?? new Error('Tilawa initialization failed in worker');
    })().catch((err) => {
      clearWarmupTimer();
      tilawaLoadPromise = null;
      if (loadAbortController === abort) {
        loadAbortController = null;
      }
      throw err;
    });
  }

  return tilawaLoadPromise;
}

function disposeActiveSession(): void {
  const prev = activeSession;
  activeSession = null;
  activeSessionId = 0;
  activeSessionIsTasmee = false;
  pendingAudioChunks = [];
  audioPushInFlight = false;
  workerVad.reset();
  if (prev) {
    try {
      prev.dispose();
    } catch {
      // Ignore dispose errors
    }
  }
}

function trimQueuedAudioToMaxDuration(): void {
  if (pendingAudioChunks.length <= 1) return;
  let totalSec = 0;
  for (const c of pendingAudioChunks) {
    totalSec += c.samples.length / Math.max(8000, c.sampleRate);
  }
  while (totalSec > MAX_QUEUED_AUDIO_SECONDS && pendingAudioChunks.length > 1) {
    const dropped = pendingAudioChunks.shift()!;
    totalSec -= dropped.samples.length / Math.max(8000, dropped.sampleRate);
  }
}

async function flushAudioQueue(sid: number): Promise<void> {
  if (audioPushInFlight) return;
  audioPushInFlight = true;
  try {
    while (
      pendingAudioChunks.length > 0 &&
      activeSession &&
      activeSessionId === sid &&
      activeSession.state === 'active'
    ) {
      trimQueuedAudioToMaxDuration();
      const first = pendingAudioChunks.shift()!;
      const rate = first.sampleRate;
      let merged = first.samples;

      // Coalesce consecutive chunks sharing the same sample rate to slash Promise/Fbank overhead
      if (pendingAudioChunks.length > 0 && pendingAudioChunks[0].sampleRate === rate) {
        const batch: Float32Array[] = [merged];
        let totalLen = merged.length;
        while (pendingAudioChunks.length > 0 && pendingAudioChunks[0].sampleRate === rate) {
          const next = pendingAudioChunks.shift()!;
          batch.push(next.samples);
          totalLen += next.samples.length;
        }
        merged = new Float32Array(totalLen);
        let offset = 0;
        for (const chunk of batch) {
          merged.set(chunk, offset);
          offset += chunk.length;
        }
      }

      await activeSession.pushAudio(merged, rate);
    }
  } catch (err) {
    if (activeSessionId === sid) {
      const errMsg = err instanceof Error ? err.message : String(err ?? '');
      if (!/ended|disposed/i.test(errMsg)) {
        post({
          type: 'error',
          sessionId: sid,
          message: errMsg || 'Audio processing failed',
        });
      }
    }
  } finally {
    audioPushInFlight = false;
  }
}

self.onmessage = async (ev: MessageEvent<WorkerInMessage>) => {
  const msg = ev.data;

  if (msg.type === 'abort_init') {
    if (loadAbortController && !tilawaInstance) {
      loadAbortController.abort();
      loadAbortController = null;
    }
    return;
  }

  if (msg.type === 'init') {
    const alreadyReady = Boolean(tilawaInstance);
    try {
      await ensureTilawaLoaded(
        msg.requestId,
        msg.tier,
        msg.bundledWasmUrl,
        msg.bundledMjsUrl
      );
      post({
        type: 'ready',
        requestId: msg.requestId,
        cached: alreadyReady,
      });
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      post({
        type: 'error',
        requestId: msg.requestId,
        message: err instanceof Error ? err.message : String(err ?? 'Worker init failed'),
      });
    }
    return;
  }

  if (msg.type === 'start_session') {
    if (!tilawaInstance) {
      post({
        type: 'error',
        sessionId: msg.sessionId,
        message: 'Tilawa engine not loaded',
      });
      return;
    }

    disposeActiveSession();
    let session: TilawaSession;
    const passage = msg.tasmeePassage;
    if (
      passage &&
      Number.isFinite(passage.surah) &&
      Number.isFinite(passage.fromAyah) &&
      Number.isFinite(passage.toAyah)
    ) {
      try {
        session = tilawaInstance.startMemorization(passage);
        activeSessionIsTasmee = true;
      } catch {
        session = tilawaInstance.startFreeRecitation();
        activeSessionIsTasmee = false;
      }
    } else {
      session = tilawaInstance.startFreeRecitation();
      activeSessionIsTasmee = false;
    }

    const sid = msg.sessionId;
    const isTasmee = activeSessionIsTasmee;
    activeSession = session;
    activeSessionId = sid;

    session.subscribe((event: EngineEvent) => {
      if (activeSessionId !== sid || event.type !== 'position') return;
      const top = event.observed[0];
      if (!top) return;

      // In passage-constrained Tasmee memorization mode, accept high-confidence acquiring
      // candidates inside the declared range so Liquid Glass responds on word 1 immediately.
      const allowAcquiring =
        isTasmee &&
        passage !== undefined &&
        event.state === 'acquiring' &&
        top.confidence >= 0.42 &&
        top.word.surah === passage.surah &&
        top.word.ayah >= passage.fromAyah &&
        top.word.ayah <= passage.toAyah;

      if (event.state !== 'locked' && !allowAcquiring) return;

      post({
        type: 'position',
        sessionId: sid,
        surah: top.word.surah,
        ayah: top.word.ayah,
        word: top.word.word,
        state: event.state,
        spanStart: top.span?.start,
      });
    });

    post({type: 'session_started', sessionId: sid});
    return;
  }

  if (msg.type === 'audio') {
    if (!activeSession || activeSessionId !== msg.sessionId || activeSession.state !== 'active') {
      return;
    }
    const gatedSamples = workerVad.push(msg.samples, msg.sampleRate);
    if (gatedSamples.length === 0) {
      return;
    }
    pendingAudioChunks.push({samples: gatedSamples, sampleRate: msg.sampleRate});
    void flushAudioQueue(msg.sessionId);
    return;
  }

  if (msg.type === 'end_session') {
    if (activeSessionId === msg.sessionId) {
      disposeActiveSession();
    }
  }
};
