/**
 * Low-latency browser audio streamer for real-time Quran word tracking.
 *
 * - Captures 16 kHz mono PCM via AudioWorklet (with ScriptProcessor fallback)
 * - Uses adaptive client-side VAD + 320 ms pre-roll ring buffer so:
 *   1. Opening consonants are never clipped.
 *   2. Pure silence frames are never streamed over the network (saves battery & CPU).
 * - Streams raw Int16 binary frames over /ws/recitation-track with automatic HTTP fallback.
 */

export type TrackerConnectionStatus =
  | 'idle'
  | 'connecting'
  | 'loading_model'
  | 'listening'
  | 'error';

export interface TrackerTranscriptMessage {
  type: 'transcript' | 'vad_skip' | 'status' | 'error';
  seq: number;
  transcript?: string;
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
    // Box-averaged anti-aliasing decimation for clean 16kHz speech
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

function int16ToBase64(samples: Int16Array): string {
  const bytes = new Uint8Array(samples.buffer, samples.byteOffset, samples.byteLength);
  let binary = '';
  const chunk = 0x4000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

const WORKLET_CODE = `
class PcmCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._buf = new Float32Array(1024);
    this._offset = 0;
  }
  process(inputs) {
    const ch = inputs[0]?.[0];
    if (!ch) return true;
    for (let i = 0; i < ch.length; i++) {
      this._buf[this._offset++] = ch[i];
      if (this._offset >= this._buf.length) {
        const copy = this._buf.slice();
        this.port.postMessage(copy, [copy.buffer]);
        this._offset = 0;
      }
    }
    return true;
  }
}
registerProcessor('boslah-pcm-capture', PcmCaptureProcessor);
`;

export interface RecitationAudioStreamerCallbacks {
  onStatusChange: (status: TrackerConnectionStatus) => void;
  onProgress?: (info: {progress: number | null; loadedBytes?: number; totalBytes?: number}) => void;
  onTranscript: (msg: TrackerTranscriptMessage) => void;
  onAudioLevel: (level01: number) => void;
  onError: (message: string) => void;
}

export class RecitationAudioStreamer {
  private readonly callbacks: RecitationAudioStreamerCallbacks;
  private stream: MediaStream | null = null;
  private audioCtx: AudioContext | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private scriptNode: ScriptProcessorNode | null = null;
  private workletBlobUrl: string | null = null;
  private workletWatchdogTimer: number | null = null;
  private ws: WebSocket | null = null;
  private wsConnected = false;
  private useHttpFallback = false;
  private mode: 'server' | 'worker' = 'server';
  private worker: Worker | null = null;
  private active = false;

  // Adaptive VAD + 320 ms pre-roll ring buffer (at 16 kHz = 5,120 samples)
  private noiseFloor = 0.004;
  private speechHangoverFrames = 0;
  private inSpeech = false;
  private preRollQueue: Int16Array[] = [];
  private preRollSamples = 0;
  private readonly maxPreRollSamples = 5120;

  // HTTP fallback rolling buffer if WS cannot connect
  private httpPendingChunks: Int16Array[] = [];
  private httpPendingSamples = 0;
  private httpInFlight = false;
  private httpSeq = 0;

  constructor(callbacks: RecitationAudioStreamerCallbacks) {
    this.callbacks = callbacks;
  }

  private resolveAppUrl(relPath: string): string {
    if (typeof window === 'undefined') return relPath;
    return new URL(relPath, window.location.href).toString();
  }

  private async probeServerBackend(): Promise<{
    available: boolean;
    ready?: boolean;
    loading?: boolean;
  }> {
    if (typeof window === 'undefined' || typeof fetch !== 'function') {
      return {available: false};
    }
    const host = window.location.hostname.toLowerCase();
    if (host.endsWith('.github.io')) {
      return {available: false};
    }
    try {
      const res = await fetch(this.resolveAppUrl('api/recitation-track/status'), {
        method: 'GET',
        cache: 'no-store',
        signal: AbortSignal.timeout(700),
      });
      if (!res.ok) return {available: false};
      const ct = res.headers.get('content-type') || '';
      if (!ct.includes('application/json')) return {available: false};
      const data = (await res.json()) as {model?: unknown; ready?: unknown; loading?: unknown};
      if (typeof data?.model === 'string' && typeof data?.ready === 'boolean') {
        return {
          available: true,
          ready: data.ready,
          loading: Boolean(data.loading),
        };
      }
      return {available: false};
    } catch {
      return {available: false};
    }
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
    this.noiseFloor = 0.004;
    this.speechHangoverFrames = 0;
    this.inSpeech = false;
    this.preRollQueue = [];
    this.preRollSamples = 0;
    this.httpPendingChunks = [];
    this.httpPendingSamples = 0;
    this.useHttpFallback = false;
    this.mode = 'server';

    this.callbacks.onStatusChange('connecting');

    const probePromise = this.probeServerBackend();

    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          sampleRate: 16000,
          echoCancellation: false,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
    } catch {
      this.active = false;
      this.callbacks.onStatusChange('error');
      this.callbacks.onError('يرجى السماح بالوصول إلى الميكروفون لمتابعة التلاوة.');
      return;
    }

    if (!this.active) {
      this.cleanupResources();
      return;
    }

    for (const track of this.stream.getAudioTracks()) {
      track.onended = () => {
        if (this.active) {
          this.active = false;
          this.callbacks.onAudioLevel(0);
          this.cleanupResources();
          this.callbacks.onStatusChange('error');
          this.callbacks.onError('انقطع الاتصال بالميكروفون أثناء المتابعة.');
        }
      };
    }

    // Create and resume AudioContext immediately while user-tap activation is still fresh
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as {webkitAudioContext: typeof AudioContext}).webkitAudioContext;
    if (AudioCtx) {
      const ctx = new AudioCtx({latencyHint: 'interactive'});
      this.audioCtx = ctx;
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
    }

    const probe = await probePromise;
    if (!this.active) {
      this.cleanupResources();
      return;
    }

    if (probe.available) {
      this.mode = 'server';
      if (!probe.ready && !probe.loading) {
        void fetch(this.resolveAppUrl('api/recitation-track/warmup'), {method: 'POST'}).catch(
          () => {}
        );
      }
      this.connectWebSocket();
    } else {
      // Static deployment (GitHub Pages, Netlify, offline PWA): run Quran Whisper inside Web Worker
      this.switchToBrowserWorker();
    }

    await this.setupAudioPipeline();
  }

