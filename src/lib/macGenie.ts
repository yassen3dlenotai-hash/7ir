import type {DockAction} from '../components/BottomControlDock';

export type GenieAnchorEdge = 'bottom' | 'top';

export interface GenieFrameState {
  clipPath: string;
  transform: string;
  transformOrigin: string;
  opacity: number;
  filter: string;
}

export interface ComputeGenieParams {
  /** Normalized openness: 0 = tucked inside anchor, 1 = fully open */
  progress: number;
  anchorEdge?: GenieAnchorEdge;
  /** Normalized horizontal anchor (0..1) inside the element's width */
  anchorX?: number;
  /** Vertical suck/travel distance in CSS px toward the anchor edge */
  travelPx?: number;
  /** Half-width (0.05..0.22) of the rounded Genie neck at the anchor mouth */
  spoutHalfWidth?: number;
  /** Theme tone for smooth drop-shadow matching native glass shadow */
  isDark?: boolean;
}

/**
 * Fallback RTL horizontal anchor fractions (0 = left edge, 1 = right edge)
 * matching BottomControlDock order: [التقدم | متابعة التلاوة | التمرير | البحث | الإعدادات].
 */
export const DOCK_FALLBACK_ANCHOR_X: Record<DockAction, number> = {
  bookmarks: 0.84,
  reciteTrack: 0.67,
  autoscroll: 0.5,
  search: 0.33,
  settings: 0.16,
};

const GENIE_SLICE_STEPS = 20;

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function computeGenieOrigin(
  anchorEdge: GenieAnchorEdge = 'bottom',
  anchorX = 0.5
): string {
  const ax = clamp(anchorX, 0.08, 0.92);
  return `${(ax * 100).toFixed(1)}% ${anchorEdge === 'bottom' ? '100%' : '0%'}`;
}

/**
 * Generates a soft-edged macOS Genie S-funnel clip polygon with rounded corner caps
 * and a smooth outer shadow-bleed expansion over p = 0.72 -> 0.996 so native box-shadow
 * transitions smoothly without popping at animation end.
 */
export function computeGenieClipPath(params: ComputeGenieParams): string {
  const p = clamp(params.progress, 0, 1);
  if (p >= 0.996) {
    return 'none';
  }

  const anchorEdge: GenieAnchorEdge = params.anchorEdge ?? 'bottom';
  const anchorX = clamp(params.anchorX ?? 0.5, 0.08, 0.92);
  const spoutHw = clamp(params.spoutHalfWidth ?? 0.095, 0.05, 0.22);

  // u: 0 (fully open) -> 1 (tucked into anchor)
  const u = 1 - p;

  // Smooth S-funnel taper synced with transform scaleX so text isn't harshly sliced
  const uMouth = clamp(u * 1.32, 0, 1);
  const mouthEase = 1 - Math.pow(1 - uMouth, 2.2);

  const uFar = clamp((u - 0.18) / 0.82, 0, 1);
  const farEase = uFar * uFar * (3 - 2 * uFar);

  const farHw = lerp(0.5, spoutHw * 1.65, farEase);
  const mouthHw = lerp(0.5, spoutHw, mouthEase);

  const farCx = lerp(0.5, anchorX, farEase * 0.65);
  const mouthCx = lerp(0.5, anchorX, mouthEase);

  // Outer shadow bleed smoothly expands from 0% -> 24% as p settles (0.72 -> 0.996),
  // letting native box-shadow fade in gently instead of flashing on at completion.
  const bleedT = clamp((p - 0.72) / 0.276, 0, 1);
  const bleedPct = bleedT * bleedT * (3 - 2 * bleedT) * 24;

  const waistBell = Math.sin(Math.PI * u);
  const cornerSoftness = clamp(u * 2.4, 0, 1);
  const rightPts: string[] = [];
  const leftPts: string[] = [];

  for (let i = 0; i <= GENIE_SLICE_STEPS; i++) {
    const d = i / GENIE_SLICE_STEPS;
    const s = d * d * (3 - 2 * d);

    const waistPinch = Math.sin(Math.PI * Math.pow(d, 0.88)) * 0.046 * waistBell;
    let hw = Math.max(0.036, lerp(farHw, mouthHw, s) - waistPinch);
    const cx = lerp(farCx, mouthCx, s);

    // Round top/bottom shoulder caps smoothly so the funnel never forms razor-sharp corners
    if (cornerSoftness > 0.01 && bleedPct < 1) {
      const topShoulder = d < 0.06 ? 1 - 0.09 * Math.pow(1 - d / 0.06, 2) * cornerSoftness : 1;
      const botShoulder =
        d > 0.94 ? 1 - 0.13 * Math.pow((d - 0.94) / 0.06, 2) * cornerSoftness : 1;
      hw *= topShoulder * botShoulder;
    }

    const leftPct = clamp((cx - hw) * 100, 0, 100) - bleedPct;
    const rightPct = clamp((cx + hw) * 100, 0, 100) + bleedPct;
    const rawYPct = anchorEdge === 'bottom' ? d * 100 : (1 - d) * 100;
    const yPct = lerp(-bleedPct, 100 + bleedPct, rawYPct / 100);

    rightPts.push(`${rightPct.toFixed(2)}% ${yPct.toFixed(2)}%`);
    leftPts.push(`${leftPct.toFixed(2)}% ${yPct.toFixed(2)}%`);
  }

  return `polygon(${[...rightPts, ...leftPts.reverse()].join(', ')})`;
}

