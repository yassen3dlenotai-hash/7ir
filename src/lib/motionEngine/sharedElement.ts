import type {DockAction} from '../../components/BottomControlDock';

export interface MotionRect {
  left: number;
  top: number;
  width: number;
  height: number;
  radius?: number;
}

export type AnchorOriginId = DockAction | 'ayah-origin' | 'center' | (string & {});

const anchorElements = new Map<string, HTMLElement>();
const transientOrigins = new Map<string, {rect: MotionRect; recordedAt: number}>();

export function registerMotionAnchorElement(id: string, el: HTMLElement | null): void {
  if (el) {
    anchorElements.set(id, el);
  } else {
    anchorElements.delete(id);
  }
}

export function setTransientMotionOrigin(id: string, rect: MotionRect): void {
  transientOrigins.set(id, {rect, recordedAt: Date.now()});
}

export function resolveAnchorRect(anchorId?: AnchorOriginId): MotionRect | null {
  if (!anchorId || anchorId === 'center') return null;

  const registeredEl = anchorElements.get(anchorId);
  if (registeredEl && typeof registeredEl.getBoundingClientRect === 'function') {
    const r = registeredEl.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) {
      return {
        left: r.left,
        top: r.top,
        width: r.width,
        height: r.height,
        radius: Math.min(r.width, r.height) * 0.5,
      };
    }
  }

  if (typeof document !== 'undefined') {
    const dockEl = document.querySelector<HTMLElement>(
      `[data-dock-action="${anchorId}"], [data-motion-anchor="${anchorId}"]`
    );
    if (dockEl) {
      const r = dockEl.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        return {
          left: r.left,
          top: r.top,
          width: r.width,
          height: r.height,
          radius: Math.min(r.width, r.height) * 0.5,
        };
      }
    }
  }

  const transient = transientOrigins.get(anchorId);
  if (transient && Date.now() - transient.recordedAt < 12000) {
    return transient.rect;
  }

  return null;
}

export function measureUntransformedRect(el: HTMLElement): MotionRect {
  const ow = el.offsetWidth;
  const oh = el.offsetHeight;
  const rect = el.getBoundingClientRect();
  const width = ow > 0 ? ow : Math.max(1, rect.width);
  const height = oh > 0 ? oh : Math.max(1, rect.height);
  const inlineTransform = el.style.transform;
  const hasTransform = Boolean(inlineTransform && inlineTransform !== 'none');

  // If element is currently transformed via Motion Engine, derive base layout rect via offsetParent
  if (
    ow > 0 &&
    oh > 0 &&
    (hasTransform || Math.abs(rect.width - ow) > 1.5 || Math.abs(rect.height - oh) > 1.5)
  ) {
    const op = el.offsetParent as HTMLElement | null;
    if (op) {
      const opRect = op.getBoundingClientRect();
      return {
        left: opRect.left + op.clientLeft + el.offsetLeft,
        top: opRect.top + op.clientTop + el.offsetTop,
        width,
        height,
      };
    }
  }

  return {
    left: rect.left,
    top: rect.top,
    width,
    height,
  };
}

