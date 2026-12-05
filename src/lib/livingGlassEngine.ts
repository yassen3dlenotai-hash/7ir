import {recordEngineFrame} from './dynamicPerformanceEngine';

/**
 * Single Unified 60fps Animation & Voice-Energy Engine for Living SaaS Glass & Rim Light.
 * - Strictly ONE requestAnimationFrame loop shared across all active elements.
 * - Real-time continuous fluid gradient motion + luminous non-uniform rim light.
 * - Visibly flares up on user actions (menu tap, progress save, recitation).
 * - Feeds real-time frame telemetry to dynamicPerformanceEngine for automatic device adaptation.
 */

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export interface LivingGlassSnapshot {
  phase: number;
  energy: number; // smoothed 0..1
  pulse: number; // action/word-match bloom 0..1
  isListening: boolean;
  isError: boolean;
  c1: RgbColor;
  c2: RgbColor;
  c3: RgbColor;
  reducedMotion: boolean;
}

// Famous SaaS gradient palettes cycling smoothly with cosine interpolation
const SAAS_PALETTES: ReadonlyArray<readonly [RgbColor, RgbColor, RgbColor]> = [
  // Stripe: indigo -> violet -> cyan (#635BFF -> #7A73FF -> #00D4FF)
  [
    {r: 99, g: 91, b: 255},
    {r: 122, g: 115, b: 255},
    {r: 0, g: 212, b: 255},
  ],
  // Instagram: amber -> rose/pink -> purple (#F9CE34 -> #EE2A7B -> #6228D7)
  [
    {r: 249, g: 206, b: 52},
    {r: 238, g: 42, b: 123},
    {r: 98, g: 40, b: 215},
  ],
  // Linear: deep blue -> violet glow (#5E6AD2 -> #8A8FFF -> #6F7BF7)
  [
    {r: 94, g: 106, b: 210},
    {r: 138, g: 143, b: 255},
    {r: 111, g: 123, b: 247},
  ],
  // Vercel / OpenAI teal: (#00DFD8 -> #007CF0 -> #10B981)
  [
    {r: 0, g: 223, b: 216},
    {r: 0, g: 124, b: 240},
    {r: 16, g: 185, b: 129},
  ],
];

type Subscriber = (snap: LivingGlassSnapshot) => void;

const subscribers = new Set<Subscriber>();

let rafId: number | null = null;
let lastFrameMs = 0;
let rawTargetEnergy = 0;
let isListeningState = false;
let isErrorState = false;

const state: LivingGlassSnapshot = {
  phase: 0,
  energy: 0,
  pulse: 0,
  isListening: false,
  isError: false,
  c1: {...SAAS_PALETTES[0][0]},
  c2: {...SAAS_PALETTES[0][1]},
  c3: {...SAAS_PALETTES[0][2]},
  reducedMotion: false,
};

function lerpByte(a: number, b: number, t: number): number {
  const v = Math.round(a + (b - a) * t);
  return Number.isFinite(v) ? Math.max(0, Math.min(255, v)) : a;
}

function writeInterpolatedColor(out: RgbColor, a: RgbColor, b: RgbColor, t: number): void {
  out.r = lerpByte(a.r, b.r, t);
  out.g = lerpByte(a.g, b.g, t);
  out.b = lerpByte(a.b, b.b, t);
}

function isReducedMotionPreferred(): boolean {
  if (typeof window === 'undefined') return false;
  const mediaReduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  return mediaReduce;
}



let lastDispatchMs = 0;

