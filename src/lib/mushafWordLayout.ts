import type {MushafPagePayload, RawAyahEntry, TafsirAyahItem} from '../types/mushaf';
import {
  formatViewBoxString,
  getAyahGlassRects,
  parseViewBox,
  type AyahGlassRect,
  type SvgViewBox,
} from './polygonUtils';
import {
  normalizeQuranicWord,
  normalizeQuranicWordExpanded,
} from './quranComparisonEngine';

export interface MushafWordBox {
  id: string; // e.g. "2:17:0"
  ayahKey: string; // e.g. "2:17"
  page: number;
  surahNumber: number;
  ayahNumber: number;
  wordIndexInAyah: number;
  globalWordIndex: number;
  lineIndexInAyah: number;
  text: string;
  norm: string;
  expanded: string;
  rect: AyahGlassRect;
  lineRect?: AyahGlassRect;
  fullLineRect?: AyahGlassRect;
}

export interface PageWordLayout {
  page: number;
  viewBox: SvgViewBox;
  words: MushafWordBox[];
  refinedByInk: boolean;
}

const WIDE_ARABIC_LETTERS = new Set(['س', 'ش', 'ص', 'ض', 'ط', 'ظ', 'ق', 'م', 'ك']);
const NARROW_ARABIC_LETTERS = new Set(['ا', 'أ', 'إ', 'آ', 'ٱ', 'ل', 'ر', 'ز', 'د', 'ذ', 'و', 'ي', 'ى', 'ء']);

/**
 * Estimates visual horizontal width weight of a single Uthmani word on the Madinah Mushaf line.
 */
export function estimateArabicWordWeight(word: string): number {
  const stripped = word
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0610-\u061A\u0640]/g, '')
    .trim();
  if (!stripped) return 1;
  let weight = 0.85;
  for (const ch of stripped) {
    if (WIDE_ARABIC_LETTERS.has(ch)) {
      weight += 1.32;
    } else if (NARROW_ARABIC_LETTERS.has(ch)) {
      weight += 0.72;
    } else {
      weight += 1.0;
    }
  }
  return Math.max(1.2, weight);
}

/**
 * Computes proportional verse-end medallion horizontal radius in SVG coordinates
 * across Madinah Clean and Madinah Tajweed (including pages 1-2).
 */
export function resolveMedallionRadius(lineHeight: number): number {
  const safeH = Number.isFinite(lineHeight) && lineHeight > 0 ? lineHeight : 34;
  return Math.max(6.2, Math.min(10.5, safeH * 0.28));
}

/**
 * Trims the verse-end medallion (ayah.x, ayah.y) cleanly from the left edge of the final line rectangle
 * so verse numbers remain 100% visible across all Mushaf editions and themes.
 */
export function trimMedallionFromFinalRect(ayah: RawAyahEntry, rect: AyahGlassRect): AyahGlassRect {
  const medNearLeft =
    Number.isFinite(ayah.x) &&
    Number.isFinite(ayah.y) &&
    (ayah.x > 0 || ayah.y > 0) &&
    ayah.x >= rect.x - 6 &&
    ayah.x <= rect.x + rect.width - 4 &&
    ayah.y >= rect.y - 6 &&
    ayah.y <= rect.y + rect.height + 6;
  if (!medNearLeft) return rect;
  const medRadius = resolveMedallionRadius(rect.height);
  const trimmedLeft = Math.min(
    rect.x + rect.width - 8,
    Math.max(rect.x, ayah.x + medRadius)
  );
  const trimmedW = Math.max(8, rect.x + rect.width - trimmedLeft);
  return {
    ...rect,
    x: trimmedLeft,
    width: trimmedW,
  };
}

/**
 * Splits tall polygons into horizontal line rectangles synchronously WITHOUT trimming the verse medallion,
 * used by Tasmee masking to cover full lines including verse numbers.
 */
