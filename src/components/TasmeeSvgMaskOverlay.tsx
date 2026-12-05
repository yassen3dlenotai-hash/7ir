import {useMemo} from 'react';
import {
  formatViewBoxString,
  getAyahGlassRects,
  parseViewBox,
  type AyahGlassRect,
} from '../lib/polygonUtils';
import {
  toArabicIndic,
  type MushafPagePayload,
  type MushafThemeConfig,
  type RawAyahEntry,
} from '../types/mushaf';

interface Props {
  payload: MushafPagePayload;
  theme: MushafThemeConfig;
  tasmeeMode?: boolean;
  revealedAyahKeys?: Set<string>;
  errorAyahKeys?: Set<string>;
  uncertainAyahKeys?: Set<string>;
  recitedAyahKeys?: Set<string>;
  activeAyahKey?: string;
}

/**
 * Resolves the exact center coordinates of the Mushaf's verse-end medallion (﴿١٣﴾)
 * so the veiled Ayah number badge appears in the exact position of the original Mushaf ornament
 * (at the RTL end of the Ayah, never duplicated at the start).
 */
export function resolveTasmeeBadgePosition(
  ayah: Pick<RawAyahEntry, 'x' | 'y'>,
  rects: AyahGlassRect[]
): {x: number; y: number} | null {
  if (Number.isFinite(ayah.x) && Number.isFinite(ayah.y) && (ayah.x > 0 || ayah.y > 0)) {
    return {x: ayah.x, y: ayah.y};
  }
  if (rects.length === 0) return null;
  const lastRect = rects[rects.length - 1];
  return {
    x: lastRect.x + Math.min(9, lastRect.width / 2),
    y: lastRect.y + lastRect.height / 2,
  };
}

const EMPTY_SET = new Set<string>();

/**
 * Overlays 100%-opaque Tasmee' memorization masks over unrecited Ayahs on SVG Mushaf pages,
 * draws crisp underlines beneath Ayahs containing recitation discrepancies,
 * and draws dashed sky-blue underlines beneath uncertain ("غير واضح") Ayahs.
 */