export function computeGenieTransform(params: ComputeGenieParams): string {
  const p = clamp(params.progress, 0, 1);
  if (p >= 0.996) {
    return 'none';
  }

  const anchorEdge: GenieAnchorEdge = params.anchorEdge ?? 'bottom';
  const anchorX = clamp(params.anchorX ?? 0.5, 0.08, 0.92);
  const travelPx = params.travelPx ?? 46;
  const u = 1 - p;
  const waistBell = Math.sin(Math.PI * u);

  const dir = anchorEdge === 'bottom' ? 1 : -1;
  const suckEase = u * u * (2.15 - 1.15 * u);
  const ty = dir * travelPx * suckEase;
  const tx = (anchorX - 0.5) * 10 * Math.sin(Math.PI * u);
  const rotateXDeg = dir * -4.5 * Math.pow(u, 0.85);

  const scaleY = Math.max(0.16, 1 - 0.8 * Math.pow(u, 1.38) + 0.045 * waistBell);
  const scaleX = Math.max(0.32, 1 - 0.62 * Math.pow(u, 1.42));

  return `perspective(960px) translate3d(${tx.toFixed(2)}px, ${ty.toFixed(
    2
  )}px, 0px) rotateX(${rotateXDeg.toFixed(2)}deg) scale3d(${scaleX.toFixed(
    4
  )}, ${scaleY.toFixed(4)}, 1)`;
}

export function computeGenieOpacity(progress: number): number {
  const p = clamp(progress, 0, 1);
  if (p >= 0.996) return 1;
  return clamp(Math.pow(clamp(p / 0.3, 0, 1), 0.82), 0, 1);
}

/**
 * Continuous funnel-hugging shadow during the Genie sweep that cross-fades cleanly
 * into native unclipped box-shadow as polygon bleed opens (zero shadow pop & zero idle filter).
 */
export function computeGenieFilter(progress: number, isDark = false): string {
  const p = clamp(progress, 0, 1);
  if (p <= 0.02 || p >= 0.9) {
    return 'none';
  }

  const fadeIn = clamp(p / 0.24, 0, 1);
  const handoffOut = p > 0.72 ? clamp(1 - (p - 0.72) / 0.18, 0, 1) : 1;
  const maxAlpha = isDark ? 0.38 : 0.2;
  const alpha = maxAlpha * fadeIn * handoffOut;
  if (alpha < 0.01) {
    return 'none';
  }

  const yOffset = (4 + 8 * p).toFixed(1);
  const blur = (7 + 6 * p).toFixed(1);
  return `drop-shadow(0px ${yOffset}px ${blur}px rgba(14, 12, 9, ${alpha.toFixed(3)}))`;
}

export function computeGenieFrame(params: ComputeGenieParams): GenieFrameState {
  return {
    clipPath: computeGenieClipPath(params),
    transform: computeGenieTransform(params),
    transformOrigin: computeGenieOrigin(params.anchorEdge, params.anchorX),
    opacity: computeGenieOpacity(params.progress),
    filter: computeGenieFilter(params.progress, params.isDark),
  };
}

/**
 * Measures a dock button's horizontal center inside the target container (0..1)
 * without being skewed by the panel's own active scale/translate transform.
 */
export function resolveDockAnchorX(
  panelEl: HTMLElement | null,
  dockAction?: DockAction
): number {
  if (!dockAction) return 0.5;
  const fallback = DOCK_FALLBACK_ANCHOR_X[dockAction] ?? 0.5;
  if (typeof document === 'undefined' || !panelEl) return fallback;

  const btn = document.querySelector<HTMLElement>(`[data-dock-action="${dockAction}"]`);
  if (!btn) return fallback;

  const btnRect = btn.getBoundingClientRect();
  if (btnRect.width <= 0) return fallback;
  const btnCenterX = btnRect.left + btnRect.width / 2;

  const parent = panelEl.parentElement;
  const panelWidth = Math.max(1, panelEl.offsetWidth || panelEl.getBoundingClientRect().width);
  let panelLeft = panelEl.getBoundingClientRect().left;
  if (parent) {
    const parentRect = parent.getBoundingClientRect();
    if (parentRect.width > 0) {
      panelLeft = parentRect.left + (parentRect.width - panelWidth) / 2;
    }
  }

  return clamp((btnCenterX - panelLeft) / panelWidth, 0.1, 0.9);
}
