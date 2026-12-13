import {memo, useEffect, useLayoutEffect, useRef, useState} from 'react';
import {subscribeLivingGlass} from '../lib/livingGlassEngine';
import type {MushafWordBox} from '../lib/mushafWordLayout';
import type {PerformanceProfile} from '../lib/performanceProfile';
import type {SvgViewBox} from '../lib/polygonUtils';
import {getReciteAudioLevel, subscribeReciteAudioLevel} from '../lib/reciteStatusStore';
import {hexToRgb, type MushafThemeConfig} from '../types/mushaf';
import {MushafSvgMarkup} from './MushafSvgMarkup';

interface Props {
  activeWord: MushafWordBox | null;
  viewBox: SvgViewBox;
  theme: MushafThemeConfig;
  performanceProfile: PerformanceProfile;
  svgHtml?: string | null;
  glideDurationMs?: number;
  clipToPage?: boolean;
}

interface HostSize {
  width: number;
  height: number;
}

export interface WordOverlayRectPx {
  x: number;
  y: number;
  w: number;
  h: number;
  radius: number;
}

interface SpringState {
  current: WordOverlayRectPx;
  target: WordOverlayRectPx;
  vx: number;
  vy: number;
  vw: number;
  vh: number;
  lastTs: number;
  lastPage: number;
  lastHostW: number;
  lastHostH: number;
  lastVbKey: string;
  lastWordId: string;
  rafId: number | null;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/**
 * Exact closed-form critically damped spring step (zeta = 1).
 * Unlike explicit/Forward Euler, it is unconditionally stable for any dt > 0
 * and mathematically incapable of oscillating or diverging into huge dimensions.
 */
export function stepCriticalSpring(
  pos: number,
  vel: number,
  target: number,
  omega: number,
  dt: number
): [number, number] {
  const safeDt = Math.max(0, Math.min(0.05, dt));
  const safeOmega = Math.max(1, omega);
  const diff = pos - target;
  const exp = Math.exp(-safeOmega * safeDt);
  const nextPos = target + (diff + (vel + safeOmega * diff) * safeDt) * exp;
  const nextVel = (vel - (vel + safeOmega * diff) * safeOmega * safeDt) * exp;
  return [nextPos, nextVel];
}

const FIXED_PILL_RADIUS = 9999;

export function clampWordOverlayRect(
  rect: WordOverlayRectPx,
  hostW: number,
  hostH: number,
  maxBoundW?: number,
  maxBoundH?: number
): WordOverlayRectPx {
  const safeHostW = Math.max(24, Number.isFinite(hostW) ? hostW : 24);
  const safeHostH = Math.max(24, Number.isFinite(hostH) ? hostH : 24);
  const margin = 2;
  const capW = Math.min(
    Math.max(16, safeHostW - margin * 2),
    maxBoundW !== undefined && Number.isFinite(maxBoundW)
      ? Math.max(16, maxBoundW)
      : Math.max(20, safeHostW * 0.65)
  );
  const capH = Math.min(
    Math.max(14, safeHostH - margin * 2),
    maxBoundH !== undefined && Number.isFinite(maxBoundH)
      ? Math.max(14, maxBoundH)
      : Math.max(18, safeHostH * 0.15)
  );

  const rawW = Number.isFinite(rect.w) ? rect.w : 28;
  const rawH = Number.isFinite(rect.h) ? rect.h : 24;
  const w = clamp(rawW, 14, capW);
  const h = clamp(rawH, 12, capH);

  const rawX = Number.isFinite(rect.x) ? rect.x : margin;
  const rawY = Number.isFinite(rect.y) ? rect.y : margin;
  const x = clamp(rawX, margin, Math.max(margin, safeHostW - w - margin));
  const y = clamp(rawY, margin, Math.max(margin, safeHostH - h - margin));
  return {x, y, w, h, radius: FIXED_PILL_RADIUS};
}

export function projectWordToPx(
  word: MushafWordBox,
  hostW: number,
  hostH: number,
  viewBox: SvgViewBox
): WordOverlayRectPx {
  const safeVbW = Math.max(1, viewBox.width);
  const safeVbH = Math.max(1, viewBox.height);
  const scale = Math.min(hostW / safeVbW, hostH / safeVbH);
  const drawnW = safeVbW * scale;
  const drawnH = safeVbH * scale;
  const originX = (hostW - drawnW) / 2;
  const originY = (hostH - drawnH) / 2;

  // Generous floating capsule breathing room on all sides so glass frames the word cleanly without clinging
  const padXPx = Math.max(5.5 * scale, 9);
  const padYPx = Math.max(3.8 * scale, 6);
  const wordCenterX = originX + (word.rect.x + word.rect.width * 0.5 - viewBox.minX) * scale;
  const wordCenterY = originY + (word.rect.y + word.rect.height * 0.5 - viewBox.minY) * scale;

  const rawH = Math.max(24, word.rect.height * scale + padYPx * 2);
  const rawW = Math.max(rawH * 1.15, word.rect.width * scale + padXPx * 2);
  const rawX = wordCenterX - rawW * 0.5;
  const rawY = wordCenterY - rawH * 0.5;

  return clampWordOverlayRect(
    {
      x: rawX,
      y: rawY,
      w: rawW,
      h: rawH,
      radius: FIXED_PILL_RADIUS,
    },
    hostW,
    hostH
  );
}

/**
 * Luminous interactive 3D Liquid Glass lens that tracks the currently
 * recited Quranic word with ultra-smooth camera-like motion, authentic
 * convex optical text bulge/magnification, and light-catching beveled edges.
 */
export const WordLiquidGlassOverlay = memo(function WordLiquidGlassOverlay({
  activeWord,
  viewBox,
  theme,
  performanceProfile,
  svgHtml,
  glideDurationMs = 135,
}: Props) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const glowRef = useRef<HTMLDivElement | null>(null);
  const lensSvgWrapRef = useRef<HTMLDivElement | null>(null);
  const sheenRef = useRef<HTMLDivElement | null>(null);
  const [hostSize, setHostSize] = useState<HostSize>({width: 0, height: 0});

  const isLightMode = performanceProfile === 'light';
  const hasActiveWord = Boolean(activeWord);

  const audioLevelRef = useRef(getReciteAudioLevel());
  const isLightModeRef = useRef(isLightMode);
  const glideDurationRef = useRef(glideDurationMs);
  const hostSizeRef = useRef<HostSize>(hostSize);
  isLightModeRef.current = isLightMode;
  glideDurationRef.current = glideDurationMs;
  hostSizeRef.current = hostSize;

  const lastAppliedRef = useRef<{
    x: number;
    y: number;
    w: number;
    h: number;
    mag: number;
  } | null>(null);

  const animRef = useRef<SpringState | null>(null);

  const applyRectStyle = (rect: WordOverlayRectPx) => {
    const glowEl = glowRef.current;
    if (!glowEl) return;
    const voiceBoost = isLightModeRef.current
      ? 0
      : Math.min(0.032, audioLevelRef.current * 0.032);
    const bulgeMag = 1.135 + voiceBoost;

    const prev = lastAppliedRef.current;
    const roundedW = Math.round(rect.w * 10) / 10;
    const roundedH = Math.round(rect.h * 10) / 10;
    const roundedX = Math.round(rect.x * 10) / 10;
    const roundedY = Math.round(rect.y * 10) / 10;
    const roundedMag = Math.round(bulgeMag * 10000) / 10000;

    if (!prev || Math.abs(prev.w - roundedW) >= 0.2) {
      glowEl.style.width = `${roundedW}px`;
    }
    if (!prev || Math.abs(prev.h - roundedH) >= 0.2) {
      glowEl.style.height = `${roundedH}px`;
    }
    if (
      !prev ||
      Math.abs(prev.x - roundedX) >= 0.1 ||
      Math.abs(prev.y - roundedY) >= 0.1
    ) {
      glowEl.style.transform = `translate3d(${roundedX}px, ${roundedY}px, 0)`;
    }

    const lensWrapEl = lensSvgWrapRef.current;
    if (
      lensWrapEl &&
      (!prev ||
        Math.abs(prev.x - roundedX) >= 0.1 ||
        Math.abs(prev.y - roundedY) >= 0.1 ||
        Math.abs(prev.w - roundedW) >= 0.2 ||
        Math.abs(prev.h - roundedH) >= 0.2 ||
        Math.abs(prev.mag - roundedMag) >= 0.0005)
    ) {
      const cx = roundedX + roundedW * 0.5;
      const cy = roundedY + roundedH * 0.5;
      const tx = roundedW * 0.5 - roundedMag * cx;
      const ty = roundedH * 0.5 - roundedMag * cy;
      lensWrapEl.style.transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) scale(${roundedMag.toFixed(4)})`;
    }

    lastAppliedRef.current = {
      x: roundedX,
      y: roundedY,
      w: roundedW,
      h: roundedH,
      mag: roundedMag,
    };
  };

  useLayoutEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const update = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (w > 0 && h > 0) {
        setHostSize((prev) =>
          prev.width === w && prev.height === h ? prev : {width: w, height: h}
        );
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Subscribe to recite audio level directly (zero React re-renders)
  useEffect(() => {
    if (!hasActiveWord) return;
    audioLevelRef.current = getReciteAudioLevel();
    return subscribeReciteAudioLevel((lvl) => {
      audioLevelRef.current = lvl;
      const state = animRef.current;
      if (state && state.rafId === null) {
        applyRectStyle(state.current);
      }
    });
  }, [hasActiveWord]);

  // Enhanced luminous breathing synced to voice activity
  useEffect(() => {
    if (!hasActiveWord || isLightMode) return;
    return subscribeLivingGlass((snap) => {
      const sheenEl = sheenRef.current;
      if (!sheenEl) return;
      const intensity = Math.min(1, 0.58 + snap.energy * 0.36 + snap.pulse * 0.32);
      sheenEl.style.opacity = intensity.toFixed(3);
    });
  }, [hasActiveWord, isLightMode]);

  // Ultra-smooth camera-like critically damped spring glide strictly inside page bounds
  useLayoutEffect(() => {
    if (!activeWord || hostSize.width <= 0 || hostSize.height <= 0) {
      if (animRef.current?.rafId != null) {
        cancelAnimationFrame(animRef.current.rafId);
      }
      animRef.current = null;
      lastAppliedRef.current = null;
      return;
    }

    const vbKey = `${viewBox.minX.toFixed(1)}:${viewBox.minY.toFixed(1)}:${viewBox.width.toFixed(1)}:${viewBox.height.toFixed(1)}`;
    const targetRect = projectWordToPx(activeWord, hostSize.width, hostSize.height, viewBox);
    const prev = animRef.current;

    const hostChanged =
      !prev ||
      Math.abs(prev.lastHostW - hostSize.width) > 1 ||
      Math.abs(prev.lastHostH - hostSize.height) > 1 ||
      prev.lastVbKey !== vbKey;

    const pageChanged = !prev || prev.lastPage !== activeWord.page;
    const jumpTooFar =
      prev !== null &&
      Math.hypot(targetRect.x - prev.current.x, targetRect.y - prev.current.y) >
        hostSize.height * 0.65;

    if (!prev || isLightMode || pageChanged || hostChanged || jumpTooFar) {
      if (prev?.rafId != null) {
        cancelAnimationFrame(prev.rafId);
      }
      animRef.current = {
        current: {...targetRect},
        target: {...targetRect},
        vx: 0,
        vy: 0,
        vw: 0,
        vh: 0,
        lastTs: performance.now(),
        lastPage: activeWord.page,
        lastHostW: hostSize.width,
        lastHostH: hostSize.height,
        lastVbKey: vbKey,
        lastWordId: activeWord.id,
        rafId: null,
      };
      lastAppliedRef.current = null;
      applyRectStyle(targetRect);
      return;
    }

    prev.target = {...targetRect};
    prev.lastWordId = activeWord.id;
    prev.lastHostW = hostSize.width;
    prev.lastHostH = hostSize.height;
    prev.lastVbKey = vbKey;

    if (prev.rafId === null) {
      prev.lastTs = performance.now();

      const step = (now: number) => {
        const st = animRef.current;
        if (!st) return;

        const liveHost = hostSizeRef.current;
        if (liveHost.width <= 0 || liveHost.height <= 0) {
          st.rafId = null;
          return;
        }

        const dt = Math.min(0.04, Math.max(0.004, (now - st.lastTs) / 1000));
        st.lastTs = now;

        const cadenceScale = clamp(110 / Math.max(58, glideDurationRef.current), 0.78, 1.45);
        const omega = 16.5 * cadenceScale;

        const [nx, nvx] = stepCriticalSpring(st.current.x, st.vx, st.target.x, omega, dt);
        const [ny, nvy] = stepCriticalSpring(st.current.y, st.vy, st.target.y, omega, dt);
        const [nw, nvw] = stepCriticalSpring(st.current.w, st.vw, st.target.w, omega, dt);
        const [nh, nvh] = stepCriticalSpring(st.current.h, st.vh, st.target.h, omega, dt);

        const maxBoundW = Math.max(st.target.w, Math.min(liveHost.width - 4, st.target.w * 1.35 + 16));
        const maxBoundH = Math.max(st.target.h, Math.min(liveHost.height - 4, st.target.h * 1.2 + 8));

        const clamped = clampWordOverlayRect(
          {x: nx, y: ny, w: nw, h: nh, radius: FIXED_PILL_RADIUS},
          liveHost.width,
          liveHost.height,
          maxBoundW,
          maxBoundH
        );

        st.current = clamped;
        st.vx = nvx;
        st.vy = nvy;
        st.vw = clamped.w !== nw ? 0 : nvw;
        st.vh = clamped.h !== nh ? 0 : nvh;

        applyRectStyle(st.current);

        const settledPos =
          Math.abs(st.target.x - st.current.x) < 0.2 &&
          Math.abs(st.target.y - st.current.y) < 0.2 &&
          Math.abs(st.target.w - st.current.w) < 0.2 &&
          Math.abs(st.target.h - st.current.h) < 0.2;
        const settledVel =
          Math.abs(st.vx) < 1.5 &&
          Math.abs(st.vy) < 1.5 &&
          Math.abs(st.vw) < 1.5 &&
          Math.abs(st.vh) < 1.5;

        if (settledPos && settledVel) {
          st.current = {...st.target};
          st.vx = 0;
          st.vy = 0;
          st.vw = 0;
          st.vh = 0;
          st.rafId = null;
          applyRectStyle(st.current);
          return;
        }

        st.rafId = requestAnimationFrame(step);
      };

      prev.rafId = requestAnimationFrame(step);
    }
  }, [activeWord, hostSize.width, hostSize.height, viewBox, isLightMode]);

  useEffect(() => {
    return () => {
      if (animRef.current?.rafId != null) {
        cancelAnimationFrame(animRef.current.rafId);
        animRef.current.rafId = null;
      }
    };
  }, []);

  if (!activeWord || hostSize.width <= 0 || hostSize.height <= 0) {
    return (
      <div
        ref={hostRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden"
      />
    );
  }

  const initialRect =
    animRef.current?.current ??
    projectWordToPx(activeWord, hostSize.width, hostSize.height, viewBox);
  const voiceBoost = isLightMode ? 0 : Math.min(0.032, audioLevelRef.current * 0.032);
  const initialMag = 1.135 + voiceBoost;
  const initCx = initialRect.x + initialRect.w * 0.5;
  const initCy = initialRect.y + initialRect.h * 0.5;
  const initTx = initialRect.w * 0.5 - initialMag * initCx;
  const initTy = initialRect.h * 0.5 - initialMag * initCy;

  const paperRgb = hexToRgb(theme.bg);
  const hasOpticalLens = Boolean(svgHtml);

  // Subtle translucent theme paper backing prevents double-ghosting behind magnified calligraphy
  // while preserving crisp blur & realistic glass translucency on the lens edge.
  const lensBackground = hasOpticalLens
    ? theme.isDark
      ? `linear-gradient(148deg, rgba(255, 255, 255, 0.14) 0%, rgba(${paperRgb.r}, ${paperRgb.g}, ${paperRgb.b}, 0.86) 34%, rgba(${paperRgb.r}, ${paperRgb.g}, ${paperRgb.b}, 0.82) 72%, rgba(147, 197, 253, 0.12) 100%)`
      : `linear-gradient(148deg, rgba(255, 255, 255, 0.52) 0%, rgba(${paperRgb.r}, ${paperRgb.g}, ${paperRgb.b}, 0.86) 36%, rgba(${paperRgb.r}, ${paperRgb.g}, ${paperRgb.b}, 0.82) 74%, rgba(219, 234, 254, 0.28) 100%)`
    : theme.isDark
    ? 'linear-gradient(135deg, rgba(255, 255, 255, 0.16) 0%, rgba(147, 197, 253, 0.06) 45%, rgba(216, 180, 254, 0.07) 100%)'
    : 'linear-gradient(135deg, rgba(255, 255, 255, 0.38) 0%, rgba(219, 234, 254, 0.14) 45%, rgba(243, 232, 255, 0.16) 100%)';

  return (
    <div
      ref={hostRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden"
    >
      <div
        ref={glowRef}
        style={{
          width: `${initialRect.w.toFixed(1)}px`,
          height: `${initialRect.h.toFixed(1)}px`,
          borderRadius: '9999px',
          transform: `translate3d(${initialRect.x.toFixed(1)}px, ${initialRect.y.toFixed(1)}px, 0)`,
          willChange: 'transform, width, height',
          contain: 'layout style paint',
          WebkitBackdropFilter: 'contrast(1.14) saturate(135%) brightness(1.06) blur(0.9px)',
          backdropFilter: 'contrast(1.14) saturate(135%) brightness(1.06) blur(0.9px)',
          background: lensBackground,
          boxShadow: theme.isDark
            ? '0 6px 18px -3px rgba(0, 0, 0, 0.58), 0 2px 6px rgba(0, 0, 0, 0.32)'
            : '0 6px 18px -3px rgba(24, 18, 10, 0.22), 0 2px 6px rgba(24, 18, 10, 0.10)',
        }}
        className="absolute top-0 left-0 overflow-hidden"
      >
        {hasOpticalLens && svgHtml && (
          <div
            ref={lensSvgWrapRef}
            style={{
              width: `${hostSize.width}px`,
              height: `${hostSize.height}px`,
              transformOrigin: '0 0',
              transform: `translate3d(${initTx.toFixed(2)}px, ${initTy.toFixed(2)}px, 0) scale(${initialMag.toFixed(4)})`,
              willChange: 'transform',
            }}
            className="absolute top-0 left-0 pointer-events-none"
          >
            <MushafSvgMarkup svgHtml={svgHtml} className="w-full h-full" />
          </div>
        )}

        {/* Convex glass specular dome highlight */}
        {!isLightMode && (
          <div
            ref={sheenRef}
            style={{
              borderTopLeftRadius: '9999px',
              borderTopRightRadius: '9999px',
              background: theme.isDark
                ? 'linear-gradient(180deg, rgba(255, 255, 255, 0.34) 0%, rgba(255, 255, 255, 0.08) 46%, transparent 100%)'
                : 'linear-gradient(180deg, rgba(255, 255, 255, 0.72) 0%, rgba(255, 255, 255, 0.14) 48%, transparent 100%)',
              opacity: 0.82,
            }}
            className="absolute inset-x-1 top-0 h-[44%] pointer-events-none z-10"
          />
        )}

        {/* Realistic 3D light-catching beveled glass rim */}
        <div
          style={{
            borderRadius: '9999px',
            border: `1px solid ${theme.isDark ? 'rgba(255, 255, 255, 0.42)' : 'rgba(255, 255, 255, 0.90)'}`,
            boxShadow: theme.isDark
              ? 'inset 0 1.5px 1.5px 0 rgba(255, 255, 255, 0.75), inset 0 -1.5px 2px 0 rgba(0, 0, 0, 0.42), inset 1.2px 0 1.2px 0 rgba(255, 255, 255, 0.36), inset -1.2px 0 1.2px 0 rgba(191, 219, 254, 0.32)'
              : 'inset 0 1.5px 1.5px 0 rgba(255, 255, 255, 0.98), inset 0 -1.5px 2px 0 rgba(100, 116, 139, 0.22), inset 1.2px 0 1.2px 0 rgba(255, 255, 255, 0.65), inset -1.2px 0 1.2px 0 rgba(255, 255, 255, 0.65)',
          }}
          className="absolute inset-0 pointer-events-none z-20"
        />
      </div>
    </div>
  );
});
