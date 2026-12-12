import {useEffect, useId, useMemo, useRef} from 'react';
import {subscribeLivingGlass} from '../lib/livingGlassEngine';
import {
  formatViewBoxString,
  getAyahGlassRects,
  parseViewBox,
} from '../lib/polygonUtils';
import type {PerformanceProfile} from '../lib/performanceProfile';
import {
  hexToRgb,
  mixHexColors,
  type MushafPagePayload,
  type MushafThemeConfig,
} from '../types/mushaf';

interface Props {
  payload: MushafPagePayload;
  surahNumber: number;
  ayahNumber: number;
  theme: MushafThemeConfig;
  performanceProfile?: PerformanceProfile;
}

/**
 * Active Ayah glass frame with subtle flowing SaaS color & top-left rim light.
 * Updates SVG gradient stop colors directly via refs in the single shared rAF loop
 * with very low fill opacity so Arabic calligraphy remains 100% crisp.
 */
export function AyahGlassHighlightOverlay({
  payload,
  surahNumber,
  ayahNumber,
  theme,
  performanceProfile,
}: Props) {
  const uid = useId().replace(/:/g, '');
  const fillGradId = `ayah-saas-fill-${uid}`;
  const rimGradId = `ayah-saas-rim-${uid}`;

  const fillStop1Ref = useRef<SVGStopElement | null>(null);
  const fillStop2Ref = useRef<SVGStopElement | null>(null);
  const fillStop3Ref = useRef<SVGStopElement | null>(null);
  const rimMidRef = useRef<SVGStopElement | null>(null);
  const rimEndRef = useRef<SVGStopElement | null>(null);

  const isLightMode =
    performanceProfile !== undefined
      ? performanceProfile === 'light'
      : typeof document !== 'undefined' &&
        document.documentElement.classList.contains('device-light-mode');

  const geometry = useMemo(() => {
    const target = payload.ayahs.find(
      (a) => a.surahNumber === surahNumber && a.ayahNumber === ayahNumber
    );
    if (!target) return null;

    const rects = getAyahGlassRects(target.polygon);
    if (rects.length === 0) return null;

    const vb = parseViewBox(payload.svg, payload.page, payload.ayahs);
    return {
      viewBox: formatViewBoxString(vb),
      rects,
    };
  }, [payload, surahNumber, ayahNumber]);

  const isCustomHighlight = Boolean(theme.renderKey?.startsWith('custom-'));
  const customRgb = useMemo(() => hexToRgb(theme.highlight), [theme.highlight]);
  const customSecondaryRgb = useMemo(
    () =>
      hexToRgb(
        mixHexColors(theme.highlight, theme.isDark ? '#FFFFFF' : '#000000', 0.24)
      ),
    [theme.highlight, theme.isDark]
  );

  useEffect(() => {
    if (!geometry || isLightMode) return;

    const unsub = subscribeLivingGlass((snap) => {
      const c1 = snap.isError
        ? 'rgb(239, 68, 68)'
        : isCustomHighlight
          ? `rgb(${customRgb.r}, ${customRgb.g}, ${customRgb.b})`
          : `rgb(${snap.c1.r}, ${snap.c1.g}, ${snap.c1.b})`;
      const c2 = snap.isError
        ? 'rgb(244, 63, 94)'
        : isCustomHighlight
          ? `rgb(${customSecondaryRgb.r}, ${customSecondaryRgb.g}, ${customSecondaryRgb.b})`
          : `rgb(${snap.c2.r}, ${snap.c2.g}, ${snap.c2.b})`;
      const c3 = snap.isError
        ? 'rgb(251, 113, 133)'
        : isCustomHighlight
          ? `rgb(${customRgb.r}, ${customRgb.g}, ${customRgb.b})`
          : `rgb(${snap.c3.r}, ${snap.c3.g}, ${snap.c3.b})`;

      fillStop1Ref.current?.setAttribute('stop-color', c1);
      fillStop2Ref.current?.setAttribute('stop-color', c2);
      fillStop3Ref.current?.setAttribute('stop-color', c3);
      rimMidRef.current?.setAttribute('stop-color', c1);
      rimEndRef.current?.setAttribute('stop-color', c2);
    });
    return unsub;
  }, [geometry, isLightMode, isCustomHighlight, customRgb, customSecondaryRgb]);

  if (!geometry) return null;

  const staticFill = isCustomHighlight
    ? `rgba(${customRgb.r}, ${customRgb.g}, ${customRgb.b}, ${theme.isDark ? 0.16 : 0.14})`
    : theme.isDark
      ? 'rgba(255, 255, 255, 0.085)'
      : 'rgba(28, 24, 18, 0.055)';
  const staticStroke = isCustomHighlight
    ? `rgba(${customRgb.r}, ${customRgb.g}, ${customRgb.b}, ${theme.isDark ? 0.56 : 0.48})`
    : theme.isDark
      ? 'rgba(255, 255, 255, 0.24)'
      : 'rgba(28, 24, 18, 0.20)';

  return (
    <svg
      aria-hidden="true"
      viewBox={geometry.viewBox}
      preserveAspectRatio="xMidYMid meet"
      className="pointer-events-none absolute inset-0 w-full h-full block"
    >
      {!isLightMode && (
        <defs>
          <linearGradient id={fillGradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop
              ref={fillStop1Ref}
              offset="0%"
              stopColor="rgb(99, 91, 255)"
              stopOpacity={theme.isDark ? 0.11 : 0.075}
            />
            <stop
              ref={fillStop2Ref}
              offset="55%"
              stopColor="rgb(0, 212, 255)"
              stopOpacity={theme.isDark ? 0.075 : 0.045}
            />
            <stop
              ref={fillStop3Ref}
              offset="100%"
              stopColor="rgb(122, 115, 255)"
              stopOpacity={theme.isDark ? 0.055 : 0.03}
            />
          </linearGradient>
          <linearGradient id={rimGradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop
              offset="0%"
              stopColor={theme.isDark ? '#ffffff' : '#1c1812'}
              stopOpacity={theme.isDark ? 0.68 : 0.42}
            />
            <stop
              ref={rimMidRef}
              offset="36%"
              stopColor="rgb(99, 91, 255)"
              stopOpacity={theme.isDark ? 0.45 : 0.34}
            />
            <stop
              offset="74%"
              stopColor={theme.isDark ? '#ffffff' : '#1c1812'}
              stopOpacity={0.07}
            />
            <stop
              ref={rimEndRef}
              offset="100%"
              stopColor="rgb(0, 212, 255)"
              stopOpacity={theme.isDark ? 0.2 : 0.14}
            />
          </linearGradient>
        </defs>
      )}
      {geometry.rects.map((rect, idx) => (
        <rect
          key={idx}
          x={rect.x}
          y={rect.y}
          width={rect.width}
          height={rect.height}
          rx={rect.rx}
          ry={rect.rx}
          fill={isLightMode ? staticFill : `url(#${fillGradId})`}
          stroke={isLightMode ? staticStroke : `url(#${rimGradId})`}
          strokeWidth={isLightMode ? 0.7 : 0.85}
        />
      ))}
    </svg>
  );
}