export function normalizeAyahLineRectsUntrimmed(ayah: RawAyahEntry): AyahGlassRect[] {
  const rawRects = getAyahGlassRects(ayah.polygon).sort((a, b) => a.y - b.y);
  if (rawRects.length === 0) return [];

  const expanded: AyahGlassRect[] = [];
  for (const rect of rawRects) {
    if (rect.height > 44) {
      const approxLineCount = Math.max(2, Math.min(6, Math.round(rect.height / 28)));
      const subH = rect.height / approxLineCount;
      for (let i = 0; i < approxLineCount; i++) {
        expanded.push({
          ...rect,
          y: rect.y + i * subH,
          height: subH,
        });
      }
    } else {
      expanded.push(rect);
    }
  }
  return expanded;
}

/**
 * Splits tall polygons (such as page 1 Ayah 1:7 spanning 3 lines inside one polygon)
 * into approximate horizontal lines synchronously so initial layout is already line-aware.
 */
export function normalizeAyahLineRectsSynchronous(ayah: RawAyahEntry): AyahGlassRect[] {
  const expanded = normalizeAyahLineRectsUntrimmed(ayah);
  return expanded.map((rect, idx) =>
    idx === expanded.length - 1 ? trimMedallionFromFinalRect(ayah, rect) : rect
  );
}

function distributeWordsAcrossLines(
  weights: number[],
  lineCapacities: number[]
): number[][] {
  const lineBuckets: number[][] = lineCapacities.map(() => []);
  if (lineCapacities.length === 0 || weights.length === 0) return lineBuckets;
  if (lineCapacities.length === 1) {
    for (let i = 0; i < weights.length; i++) lineBuckets[0].push(i);
    return lineBuckets;
  }

  const totalWeight = weights.reduce((s, w) => s + w, 0);
  const totalCap = lineCapacities.reduce((s, c) => s + Math.max(6, c), 0);

  let wordCursor = 0;
  let consumedWeight = 0;
  let targetCumCap = 0;

  for (let l = 0; l < lineCapacities.length; l++) {
    targetCumCap += Math.max(6, lineCapacities[l]);
    const targetCumWeight = (targetCumCap / Math.max(1, totalCap)) * totalWeight;
    const remainingLinesAfter = lineCapacities.length - 1 - l;

    if (l === lineCapacities.length - 1) {
      while (wordCursor < weights.length) {
        lineBuckets[l].push(wordCursor++);
      }
      break;
    }

    while (wordCursor < weights.length - remainingLinesAfter) {
      const w = weights[wordCursor];
      if (lineBuckets[l].length === 0 || consumedWeight + w * 0.5 <= targetCumWeight) {
        lineBuckets[l].push(wordCursor);
        consumedWeight += w;
        wordCursor++;
      } else {
        break;
      }
    }
  }

  return lineBuckets;
}

/**
 * quran-uthmani prepends Basmalah (4 tokens) to Ayah 1 of all Surahs except 1 & 9,
 * while Mushaf SVG renders Basmalah in its own header above Ayah 1's polygon.
 */
export function stripPrependedBasmalahTokens(
  surahNumber: number,
  ayahNumber: number,
  tokens: string[]
): string[] {
  if (surahNumber === 1 || surahNumber === 9 || ayahNumber !== 1 || tokens.length <= 4) {
    return tokens;
  }
  const n0 = normalizeQuranicWord(tokens[0]);
  const n1 = normalizeQuranicWord(tokens[1]);
  const n2 = normalizeQuranicWord(tokens[2]);
  const n3 = normalizeQuranicWord(tokens[3]);
  if (
    n0 === 'بسم' &&
    n1 === 'الله' &&
    (n2 === 'الرحمن' || n2 === 'الرحمٰن') &&
    n3 === 'الرحيم'
  ) {
    return tokens.slice(4);
  }
  return tokens;
}

/**
 * Splits a single Ayah's words across its ordered line rectangles [rect_0..rect_{L-1}].
 */