export interface FlipMorphFrame {
  transform: string;
  transformOrigin: string;
  opacity: number;
  contentOpacity: number;
  contentOffsetY: number;
  borderRadiusPx: number;
  borderRadiusCss: string;
  bezelBoost: number;
  specularShiftX: number;
  specularShiftY: number;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export interface ComputeFlipFrameInput {
  /** Normalized progress: 0 = collapsed at source anchor, 1 = fully open */
  progress: number;
  /** Drag displacement along dismissal edge in CSS px (positive = toward dismiss edge) */
  dragOffsetY?: number;
  /** Drag displacement horizontal */
  dragOffsetX?: number;
  /** Panel's unscaled layout rect */
  targetRect: MotionRect | null;
  /** Source trigger rect (dock icon / tapped ayah / etc.) */
  sourceRect: MotionRect | null;
  /** Preferred edge when no explicit source rect exists */
  anchorEdge?: 'bottom' | 'top' | 'center';
  /** Fallback normalized X (0..1) inside container */
  fallbackAnchorX?: number;
  /** Fallback travel distance in CSS px */
  travelPx?: number;
  /** Target border radius in px */
  targetRadiusPx?: number;
  /** RTL awareness for gentle horizontal lead */
  dir?: 'rtl' | 'ltr';
  /** When true (free 2D drag), dragging does not shrink or fade the surface */
  disableDragFade?: boolean;
}

/**
 * Computes pure GPU-compositor FLIP + morphing frame linking source anchor
 * geometry and destination panel smoothly without distorting corners or inner content.
 * Uses transform-origin 50% 50% so center-to-center translation lands pixel-exact
 * on the trigger button/ayah at progress=0, while preserving gentle spring overshoot.
 */
export function computeFlipMorphFrame(input: ComputeFlipFrameInput): FlipMorphFrame {
  const p = clamp(input.progress, 0, 1.08);
  const dragY = input.dragOffsetY ?? 0;
  const dragX = input.dragOffsetX ?? 0;
  const targetRadius = input.targetRadiusPx ?? 28;
  const anchorEdge = input.anchorEdge ?? 'bottom';
  const dir = input.dir ?? 'rtl';
  const disableDragFade = input.disableDragFade ?? false;

  if (Math.abs(p - 1) < 0.002 && Math.abs(dragY) < 0.25 && Math.abs(dragX) < 0.25) {
    return {
      transform: 'none',
      transformOrigin: '50% 50%',
      opacity: 1,
      contentOpacity: 1,
      contentOffsetY: 0,
      borderRadiusPx: targetRadius,
      borderRadiusCss: `${targetRadius}px`,
      bezelBoost: 0,
      specularShiftX: 0,
      specularShiftY: 0,
    };
  }

  if (disableDragFade && Math.abs(p - 1) < 0.002) {
    return {
      transform: `translate3d(${dragX.toFixed(2)}px, ${dragY.toFixed(2)}px, 0)`,
      transformOrigin: '50% 50%',
      opacity: 1,
      contentOpacity: 1,
      contentOffsetY: 0,
      borderRadiusPx: targetRadius,
      borderRadiusCss: `${targetRadius}px`,
      bezelBoost: 0,
      specularShiftX: clamp((dragX / 120) * 0.45, -1, 1),
      specularShiftY: clamp((dragY / 140) * 0.45, -1, 1),
    };
  }

  const u = clamp(1 - p, 0, 1);
  const overshoot = Math.max(0, p - 1);
  const source = input.sourceRect;
  const target = input.targetRect;

  let dxTotal = 0;
  let dyTotal = 0;
  let sxMin = 0.88;
  let syMin = 0.84;
  let sourceRadius = targetRadius;

  if (source && target && target.width > 16 && target.height > 16) {
    const srcCx = source.left + source.width * 0.5;
    const srcCy = source.top + source.height * 0.5;
    const tgtCx = target.left + target.width * 0.5;
    const tgtCy = target.top + target.height * 0.5;

    dxTotal = srcCx - tgtCx;
    dyTotal = srcCy - tgtCy;

    // Match button capsule proportions smoothly while staying cleanly visible on screen
    sxMin = clamp(source.width / target.width, 0.14, 0.92);
    syMin = clamp(source.height / target.height, 0.08, 0.88);
    sourceRadius = source.radius ?? Math.min(source.width, source.height) * 0.5;
  } else {
    const edgeSign = anchorEdge === 'top' ? -1 : anchorEdge === 'center' ? 0.18 : 1;
    const travel = input.travelPx ?? 48;
    const rtlNudge = anchorEdge === 'center' ? 0 : dir === 'rtl' ? 8 : -8;
    dxTotal = ((input.fallbackAnchorX ?? 0.5) - 0.5) * 36 + rtlNudge;
    dyTotal = edgeSign * travel;
    sxMin = anchorEdge === 'center' ? 0.86 : 0.72;
    syMin = anchorEdge === 'center' ? 0.86 : 0.68;
    sourceRadius = Math.max(targetRadius, 36);
  }

  const easeCollapse = Math.pow(u, 1.02);
  const overshootScale = 1 + Math.min(0.032, overshoot * 0.48);

  // Noticeable physical weight when user drags toward dismiss vs subtle elastic pull when pulling opposite
  const edgeSignDir = anchorEdge === 'top' ? -1 : 1;
  const signedDrag = dragY * edgeSignDir;
  const dragCollapseRatio = disableDragFade ? 0 : clamp(Math.max(0, signedDrag) / 320, 0, 0.42);
  const dragPullStretch =
    disableDragFade || signedDrag >= 0 ? 0 : clamp(Math.abs(signedDrag) / 480, 0, 0.03);

  const scaleX = clamp(
    lerp(1, sxMin, easeCollapse) * overshootScale * (1 - dragCollapseRatio * 0.24 - dragPullStretch * 0.35),
    0.12,
    1.045
  );
  const scaleY = clamp(
    lerp(1, syMin, easeCollapse) * overshootScale * (1 - dragCollapseRatio * 0.24 + dragPullStretch),
    0.07,
    1.045
  );

  // Exact center-to-center alignment at p=0 plus subtle spring overshoot and live finger drag offset
  const overshootLiftY = overshoot > 0 ? -overshoot * (anchorEdge === 'top' ? -8 : 10) : 0;
  const tx = dxTotal * easeCollapse + dragX;
  const ty = dyTotal * easeCollapse + overshootLiftY + dragY;

  // Outer crystal shell appears immediately out of the source button
  const shellIn = clamp(p / 0.1, 0, 1);
  const containerOpacity = clamp(shellIn * (1 - dragCollapseRatio * 0.48), 0, 1);

  // Inner content reveals swiftly as capsule expands (~10% -> 52%) for crisp perceived latency
  const rawContentAlpha = clamp((p - 0.1) / 0.42, 0, 1);
  const contentOpacity = clamp(
    Math.pow(rawContentAlpha, 0.85) * (1 - dragCollapseRatio * 0.65),
    0,
    1
  );
  const contentOffsetY = (1 - contentOpacity) * 8;

  // Scale-compensated elliptical border-radius target (applied only cleanly without per-frame layout jitter)
  const visualRadius = lerp(sourceRadius, targetRadius + dragCollapseRatio * 12, clamp(p, 0, 1));
  const compRx = clamp(visualRadius / Math.max(0.14, scaleX), targetRadius, 360);
  const compRy = clamp(visualRadius / Math.max(0.08, scaleY), targetRadius, 480);
  const borderRadiusCss =
    Math.abs(compRx - compRy) < 0.8
      ? `${compRx.toFixed(1)}px`
      : `${compRx.toFixed(1)}px / ${compRy.toFixed(1)}px`;

  // Dynamic glass optics modulation from morph velocity & finger drag
  const activeMotionEnergy = clamp(
    Math.sin(Math.PI * clamp(p, 0, 1)) * 0.95 + Math.min(0.75, Math.abs(dragY) / 110),
    0,
    1
  );

  return {
    transform: `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) scale3d(${scaleX.toFixed(
      4
    )}, ${scaleY.toFixed(4)}, 1)`,
    transformOrigin: '50% 50%',
    opacity: containerOpacity,
    contentOpacity,
    contentOffsetY,
    borderRadiusPx: visualRadius,
    borderRadiusCss,
    bezelBoost: activeMotionEnergy,
    specularShiftX: clamp((tx / 130) * 0.65 + (dragX / 120) * 0.35, -1, 1),
    specularShiftY: clamp((ty / 150) * 0.65 + (dragY / 140) * 0.45, -1, 1),
  };
}
