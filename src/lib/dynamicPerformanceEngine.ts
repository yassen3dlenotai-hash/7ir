/**
 * Device Performance & Visual Tier Engine for Boslah Mushaf.
 * Persists user selection between:
 *  - 'performance' (جهاز قوي): full 16 FPS WebGL optical refraction + living glass gradients
 *  - 'light' (جهاز ضعيف): zero refraction/shadows/canvas loops for maximum responsiveness
 */

export type DynamicTier = 'performance' | 'light';

export interface DynamicPerformanceState {
  tier: DynamicTier;
  fps: number;
  frameTimeEma: number;
  slowFrameCount: number;
  isThrottled: boolean;
  hardwareCores: number;
}

const STORAGE_KEY = 'boslah_performance_profile';

type PerformanceListener = (state: DynamicPerformanceState) => void;
const listeners = new Set<PerformanceListener>();

const hardwareCores =
  typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4;

function readPersistedTier(): DynamicTier {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === 'light' || saved === 'performance') {
        return saved;
      }
    }
  } catch {
    // Ignore storage read failure
  }
  return 'performance';
}

let currentTier: DynamicTier = readPersistedTier();
let frameTimeEma = 16.6;
let fpsEma = 60;
let lastTimestamp = 0;

function applyDomClasses(tier: DynamicTier): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const isLight = tier === 'light';
  root.classList.toggle('device-light-mode', isLight);
  root.classList.toggle('device-performance-mode', !isLight);
  root.classList.remove('device-auto-throttled');
}

applyDomClasses(currentTier);

export function getDynamicPerformanceState(): DynamicPerformanceState {
  return {
    tier: currentTier,
    fps: Math.round(fpsEma),
    frameTimeEma: Math.round(frameTimeEma * 10) / 10,
    slowFrameCount: 0,
    isThrottled: currentTier === 'light',
    hardwareCores,
  };
}

export function setDynamicPerformanceTier(tier: DynamicTier): void {
  const safeTier: DynamicTier = tier === 'light' ? 'light' : 'performance';
  currentTier = safeTier;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(STORAGE_KEY, safeTier);
    }
  } catch {
    // Ignore storage write failure
  }
  applyDomClasses(safeTier);
  const snapshot = getDynamicPerformanceState();
  listeners.forEach((listener) => listener(snapshot));
}

export function subscribeDynamicPerformance(listener: PerformanceListener): () => void {
  listeners.add(listener);
  listener(getDynamicPerformanceState());
  return () => {
    listeners.delete(listener);
  };
}

export function recordEngineFrame(nowMs: number): void {
  if (lastTimestamp <= 0) {
    lastTimestamp = nowMs;
    return;
  }

  const dt = nowMs - lastTimestamp;
  lastTimestamp = nowMs;

  if (!Number.isFinite(dt) || dt <= 0 || dt > 120) {
    return;
  }

  const weight = 0.045;
  frameTimeEma = frameTimeEma * (1 - weight) + dt * weight;
  const instantFps = Math.max(10, Math.min(60, 1000 / dt));
  fpsEma = fpsEma * (1 - weight) + instantFps * weight;
}