function buildEstimatedAyahWordBoxes({
  page,
  ayah,
  ayahText,
  startingGlobalIdx,
}: {
  page: number;
  ayah: RawAyahEntry;
  ayahText: string;
  startingGlobalIdx: number;
}): {words: MushafWordBox[]; lineRects: AyahGlassRect[]} {
  const untrimmedRects = normalizeAyahLineRectsUntrimmed(ayah);
  const lineRects = untrimmedRects.map((rect, idx) =>
    idx === untrimmedRects.length - 1 ? trimMedallionFromFinalRect(ayah, rect) : rect
  );
  if (lineRects.length === 0) return {words: [], lineRects: []};

  const rawTokens = ayahText
    .trim()
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => normalizeQuranicWord(t).length > 0);
  const tokens = stripPrependedBasmalahTokens(ayah.surahNumber, ayah.ayahNumber, rawTokens);

  if (tokens.length === 0) return {words: [], lineRects};

  const weights = tokens.map(estimateArabicWordWeight);
  const lineBuckets = distributeWordsAcrossLines(
    weights,
    lineRects.map((r) => r.width)
  );

  const out: MushafWordBox[] = [];
  let gIdx = startingGlobalIdx;

  for (let l = 0; l < lineRects.length; l++) {
    const lr = lineRects[l];
    const indices = lineBuckets[l];
    if (indices.length === 0) continue;

    const lineWeightSum = indices.reduce((s, idx) => s + weights[idx], 0);
    let cursorRightX = lr.x + lr.width;

    for (let k = 0; k < indices.length; k++) {
      const wi = indices[k];
      const token = tokens[wi];
      const frac = weights[wi] / Math.max(0.1, lineWeightSum);
      const wordW = Math.max(8, lr.width * frac);
      const leftX = k === indices.length - 1 ? lr.x : Math.max(lr.x, cursorRightX - wordW);
      const actualW = Math.max(6, cursorRightX - leftX);
      const insetY = Math.min(2.2, lr.height * 0.08);
      const boxH = Math.max(10, lr.height - insetY * 2);

      out.push({
        id: `${ayah.surahNumber}:${ayah.ayahNumber}:${wi}`,
        ayahKey: `${ayah.surahNumber}:${ayah.ayahNumber}`,
        page,
        surahNumber: ayah.surahNumber,
        ayahNumber: ayah.ayahNumber,
        wordIndexInAyah: wi,
        globalWordIndex: gIdx++,
        lineIndexInAyah: l,
        text: token,
        norm: normalizeQuranicWord(token),
        expanded: normalizeQuranicWordExpanded(token),
        rect: {
          x: leftX,
          y: lr.y + insetY,
          width: actualW,
          height: boxH,
          rx: Math.min(8, boxH * 0.32),
        },
        lineRect: lr,
        fullLineRect: untrimmedRects[l] ?? lr,
      });

      cursorRightX = leftX;
    }
  }

  return {words: out, lineRects};
}

/**
 * Builds the immediate deterministic PageWordLayout (0ms synchronous)
 * from SVG Ayah polygons and verified Uthmani Ayah text.
 */
export function buildEstimatedPageWordLayout(
  payload: MushafPagePayload,
  tafsirAyahs: TafsirAyahItem[]
): PageWordLayout {
  const viewBox = parseViewBox(payload.svg, payload.page, payload.ayahs);
  const textByAyahKey = new Map<string, string>();
  for (const item of tafsirAyahs) {
    textByAyahKey.set(`${item.surahNumber}:${item.ayahNumber}`, item.text);
  }

  const words: MushafWordBox[] = [];
  for (const ayah of payload.ayahs) {
    const key = `${ayah.surahNumber}:${ayah.ayahNumber}`;
    const text = textByAyahKey.get(key);
    if (!text) continue;
    const {words: ayahWords} = buildEstimatedAyahWordBoxes({
      page: payload.page,
      ayah,
      ayahText: text,
      startingGlobalIdx: words.length,
    });
    words.push(...ayahWords);
  }

  return {
    page: payload.page,
    viewBox,
    words,
    refinedByInk: false,
  };
}

// Bounded cache for SVG ink-refined layouts (max 8 pages)
const inkRefinedCache = new Map<string, PageWordLayout>();

function putCache(key: string, layout: PageWordLayout): void {
  if (inkRefinedCache.has(key)) {
    inkRefinedCache.delete(key);
  } else if (inkRefinedCache.size >= 8) {
    const oldest = inkRefinedCache.keys().next().value;
    if (oldest !== undefined) inkRefinedCache.delete(oldest);
  }
  inkRefinedCache.set(key, layout);
}

interface InkValleyCandidate {
  centerSvgX: number;
  gapWidthSvg: number;
  minInk: number;
}

