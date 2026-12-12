import {toArabicIndic} from '../types/mushaf';
import type {MotionRect} from './motionEngine';

export type AdaptiveOverlayId =
  | 'none'
  | 'reading-progress-popover'
  | 'quick-settings-popover'
  | 'bookmarks-sheet'
  | 'search-sheet'
  | 'settings-sheet'
  | 'tafsir-card'
  | 'ayah-context-menu';

export interface AdaptivePopoverPlacement {
  leftPx: number;
  topPx: number;
  originEdge: 'top' | 'bottom';
  originXRatio: number;
  resolvedWidth: number;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/**
 * Computes viewport-clamped floating coordinates for an origin-anchored Liquid Glass popover
 * (RTL/LTR aware, flips between above/below anchor automatically, never overlaps bottom dock or top bar).
 */
export function computeAdaptivePopoverPosition(params: {
  anchorRect: MotionRect | null;
  popoverWidth: number;
  popoverHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  preferredSide?: 'top' | 'bottom';
  gapPx?: number;
  edgePaddingX?: number;
  topSafeY?: number;
  bottomSafeOffset?: number;
}): AdaptivePopoverPlacement {
  const {
    anchorRect,
    popoverWidth,
    popoverHeight,
    viewportWidth,
    viewportHeight,
    preferredSide = 'top',
    gapPx = 10,
    edgePaddingX = 12,
    topSafeY = 12,
    bottomSafeOffset = 80,
  } = params;

  const resolvedWidth = Math.min(popoverWidth, Math.max(220, viewportWidth - edgePaddingX * 2));
  const minLeft = edgePaddingX;
  const maxLeft = Math.max(minLeft, viewportWidth - resolvedWidth - edgePaddingX);
  const minTop = topSafeY;
  const maxBottom = Math.max(minTop + 80, viewportHeight - bottomSafeOffset);

  if (!anchorRect) {
    const centeredLeft = clamp((viewportWidth - resolvedWidth) * 0.5, minLeft, maxLeft);
    const fallbackTop =
      preferredSide === 'bottom'
        ? minTop + 34
        : Math.max(minTop, maxBottom - popoverHeight);
    return {
      leftPx: Math.round(centeredLeft),
      topPx: Math.round(fallbackTop),
      originEdge: preferredSide === 'bottom' ? 'top' : 'bottom',
      originXRatio: 0.5,
      resolvedWidth: Math.round(resolvedWidth),
    };
  }

  const anchorCenterX = anchorRect.left + anchorRect.width * 0.5;
  const leftPx = clamp(anchorCenterX - resolvedWidth * 0.5, minLeft, maxLeft);
  const originXRatio = clamp((anchorCenterX - leftPx) / Math.max(1, resolvedWidth), 0.14, 0.86);

  const aboveTop = anchorRect.top - gapPx - popoverHeight;
  const belowTop = anchorRect.top + anchorRect.height + gapPx;

  const fitsAbove = aboveTop >= minTop;
  const fitsBelow = belowTop + popoverHeight <= maxBottom;

  let topPx: number;
  let originEdge: 'top' | 'bottom';

  if (preferredSide === 'top') {
    if (fitsAbove || !fitsBelow) {
      topPx = clamp(aboveTop, minTop, Math.max(minTop, maxBottom - popoverHeight));
      originEdge = 'bottom';
    } else {
      topPx = clamp(belowTop, minTop, Math.max(minTop, maxBottom - popoverHeight));
      originEdge = 'top';
    }
  } else {
    if (fitsBelow || !fitsAbove) {
      topPx = clamp(belowTop, minTop, Math.max(minTop, maxBottom - popoverHeight));
      originEdge = 'top';
    } else {
      topPx = clamp(aboveTop, minTop, Math.max(minTop, maxBottom - popoverHeight));
      originEdge = 'bottom';
    }
  }

  return {
    leftPx: Math.round(leftPx),
    topPx: Math.round(topPx),
    originEdge,
    originXRatio,
    resolvedWidth: Math.round(resolvedWidth),
  };
}

export interface HorizontalSwipeActionResult {
  clampedOffsetX: number;
  revealedSide: 'left' | 'right' | 'none';
  revealRatio: number;
  snapTargetX: number;
}

/**
 * Pure directional swipe evaluation for Bookmark / list rows.
 * Supports bidirectional swipe reveal: dragging left uncovers the right-side action tray;
 * dragging right uncovers the left-side action tray, with instant velocity commit.
 */
export function evaluateHorizontalSwipeAction(params: {
  rawDx: number;
  velocityPxPerMs?: number;
  maxRevealPx?: number;
  commitThresholdPx?: number;
}): HorizontalSwipeActionResult {
  const maxReveal = params.maxRevealPx ?? 108;
  const threshold = params.commitThresholdPx ?? 46;
  const vx = params.velocityPxPerMs ?? 0;

  const clampedOffsetX = clamp(params.rawDx, -maxReveal, maxReveal);
  const absX = Math.abs(clampedOffsetX);
  const revealedSide: 'left' | 'right' | 'none' =
    absX < 2 ? 'none' : clampedOffsetX < 0 ? 'right' : 'left';
  const revealRatio = clamp(absX / maxReveal, 0, 1);

  const projected = clampedOffsetX + vx * 95;
  let snapTargetX = 0;
  if (Math.abs(projected) >= threshold || absX >= maxReveal * 0.52) {
    snapTargetX = (projected !== 0 ? projected : clampedOffsetX) < 0 ? -maxReveal : maxReveal;
  }

  return {
    clampedOffsetX,
    revealedSide,
    revealRatio,
    snapTargetX,
  };
}

/**
 * Formats an Ayah with Surah attribution for clean Clipboard copy & Share sheets.
 */
export function formatCopiedAyahText(params: {
  text: string;
  surahNameArabic: string;
  surahNameEnglish?: string;
  ayahNumber: number;
  dir: 'rtl' | 'ltr';
}): string {
  const cleanVerse = params.text.replace(/\s+/g, ' ').trim();
  if (params.dir === 'rtl') {
    return `﴿${cleanVerse}﴾\n[سورة ${params.surahNameArabic}: ${toArabicIndic(params.ayahNumber)}]`;
  }
  const surahLabel = params.surahNameEnglish || params.surahNameArabic;
  return `"${cleanVerse}"\n[Surah ${surahLabel}: ${params.ayahNumber}]`;
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall back to execCommand below
  }

  if (typeof document === 'undefined') return false;
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', 'true');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    ta.style.pointerEvents = 'none';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}
