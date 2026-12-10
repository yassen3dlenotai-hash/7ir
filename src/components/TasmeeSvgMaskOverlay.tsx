import {useId, useMemo} from 'react';
import {
  normalizeAyahLineRectsUntrimmed,
  resolveMedallionRadius,
  type MushafWordBox,
  type PageWordLayout,
} from '../lib/mushafWordLayout';
import {
  formatViewBoxString,
  getAyahGlassRects,
  parseViewBox,
  type AyahGlassRect,
} from '../lib/polygonUtils';
import {
  type MushafPagePayload,
  type MushafThemeConfig,
  type RawAyahEntry,
} from '../types/mushaf';

export interface TasmeeTargetRange {
  surahNumber: number;
  startAyah: number;
  endAyah: number;
}

export function isAyahInTasmeeRange(
  ayah: Pick<RawAyahEntry, 'surahNumber' | 'ayahNumber'>,
  range?: TasmeeTargetRange | null
): boolean {
  if (!range) return true;
  return (
    ayah.surahNumber === range.surahNumber &&
    ayah.ayahNumber >= range.startAyah &&
    ayah.ayahNumber <= range.endAyah
  );
}

interface Props {
  payload: MushafPagePayload;
  theme: MushafThemeConfig;
  tasmeeMode?: boolean;
  tasmeeTargetRange?: TasmeeTargetRange | null;
  wordLayout?: PageWordLayout | null;
  revealedWordMaxByAyah?: Record<string, number>;
  revealedAyahKeys?: Set<string>;
  errorAyahKeys?: Set<string>;
  uncertainAyahKeys?: Set<string>;
  recitedAyahKeys?: Set<string>;
  activeAyahKey?: string;
}

/**
 * Resolves the exact center coordinates of the Mushaf's verse-end medallion (﴿١٣﴾)
 * at the RTL end of the Ayah.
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

export interface TasmeeMaskRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

function includeMedallionBounds(
  leftEdge: number,
  top: number,
  bottom: number,
  ayah: Pick<RawAyahEntry, 'x' | 'y'>,
  lineHeight: number
): {leftEdge: number; top: number; bottom: number} {
  if (!Number.isFinite(ayah.x) || !Number.isFinite(ayah.y) || (ayah.x <= 0 && ayah.y <= 0)) {
    return {leftEdge, top, bottom};
  }
  const medR = resolveMedallionRadius(lineHeight);
  const medRY = Math.max(7.5, Math.min(13.5, lineHeight * 0.36));
  const nearVertically = ayah.y >= top - 8 && ayah.y <= bottom + 8;
  if (!nearVertically) {
    return {leftEdge, top, bottom};
  }
  return {
    leftEdge: Math.min(leftEdge, ayah.x - medR - 2.2),
    top: Math.min(top, ayah.y - medRY),
    bottom: Math.max(bottom, ayah.y + medRY),
  };
}

/**
 * Computes clean rectangular background-matched masks for all unrevealed words of a single Ayah,
 * hiding every unrecited word and verse number medallion, and peeling away word-by-word RTL
 * strictly as the moving liquid glass touches each word.
 */
