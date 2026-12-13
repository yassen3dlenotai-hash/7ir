export interface VelocitySample {
  x: number;
  y: number;
  t: number;
}

export class PointerVelocityTracker {
  private samples: VelocitySample[] = [];
  private readonly windowMs: number;

  constructor(windowMs = 95) {
    this.windowMs = windowMs;
  }

  reset(x?: number, y?: number, t = typeof performance !== 'undefined' ? performance.now() : Date.now()): void {
    this.samples =
      typeof x === 'number' && typeof y === 'number' ? [{x, y, t}] : [];
  }

  push(x: number, y: number, t = typeof performance !== 'undefined' ? performance.now() : Date.now()): void {
    this.samples.push({x, y, t});
    const cutoff = t - this.windowMs;
    while (this.samples.length > 2 && this.samples[0].t < cutoff) {
      this.samples.shift();
    }
    if (this.samples.length > 12) {
      this.samples.shift();
    }
  }

  /** Returns pointer velocity in px / ms */
  getVelocity(): {vx: number; vy: number} {
    if (this.samples.length < 2) return {vx: 0, vy: 0};
    const first = this.samples[0];
    const last = this.samples[this.samples.length - 1];
    const dt = last.t - first.t;
    if (dt < 4) return {vx: 0, vy: 0};
    return {
      vx: (last.x - first.x) / dt,
      vy: (last.y - first.y) / dt,
    };
  }
}

export interface DragDismissEvaluation {
  dismiss: boolean;
  projectedOffsetPx: number;
}

/**
 * Evaluates whether a released drag gesture should commit to dismissal or spring back open.
 * Uses projected inertial landing distance (130ms) + direct distance + velocity flicks.
 */
export function evaluateDragDismiss(params: {
  offsetPx: number;
  velocityPxPerMs: number;
  dismissThresholdPx?: number;
  velocityThresholdPxPerMs?: number;
  /** +1 if dragging positive (down/right) dismisses; -1 if dragging negative (up/left) dismisses */
  dismissDirection?: 1 | -1;
}): DragDismissEvaluation {
  const dir = params.dismissDirection ?? 1;
  const signedOffset = params.offsetPx * dir;
  const signedVel = params.velocityPxPerMs * dir;
  const threshold = params.dismissThresholdPx ?? 92;
  const velThreshold = params.velocityThresholdPxPerMs ?? 0.42;

  const projected = signedOffset + signedVel * 135;

  // Strong fling in dismiss direction even on short drag
  const strongFling = signedVel >= velThreshold && signedOffset > 16;
  // Pull-back cancel gesture cancels dismiss even past threshold if flicking sharply back
  const reversedBack = signedVel <= -0.35;

  const dismiss = !reversedBack && (strongFling || projected >= threshold || signedOffset >= threshold);
  return {
    dismiss,
    projectedOffsetPx: projected * dir,
  };
}

export interface MenuDragClampParams {
  baseRect: {left: number; top: number; width: number; height: number};
  dragX: number;
  dragY: number;
  viewportWidth: number;
  viewportHeight: number;
  edgePaddingPx?: number;
}

/**
 * Strictly clamps a 2D menu drag translation (dragX, dragY) relative to its
 * untransformed base layout rect so no part of the menu can ever leave the screen.
 */
export function clampMenuDragOffset(params: MenuDragClampParams): {x: number; y: number} {
  const pad = Math.max(0, params.edgePaddingPx ?? 8);
  const {left, top, width, height} = params.baseRect;
  const vw = Math.max(1, params.viewportWidth);
  const vh = Math.max(1, params.viewportHeight);

  const minX = pad - left;
  const maxX = vw - pad - (left + width);
  const x =
    minX <= maxX
      ? Math.max(minX, Math.min(maxX, params.dragX))
      : (minX + maxX) * 0.5;

  const minY = pad - top;
  const maxY = vh - pad - (top + height);
  const y =
    minY <= maxY
      ? Math.max(minY, Math.min(maxY, params.dragY))
      : minY;

  return {x, y};
}
