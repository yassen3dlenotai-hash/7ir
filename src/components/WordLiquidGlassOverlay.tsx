import {memo, useEffect, useLayoutEffect, useRef, useState} from 'react';
import {subscribeLivingGlass} from '../lib/livingGlassEngine';
import type {MushafWordBox} from '../lib/mushafWordLayout';
import type {PerformanceProfile} from '../lib/performanceProfile';
import type {SvgViewBox} from '../lib/polygonUtils';
import {getReciteAudioLevel, subscribeReciteAudioLevel} from '../lib/reciteStatusStore';
import type {MushafThemeConfig} from '../types/mushaf';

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

interface RectPx {
  x: number;
  y: number;
  w: number;
  h: number;
  radius: number;
}

interface SpringState {
  current: RectPx;
  target: RectPx;
  vx: number;
  vy: number;
  vw: number;
  vh: number;
  lastTs: number;
  lastPage: number;
  lastWordId: string;
  rafId: number | null;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function projectWordToPx(
  word: MushafWordBox,
  hostW: number,
  hostH: number,
  viewBox: SvgViewBox
): RectPx {
  const scale = Math.min(
    hostW / Math.max(1, viewBox.width),
    hostH / Math.max(1, viewBox.height)
  );
  const drawnW = viewBox.width * scale;
  const drawnH = viewBox.height * scale;
  const originX = (hostW - drawnW) / 2;
  const originY = (hostH - drawnH) / 2;

  const padXSvg = 1.8;
  const padYSvg = 1.3;
  const rawW = Math.max(18, (word.rect.width + padXSvg * 2) * scale);
  const rawH = Math.max(18, (word.rect.height + padYSvg * 2) * scale);
  const margin = 2;
  const w = Math.min(Math.max(16, hostW - margin * 2), rawW);
  const h = Math.min(Math.max(16, hostH - margin * 2), rawH);

  const rawX = originX + (word.rect.x - padXSvg - viewBox.minX) * scale;
  const rawY = originY + (word.rect.y - padYSvg - viewBox.minY) * scale;
  const x = clamp(rawX, margin, Math.max(margin, hostW - w - margin));
  const y = clamp(rawY, margin, Math.max(margin, hostH - h - margin));
  const radius = Math.min(15, Math.max(8, h * 0.42));
  return {x, y, w, h, radius};
}

/**
 * Borderless interactive Liquid Glass droplet that glides smoothly from word to word
 * strictly inside the Mushaf page bounds during live recitation & Tasmee.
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
  isLightModeRef.current = isLightMode;
  glideDurationRef.current = glideDurationMs;

  const lastAppliedRef = useRef<{
    x: number;
    y: number;
    w: number;
    h: number;
    r: number;
    s: number;
  } | null>(null);

  const animRef = useRef<SpringState | null>(null);

  const applyRectStyle = (rect: RectPx) => {
    const glowEl = glowRef.current;
    if (!glowEl) return;
    const voiceScale = isLightModeRef.current
      ? 1
      : 1 + Math.min(0.026, audioLevelRef.current * 0.026);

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

  // Subtle internal glass luminosity breathing synced to voice activity (borderless, opacity-only)
  useEffect(() => {
    if (!hasActiveWord || isLightMode) return;
    return subscribeLivingGlass((snap) => {
      const sheenEl = sheenRef.current;
      if (!sheenEl) return;
      const intensity = Math.min(1, 0.42 + snap.energy * 0.32 + snap.pulse * 0.26);
      sheenEl.style.opacity = intensity.toFixed(3);
    });
  }, [hasActiveWord, isLightMode]);

  // Continuous critically damped spring glide strictly inside page bounds
  useLayoutEffect(() => {
    if (!activeWord || hostSize.width <= 0 || hostSize.height <= 0) {
      if (animRef.current?.rafId != null) {
        cancelAnimationFrame(animRef.current.rafId);
      }
      animRef.current = null;
      lastAppliedRef.current = null;
      return;
    }

    const targetRect = projectWordToPx(activeWord, hostSize.width, hostSize.height, viewBox);
    const prev = animRef.current;

    if (!prev || isLightMode || prev.lastPage !== activeWord.page) {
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
        lastWordId: activeWord.id,
        rafId: null,
      };
      applyRectStyle(targetRect);
      return;
    }

    prev.target = {...targetRect};
    prev.lastWordId = activeWord.id;

    if (prev.rafId === null) {
      prev.lastTs = performance.now();

      const step = (now: number) => {
        const st = animRef.current;
        if (!st) return;

        const dt = Math.min(0.04, Math.max(0.004, (now - st.lastTs) / 1000));
        st.lastTs = now;

        // Critically-damped spring tuned dynamically by active speech cadence
        const cadenceScale = clamp(100 / Math.max(40, glideDurationRef.current), 0.85, 1.85);
        const omega = 22 * cadenceScale; // natural angular frequency (rad/s)
        const zeta = 0.94; // silky smooth with minimal overshoot
        const k = omega * omega;
        const c = 2 * zeta * omega;

        const ax = (st.target.x - st.current.x) * k - st.vx * c;
        const ay = (st.target.y - st.current.y) * k - st.vy * c;
        const aw = (st.target.w - st.current.w) * k - st.vw * c;
        const ah = (st.target.h - st.current.h) * k - st.vh * c;

        st.vx += ax * dt;
        st.vy += ay * dt;
        st.vw += aw * dt;
        st.vh += ah * dt;

        st.current.x += st.vx * dt;
        st.current.y += st.vy * dt;
        st.current.w = Math.max(16, st.current.w + st.vw * dt);
        st.current.h = Math.max(16, st.current.h + st.vh * dt);
        st.current.radius = Math.min(15, Math.max(8, st.current.h * 0.42));

        // Clamp every frame so spring dynamics never overshoot past the page edge
        const margin = 2;
        st.current.x = clamp(st.current.x, margin, Math.max(margin, hostSize.width - st.current.w - margin));
        st.current.y = clamp(st.current.y, margin, Math.max(margin, hostSize.height - st.current.h - margin));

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
  const voiceScale = isLightMode ? 1 : 1 + Math.min(0.026, audioLevelRef.current * 0.026);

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
            ? theme.isDark
              ? 'rgba(255, 255, 255, 0.13)'
              : 'rgba(184, 140, 52, 0.16)'
            : theme.isDark
              ? 'radial-gradient(ellipse at 50% 36%, rgba(255,255,255,0.20) 0%, rgba(255,255,255,0.08) 62%, rgba(255,255,255,0.02) 100%)'
              : 'radial-gradient(ellipse at 50% 36%, rgba(255,255,255,0.52) 0%, rgba(255,248,228,0.24) 64%, rgba(184,140,52,0.11) 100%)',
          boxShadow: isLightMode
            ? undefined
            : theme.isDark
              ? 'inset 0 1px 1.5px rgba(255,255,255,0.16), 0 6px 18px -5px rgba(0, 0, 0, 0.42)'
              : 'inset 0 1px 1.5px rgba(255,255,255,0.62), 0 6px 16px -5px rgba(120, 90, 30, 0.14)',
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
                ? 'linear-gradient(180deg, rgba(255,255,255,0.20) 0%, rgba(255,255,255,0) 100%)'
                : 'linear-gradient(180deg, rgba(255,255,255,0.48) 0%, rgba(255,255,255,0) 100%)',
              opacity: 0.55,
            }}
            className="absolute inset-x-1 top-0.5 h-[36%]"
          />
        )}
      </div>
    </div>
  );
});
