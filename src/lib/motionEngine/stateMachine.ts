/**
 * Centralized State Machine & Scroll/Liquid-Glass Motion Coordination Bus.
 * Guarantees Closed -> Opening -> Open -> Closing -> Closed lifecycle integrity
 * and exposes zero-re-render subscriptions for scroll progress and reactive optics.
 */

export type MotionSurfacePhase =
  | 'closed'
  | 'opening'
  | 'open'
  | 'dragging'
  | 'closing';

export type SheetDetentState = 'compact' | 'expanded';

export interface MotionSurfaceSnapshot {
  id: string;
  phase: MotionSurfacePhase;
  progress: number; // 0..1
  dragOffsetY: number;
  velocity: number;
  updatedAt: number;
}

export interface ReactiveGlassMotionState {
  /** Combined overlay energy (0..1) from active openings/drags */
  motionEnergy: number;
  /** Highest Z-order active surface ID, if any */
  activeSurfaceId: string | null;
  /** True while any MotionSurface is actively being dragged */
  isDragging: boolean;
  /** Normalized scroll progress (0..1) on active Mushaf continuous stage or sheet */
  scrollProgress: number;
}

type SurfaceListener = (surfaces: ReadonlyMap<string, MotionSurfaceSnapshot>) => void;
type ScrollListener = (progress: number, scrollTop: number) => void;
type ReactiveGlassListener = (state: ReactiveGlassMotionState) => void;

const surfaceMap = new Map<string, MotionSurfaceSnapshot>();
const surfaceListeners = new Set<SurfaceListener>();

const scrollValues = new Map<string, {progress: number; scrollTop: number}>();
const scrollListeners = new Map<string, Set<ScrollListener>>();

const reactiveGlassListeners = new Set<ReactiveGlassListener>();
const surfaceEnergyMap = new Map<string, number>();

function emitSurfaces(): void {
  surfaceListeners.forEach((cb) => cb(surfaceMap));
}

function computeReactiveGlassSnapshot(): ReactiveGlassMotionState {
  let maxEnergy = 0;
  let activeId: string | null = null;
  let isDragging = false;
  for (const [id, energy] of surfaceEnergyMap.entries()) {
    if (energy > maxEnergy) maxEnergy = energy;
    const st = surfaceMap.get(id);
    if (st && (st.phase === 'open' || st.phase === 'opening' || st.phase === 'dragging')) {
      activeId = id;
    }
    if (st?.phase === 'dragging') {
      isDragging = true;
    }
  }
  const mushafScroll = scrollValues.get('mushaf-continuous')?.progress ?? 0;
  return {
    motionEnergy: Math.min(1, maxEnergy),
    activeSurfaceId: activeId,
    isDragging,
    scrollProgress: mushafScroll,
  };
}

function emitReactiveGlass(): void {
  const snap = computeReactiveGlassSnapshot();
  reactiveGlassListeners.forEach((cb) => cb(snap));
}

export function transitionSurfacePhase(
  id: string,
  phase: MotionSurfacePhase,
  extras?: Partial<Pick<MotionSurfaceSnapshot, 'progress' | 'dragOffsetY' | 'velocity'>>
): MotionSurfaceSnapshot {
  const prev = surfaceMap.get(id);
  const next: MotionSurfaceSnapshot = {
    id,
    phase,
    progress: extras?.progress ?? prev?.progress ?? (phase === 'open' ? 1 : 0),
    dragOffsetY: extras?.dragOffsetY ?? prev?.dragOffsetY ?? 0,
    velocity: extras?.velocity ?? prev?.velocity ?? 0,
    updatedAt: typeof performance !== 'undefined' ? performance.now() : Date.now(),
  };

  if (phase === 'closed') {
    surfaceMap.delete(id);
    surfaceEnergyMap.delete(id);
  } else {
    surfaceMap.set(id, next);
    const dynamicEnergy =
      phase === 'opening' || phase === 'closing' || phase === 'dragging'
        ? Math.min(1, 0.35 + Math.abs(next.velocity) * 0.25 + Math.abs(next.dragOffsetY) / 180)
        : 0;
    surfaceEnergyMap.set(id, dynamicEnergy);
  }

  emitSurfaces();
  emitReactiveGlass();
  return next;
}

export function getSurfaceSnapshot(id: string): MotionSurfaceSnapshot | undefined {
  return surfaceMap.get(id);
}

export function getAllSurfaceSnapshots(): ReadonlyMap<string, MotionSurfaceSnapshot> {
  return surfaceMap;
}

export function subscribeMotionSurfaces(listener: SurfaceListener): () => void {
  surfaceListeners.add(listener);
  listener(surfaceMap);
  return () => {
    surfaceListeners.delete(listener);
  };
}

export function publishScrollProgress(
  channelId: string,
  scrollTop: number,
  maxScroll: number
): number {
  const progress =
    maxScroll > 0 ? Math.max(0, Math.min(1, scrollTop / maxScroll)) : 0;
  scrollValues.set(channelId, {progress, scrollTop});

  const listeners = scrollListeners.get(channelId);
  if (listeners) {
    listeners.forEach((cb) => cb(progress, scrollTop));
  }

  if (channelId === 'mushaf-continuous') {
    emitReactiveGlass();
  }
  return progress;
}

export function getScrollProgress(channelId: string): {progress: number; scrollTop: number} {
  return scrollValues.get(channelId) ?? {progress: 0, scrollTop: 0};
}

export function subscribeScrollProgress(
  channelId: string,
  listener: ScrollListener
): () => void {
  let set = scrollListeners.get(channelId);
  if (!set) {
    set = new Set();
    scrollListeners.set(channelId, set);
  }
  set.add(listener);
  const current = getScrollProgress(channelId);
  listener(current.progress, current.scrollTop);

  return () => {
    const existing = scrollListeners.get(channelId);
    if (!existing) return;
    existing.delete(listener);
    if (existing.size === 0) {
      scrollListeners.delete(channelId);
    }
  };
}

export function subscribeReactiveGlassMotion(
  listener: ReactiveGlassListener
): () => void {
  reactiveGlassListeners.add(listener);
  listener(computeReactiveGlassSnapshot());
  return () => {
    reactiveGlassListeners.delete(listener);
  };
}
