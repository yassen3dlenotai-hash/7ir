import {memo, useEffect, useLayoutEffect, useRef, useState} from 'react';
import {subscribeLivingGlass} from '../lib/livingGlassEngine';
import type {MushafWordBox} from '../lib/mushafWordLayout';
import type {PerformanceProfile} from '../lib/performanceProfile';
import type {SvgViewBox} from '../lib/polygonUtils';
import type {MushafThemeConfig} from '../types/mushaf';

interface Props {
  activeWord: MushafWordBox | null;
  viewBox: SvgViewBox;
  theme: MushafThemeConfig;
  performanceProfile: PerformanceProfile;
  audioLevel?: number;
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

type EasingKind = 'smooth' | 'easeIn' | 'easeOut';

interface GlideSegment {
  mode: 'glide' | 'teleport';
  from: RectPx;
  to: RectPx;
  durationMs: number;
  easing: EasingKind;
  startedAt: number;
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

  const padXSvg = 1.6;
  const padYSvg = 1.1;
  const x = originX + (word.rect.x - padXSvg - viewBox.minX) * scale;
  const y = originY + (word.rect.y - padYSvg - viewBox.minY) * scale;
  const w = Math.max(16, (word.rect.width + padXSvg * 2) * scale);
  const h = Math.max(16, (word.rect.height + padYSvg * 2) * scale);
  const radius = Math.min(13, Math.max(7, h * 0.34));
  return {x, y, w, h, radius};
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function applyEasing(t: number, kind: EasingKind): number {
  const c = Math.max(0, Math.min(1, t));
  if (kind === 'easeIn') {
    // Smooth acceleration off the left edge of the line
    return c * c * (1.4 - 0.4 * c);
  }
  if (kind === 'easeOut') {
    // Liquid deceleration locking smoothly onto the word
    const inv = 1 - c;
    return 1 - inv * inv * inv;
  }
  // Smooth cubic-like S-curve for word-to-word gliding
  return c * c * (3 - 2 * c);
}

function isLowerLineWrap(prev: MushafWordBox, next: MushafWordBox): boolean {
  if (prev.page !== next.page) return false;
  const minH = Math.min(prev.rect.height, next.rect.height);
  return next.rect.y - prev.rect.y >= Math.max(4, minH * 0.45);
}

/**
 * Interactive Liquid Glass optical lens that tracks the currently recited Quranic word.
 *
 * - Keeps the interior crystal-clear so calligraphy and diacritics remain 100% sharp.
 * - Uses continuous GPU-composited rAF interpolation so the glass never disappears or flickers.
 * - Executes authentic RTL line-wrap choreography: glides left offscreen, wraps invisibly
 *   to the lower line outside the right edge, then glides smoothly left onto the target word.
 */
export const WordLiquidGlassOverlay = memo(function WordLiquidGlassOverlay({
  activeWord,
  viewBox,
  theme,
  performanceProfile,
  audioLevel = 0,
  glideDurationMs = 145,
  clipToPage = false,
}: Props) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const rimRef = useRef<HTMLDivElement | null>(null);
  const glowRef = useRef<HTMLDivElement | null>(null);
  const [hostSize, setHostSize] = useState<HostSize>({width: 0, height: 0});

  const isLightMode = performanceProfile === 'light';
  const hasActiveWord = Boolean(activeWord);

  const audioLevelRef = useRef(audioLevel);
  audioLevelRef.current = audioLevel;
  const isLightModeRef = useRef(isLightMode);
  isLightModeRef.current = isLightMode;

  const animRef = useRef<{
    current: RectPx | null;
    lastWord: MushafWordBox | null;
    segments: GlideSegment[];
    rafId: number | null;
  }>({
    current: null,
    lastWord: null,
    segments: [],
    rafId: null,
  });

  const applyRectStyle = (rect: RectPx) => {
    const glowEl = glowRef.current;
    if (!glowEl) return;
    const voiceScale = isLightModeRef.current
      ? 1
      : 1 + Math.min(0.035, audioLevelRef.current * 0.035);
    glowEl.style.width = `${rect.w.toFixed(1)}px`;
    glowEl.style.height = `${rect.h.toFixed(1)}px`;
    glowEl.style.borderRadius = `${rect.radius.toFixed(1)}px`;
    glowEl.style.transform = `translate3d(${rect.x.toFixed(1)}px, ${rect.y.toFixed(1)}px, 0) scale(${voiceScale.toFixed(4)})`;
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

  // Keep a single unbroken Living Glass rAF subscription while active on this page
  useEffect(() => {
    if (!hasActiveWord || isLightMode) return;
    return subscribeLivingGlass((snap) => {
      const rimEl = rimRef.current;
      const glowEl = glowRef.current;
      if (!rimEl) return;

      const c1 = `rgba(${snap.c1.r}, ${snap.c1.g}, ${snap.c1.b}, ${theme.isDark ? 0.56 : 0.42})`;
      const c2 = `rgba(${snap.c2.r}, ${snap.c2.g}, ${snap.c2.b}, ${theme.isDark ? 0.44 : 0.34})`;
      const whiteHi = theme.isDark ? 'rgba(255, 255, 255, 0.78)' : 'rgba(255, 255, 255, 0.92)';
      const whiteSoft = theme.isDark ? 'rgba(255, 255, 255, 0.22)' : 'rgba(255, 255, 255, 0.45)';

      rimEl.style.background = `linear-gradient(135deg, ${whiteHi} 0%, ${c1} 34%, ${whiteSoft} 66%, ${c2} 100%)`;

      if (glowEl) {
        const intensity = Math.min(1, 0.25 + snap.energy * 0.55 + snap.pulse * 0.4);
        glowEl.style.boxShadow = theme.isDark
          ? `0 6px 20px -4px rgba(0,0,0,0.58), 0 0 ${Math.round(12 + intensity * 14)}px rgba(${snap.c1.r}, ${snap.c1.g}, ${snap.c1.b}, ${(0.18 + intensity * 0.22).toFixed(2)})`
          : `0 6px 18px -4px rgba(24, 18, 10, 0.16), 0 0 ${Math.round(10 + intensity * 12)}px rgba(${snap.c1.r}, ${snap.c1.g}, ${snap.c1.b}, ${(0.14 + intensity * 0.16).toFixed(2)})`;
      }
    });
  }, [hasActiveWord, isLightMode, theme.isDark]);

  // Drive continuous rAF gliding + offscreen RTL line-wrap choreography
  useLayoutEffect(() => {
    const state = animRef.current;

    if (!activeWord || hostSize.width <= 0 || hostSize.height <= 0) {
      if (state.rafId !== null) {
        cancelAnimationFrame(state.rafId);
        state.rafId = null;
      }
      state.segments = [];
      state.current = null;
      state.lastWord = null;
      return;
    }

    const targetRect = projectWordToPx(activeWord, hostSize.width, hostSize.height, viewBox);
    const prevWord = state.lastWord;
    const now = performance.now();

    if (!prevWord || !state.current) {
      // Initial appearance on page: position immediately with zero jump
      state.current = {...targetRect};
      state.lastWord = activeWord;
      state.segments = [];
      applyRectStyle(targetRect);
      return;
    }

    if (prevWord.id === activeWord.id) {
      // Same word refined by background SVG ink calibration or stage resize
      state.lastWord = activeWord;
      if (state.segments.length === 0) {
        state.current = {...targetRect};
        applyRectStyle(targetRect);
      } else {
        const lastSeg = state.segments[state.segments.length - 1];
        lastSeg.to = {...targetRect};
      }
      return;
    }

    const startRect: RectPx = {...state.current};
    const effectiveGlideMs = isLightMode ? 0 : Math.max(36, glideDurationMs);
    state.lastWord = activeWord;

    if (!isLightMode && isLowerLineWrap(prevWord, activeWord)) {
      // Compute offscreen left & right edges (screen-relative in Single/Vertical, page-relative in Spread)
      let offLeftX = -startRect.w - 28;
      let offRightX = hostSize.width + 28;
      if (!clipToPage && hostRef.current && typeof window !== 'undefined') {
        const hostRect = hostRef.current.getBoundingClientRect();
        offLeftX = Math.min(offLeftX, -hostRect.left - startRect.w - 28);
        offRightX = Math.max(offRightX, window.innerWidth - hostRect.left + 28);
      }

      const speedRatio = Math.max(0.42, Math.min(1.1, effectiveGlideMs / 145));
      const exitDuration = Math.round(125 * speedRatio);
      const enterDuration = Math.round(145 * speedRatio);

      const exitEndRect: RectPx = {
        ...startRect,
        x: offLeftX,
      };
      const entryStartRect: RectPx = {
        ...targetRect,
        x: offRightX,
      };

      // Replace pending glide tail cleanly with the 3-phase RTL wrap sequence
      state.segments = [
        {
          mode: 'glide',
          from: startRect,
          to: exitEndRect,
          durationMs: exitDuration,
          easing: 'easeIn',
          startedAt: now,
        },
        {
          mode: 'teleport',
          from: exitEndRect,
          to: entryStartRect,
          durationMs: 0,
          easing: 'smooth',
          startedAt: 0,
        },
        {
          mode: 'glide',
          from: entryStartRect,
          to: targetRect,
          durationMs: enterDuration,
          easing: 'easeOut',
          startedAt: 0,
        },
      ];
    } else {
      // If currently mid-wrap (still exiting left or about to enter from right), redirect entry onto latest word
      if (state.segments.length >= 2 && state.segments[1].mode === 'teleport') {
        const teleportSeg = state.segments[1];
        teleportSeg.to = {...teleportSeg.to, y: targetRect.y, w: targetRect.w, h: targetRect.h, radius: targetRect.radius};
        const enterSeg = state.segments[2];
        if (enterSeg) {
          enterSeg.from = {...teleportSeg.to};
          enterSeg.to = targetRect;
        }
      } else {
        state.segments = [
          {
            mode: 'glide',
            from: startRect,
            to: targetRect,
            durationMs: effectiveGlideMs,
            easing: 'smooth',
            startedAt: now,
          },
        ];
      }
    }

    if (state.rafId === null) {
      const tick = (frameNow: number) => {
        const curState = animRef.current;
        if (curState.segments.length === 0) {
          curState.rafId = null;
          return;
        }

        while (curState.segments.length > 0) {
          const seg = curState.segments[0];
          if (seg.startedAt === 0) {
            seg.startedAt = frameNow;
          }

          if (seg.mode === 'teleport' || seg.durationMs <= 0) {
            curState.current = {...seg.to};
            applyRectStyle(curState.current);
            curState.segments.shift();
            continue;
          }

          const elapsed = frameNow - seg.startedAt;
          const rawT = Math.min(1, elapsed / seg.durationMs);
          const eased = applyEasing(rawT, seg.easing);
          curState.current = {
            x: lerp(seg.from.x, seg.to.x, eased),
            y: lerp(seg.from.y, seg.to.y, eased),
            w: lerp(seg.from.w, seg.to.w, eased),
            h: lerp(seg.from.h, seg.to.h, eased),
            radius: lerp(seg.from.radius, seg.to.radius, eased),
          };
          applyRectStyle(curState.current);

          if (rawT >= 1) {
            curState.segments.shift();
            continue;
          }
          break;
        }

        if (curState.segments.length > 0) {
          curState.rafId = requestAnimationFrame(tick);
        } else {
          curState.rafId = null;
        }
      };

      state.rafId = requestAnimationFrame(tick);
    }
  }, [activeWord, hostSize.width, hostSize.height, viewBox, glideDurationMs, clipToPage, isLightMode]);

  // Keep voice-reactive pulse updated gently even when settled on a held word (e.g. Madd)
  useEffect(() => {
    const state = animRef.current;
    if (!activeWord || !state.current || state.segments.length > 0) return;
    applyRectStyle(state.current);
  }, [activeWord, audioLevel]);

  useEffect(() => {
    return () => {
      if (animRef.current.rafId !== null) {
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
        className={`pointer-events-none absolute inset-0 ${
          clipToPage ? 'overflow-hidden' : 'overflow-visible'
        }`}
      />
    );
  }

  const initialRect =
    animRef.current.current ??
    projectWordToPx(activeWord, hostSize.width, hostSize.height, viewBox);
  const voiceScale = isLightMode ? 1 : 1 + Math.min(0.035, audioLevel * 0.035);

  return (
    <div
      ref={hostRef}
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 ${
        clipToPage ? 'overflow-hidden' : 'overflow-visible'
      }`}
    >
      <div
        ref={glowRef}
        style={{
          width: `${initialRect.w.toFixed(1)}px`,
          height: `${initialRect.h.toFixed(1)}px`,
          borderRadius: `${initialRect.radius.toFixed(1)}px`,
          transform: `translate3d(${initialRect.x.toFixed(1)}px, ${initialRect.y.toFixed(1)}px, 0) scale(${voiceScale.toFixed(4)})`,
          willChange: 'transform, width, height',
          background: isLightMode
            ? theme.isDark
              ? 'rgba(255, 255, 255, 0.10)'
              : 'rgba(184, 140, 52, 0.14)'
            : theme.isDark
            ? 'radial-gradient(ellipse at 35% 28%, rgba(255,255,255,0.17) 0%, rgba(255,255,255,0.04) 58%, rgba(255,255,255,0.10) 100%)'
            : 'radial-gradient(ellipse at 35% 28%, rgba(255,255,255,0.42) 0%, rgba(255,250,236,0.12) 60%, rgba(184,140,52,0.13) 100%)',
          backdropFilter: isLightMode ? undefined : 'saturate(145%) brightness(1.08) contrast(1.04)',
          WebkitBackdropFilter: isLightMode ? undefined : 'saturate(145%) brightness(1.08) contrast(1.04)',
          border: isLightMode
            ? theme.isDark
              ? '1.25px solid rgba(255,255,255,0.42)'
              : '1.25px solid rgba(184, 140, 52, 0.60)'
            : undefined,
        }}
        className="absolute top-0 left-0"
      >
        {!isLightMode && (
          <>
            {/* Optical edge refraction ring (blurred backdrop masked strictly to outer 3px bevel so center letters stay crisp) */}
            <div
              style={{
                borderRadius: 'inherit',
                padding: '3px',
                backdropFilter: 'blur(5px) saturate(175%)',
                WebkitBackdropFilter: 'blur(5px) saturate(175%)',
                WebkitMask: 'linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)',
                WebkitMaskComposite: 'xor',
                mask: 'linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)',
                maskComposite: 'exclude',
              }}
              className="absolute inset-0"
            />

            {/* Prismatic specular glass rim light */}
            <div
              ref={rimRef}
              style={{
                borderRadius: 'inherit',
                padding: '1.45px',
                background: theme.isDark
                  ? 'linear-gradient(135deg, rgba(255,255,255,0.82) 0%, rgba(99,91,255,0.52) 38%, rgba(255,255,255,0.22) 70%, rgba(0,212,255,0.42) 100%)'
                  : 'linear-gradient(135deg, rgba(255,255,255,0.95) 0%, rgba(184,140,52,0.52) 42%, rgba(255,255,255,0.42) 75%, rgba(21,112,93,0.38) 100%)',
                WebkitMask: 'linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)',
                WebkitMaskComposite: 'xor',
                mask: 'linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)',
                maskComposite: 'exclude',
              }}
              className="absolute inset-0"
            />

            {/* Upper curved specular reflection arc (keeps lower 70% pure clear glass) */}
            <div
              style={{
                borderTopLeftRadius: 'inherit',
                borderTopRightRadius: 'inherit',
                background: theme.isDark
                  ? 'linear-gradient(180deg, rgba(255,255,255,0.20) 0%, rgba(255,255,255,0) 100%)'
                  : 'linear-gradient(180deg, rgba(255,255,255,0.48) 0%, rgba(255,255,255,0) 100%)',
              }}
              className="absolute inset-x-0.5 top-0.5 h-[32%]"
            />
          </>
        )}
      </div>
    </div>
  );
});