interface LineInkScan {
  rect: AyahGlassRect;
  inkLeft: number;
  inkRight: number;
  inkActiveWidth: number;
  pxLeft: number;
  pxRight: number;
  pxTop: number;
  pxBot: number;
  colInk: Float32Array;
  colMinY: Float32Array;
  colMaxY: Float32Array;
  valleys: InkValleyCandidate[];
}

/**
 * Splits a tall polygon (e.g. page 1-2 multi-line Ayah) using real horizontal row ink valleys.
 */
function splitTallRectByRowInk(
  rect: AyahGlassRect,
  vb: SvgViewBox,
  scale: number,
  imgData: Uint8ClampedArray,
  canvasW: number,
  canvasH: number
): AyahGlassRect[] {
  if (rect.height <= 44) return [rect];

  const pxLeft = Math.max(0, Math.floor((rect.x - vb.minX) * scale));
  const pxRight = Math.min(canvasW - 1, Math.ceil((rect.x + rect.width - vb.minX) * scale));
  const pyTop = Math.max(0, Math.floor((rect.y - vb.minY) * scale));
  const pyBot = Math.min(canvasH - 1, Math.ceil((rect.y + rect.height - vb.minY) * scale));

  if (pyBot - pyTop < 30 || pxRight <= pxLeft) return [rect];

  const rows = pyBot - pyTop + 1;
  const rowInk = new Float32Array(rows);
  for (let py = pyTop; py <= pyBot; py++) {
    let sum = 0;
    for (let px = pxLeft; px <= pxRight; px++) {
      const a = imgData[(py * canvasW + px) * 4 + 3];
      if (a > 32) sum += a / 255;
    }
    rowInk[py - pyTop] = sum;
  }

  // Smooth row ink over 5px kernel and identify peaks separated by >= 16 SVG units
  const minPeakDistPx = Math.round(16 * scale);
  const smoothed = new Float32Array(rows);
  for (let i = 0; i < rows; i++) {
    let acc = 0;
    let cnt = 0;
    for (let d = -2; d <= 2; d++) {
      const idx = i + d;
      if (idx >= 0 && idx < rows) {
        acc += rowInk[idx];
        cnt++;
      }
    }
    smoothed[i] = acc / Math.max(1, cnt);
  }

  const maxRow = Math.max(...smoothed);
  if (maxRow <= 0.5) return [rect];

  const peaks: number[] = [];
  for (let i = 3; i < rows - 3; i++) {
    if (smoothed[i] < maxRow * 0.25) continue;
    let isMax = true;
    const win = Math.round(6 * scale);
    for (let j = Math.max(0, i - win); j <= Math.min(rows - 1, i + win); j++) {
      if (smoothed[j] > smoothed[i]) {
        isMax = false;
        break;
      }
    }
    if (isMax && (peaks.length === 0 || i - peaks[peaks.length - 1] >= minPeakDistPx)) {
      peaks.push(i);
    }
  }

  if (peaks.length <= 1) return [rect];

  const cutsSvgY: number[] = [rect.y];
  for (let k = 0; k < peaks.length - 1; k++) {
    const start = peaks[k];
    const end = peaks[k + 1];
    let bestPy = Math.round((start + end) / 2);
    let bestVal = Infinity;
    for (let p = start + 3; p <= end - 3; p++) {
      if (smoothed[p] < bestVal) {
        bestVal = smoothed[p];
        bestPy = p;
      }
    }
    cutsSvgY.push(vb.minY + (pyTop + bestPy) / scale);
  }
  cutsSvgY.push(rect.y + rect.height);

  const out: AyahGlassRect[] = [];
  for (let k = 0; k < cutsSvgY.length - 1; k++) {
    const y0 = cutsSvgY[k];
    const h0 = cutsSvgY[k + 1] - y0;
    if (h0 > 8) {
      out.push({
        x: rect.x,
        y: y0,
        width: rect.width,
        height: h0,
        rx: rect.rx,
      });
    }
  }
  return out.length > 0 ? out : [rect];
}

/**
 * Measures real ink profiles and candidate inter-word valleys inside one visual line rectangle.
 */