export function computeTasmeeMaskRectsForAyah(params: {
  ayah: RawAyahEntry;
  ayahWords?: MushafWordBox[];
  revealedMaxWordIdx: number;
}): TasmeeMaskRect[] {
  const {ayah, ayahWords, revealedMaxWordIdx} = params;
  if (revealedMaxWordIdx === Infinity) return [];

  const untrimmedLineRects = normalizeAyahLineRectsUntrimmed(ayah);
  const out: TasmeeMaskRect[] = [];
  const MASK_PAD_X = 0.55;
  const MASK_PAD_Y = 0.85;

  if (ayahWords && ayahWords.length > 0 && revealedMaxWordIdx >= 0) {
    const maxWordIdxInAyah = ayahWords.reduce(
      (max, w) => (w.wordIndexInAyah > max ? w.wordIndexInAyah : max),
      -1
    );
    if (revealedMaxWordIdx >= maxWordIdxInAyah) {
      return [];
    }

    const lines = new Map<number, MushafWordBox[]>();
    for (const w of ayahWords) {
      const bucket = lines.get(w.lineIndexInAyah);
      if (bucket) bucket.push(w);
      else lines.set(w.lineIndexInAyah, [w]);
    }

    const sortedLineKeys = Array.from(lines.keys()).sort((a, b) => a - b);
    const maxLineKey = sortedLineKeys[sortedLineKeys.length - 1];

    for (const lineIdx of sortedLineKeys) {
      const lineWords = lines
        .get(lineIdx)!
        .slice()
        .sort((a, b) => a.wordIndexInAyah - b.wordIndexInAyah);

      const hiddenWords = lineWords.filter(
        (w) => w.wordIndexInAyah > revealedMaxWordIdx
      );
      if (hiddenWords.length === 0) continue;

      const baseRect =
        hiddenWords[0].fullLineRect ??
        untrimmedLineRects[lineIdx] ??
        hiddenWords[0].lineRect;

      let minHiddenY = Infinity;
      let maxHiddenBottom = -Infinity;
      for (const hw of hiddenWords) {
        if (hw.rect.y < minHiddenY) minHiddenY = hw.rect.y;
        const b = hw.rect.y + hw.rect.height;
        if (b > maxHiddenBottom) maxHiddenBottom = b;
      }

      let top = Math.min(baseRect ? baseRect.y : Infinity, minHiddenY) - MASK_PAD_Y;
      let bottom =
        Math.max(baseRect ? baseRect.y + baseRect.height : -Infinity, maxHiddenBottom) +
        MASK_PAD_Y;

      let rightEdge: number;
      if (hiddenWords.length === lineWords.length) {
        rightEdge =
          Math.max(
            baseRect ? baseRect.x + baseRect.width : -Infinity,
            hiddenWords[0].rect.x + hiddenWords[0].rect.width
          ) + MASK_PAD_X;
      } else {
        const revealedCountOnLine = lineWords.length - hiddenWords.length;
        const lastRevealed = lineWords[Math.max(0, revealedCountOnLine - 1)];
        const revLeft = lastRevealed.rect.x;
        const hidRight = hiddenWords[0].rect.x + hiddenWords[0].rect.width;
        const mid = (revLeft + hidRight) / 2;
        rightEdge = Math.min(revLeft + 0.5, Math.max(hidRight - 0.5, mid));
      }

      const lastHidden = hiddenWords[hiddenWords.length - 1];
      let leftEdge =
        Math.min(baseRect ? baseRect.x : Infinity, lastHidden.rect.x) - MASK_PAD_X;

      if (lineIdx === maxLineKey) {
        const medAdjusted = includeMedallionBounds(
          leftEdge,
          top,
          bottom,
          ayah,
          Math.max(12, bottom - top)
        );
        leftEdge = medAdjusted.leftEdge;
        top = medAdjusted.top;
        bottom = medAdjusted.bottom;
      }

      const width = rightEdge - leftEdge;
      const height = bottom - top;
      if (width >= 2 && height >= 4) {
        out.push({x: leftEdge, y: top, width, height});
      }
    }

    return out;
  }

  // Whole Ayah hidden (initial state, next/prev page during animation, or before wordLayout loads):
  // cover every untrimmed line rectangle + verse medallion cleanly.
  const lineRectsToMask =
    ayahWords && ayahWords.length > 0
      ? Array.from(
          new Map(
            ayahWords.map((w) => [
              w.lineIndexInAyah,
              w.fullLineRect ?? untrimmedLineRects[w.lineIndexInAyah] ?? w.lineRect,
            ])
          ).entries()
        )
          .sort((a, b) => a[0] - b[0])
          .map(([, rect]) => rect)
          .filter((r): r is AyahGlassRect => Boolean(r))
      : untrimmedLineRects;

  for (let i = 0; i < lineRectsToMask.length; i++) {
    const lr = lineRectsToMask[i];
    let leftEdge = lr.x - MASK_PAD_X;
    const rightEdge = lr.x + lr.width + MASK_PAD_X;
    let top = lr.y - MASK_PAD_Y;
    let bottom = lr.y + lr.height + MASK_PAD_Y;

    if (i === lineRectsToMask.length - 1) {
      const medAdjusted = includeMedallionBounds(leftEdge, top, bottom, ayah, lr.height);
      leftEdge = medAdjusted.leftEdge;
      top = medAdjusted.top;
      bottom = medAdjusted.bottom;
    }

    const width = rightEdge - leftEdge;
    const height = bottom - top;
    if (width >= 2 && height >= 4) {
      out.push({x: leftEdge, y: top, width, height});
    }
  }

  return out;
}

const EMPTY_SET = new Set<string>();
const EMPTY_WORD_MAP: Record<string, number> = {};

/**
 * Overlays clean, seamless background-colored rectangular masks over unrecited Tasmee words
 * and verse medallions, peeling word-by-word cleanly with zero underlines during Tasmee.
 */
