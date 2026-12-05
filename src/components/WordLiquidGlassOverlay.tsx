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
}

interface HostSize {
  width: number;
  height: number;
}

/**
 * Interactive Liquid Glass optical lens that tracks the currently recited Quranic word.
 *
 * - Keeps the interior crystal-clear so calligraphy and diacritics remain 100% sharp.
 * - Creates genuine optical refraction along the curved outer bevel edge + top specular highlight.
 * - Glides smoothly between words using GPU-composited transforms (zero layout thrash).
 */
export const WordLiquidGlassOverlay = memo(function WordLiquidGlassOverlay({
  activeWord,
  viewBox,
  theme,
  performanceProfile,
  audioLevel = 0,
}: Props) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const rimRef = useRef<HTMLDivElement | null>(null);
  const glowRef = useRef<HTMLDivElement | null>(null);
  const [hostSize, setHostSize] = useState<HostSize>({width: 0, height: 0});

  const isLightMode = performanceProfile === 'light';

  useLayoutEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const update = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (w > 0 && h > 0) {
        setHostSize((prev) => (prev.width === w && prev.height === h ? prev : {width: w, height: h}));
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Subscribe to the single shared Living Glass rAF loop for luminous prismatic rim reflection
  useEffect(() => {
    if (!activeWord || isLightMode) return;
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
  }, [activeWord, isLightMode, theme.isDark]);

  if (!activeWord || hostSize.width <= 0 || hostSize.height <= 0) {
    return (
      <div
        ref={hostRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden"
      />
    );
  }

  // Exact SVG preserveAspectRatio="xMidYMid meet" projection to CSS pixels inside this page box
  const scale = Math.min(
    hostSize.width / Math.max(1, viewBox.width),
    hostSize.height / Math.max(1, viewBox.height)
  );
  const drawnW = viewBox.width * scale;
  const drawnH = viewBox.height * scale;
  const originX = (hostSize.width - drawnW) / 2;
  const originY = (hostSize.height - drawnH) / 2;

  // Tight optical padding around ink-hugging word glyphs so glass bevel frames each word precisely
  const padXSvg = 1.6;
  const padYSvg = 1.1;
  const pxX = originX + (activeWord.rect.x - padXSvg - viewBox.minX) * scale;
  const pxY = originY + (activeWord.rect.y - padYSvg - viewBox.minY) * scale;
  const pxW = Math.max(16, (activeWord.rect.width + padXSvg * 2) * scale);
  const pxH = Math.max(16, (activeWord.rect.height + padYSvg * 2) * scale);
  const radiusPx = Math.min(13, Math.max(7, pxH * 0.34));
  const voiceScale = isLightMode ? 1 : 1 + Math.min(0.035, audioLevel * 0.035);

  return (
    <div
      ref={hostRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden"
    >
      <div
        ref={glowRef}
        style={{
          width: `${pxW.toFixed(1)}px`,
          height: `${pxH.toFixed(1)}px`,
          borderRadius: `${radiusPx.toFixed(1)}px`,
          transform: `translate3d(${pxX.toFixed(1)}px, ${pxY.toFixed(1)}px, 0) scale(${voiceScale.toFixed(4)})`,
          transition: isLightMode
            ? 'none'
            : 'transform 125ms cubic-bezier(0.22, 1, 0.36, 1), width 125ms cubic-bezier(0.22, 1, 0.36, 1), height 125ms cubic-bezier(0.22, 1, 0.36, 1)',
          willChange: 'transform, width, height',
          background: isLightMode
            ? theme.isDark
              ? 'rgba(255, 255, 255, 0.08)'
              : 'rgba(184, 140, 52, 0.12)'
            : theme.isDark
            ? 'radial-gradient(ellipse at 35% 28%, rgba(255,255,255,0.13) 0%, rgba(255,255,255,0.03) 58%, rgba(255,255,255,0.08) 100%)'
            : 'radial-gradient(ellipse at 35% 28%, rgba(255,255,255,0.34) 0%, rgba(255,250,236,0.10) 60%, rgba(184,140,52,0.10) 100%)',
          backdropFilter: isLightMode ? undefined : 'saturate(135%) brightness(1.06) contrast(1.03)',
          WebkitBackdropFilter: isLightMode ? undefined : 'saturate(135%) brightness(1.06) contrast(1.03)',
          border: isLightMode
            ? theme.isDark
              ? '1.25px solid rgba(255,255,255,0.38)'
              : '1.25px solid rgba(184, 140, 52, 0.55)'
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
                backdropFilter: 'blur(4.5px) saturate(165%)',
                WebkitBackdropFilter: 'blur(4.5px) saturate(165%)',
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
                padding: '1.3px',
                background: theme.isDark
                  ? 'linear-gradient(135deg, rgba(255,255,255,0.75) 0%, rgba(99,91,255,0.48) 38%, rgba(255,255,255,0.18) 70%, rgba(0,212,255,0.36) 100%)'
                  : 'linear-gradient(135deg, rgba(255,255,255,0.92) 0%, rgba(184,140,52,0.45) 42%, rgba(255,255,255,0.38) 75%, rgba(21,112,93,0.34) 100%)',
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
                  ? 'linear-gradient(180deg, rgba(255,255,255,0.16) 0%, rgba(255,255,255,0) 100%)'
                  : 'linear-gradient(180deg, rgba(255,255,255,0.42) 0%, rgba(255,255,255,0) 100%)',
              }}
              className="absolute inset-x-0.5 top-0.5 h-[30%]"
            />
          </>
        )}
      </div>
    </div>
  );
});