function scanLineInkProfile(
  rect: AyahGlassRect,
  vb: SvgViewBox,
  scale: number,
  imgData: Uint8ClampedArray,
  canvasW: number,
  canvasH: number
): LineInkScan | null {
  const pxLeft = Math.max(0, Math.floor((rect.x - vb.minX) * scale));
  const pxRight = Math.min(canvasW - 1, Math.ceil((rect.x + rect.width - vb.minX) * scale));
  const fullTop = Math.max(0, Math.floor((rect.y - vb.minY) * scale));
  const fullBot = Math.min(canvasH - 1, Math.ceil((rect.y + rect.height - vb.minY) * scale));

  const linePxH = Math.max(4, fullBot - fullTop);
  // Central calligraphy body band (avoids overhanging diacritics bridging separate words)
  const pxTop = Math.max(0, Math.floor(fullTop + linePxH * 0.27));
  const pxBot = Math.min(canvasH - 1, Math.ceil(fullTop + linePxH * 0.74));

  const len = pxRight - pxLeft + 1;
  if (len < 10 || pxBot <= pxTop) return null;

  const colInk = new Float32Array(len);
  const colMinY = new Float32Array(len);
  const colMaxY = new Float32Array(len);

  let firstInkCol = -1;
  let lastInkCol = -1;
  let activeCols = 0;

  for (let px = pxLeft; px <= pxRight; px++) {
    const idx = px - pxLeft;
    let ink = 0;
    for (let py = pxTop; py <= pxBot; py++) {
      const a = imgData[(py * canvasW + px) * 4 + 3];
      if (a > 36) ink += a / 255;
    }
    colInk[idx] = ink;

    let minY = Infinity;
    let maxY = -Infinity;
    for (let py = fullTop; py <= fullBot; py++) {
      const a = imgData[(py * canvasW + px) * 4 + 3];
      if (a > 40) {
        if (py < minY) minY = py;
        if (py > maxY) maxY = py;
      }
    }
    colMinY[idx] = minY;
    colMaxY[idx] = maxY;

    if (ink > 0.18 || minY < Infinity) {
      if (firstInkCol === -1) firstInkCol = idx;
      lastInkCol = idx;
      if (ink > 0.18) activeCols++;
    }
  }

  if (firstInkCol === -1 || lastInkCol <= firstInkCol) return null;

  const inkLeft = vb.minX + (pxLeft + firstInkCol) / scale;
  const inkRight = vb.minX + (pxLeft + lastInkCol) / scale;
  const inkActiveWidth = Math.max(6, activeCols / scale);

  // Extract continuous low/zero-ink valleys between [firstInkCol .. lastInkCol]
  const valleys: InkValleyCandidate[] = [];
  let inGap = false;
  let gapStart = 0;
  let gapMinInk = Infinity;
  let gapMinCol = 0;

  for (let idx = firstInkCol; idx <= lastInkCol; idx++) {
    const isLowInk = colInk[idx] <= 0.18;
    if (isLowInk) {
      if (!inGap) {
        inGap = true;
        gapStart = idx;
        gapMinInk = colInk[idx];
        gapMinCol = idx;
      } else if (colInk[idx] < gapMinInk) {
        gapMinInk = colInk[idx];
        gapMinCol = idx;
      }
    } else if (inGap) {
      const gapWidthPx = idx - gapStart;
      const gapCenterPx = colInk[gapMinCol] === 0 ? (gapStart + idx - 1) / 2 : gapMinCol;
      const centerSvgX = vb.minX + (pxLeft + gapCenterPx) / scale;
      if (centerSvgX > inkLeft + 2.5 && centerSvgX < inkRight - 2.5) {
        valleys.push({
          centerSvgX,
          gapWidthSvg: gapWidthPx / scale,
          minInk: gapMinInk,
        });
      }
      inGap = false;
    }
  }

  return {
    rect,
    inkLeft,
    inkRight,
    inkActiveWidth,
    pxLeft,
    pxRight,
    pxTop: fullTop,
    pxBot: fullBot,
    colInk,
    colMinY,
    colMaxY,
    valleys,
  };
}

/**
 * Optimal 1D DP alignment between K words on a single line and real vector/ink valleys,
 * strongly preferring genuine wide inter-word spaces over narrow intra-word non-connector gaps.
 */