export function TasmeeSvgMaskOverlay({
  payload,
  theme,
  tasmeeMode = false,
  revealedAyahKeys,
  errorAyahKeys,
  uncertainAyahKeys = EMPTY_SET,
  recitedAyahKeys = EMPTY_SET,
  activeAyahKey,
}: Props) {
  const geometry = useMemo(() => {
    const hasAnyMarks =
      tasmeeMode ||
      (errorAyahKeys && errorAyahKeys.size > 0) ||
      (uncertainAyahKeys && uncertainAyahKeys.size > 0) ||
      (recitedAyahKeys && recitedAyahKeys.size > 0) ||
      Boolean(activeAyahKey);

    if (!hasAnyMarks) return null;

    const vb = parseViewBox(payload.svg, payload.page, payload.ayahs);
    const items = payload.ayahs.map((ayah) => {
      const key = `${ayah.surahNumber}:${ayah.ayahNumber}`;
      const isRevealed = !tasmeeMode || Boolean(revealedAyahKeys?.has(key));
      const hasError = Boolean(errorAyahKeys?.has(key));
      const hasUncertain = !hasError && Boolean(uncertainAyahKeys?.has(key));
      const isRecited = !hasError && (Boolean(recitedAyahKeys?.has(key)) || key === activeAyahKey);
      const isActiveReciting = key === activeAyahKey;
      const rects = getAyahGlassRects(ayah.polygon);
      const badgePos = resolveTasmeeBadgePosition(ayah, rects);
      return {
        key,
        ayahNumber: ayah.ayahNumber,
        isRevealed,
        hasError,
        hasUncertain,
        isRecited,
        isActiveReciting,
        rects,
        badgePos,
      };
    });

    return {
      viewBox: formatViewBoxString(vb),
      items,
    };
  }, [payload, tasmeeMode, revealedAyahKeys, errorAyahKeys, uncertainAyahKeys, recitedAyahKeys, activeAyahKey]);

  if (!geometry) return null;

  const maskFill = theme.isDark ? '#1B1A16' : '#F3E9D2';
  const maskStroke = theme.isDark ? '#2D2B24' : '#DFD0AF';
  const badgeFill = theme.isDark ? '#24221C' : '#FAF2DF';
  const badgeTextFill = theme.isDark ? '#E5DEC9' : '#2C2215';
  const errorUnderline = '#EF4444'; // Clean red underline for recitation errors
  const recitedUnderline = '#10B981'; // Luminous emerald underline for pronounced/verified Ayahs
  const activeUnderline = '#F59E0B'; // Amber underline for the currently active pronounced Ayah
  const uncertainUnderline = '#38BDF8'; // Dashed sky-blue underline for unclear segments

  return (
    <svg
      aria-hidden="true"
      viewBox={geometry.viewBox}
      preserveAspectRatio="xMidYMid meet"
      className="pointer-events-none absolute inset-0 w-full h-full block"
    >
      {geometry.items.map((item) => {
        if (item.rects.length === 0) return null;
        const badgeRadius = item.ayahNumber >= 100 ? 8.4 : 7.2;

        return (
          <g key={item.key}>
            {!item.isRevealed &&
              item.rects.map((rect, idx) => (
                <rect
                  key={`${item.key}-mask-${idx}`}
                  x={rect.x - 1.2}
                  y={rect.y - 1.0}
                  width={Math.max(6, rect.width + 2.4)}
                  height={Math.max(6, rect.height + 2.0)}
                  rx={Math.max(2.5, Math.min(4.5, rect.rx))}
                  ry={Math.max(2.5, Math.min(4.5, rect.rx))}
                  fill={maskFill}
                  fillOpacity={1}
                  stroke={maskStroke}
                  strokeWidth={0.4}
                />
              ))}

            {!item.isRevealed && item.badgePos && (
              <g>
                <circle
                  cx={item.badgePos.x}
                  cy={item.badgePos.y}
                  r={badgeRadius}
                  fill={badgeFill}
                  fillOpacity={1}
                  stroke={theme.ornament}
                  strokeWidth={0.75}
                />
                <text
                  x={item.badgePos.x}
                  y={item.badgePos.y + 2.4}
                  textAnchor="middle"
                  fontSize={item.ayahNumber >= 100 ? 6.4 : 7.3}
                  fontFamily="Cairo, sans-serif"
                  fontWeight="700"
                  fill={badgeTextFill}
                >
                  {toArabicIndic(item.ayahNumber)}
                </text>
              </g>
            )}

            {/* Clean red underline beneath Ayahs with confirmed recitation discrepancies */}
            {item.hasError &&
              item.rects.map((rect, idx) => (
                <line
                  key={`${item.key}-err-${idx}`}
                  x1={rect.x + 2}
                  x2={rect.x + Math.max(4, rect.width - 2)}
                  y1={rect.y + rect.height - 1.2}
                  y2={rect.y + rect.height - 1.2}
                  stroke={errorUnderline}
                  strokeWidth={2.4}
                  strokeLinecap="round"
                  opacity={1}
                />
              ))}

            {/* Luminous emerald or amber line beneath the recited/pronounced Ayah */}
            {!item.hasError &&
              item.isRecited &&
              item.rects.map((rect, idx) => (
                <line
                  key={`${item.key}-recited-${idx}`}
                  x1={rect.x + 2}
                  x2={rect.x + Math.max(4, rect.width - 2)}
                  y1={rect.y + rect.height - 1.2}
                  y2={rect.y + rect.height - 1.2}
                  stroke={item.isActiveReciting ? activeUnderline : recitedUnderline}
                  strokeWidth={2.4}
                  strokeLinecap="round"
                  opacity={0.95}
                />
              ))}

            {/* Dashed sky-blue underline for unclear segments */}
            {!item.hasError &&
              !item.isRecited &&
              item.hasUncertain &&
              item.rects.map((rect, idx) => (
                <line
                  key={`${item.key}-unc-${idx}`}
                  x1={rect.x + 2}
                  x2={rect.x + Math.max(4, rect.width - 2)}
                  y1={rect.y + rect.height - 1.2}
                  y2={rect.y + rect.height - 1.2}
                  stroke={uncertainUnderline}
                  strokeWidth={2.0}
                  strokeDasharray="4 3"
                  strokeLinecap="round"
                  opacity={0.9}
                />
              ))}
          </g>
        );
      })}
    </svg>
  );
}