function tick(now: number): void {
  if (subscribers.size === 0 || (typeof document !== 'undefined' && document.hidden)) {
    rafId = null;
    return;
  }

  // Report real-time frame timing to dynamic automatic performance engine
  recordEngineFrame(now);

  // Cap gradient canvas redraws to ~20 FPS idle / ~24 FPS active to eliminate mobile frame lag
  const minIntervalMs = isListeningState || state.pulse > 0.02 ? 42 : 55;
  if (lastDispatchMs > 0 && now - lastDispatchMs < minIntervalMs) {
    rafId = requestAnimationFrame(tick);
    return;
  }
  lastDispatchMs = now;

  if (lastFrameMs <= 0) lastFrameMs = now;
  const rawDt = now - lastFrameMs;
  lastFrameMs = now;
  const dt = Number.isFinite(rawDt) ? Math.max(1, Math.min(100, rawDt)) : 45;

  state.reducedMotion = isReducedMotionPreferred();
  state.isListening = isListeningState;
  state.isError = isErrorState;

  // Fast attack (~75ms) & calm ~800ms release smoothing
  const target = isListeningState ? Math.max(0.08, Math.min(1, rawTargetEnergy)) : 0;
  const tau = target > state.energy ? 75 : 800;
  const alpha = 1 - Math.exp(-dt / tau);
  const nextEnergy = state.energy + (target - state.energy) * alpha;
  state.energy = Number.isFinite(nextEnergy) ? Math.max(0, Math.min(1, nextEnergy)) : 0;

  // Action / word-match pulse decay (~650ms)
  const nextPulse = state.pulse * Math.exp(-dt / 480);
  state.pulse = Number.isFinite(nextPulse) && nextPulse > 0.002 ? nextPulse : 0;

  // Phase advance: fluid continuous movement
  const motionScale = state.reducedMotion ? 0.22 : 1;
  const speed = (0.0019 + state.energy * 0.0034 + state.pulse * 0.0026) * motionScale;
  state.phase = (state.phase + dt * speed) % (Math.PI * 200);

  // Smooth cosine palette blend across the 4 SaaS palettes
  const cyclePos = (state.phase * 0.26) % SAAS_PALETTES.length;
  const idxA = Math.floor(cyclePos) % SAAS_PALETTES.length;
  const idxB = (idxA + 1) % SAAS_PALETTES.length;
  const frac = cyclePos - Math.floor(cyclePos);
  const smoothT = 0.5 - 0.5 * Math.cos(frac * Math.PI);

  const palA = SAAS_PALETTES[idxA];
  const palB = SAAS_PALETTES[idxB];
  writeInterpolatedColor(state.c1, palA[0], palB[0], smoothT);
  writeInterpolatedColor(state.c2, palA[1], palB[1], smoothT);
  writeInterpolatedColor(state.c3, palA[2], palB[2], smoothT);

  subscribers.forEach((cb) => cb(state));

  rafId = requestAnimationFrame(tick);
}

function ensureLoopRunning(): void {
  if (typeof window === 'undefined') return;
  if (rafId === null && subscribers.size > 0 && !document.hidden) {
    lastFrameMs = performance.now();
    rafId = requestAnimationFrame(tick);
  }
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      lastFrameMs = 0;
    } else {
      lastFrameMs = performance.now();
      ensureLoopRunning();
    }
  });
}

export function subscribeLivingGlass(listener: Subscriber): () => void {
  subscribers.add(listener);
  listener(state);
  ensureLoopRunning();
  return () => {
    subscribers.delete(listener);
    if (subscribers.size === 0 && rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  };
}

export function pushLivingGlassAudioLevel(level0to100: number): void {
  if (!Number.isFinite(level0to100)) return;
  rawTargetEnergy = Math.max(0, Math.min(1, level0to100 / 100));
}

export function setLivingGlassListening(listening: boolean): void {
  isListeningState = listening;
  if (!listening) {
    rawTargetEnergy = 0;
  }
  state.isListening = listening;
  ensureLoopRunning();
}

export function setLivingGlassError(isError: boolean): void {
  isErrorState = isError;
  state.isError = isError;
  ensureLoopRunning();
}

/**
 * Triggered on word recognition match.
 */
export function triggerLivingGlassWordBloom(): void {
  state.pulse = 1;
  ensureLoopRunning();
}

/**
 * Triggered on any user interaction (clicking menus, saving progress/bookmarks, tapping tabs).
 * Flares up the moving gradient and rim light with an immediate smooth bloom.
 */
export function triggerLivingGlassActionBloom(intensity = 1.0): void {
  state.pulse = Math.max(state.pulse, Math.min(1, intensity));
  ensureLoopRunning();
}

export function getLivingGlassSnapshot(): LivingGlassSnapshot {
  return state;
}