function alignLineWordsByDp(
  scan: LineInkScan,
  wordWeights: number[],
  vb: SvgViewBox,
  scale: number
): Array<{leftX: number; rightX: number; minY: number; maxY: number}> {
  const m = wordWeights.length;
  const lineRight = scan.inkRight;
  const lineLeft = scan.inkLeft;
  const span = Math.max(8, lineRight - lineLeft);

  const buildWordBoundsFromCuts = (cutsDesc: number[]) => {
    const out: Array<{leftX: number; rightX: number; minY: number; maxY: number}> = [];
    for (let k = 0; k < m; k++) {
      const rawR = cutsDesc[k];
      const rawL = cutsDesc[k + 1];
      const colStart = Math.max(0, Math.floor((rawL - vb.minX) * scale) - scan.pxLeft);
      const colEnd = Math.min(scan.colInk.length - 1, Math.ceil((rawR - vb.minX) * scale) - scan.pxLeft);

      let tightL = -1;
      let tightR = -1;
      let minPy = Infinity;
      let maxPy = -Infinity;

      for (let c = colStart; c <= colEnd; c++) {
        if (scan.colMinY[c] < Infinity) {
          if (tightL === -1) tightL = c;
          tightR = c;
          if (scan.colMinY[c] < minPy) minPy = scan.colMinY[c];
          if (scan.colMaxY[c] > maxPy) maxPy = scan.colMaxY[c];
        }
      }

      const finalL = tightL !== -1 ? vb.minX + (scan.pxLeft + tightL) / scale : rawL;
      const finalR = tightR !== -1 && tightR >= tightL ? vb.minX + (scan.pxLeft + tightR + 1) / scale : rawR;
      const minY =
        minPy < Infinity && maxPy > minPy + 4
          ? vb.minY + minPy / scale
          : scan.rect.y + Math.min(2.0, scan.rect.height * 0.08);
      const maxY =
        minPy < Infinity && maxPy > minPy + 4
          ? vb.minY + maxPy / scale
          : scan.rect.y + scan.rect.height - Math.min(2.0, scan.rect.height * 0.08);

      out.push({
        leftX: finalL,
        rightX: Math.max(finalL + 5, finalR),
        minY,
        maxY: Math.max(minY + 8, maxY),
      });
    }
    return out;
  };

  if (m === 1) {
    return buildWordBoundsFromCuts([lineRight, lineLeft]);
  }

  const totalW = wordWeights.reduce((s, w) => s + w, 0);
  const numCuts = m - 1;
  const avgSpan = span / m;

  // Expected RTL cut positions (descending X)
  const expectedCuts: number[] = [];
  let cumW = 0;
  for (let k = 0; k < numCuts; k++) {
    cumW += wordWeights[k];
    expectedCuts.push(lineRight - (cumW / Math.max(0.1, totalW)) * span);
  }

  // Candidate cut pool sorted strictly RTL (descending centerSvgX)
  const candMap = new Map<number, InkValleyCandidate>();
  for (const v of scan.valleys) {
    const key = Math.round(v.centerSvgX * 2);
    const prev = candMap.get(key);
    if (!prev || v.gapWidthSvg > prev.gapWidthSvg) {
      candMap.set(key, v);
    }
  }
  // Always ensure fallback proportional anchors exist if calligraphy has tight glyphs
  for (const expX of expectedCuts) {
    const key = Math.round(expX * 2);
    if (!candMap.has(key)) {
      const px = Math.round((expX - vb.minX) * scale) - scan.pxLeft;
      const clampedIdx = Math.max(0, Math.min(scan.colInk.length - 1, px));
      candMap.set(key, {
        centerSvgX: expX,
        gapWidthSvg: scan.colInk[clampedIdx] <= 0.18 ? 0.6 : 0.0,
        minInk: scan.colInk[clampedIdx],
      });
    }
  }

  const cands = Array.from(candMap.values()).sort((a, b) => b.centerSvgX - a.centerSvgX);
  if (cands.length < numCuts) {
    return buildWordBoundsFromCuts([lineRight, ...expectedCuts, lineLeft]);
  }

  // DP: dp[k][j] = min cost choosing cut k (0..numCuts-1) at candidate j
  const C = cands.length;
  const dp = Array.from({length: numCuts}, () => new Float64Array(C).fill(Infinity));
  const parent = Array.from({length: numCuts}, () => new Int32Array(C).fill(-1));

  const candCost = (k: number, j: number): number => {
    const c = cands[j];
    const distNorm = Math.abs(c.centerSvgX - expectedCuts[k]) / Math.max(8, avgSpan);
    const posPenalty = distNorm * distNorm * 1.45;
    // Reward true wide inter-word spaces strongly vs tiny intra-word connector gaps
    const gapBonus = -Math.min(4.2, c.gapWidthSvg) * 1.6;
    const inkPenalty = c.minInk * 4.5;
    return posPenalty + gapBonus + inkPenalty;
  };

  for (let j = 0; j < C; j++) {
    // First word must have meaningful width (>= 4 SVG units)
    if (lineRight - cands[j].centerSvgX < 4) continue;
    dp[0][j] = candCost(0, j);
  }

  for (let k = 1; k < numCuts; k++) {
    for (let j = k; j < C; j++) {
      if (k === numCuts - 1 && cands[j].centerSvgX - lineLeft < 4) continue;
      const base = candCost(k, j);
      for (let prevJ = k - 1; prevJ < j; prevJ++) {
        if (!Number.isFinite(dp[k - 1][prevJ])) continue;
        const segW = cands[prevJ].centerSvgX - cands[j].centerSvgX;
        if (segW < 4.5) continue;
        const cost = dp[k - 1][prevJ] + base;
        if (cost < dp[k][j]) {
          dp[k][j] = cost;
          parent[k][j] = prevJ;
        }
      }
    }
  }

  let bestLast = -1;
  let bestTotal = Infinity;
  for (let j = numCuts - 1; j < C; j++) {
    if (dp[numCuts - 1][j] < bestTotal) {
      bestTotal = dp[numCuts - 1][j];
      bestLast = j;
    }
  }

  if (bestLast === -1) {
    return buildWordBoundsFromCuts([lineRight, ...expectedCuts, lineLeft]);
  }

  const chosenCuts = new Array<number>(numCuts);
  let cur = bestLast;
  for (let k = numCuts - 1; k >= 0; k--) {
    chosenCuts[k] = cands[cur].centerSvgX;
    cur = parent[k][cur];
  }

  return buildWordBoundsFromCuts([lineRight, ...chosenCuts, lineLeft]);
}