export function TasmeeSvgMaskOverlay({
  payload,
  theme,
  tasmeeMode = false,
  tasmeeTargetRange = null,
  wordLayout = null,
  revealedWordMaxByAyah = EMPTY_WORD_MAP,
  revealedAyahKeys,
  errorAyahKeys,
  uncertainAyahKeys = EMPTY_SET,
  recitedAyahKeys = EMPTY_SET,
  activeAyahKey,
}: Props) {
  const uid = useId().replace(/:/g, '');
  const bgGradientId = `tasmee-bg-${uid}`;

  const geometry = useMemo(() => {
    const hasNonTasmeeMarks =
      !tasmeeMode &&
      ((errorAyahKeys && errorAyahKeys.size > 0) ||
        (uncertainAyahKeys && uncertainAyahKeys.size > 0) ||
        (recitedAyahKeys && recitedAyahKeys.size > 0) ||
        Boolean(activeAyahKey));

    if (!tasmeeMode && !hasNonTasmeeMarks) return null;

    const vb = parseViewBox(payload.svg, payload.page, payload.ayahs);

    const wordsByAyahKey = new Map<string, MushafWordBox[]>();
    if (tasmeeMode && wordLayout && wordLayout.page === payload.page) {
      for (const w of wordLayout.words) {
        const list = wordsByAyahKey.get(w.ayahKey);
        if (list) list.push(w);
        else wordsByAyahKey.set(w.ayahKey, [w]);
      }
    }

    const items = payload.ayahs.map((ayah) => {
      const key = `${ayah.surahNumber}:${ayah.ayahNumber}`;
      const inScope = tasmeeMode && isAyahInTasmeeRange(ayah, tasmeeTargetRange);
      const isWholeAyahRevealed = Boolean(revealedAyahKeys?.has(key));
      const revealedMax = isWholeAyahRevealed
        ? Infinity
        : revealedWordMaxByAyah[key] ?? -1;

      const maskRects =
        inScope && revealedMax !== Infinity
          ? computeTasmeeMaskRectsForAyah({
              ayah,
              ayahWords: wordsByAyahKey.get(key),
              revealedMaxWordIdx: revealedMax,
            })
          : [];

      const lineRects = !tasmeeMode ? getAyahGlassRects(ayah.polygon) : [];
      const hasError = !tasmeeMode && Boolean(errorAyahKeys?.has(key));
      const hasUncertain =
        !tasmeeMode && !hasError && Boolean(uncertainAyahKeys?.has(key));
      const isRecited =
        !tasmeeMode &&
        !hasError &&
        (Boolean(recitedAyahKeys?.has(key)) || key === activeAyahKey);
      const isActiveReciting = !tasmeeMode && key === activeAyahKey;

      return {
        key,
        maskRects,
        lineRects,
        hasError,
        hasUncertain,
        isRecited,
        isActiveReciting,
      };
    });

    return {
      vb,
      viewBox: formatViewBoxString(vb),
      items,
    };
  }, [
    payload,
    tasmeeMode,
    tasmeeTargetRange,
    wordLayout,
    revealedWordMaxByAyah,
    revealedAyahKeys,
    errorAyahKeys,
    uncertainAyahKeys,
    recitedAyahKeys,
    activeAyahKey,
  ]);

  if (!geometry) return null;

  const {vb} = geometry;
  const maskFill = theme.bgGradient ? `url(#${bgGradientId})` : theme.bg;
  const errorUnderline = '#EF4444';
  const recitedUnderline = '#10B981';
  const activeUnderline = '#F59E0B';
  const uncertainUnderline = '#38BDF8';

  return (
    <svg
      aria-hidden="true"
      viewBox={geometry.viewBox}
      preserveAspectRatio="xMidYMid meet"
      className="pointer-events-none absolute inset-0 w-full h-full block"
    >
      {theme.bgGradient && (
        <defs>
          {theme.isDark ? (
            <radialGradient
              id={bgGradientId}
              gradientUnits="userSpaceOnUse"
              cx={vb.minX + vb.width * 0.5}
              cy={vb.minY + vb.height * 0.42}
              r={Math.max(vb.width, vb.height) * 0.62}
            >
              <stop offset="0%" stopColor="#1D1C19" />
              <stop offset="68%" stopColor="#141412" />
              <stop offset="100%" stopColor="#0E0E0C" />
            </radialGradient>
          ) : (
            <linearGradient
              id={bgGradientId}
              gradientUnits="userSpaceOnUse"
              x1={vb.minX}
              y1={vb.minY}
              x2={vb.minX}
              y2={vb.minY + vb.height}
            >
              <stop offset="0%" stopColor="#FDF9EE" />
              <stop offset="100%" stopColor="#F8F1DF" />
            </linearGradient>
          )}
        </defs>
      )}

      {geometry.items.map((item) => {
        if (item.maskRects.length === 0 && item.lineRects.length === 0) {
          return null;
        }

        return (
          <g key={item.key}>
            {item.maskRects.map((rect, idx) => (
              <rect
                key={`${item.key}-mask-${idx}`}
                x={rect.x}
                y={rect.y}
                width={rect.width}
                height={rect.height}
                rx={1.2}
                ry={1.2}
                fill={maskFill}
                fillOpacity={1}
              />
            ))}

            {item.hasError &&
              item.lineRects.map((rect, idx) => (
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

            {!item.hasError &&
              item.isRecited &&
              item.lineRects.map((rect, idx) => (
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

            {!item.hasError &&
              !item.isRecited &&
              item.hasUncertain &&
              item.lineRects.map((rect, idx) => (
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
