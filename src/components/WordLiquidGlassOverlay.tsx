import {memo, useEffect, useLayoutEffect, useRef, useState} from 'react';
import {subscribeLivingGlass} from '../lib/livingGlassEngine';
import type {MushafWordBox} from '../lib/mushafWordLayout';
import type {PerformanceProfile} from '../lib/performanceProfile';
import type {SvgViewBox} from '../lib/polygonUtils';
import {getReciteAudioLevel, subscribeReciteAudioLevel} from '../lib/reciteStatusStore';
import {hexToRgb, type MushafThemeConfig} from '../types/mushaf';

interface Props {
  activeWord: MushafWordBox | null;
  viewBox: SvgViewBox;
  theme: MushafThemeConfig;
  performanceProfile: PerformanceProfile;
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
    Math.max(20, safeHostW - margin * 2),
    maxBoundW !== undefined && Number.isFinite(maxBoundW)
      ? Math.max(20, maxBoundW)
      : Math.max(24, safeHostW * 0.65)
  );
  const capH = Math.min(
    Math.max(20, safeHostH - margin * 2),
    maxBoundH !== undefined && Number.isFinite(maxBoundH)
      ? Math.max(20, maxBoundH)
      : Math.max(24, safeHostH * 0.15)
  );

  const rawW = Number.isFinite(rect.w) ? rect.w : 20;
  const rawH = Number.isFinite(rect.h) ? rect.h : 20;
  const w = clamp(rawW, 18, capW);
  const h = clamp(rawH, 18, capH);

  const rawX = Number.isFinite(rect.x) ? rect.x : margin;
  const rawY = Number.isFinite(rect.y) ? rect.y : margin;
  const x = clamp(rawX, margin, Math.max(margin, safeHostW - w - margin));
  const y = clamp(rawY, margin, Math.max(margin, safeHostH - h - margin));
  const radius = Math.min(16, Math.max(9, h * 0.44));
  return {x, y, w, h, radius};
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

  const padXSvg = 2.2;
  const padYSvg = 1.6;
  const rawW = Math.max(20, (word.rect.width + padXSvg * 2) * scale);
  const rawH = Math.max(20, (word.rect.height + padYSvg * 2) * scale);
  const rawX = originX + (word.rect.x - padXSvg - viewBox.minX) * scale;
  const rawY = originY + (word.rect.y - padYSvg - viewBox.minY) * scale;

  return clampWordOverlayRect(
    {
      x: rawX,
      y: rawY,
      w: rawW,
      h: rawH,
      radius: Math.min(16, Math.max(9, rawH * 0.44)),
    },
    hostW,
    hostH
  );
}

/**
 * Luminous interactive Liquid Glass droplet that tracks the currently
 * recited Quranic word strictly within page & word dimensions.
 */