  stop(): void {
    this.active = false;
    this.callbacks.onAudioLevel(0);
    this.cleanupResources();
    this.callbacks.onStatusChange('idle');
  }

  resetSession(): void {
    this.inSpeech = false;
    this.speechHangoverFrames = 0;
    this.preRollQueue = [];
    this.preRollSamples = 0;
    this.httpPendingChunks = [];
    this.httpPendingSamples = 0;
    if (this.mode === 'worker' && this.worker) {
      this.worker.postMessage({type: 'reset'});
      return;
    }
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({type: 'reset'}));
    }
  }

  private switchToBrowserWorker(): void {
    if (!this.active) return;
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // Ignore close errors
      }
      this.ws = null;
    }
    this.wsConnected = false;
    this.useHttpFallback = false;
    this.httpPendingChunks = [];
    this.httpPendingSamples = 0;
    this.mode = 'worker';

    if (this.worker) return;
    if (typeof Worker === 'undefined') {
      this.callbacks.onError('متصفحك لا يدعم تشغيل نموذج التلاوة محلياً.');
      return;
    }

    try {
      const worker = new Worker(new URL('../workers/quranWhisperWorker.ts', import.meta.url), {
        type: 'module',
      });
      worker.onmessage = (ev: MessageEvent<TrackerTranscriptMessage>) => {
        if (!this.active || !ev.data) return;
        const msg = ev.data;
        if (msg.type === 'status') {
          if (typeof msg.progress === 'number' || msg.ready) {
            this.callbacks.onProgress?.({
              progress: msg.ready ? 100 : (msg.progress ?? null),
              loadedBytes: msg.loadedBytes,
              totalBytes: msg.totalBytes,
            });
          }
          this.callbacks.onStatusChange(msg.ready ? 'listening' : 'loading_model');
        } else if (msg.type === 'transcript') {
          this.callbacks.onStatusChange('listening');
          this.callbacks.onTranscript(msg);
        } else if (msg.type === 'error' && msg.error) {
          this.callbacks.onError(msg.error);
        }
      };
      worker.onerror = () => {
        if (this.active) {
          this.callbacks.onError('تعذر تشغيل معالج التلاوة داخل المتصفح.');
        }
      };
      this.worker = worker;
      this.callbacks.onStatusChange('loading_model');
      worker.postMessage({type: 'warmup'});
    } catch {
      this.callbacks.onError('تعذر تهيئة معالج التلاوة داخل المتصفح.');
    }
  }

  private connectWebSocket(): void {
    if (typeof window === 'undefined') return;
    const wsUrlObj = new URL('ws/recitation-track', window.location.href);
    wsUrlObj.protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = wsUrlObj.toString();

    try {
      const ws = new WebSocket(wsUrl);
      ws.binaryType = 'arraybuffer';
      this.ws = ws;

      const fallbackTimer = window.setTimeout(() => {
        if (this.active && this.mode === 'server' && !this.wsConnected) {
          this.useHttpFallback = true;
          this.callbacks.onStatusChange('listening');
        }
      }, 1000);

      ws.onopen = () => {
        window.clearTimeout(fallbackTimer);
        if (!this.active || this.mode !== 'server') {
          ws.close();
          return;
        }
        this.wsConnected = true;
        this.useHttpFallback = false;
      };

      ws.onmessage = (ev) => {
        if (!this.active || this.mode !== 'server' || typeof ev.data !== 'string') return;
        try {
          const msg = JSON.parse(ev.data) as TrackerTranscriptMessage;
          if (msg.type === 'status') {
            if (typeof msg.progress === 'number' || msg.ready) {
              this.callbacks.onProgress?.({
                progress: msg.ready ? 100 : (msg.progress ?? null),
                loadedBytes: msg.loadedBytes,
                totalBytes: msg.totalBytes,
              });
            }
            this.callbacks.onStatusChange(msg.ready ? 'listening' : 'loading_model');
          } else if (msg.type === 'transcript') {
            this.callbacks.onStatusChange('listening');
            this.callbacks.onTranscript(msg);
          } else if (msg.type === 'error' && msg.error) {
            this.callbacks.onError(msg.error);
          }
        } catch {
          // Ignore invalid JSON frames
        }
      };

      ws.onerror = () => {
        window.clearTimeout(fallbackTimer);
        if (this.active && this.mode === 'server') {
          this.wsConnected = false;
          this.useHttpFallback = true;
          this.callbacks.onStatusChange('listening');
        }
      };

      ws.onclose = () => {
        window.clearTimeout(fallbackTimer);
        this.wsConnected = false;
      };
    } catch {
      if (this.mode === 'server') {
        this.useHttpFallback = true;
        this.callbacks.onStatusChange('listening');
      }
    }
  }

  private async setupAudioPipeline(): Promise<void> {
    if (!this.stream || !this.active) return;
    let ctx = this.audioCtx;
    if (!ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as {webkitAudioContext: typeof AudioContext}).webkitAudioContext;
      ctx = new AudioCtx({latencyHint: 'interactive'});
      this.audioCtx = ctx;
    }

    if (ctx.state === 'suspended') {
      await ctx.resume().catch(() => {});
    }

    const source = ctx.createMediaStreamSource(this.stream);
    this.sourceNode = source;
    const inputSampleRate = ctx.sampleRate || 48000;

    // 85 Hz 2nd-order high-pass filter removes breath thumps, AC hum, and chassis vibration cleanly
    const highpass = ctx.createBiquadFilter();
    highpass.type = 'highpass';
    highpass.frequency.value = 85;
    highpass.Q.value = 0.707;
    source.connect(highpass);

    if (ctx.audioWorklet && typeof Blob !== 'undefined') {
      try {
        const blob = new Blob([WORKLET_CODE], {type: 'application/javascript'});
        this.workletBlobUrl = URL.createObjectURL(blob);
        await ctx.audioWorklet.addModule(this.workletBlobUrl);
        if (!this.active) return;

        const node = new AudioWorkletNode(ctx, 'boslah-pcm-capture');
        let workletFramesSeen = 0;
        node.port.onmessage = (ev) => {
          const floatSamples = ev.data as Float32Array;
          if (floatSamples) {
            workletFramesSeen++;
            if (workletFramesSeen === 1 && this.workletWatchdogTimer !== null) {
              window.clearTimeout(this.workletWatchdogTimer);
              this.workletWatchdogTimer = null;
            }
            this.handleRawFloatFrame(floatSamples, inputSampleRate);
          }
        };
        highpass.connect(node);
        // Connect to silent destination gain=0 so browsers keep clock ticking
        const mute = ctx.createGain();
        mute.gain.value = 0;
        node.connect(mute);
        mute.connect(ctx.destination);
        this.workletNode = node;

        // If AudioWorklet stalls silently on certain mobile/Safari builds, fall back cleanly to ScriptProcessorNode
        this.workletWatchdogTimer = window.setTimeout(() => {
          this.workletWatchdogTimer = null;
          if (
            !this.active ||
            workletFramesSeen > 0 ||
            this.workletNode !== node ||
            !this.audioCtx
          ) {
            return;
          }
          try {
            node.disconnect();
          } catch {}
          if (this.workletNode === node) {
            this.workletNode = null;
          }
          this.attachScriptProcessor(this.audioCtx, highpass, inputSampleRate);
        }, 1200);
        return;
      } catch {
        // Fall through cleanly to ScriptProcessorNode
      }
    }

    this.attachScriptProcessor(ctx, highpass, inputSampleRate);
  }

  private attachScriptProcessor(
    ctx: AudioContext,
    highpass: BiquadFilterNode,
    inputSampleRate: number
  ): void {
    if (!this.active || this.scriptNode) return;
    const script = ctx.createScriptProcessor(1024, 1, 1);
    script.onaudioprocess = (ev) => {
      const ch = ev.inputBuffer.getChannelData(0);
      this.handleRawFloatFrame(ch, inputSampleRate);
    };
    const mute = ctx.createGain();
    mute.gain.value = 0;
    highpass.connect(script);
    script.connect(mute);
    mute.connect(ctx.destination);
    this.scriptNode = script;
  }

  private handleRawFloatFrame(raw: Float32Array, sampleRate: number): void {
    if (!this.active || raw.length === 0) return;

    let sumSq = 0;
    let peak = 0;
    for (let i = 0; i < raw.length; i++) {
      const s = raw[i];
      sumSq += s * s;
      const a = s < 0 ? -s : s;
      if (a > peak) peak = a;
    }
    const rms = Math.sqrt(sumSq / raw.length);

    // Smoothly adapt ambient floor only on quiet frames
    if (rms < this.noiseFloor * 1.45) {
      this.noiseFloor = this.noiseFloor * 0.96 + rms * 0.04;
    }

    const threshold = Math.max(0.0045, this.noiseFloor * 2.1);
    const voicedNow = rms >= threshold && peak >= 0.009;
    const normLevel = voicedNow ? Math.min(1, Math.max(0, (rms - threshold * 0.4) / 0.12)) : 0;
    this.callbacks.onAudioLevel(normLevel);

    const pcm16 = downsampleFloat32ToInt16(raw, sampleRate, 16000);
    if (pcm16.length === 0) return;

    if (voicedNow) {
      this.speechHangoverFrames = 6; // ~128ms crisp tail without excessive lag
      if (!this.inSpeech) {
        this.inSpeech = true;
        // Flush pre-roll queue first so opening letter is intact
        for (const pre of this.preRollQueue) {
          this.dispatchPcmFrame(pre);
        }
        this.preRollQueue = [];
        this.preRollSamples = 0;
      }
      this.dispatchPcmFrame(pcm16);
      return;
    }

    if (this.speechHangoverFrames > 0) {
      this.speechHangoverFrames--;
      this.dispatchPcmFrame(pcm16);
      if (this.speechHangoverFrames === 0) {
        this.inSpeech = false;
        if (this.mode === 'worker' && this.worker) {
          this.worker.postMessage({type: 'flush'});
        } else if (this.ws && this.ws.readyState === WebSocket.OPEN) {
          this.ws.send(JSON.stringify({type: 'flush'}));
        } else if (this.useHttpFallback) {
          void this.flushHttpFallback();
        }
      }
      return;
    }

    // Store quiet frame in circular pre-roll buffer without transmitting over network
    this.preRollQueue.push(pcm16);
    this.preRollSamples += pcm16.length;
    while (this.preRollSamples > this.maxPreRollSamples && this.preRollQueue.length > 0) {
      const removed = this.preRollQueue.shift();
      if (removed) this.preRollSamples -= removed.length;
    }
  }

  private dispatchPcmFrame(pcm16: Int16Array): void {
    if (this.mode === 'worker' && this.worker) {
      const payload = new Uint8Array(pcm16.byteLength);
      payload.set(new Uint8Array(pcm16.buffer, pcm16.byteOffset, pcm16.byteLength));
      this.worker.postMessage({type: 'pcm', pcmBuffer: payload.buffer}, [payload.buffer]);
      return;
    }

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      const payload = new Uint8Array(pcm16.byteLength);
      payload.set(new Uint8Array(pcm16.buffer, pcm16.byteOffset, pcm16.byteLength));
      this.ws.send(payload.buffer);
      return;
    }

    if (!this.useHttpFallback) return;

    this.httpPendingChunks.push(pcm16);
    this.httpPendingSamples += pcm16.length;
    if (this.httpPendingSamples >= 16000 * 0.65 && !this.httpInFlight) {
      void this.flushHttpFallback();
    }
  }

  private async flushHttpFallback(): Promise<void> {
    if (
      !this.active ||
      this.mode !== 'server' ||
      this.httpInFlight ||
      this.httpPendingSamples < 16000 * 0.35
    ) {
      return;
    }
    this.httpInFlight = true;
    const total = this.httpPendingSamples;
    const merged = new Int16Array(total);
    let off = 0;
    for (const c of this.httpPendingChunks) {
      merged.set(c, off);
      off += c.length;
    }
    // Keep last 0.8s overlap for next chunk
    const keepOverlap = Math.min(total, Math.floor(16000 * 0.8));
    this.httpPendingChunks = [merged.slice(total - keepOverlap)];
    this.httpPendingSamples = keepOverlap;

    try {
      const res = await fetch(this.resolveAppUrl('api/recitation-track'), {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({pcmInt16Base64: int16ToBase64(merged)}),
      });
      const ct = res.headers.get('content-type') || '';
      if ((res.status === 404 || res.status === 405 || !ct.includes('application/json')) && this.active) {
        // Backend absent or static host returned HTML fallback; seamlessly run in-browser Whisper Worker
        this.switchToBrowserWorker();
        return;
      }
      if (res.ok && this.active) {
        const data = (await res.json()) as {transcript?: string; latencyMs?: number};
        if (data.transcript) {
          this.callbacks.onTranscript({
            type: 'transcript',
            seq: ++this.httpSeq,
            transcript: data.transcript,
            latencyMs: data.latencyMs,
          });
        }
      }
    } catch {
      // Silent retry on next window
    } finally {
      this.httpInFlight = false;
    }
  }

  private cleanupResources(): void {
    if (this.worker) {
      try {
        this.worker.postMessage({type: 'reset'});
        this.worker.terminate();
      } catch {
        // Ignore worker termination errors
      }
      this.worker = null;
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // Ignore close errors
      }
      this.ws = null;
    }
    this.wsConnected = false;

    if (this.workletWatchdogTimer !== null) {
      window.clearTimeout(this.workletWatchdogTimer);
      this.workletWatchdogTimer = null;
    }

    if (this.workletNode) {
      try {
        this.workletNode.disconnect();
      } catch {}
      this.workletNode = null;
    }
    if (this.scriptNode) {
      try {
        this.scriptNode.disconnect();
      } catch {}
      this.scriptNode = null;
    }
    if (this.sourceNode) {
      try {
        this.sourceNode.disconnect();
      } catch {}
      this.sourceNode = null;
    }
    if (this.workletBlobUrl) {
      URL.revokeObjectURL(this.workletBlobUrl);
      this.workletBlobUrl = null;
    }
    if (this.audioCtx) {
      void this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
    if (this.stream) {
      for (const t of this.stream.getTracks()) {
        t.stop();
      }
      this.stream = null;
    }
  }
}
