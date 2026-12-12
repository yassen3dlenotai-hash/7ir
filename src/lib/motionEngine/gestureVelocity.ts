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

export type SheetDetentState = 'compact' | 'expanded';

/**
 * Evaluates multi-detent sheet transitions (compact <-> expanded <-> dismiss)
 * from finger drag displacement and release velocity (positive Y = downward).
 */
export function evaluateSheetDetentSnap(params: {
  currentDetent: SheetDetentState;
  offsetPx: number;
  velocityPxPerMs: number;
  collapseSpanPx?: number;
}): 'compact' | 'expanded' | 'dismiss' {
  const {currentDetent, offsetPx, velocityPxPerMs, collapseSpanPx = 64} = params;
  const projected = offsetPx + velocityPxPerMs * 130;

  if (currentDetent === 'compact') {
    if (offsetPx <= 12 && (velocityPxPerMs <= -0.32 || projected <= -44 || offsetPx <= -38)) {
      return 'expanded';
    }
    const dismissEval = evaluateDragDismiss({
      offsetPx,
      velocityPxPerMs,
      dismissDirection: 1,
      dismissThresholdPx: 108,
      velocityThresholdPxPerMs: 0.48,
    });
    return dismissEval.dismiss ? 'dismiss' : 'compact';
  }

  // Currently expanded: only a deep downward drag past compact height or fast downward flick dismisses;
  // a small/moderate downward pull cleanly reverses back to the compact height without closing.
  const pastCompactPx = offsetPx - Math.max(0, collapseSpanPx);
  const projectedPastCompactPx = projected - Math.max(0, collapseSpanPx);
  if (
    (velocityPxPerMs >= 0.85 && pastCompactPx >= 24) ||
    pastCompactPx >= 96 ||
    projectedPastCompactPx >= 118 ||
    offsetPx >= 165
  ) {
    return 'dismiss';
  }
  if (velocityPxPerMs >= 0.24 || projected >= 48 || offsetPx >= 36) {
    return 'compact';
  }
  return 'expanded';
}

export interface SheetGeometryRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface ClampedFloatingOffset {
  x: number;
  y: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  /** True when user pulled strongly past bottom clamp toward dismissal */
  pastDismissBoundary: boolean;
}

/**
 * Determines whether a sheet should behave as a free-floating 2D draggable window
 * vs a full-width edge-anchored sheet.
 */
export function isFloatingSheetWidth(
  sheetWidthPx: number,
  viewportWidthPx: number
): boolean {
  if (viewportWidthPx <= 0 || sheetWidthPx <= 0) return false;
  return sheetWidthPx < viewportWidthPx * 0.86;
}

function softOverflowRubberBand(delta: number, maxElasticPx = 28): number {
  const abs = Math.abs(delta);
  const sign = delta < 0 ? -1 : 1;
  return sign * ((abs * maxElasticPx) / (abs + maxElasticPx * 2.4));
}

/**
 * Pure clamping helper for 2D free-drag floating sheets.
 * Guarantees the settled element always stays inside safe viewport margins
 * (respecting top safe inset and bottom dock zone) while optionally applying
 * soft edge resistance during live pointer dragging.
 */
export function clampFloatingSheetOffset(params: {
  baseRect: SheetGeometryRect;
  rawOffsetX: number;
  rawOffsetY: number;
  viewportWidth: number;
  viewportHeight: number;
  safeMarginX?: number;
  safeTopPx?: number;
  safeBottomReservedPx?: number;
  elasticEdges?: boolean;
}): ClampedFloatingOffset {
  const safeX = params.safeMarginX ?? 12;
  const safeTop = params.safeTopPx ?? 12;
  const safeBottom = params.safeBottomReservedPx ?? 78;
  const {baseRect, viewportWidth, viewportHeight} = params;

  const rawMinX = safeX - baseRect.left;
  const rawMaxX = viewportWidth - safeX - baseRect.width - baseRect.left;
  const minX = rawMinX <= rawMaxX ? rawMinX : (rawMinX + rawMaxX) * 0.5;
  const maxX = rawMinX <= rawMaxX ? rawMaxX : (rawMinX + rawMaxX) * 0.5;

  const rawMinY = safeTop - baseRect.top;
  const rawMaxY = viewportHeight - safeBottom - baseRect.height - baseRect.top;
  const minY = Math.min(rawMinY, rawMaxY);
  const maxY = Math.max(rawMinY, rawMaxY);

  let x = params.rawOffsetX;
  let y = params.rawOffsetY;

  if (params.elasticEdges) {
    if (x < minX) x = minX + softOverflowRubberBand(x - minX);
    else if (x > maxX) x = maxX + softOverflowRubberBand(x - maxX);

    if (y < minY) y = minY + softOverflowRubberBand(y - minY);
    else if (y > maxY) y = maxY + softOverflowRubberBand(y - maxY, 44);
  } else {
    x = Math.max(minX, Math.min(maxX, x));
    y = Math.max(minY, Math.min(maxY, y));
  }

  return {
    x,
    y,
    minX,
    maxX,
    minY,
    maxY,
    pastDismissBoundary: params.rawOffsetY - maxY > 56,
  };
}