export const WordLiquidGlassOverlay = memo(function WordLiquidGlassOverlay({
  activeWord,
  viewBox,
  theme,
  performanceProfile,
  glideDurationMs = 110,
}: Props) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const glowRef = useRef<HTMLDivElement | null>(null);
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
    r: number;
    s: number;
  } | null>(null);

  const animRef = useRef<SpringState | null>(null);

  const applyRectStyle = (rect: WordOverlayRectPx) => {
    const glowEl = glowRef.current;
    if (!glowEl) return;
    const voiceScale = isLightModeRef.current
      ? 1
      : 1 + Math.min(0.035, audioLevelRef.current * 0.035);

    const prev = lastAppliedRef.current;
    const roundedW = Math.round(rect.w * 10) / 10;
    const roundedH = Math.round(rect.h * 10) / 10;
    const roundedR = Math.round(rect.radius * 10) / 10;
    const roundedX = Math.round(rect.x * 10) / 10;
    const roundedY = Math.round(rect.y * 10) / 10;
    const roundedS = Math.round(voiceScale * 10000) / 10000;

    if (!prev || Math.abs(prev.w - roundedW) >= 0.2) {
      glowEl.style.width = `${roundedW}px`;
    }
    if (!prev || Math.abs(prev.h - roundedH) >= 0.2) {
      glowEl.style.height = `${roundedH}px`;
    }
    if (!prev || Math.abs(prev.r - roundedR) >= 0.2) {
      glowEl.style.borderRadius = `${roundedR}px`;
    }
    if (
      !prev ||
      Math.abs(prev.x - roundedX) >= 0.1 ||
      Math.abs(prev.y - roundedY) >= 0.1 ||
      Math.abs(prev.s - roundedS) >= 0.0004
    ) {
      glowEl.style.transform = `translate3d(${roundedX}px, ${roundedY}px, 0) scale(${roundedS})`;
    }

    lastAppliedRef.current = {
      x: roundedX,
      y: roundedY,
      w: roundedW,
      h: roundedH,
      r: roundedR,
      s: roundedS,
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
      const intensity = Math.min(1, 0.55 + snap.energy * 0.4 + snap.pulse * 0.35);
      sheenEl.style.opacity = intensity.toFixed(3);
    });
  }, [hasActiveWord, isLightMode]);

  // Unconditionally stable critically damped spring glide strictly inside page bounds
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
      // Reset DOM cache cleanly whenever element may have just mounted or snapped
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

        const cadenceScale = clamp(100 / Math.max(48, glideDurationRef.current), 0.85, 1.65);
        const omega = 24 * cadenceScale;

        const [nx, nvx] = stepCriticalSpring(st.current.x, st.vx, st.target.x, omega, dt);
        const [ny, nvy] = stepCriticalSpring(st.current.y, st.vy, st.target.y, omega, dt);
        const [nw, nvw] = stepCriticalSpring(st.current.w, st.vw, st.target.w, omega, dt);
        const [nh, nvh] = stepCriticalSpring(st.current.h, st.vh, st.target.h, omega, dt);

        // Enforce strict monotonic/bounded dimensions so animated width & height never overshoot page or word proportions
        const maxBoundW = Math.max(st.target.w, Math.min(liveHost.width - 4, st.target.w * 1.35 + 16));
        const maxBoundH = Math.max(st.target.h, Math.min(liveHost.height - 4, st.target.h * 1.2 + 8));

        const clamped = clampWordOverlayRect(
          {x: nx, y: ny, w: nw, h: nh, radius: Math.min(16, Math.max(9, nh * 0.44))},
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
          Math.abs(st.target.x - st.current.x) < 0.25 &&
          Math.abs(st.target.y - st.current.y) < 0.25 &&
          Math.abs(st.target.w - st.current.w) < 0.25 &&
          Math.abs(st.target.h - st.current.h) < 0.25;
        const settledVel =
          Math.abs(st.vx) < 2 &&
          Math.abs(st.vy) < 2 &&
          Math.abs(st.vw) < 2 &&
          Math.abs(st.vh) < 2;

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
  const voiceScale = isLightMode ? 1 : 1 + Math.min(0.035, audioLevelRef.current * 0.035);

  const isCustomHighlight = Boolean(theme.renderKey?.startsWith('custom-'));
  const customHl = hexToRgb(theme.highlight);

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
          borderRadius: `${initialRect.radius.toFixed(1)}px`,
          transform: `translate3d(${initialRect.x.toFixed(1)}px, ${initialRect.y.toFixed(1)}px, 0) scale(${voiceScale.toFixed(4)})`,
          willChange: 'transform, width, height',
          contain: 'layout style paint',
          background: isLightMode
            ? isCustomHighlight
              ? `rgba(${customHl.r}, ${customHl.g}, ${customHl.b}, 0.26)`
              : theme.isDark
                ? 'rgba(255, 255, 255, 0.20)'
                : 'rgba(184, 140, 52, 0.24)'
            : isCustomHighlight
              ? theme.isDark
                ? `radial-gradient(ellipse at 50% 34%, rgba(255,255,255,0.34) 0%, rgba(${customHl.r},${customHl.g},${customHl.b},0.22) 58%, rgba(${customHl.r},${customHl.g},${customHl.b},0.16) 100%)`
                : `radial-gradient(ellipse at 50% 34%, rgba(255,255,255,0.72) 0%, rgba(${customHl.r},${customHl.g},${customHl.b},0.34) 60%, rgba(${customHl.r},${customHl.g},${customHl.b},0.22) 100%)`
              : theme.isDark
                ? 'radial-gradient(ellipse at 50% 34%, rgba(255,255,255,0.34) 0%, rgba(255,255,255,0.14) 58%, rgba(16,185,129,0.12) 100%)'
                : 'radial-gradient(ellipse at 50% 34%, rgba(255,255,255,0.72) 0%, rgba(255,250,236,0.36) 60%, rgba(184,140,52,0.22) 100%)',
          boxShadow: isLightMode
            ? undefined
            : isCustomHighlight
              ? `inset 0 1px 2px rgba(255,255,255,${theme.isDark ? 0.32 : 0.85}), 0 8px 24px -4px rgba(0, 0, 0, ${theme.isDark ? 0.55 : 0.18}), 0 0 14px rgba(${customHl.r}, ${customHl.g}, ${customHl.b}, 0.34)`
              : theme.isDark
                ? 'inset 0 1px 2px rgba(255,255,255,0.32), 0 8px 24px -4px rgba(0, 0, 0, 0.55), 0 0 14px rgba(16, 185, 129, 0.22)'
                : 'inset 0 1px 2px rgba(255,255,255,0.85), 0 8px 22px -4px rgba(160, 115, 35, 0.22), 0 0 12px rgba(184, 140, 52, 0.20)',
        }}
        className="absolute top-0 left-0"
      >
        {!isLightMode && (
          <div
            ref={sheenRef}
            style={{
              borderTopLeftRadius: 'inherit',
              borderTopRightRadius: 'inherit',
              background: theme.isDark
                ? 'linear-gradient(180deg, rgba(255,255,255,0.32) 0%, rgba(255,255,255,0) 100%)'
                : 'linear-gradient(180deg, rgba(255,255,255,0.68) 0%, rgba(255,255,255,0) 100%)',
              opacity: 0.75,
            }}
            className="absolute inset-x-1 top-0.5 h-[40%]"
          />
        )}
      </div>
    </div>
  );
});
