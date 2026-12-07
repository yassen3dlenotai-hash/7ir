import type {EngineEvent, TilawaSession} from '@tilawa/core';
import type {LoadProgress, Tilawa} from '@tilawa/core/web';

export type WorkerInMessage =
  | {
      type: 'init';
      requestId: number;
      tier: 'lite' | 'full';
      bundledWasmUrl?: string;
    }
  | {
      type: 'abort_init';
      requestId: number;
    }
  | {
      type: 'start_session';
      sessionId: number;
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

function post(msg: WorkerOutMessage): void {
  self.postMessage(msg);
}

async function ensureTilawaLoaded(
  requestId: number,
  tier: 'lite' | 'full',
  bundledWasmUrl?: string
): Promise<Tilawa> {
  if (tilawaInstance) return tilawaInstance;

  if (!tilawaLoadPromise) {
    const abort = new AbortController();
    loadAbortController = abort;
    const stageFraction = {model: 0, reference: 0, warmup: 0};

    tilawaLoadPromise = (async () => {
      const [web, ort] = await Promise.all([
        import('@tilawa/core/web'),
        import('onnxruntime-web/all'),
      ]);

      const ortAny = ort as {
        env?: {versions?: {web?: string}};
        default?: {env?: {versions?: {web?: string}}};
      };
      const ortVersion = ortAny?.env?.versions?.web ?? ortAny?.default?.env?.versions?.web;
      const cdnWasmPaths = ortVersion
        ? `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ortVersion}/dist/`
        : undefined;

      const wasmCandidates: Array<string | {wasm: string} | undefined> = [];
      if (bundledWasmUrl) wasmCandidates.push({wasm: bundledWasmUrl});
      if (cdnWasmPaths) wasmCandidates.push(cdnWasmPaths);
      if (wasmCandidates.length === 0) wasmCandidates.push(undefined);

      const emitProgress = (p: LoadProgress) => {
        stageFraction[p.stage] = p.fraction;
        const overall =
          stageFraction.model * STAGE_WEIGHTS.model +
          stageFraction.reference * STAGE_WEIGHTS.reference +
          stageFraction.warmup * STAGE_WEIGHTS.warmup;
        const pct = Math.max(0, Math.min(99, Math.round(overall * 100)));
        post({
          type: 'progress',
          requestId,
          progress: pct,
          loadedBytes: p.loaded,
          totalBytes: p.total,
        });
      };

      let lastErr: unknown = null;
      for (const candidate of wasmCandidates) {
        if (abort.signal.aborted) {
          throw new DOMException('Aborted', 'AbortError');
        }
        try {
          const instance = await web.createTilawa({
            tier,
            providers: ['wasm'],
            wasmPaths: candidate as string | undefined,
            signal: abort.signal,
            onProgress: emitProgress,
          });
          tilawaInstance = instance;
          return instance;
        } catch (err) {
          lastErr = err;
          if (err instanceof Error && err.name === 'AbortError') {
            throw err;
          }
        }
      }

      throw lastErr ?? new Error('Tilawa initialization failed in worker');
    })().catch((err) => {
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
  if (prev) {
    try {
      prev.dispose();
    } catch {
      // Ignore dispose errors
    }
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
      await ensureTilawaLoaded(msg.requestId, msg.tier, msg.bundledWasmUrl);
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
    const session = tilawaInstance.startFreeRecitation();
    const sid = msg.sessionId;
    activeSession = session;
    activeSessionId = sid;

    session.subscribe((event: EngineEvent) => {
      if (activeSessionId !== sid || event.type !== 'position') return;
      const top = event.observed[0];
      if (!top || event.state !== 'locked') return;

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
    const sid = msg.sessionId;
    void activeSession.pushAudio(msg.samples, msg.sampleRate).catch((err) => {
      if (activeSessionId !== sid) return;
      const errMsg = err instanceof Error ? err.message : String(err ?? '');
      if (/ended|disposed/i.test(errMsg)) return;
      post({
        type: 'error',
        sessionId: sid,
        message: errMsg || 'Audio processing failed',
      });
    });
    return;
  }

  if (msg.type === 'end_session') {
    if (activeSessionId === msg.sessionId) {
      disposeActiveSession();
    }
  }
};