/**
 * Refines every word's bounding rectangle directly against the rendered SVG calligraphic ink:
 * - Splits tall multi-line polygons (Pages 1-2) via real horizontal ink valleys
 * - Balances multi-line Ayahs by true measured line ink widths
 * - Aligns every word cut via 1D Dynamic Programming toward genuine wide inter-word spaces
 * - Hugs each word vertically & horizontally around its actual calligraphic strokes.
 */
export async function refinePageWordLayoutWithSvgInk(
  payload: MushafPagePayload,
  estimated: PageWordLayout
): Promise<PageWordLayout> {
  if (
    typeof document === 'undefined' ||
    typeof Image === 'undefined' ||
    estimated.words.length === 0
  ) {
    return estimated;
  }

  const cacheKey = `${payload.edition ?? 'clean'}:${payload.page}:${payload.sha256Svg || estimated.words.length}`;
  const hit = inkRefinedCache.get(cacheKey);
  if (hit) return hit;

  const vb = estimated.viewBox;
  const scale = 2.5;
  const canvasW = Math.max(120, Math.round(vb.width * scale));
  const canvasH = Math.max(180, Math.round(vb.height * scale));

  // Render pure calligraphic ink (<g id="content">) with #ayah_markers and .ayahPolygon hidden
  let cleanSvg = payload.svg.replace(
    /viewBox="[^"]+"/,
    `viewBox="${formatViewBoxString(vb)}" width="${canvasW}" height="${canvasH}"`
  );
  cleanSvg = cleanSvg.replace(
    /<svg\b([^>]*)>/,
    '<svg$1><style>#ayah_markers,.ayahPolygon{display:none!important}path{fill:#000!important}</style>'
  );

  const blob = new Blob([cleanSvg], {type: 'image/svg+xml;charset=utf-8'});
  const blobUrl = URL.createObjectURL(blob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = (err) => reject(err);
      el.src = blobUrl;
    });

    const canvas = document.createElement('canvas');
    canvas.width = canvasW;
    canvas.height = canvasH;
    const ctx = canvas.getContext('2d', {willReadFrequently: true});
    if (!ctx) return estimated;

    ctx.clearRect(0, 0, canvasW, canvasH);
    ctx.drawImage(img, 0, 0, canvasW, canvasH);
    const imgData = ctx.getImageData(0, 0, canvasW, canvasH).data;

    // Group estimated words by Ayah so we re-split lines & word cuts holistically per Ayah
    const wordsByAyah = new Map<string, MushafWordBox[]>();
    for (const w of estimated.words) {
      const list = wordsByAyah.get(w.ayahKey);
      if (list) list.push(w);
      else wordsByAyah.set(w.ayahKey, [w]);
    }

    const ayahMetaByKey = new Map<string, RawAyahEntry>();
    for (const a of payload.ayahs) {
      ayahMetaByKey.set(`${a.surahNumber}:${a.ayahNumber}`, a);
    }

    const refinedWords: MushafWordBox[] = [];

    for (const [ayahKey, ayahWords] of wordsByAyah.entries()) {
      const rawAyah = ayahMetaByKey.get(ayahKey);
      if (!rawAyah) {
        refinedWords.push(...ayahWords);
        continue;
      }

      const rawPolyRects = getAyahGlassRects(rawAyah.polygon).sort((a, b) => a.y - b.y);
      const visualLineRects: AyahGlassRect[] = [];
      for (const r of rawPolyRects) {
        if (r.height > 44) {
          visualLineRects.push(...splitTallRectByRowInk(r, vb, scale, imgData, canvasW, canvasH));
        } else {
          visualLineRects.push(r);
        }
      }

      const trimmedLines = visualLineRects.map((rect, idx) =>
        idx === visualLineRects.length - 1 ? trimMedallionFromFinalRect(rawAyah, rect) : rect
      );

      const lineScans = trimmedLines
        .map((lr, idx) => {
          const scan = scanLineInkProfile(lr, vb, scale, imgData, canvasW, canvasH);
          return scan ? {scan, fullRect: visualLineRects[idx] ?? lr} : null;
        })
        .filter((s): s is {scan: LineInkScan; fullRect: AyahGlassRect} => s !== null);

      if (lineScans.length === 0) {
        refinedWords.push(...ayahWords);
        continue;
      }

      const weights = ayahWords.map((w) => estimateArabicWordWeight(w.text));
      // Allocate words across lines using REAL measured active ink width on each line
      const lineBuckets = distributeWordsAcrossLines(
        weights,
        lineScans.map((s) => s.scan.inkActiveWidth)
      );

      for (let l = 0; l < lineScans.length; l++) {
        const indices = lineBuckets[l];
        if (indices.length === 0) continue;

        const {scan, fullRect} = lineScans[l];
        const subWeights = indices.map((idx) => weights[idx]);
        const boxes = alignLineWordsByDp(scan, subWeights, vb, scale);

        for (let k = 0; k < indices.length; k++) {
          const orig = ayahWords[indices[k]];
          const b = boxes[k];
          const padX = 0.9;
          const padY = 0.8;
          const boxH = Math.max(9, b.maxY - b.minY + padY * 2);

          refinedWords.push({
            ...orig,
            globalWordIndex: refinedWords.length,
            lineIndexInAyah: l,
            rect: {
              x: Math.max(vb.minX, b.leftX - padX),
              y: Math.max(vb.minY, b.minY - padY),
              width: Math.max(7, b.rightX - b.leftX + padX * 2),
              height: boxH,
              rx: Math.min(8, boxH * 0.34),
            },
            lineRect: scan.rect,
            fullLineRect: fullRect,
          });
        }
      }
    }

    const result: PageWordLayout = {
      page: payload.page,
      viewBox: vb,
      words: refinedWords,
      refinedByInk: true,
    };
    putCache(cacheKey, result);
    return result;
  } catch {
    return estimated;
  } finally {
    URL.revokeObjectURL(blobUrl);
  }
}
