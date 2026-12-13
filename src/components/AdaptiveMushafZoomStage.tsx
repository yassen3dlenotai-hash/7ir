import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import {getAppStrings, type AppStrings} from '../lib/i18n';
import {LONG_PRESS_DURATION_MS, TAP_MOVE_TOLERANCE_PX} from '../lib/gestureEngine';
import type {MushafWordBox} from '../lib/mushafWordLayout';
import type {PerformanceProfile} from '../lib/performanceProfile';
import {
  computeVectorRtlReflowRows,
  loadSegmentedPageVectors,
  type MushafVectorSegment,
  type SegmentedMushafPage,
} from '../lib/vectorMushafSegmentation';
import {
  toArabicIndic,
  type MushafEditionId,
  type MushafThemeConfig,
  type RawAyahEntry,
} from '../types/mushaf';
import {AyahMiniActions} from './AyahMiniActions';

interface Props {
  initialPage: number;
  jumpRequest?: {page: number; seq: number} | null;
  theme: MushafThemeConfig;
  mushafEdition: MushafEditionId;
  zoom: number;
  performanceProfile: PerformanceProfile;
  uiVisible?: boolean;
  highlightedAyah: RawAyahEntry | null;
  highlightedAyahPage?: number;
  contextMenuAyah: RawAyahEntry | null;
  contextMenuPage?: number;
  tasmeeMode?: boolean;
  tasmeeTargetRange?: {surahNumber: number; startAyah: number; endAyah: number} | null;
  revealedWordMaxByAyah?: Record<string, number>;
  revealedAyahKeys?: Set<string>;
  errorAyahKeys?: Set<string>;
  recitedAyahKeys?: Set<string>;
  activeAyahKey?: string;
  trackedWord?: MushafWordBox | null;
  strings?: AppStrings;
  onZoomChange: (zoom: number) => void;
  onActivePageChange?: (page: number) => void;
  onQuickTapAyah: (ayah: RawAyahEntry | null) => void;
  onLongPressAyah: (ayah: RawAyahEntry, page: number) => void;
  onSaveBookmark: (ayah: RawAyahEntry, page: number) => void;
  onOpenTafsir: (ayah: RawAyahEntry, page: number) => void;
  onCopyAyah?: (ayah: RawAyahEntry, page: number) => void;
}

function measureDockReservedHeight(uiVisible: boolean): number {
  if (typeof window === 'undefined') return 96;
  if (!uiVisible) {
    return 16;
  }
  const dockEl = document.querySelector<HTMLElement>('[data-bottom-dock="true"]');
  const blurEl = document.querySelector<HTMLElement>('[data-bottom-blur="true"]');
  const dockWrapperEl = document.querySelector<HTMLElement>('[data-bottom-dock-wrapper="true"]');

  let topY = window.innerHeight;
  let found = false;

  if (dockEl) {
    const rect = dockEl.getBoundingClientRect();
    if (rect.height > 0 && rect.top > 0) {
      topY = Math.min(topY, rect.top);
      found = true;
    }
  }
  if (blurEl) {
    const rect = blurEl.getBoundingClientRect();
    if (rect.height > 0 && rect.top > 0) {
      topY = Math.min(topY, rect.top);
      found = true;
    }
  }
  if (dockWrapperEl && !found) {
    const rect = dockWrapperEl.getBoundingClientRect();
    if (rect.height > 0 && rect.top > 0) {
      topY = Math.min(topY, rect.top);
      found = true;
    }
  }

  if (found && topY < window.innerHeight) {
    const heightFromBottom = window.innerHeight - topY;
    return Math.max(76, Math.min(180, Math.round(heightFromBottom + 10)));
  }

  const isTablet = window.innerWidth >= 640;
  return isTablet ? 96 : 88;
}

const EMPTY_STRING_SET = new Set<string>();
const EMPTY_WORD_REVEAL_MAP: Record<string, number> = {};

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(184, 152, 76, ${alpha})`;
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function clampAdaptiveZoom(z: number): number {
  if (!Number.isFinite(z)) return 1.0;
  return Math.max(1.0, Math.min(4.5, Number(z.toFixed(2))));
}

function isAyahInTasmeeRange(
  surahNumber: number | undefined,
  ayahNumber: number | undefined,
  range: {surahNumber: number; startAyah: number; endAyah: number} | null
): boolean {
  if (!range || !surahNumber || !ayahNumber) return false;
  return (
    surahNumber === range.surahNumber &&
    ayahNumber >= range.startAyah &&
    ayahNumber <= range.endAyah
  );
}

interface PageBlockProps {
  pageNumber: number;
  segmentedPage: SegmentedMushafPage | undefined;
  errorMsg?: string;
  containerWidth: number;
  effectiveZoom: number;
  rowGapPx: number;
  theme: MushafThemeConfig;
  mushafEdition: MushafEditionId;
  isLightMode: boolean;
  isRtl: boolean;
  loadingLabel: string;
  highlightedKey: string | null;
  activeAyahKey?: string;
  trackedWord: MushafWordBox | null;
  tasmeeMode: boolean;
  tasmeeTargetRange: {surahNumber: number; startAyah: number; endAyah: number} | null;
  revealedWordMaxByAyah: Record<string, number>;
  revealedAyahKeys: Set<string>;
  errorAyahKeys: Set<string>;
  recitedAyahKeys: Set<string>;
}

const AdaptiveSegmentedPageBlock = memo(function AdaptiveSegmentedPageBlock({
  pageNumber,
  segmentedPage,
  errorMsg,
  containerWidth,
  effectiveZoom,
  rowGapPx,
  theme,
  mushafEdition,
  isLightMode,
  isRtl,
  loadingLabel,
  highlightedKey,
  activeAyahKey,
  trackedWord,
  tasmeeMode,
  tasmeeTargetRange,
  revealedWordMaxByAyah,
  revealedAyahKeys,
  errorAyahKeys,
  recitedAyahKeys,
}: PageBlockProps) {
  const reflowRows = useMemo(() => {
    if (!segmentedPage) return [];
    const baseLineHeightPx = containerWidth < 460 ? 34 : 40;
    return computeVectorRtlReflowRows({
      segments: segmentedPage.segments,
      referenceLineHeightUnits: segmentedPage.referenceLineHeightUnits,
      maxLineHeightUnits: segmentedPage.maxLineHeightUnits,
      containerWidthPx: containerWidth,
      zoom: effectiveZoom,
      baseLineHeightPx,
    });
  }, [segmentedPage, containerWidth, effectiveZoom]);

  const fmtNum = (n: number) => (isRtl ? toArabicIndic(n) : String(n));

  return (
    <section
      data-adaptive-page={pageNumber}
      className="w-full flex flex-col"
      style={{gap: `${rowGapPx}px`}}
    >
      {!segmentedPage && !errorMsg && (
        <div className="py-16 flex flex-col items-center justify-center gap-2.5">
          <div
            className="w-7 h-7 rounded-full border-2 border-amber-500/30 border-t-amber-400 animate-spin"
            aria-hidden="true"
          />
          <span className="text-xs font-medium" style={{color: theme.muted}}>
            {loadingLabel} {fmtNum(pageNumber)}
          </span>
        </div>
      )}

      {errorMsg && !segmentedPage && (
        <div className="py-12 text-center text-xs text-red-400">{errorMsg}</div>
      )}

      {reflowRows.map((row) => (
        <div
          key={row.rowIndex}
          dir="rtl"
          style={{
            minHeight: `${Math.max(20, Math.round(row.rowHeightPx))}px`,
          }}
          className={`w-full flex flex-nowrap items-center justify-center ${
            row.isHeader ? 'py-1' : ''
          }`}
        >
          {row.items.map((item) => {
            const seg: MushafVectorSegment = item.segment;
            // Spacing is the exact gap the reflow engine reserved for this item,
            // so every inter-word space on the page is identical — no random gaps.
            const gapPx = item.gapBeforePx;

            const ayahKey = seg.ayahKey;
            const isSelectedAyah = Boolean(ayahKey && highlightedKey === ayahKey);
            const isActiveReciteAyah = Boolean(ayahKey && activeAyahKey === ayahKey);
            const isTrackedWord = Boolean(
              trackedWord &&
                trackedWord.page === pageNumber &&
                seg.kind === 'word' &&
                seg.ayahKey === trackedWord.ayahKey &&
                seg.wordNum !== undefined &&
                seg.wordNum - 1 === trackedWord.wordIndexInAyah
            );
            const isRecitedAyah = Boolean(ayahKey && recitedAyahKeys.has(ayahKey));
            const isErrorAyah = Boolean(ayahKey && errorAyahKeys.has(ayahKey));

            const inTasmeeTarget =
              tasmeeMode &&
              isAyahInTasmeeRange(seg.surahNumber, seg.ayahNumber, tasmeeTargetRange);
            const revealedWordMax =
              ayahKey && ayahKey in revealedWordMaxByAyah
                ? revealedWordMaxByAyah[ayahKey]
                : -1;
            const isWordMasked =
              inTasmeeTarget &&
              seg.kind === 'word' &&
              ayahKey !== undefined &&
              !revealedAyahKeys.has(ayahKey) &&
              (seg.wordNum !== undefined ? seg.wordNum - 1 : 9999) > revealedWordMax;

            let pillBg: string | undefined;
            if (isTrackedWord) {
              pillBg = hexToRgba(theme.highlight, theme.isDark ? 0.34 : 0.28);
            } else if (isSelectedAyah) {
              pillBg = hexToRgba(theme.highlight, theme.isDark ? 0.24 : 0.20);
            } else if (isErrorAyah) {
              pillBg = 'rgba(239, 68, 68, 0.20)';
            } else if (isActiveReciteAyah) {
              pillBg = hexToRgba(theme.highlight, theme.isDark ? 0.14 : 0.12);
            } else if (isRecitedAyah) {
              pillBg = 'rgba(34, 197, 94, 0.12)';
            }

            return (
              <span
                key={seg.id}
                data-ayah-key={seg.ayahKey}
                data-word-key={seg.wordKey}
                data-ayah-page={pageNumber}
                data-segment-kind={seg.kind}
                style={{
                  width: `${item.widthPx.toFixed(2)}px`,
                  height: `${item.heightPx.toFixed(2)}px`,
                  marginInlineStart: gapPx > 0 ? `${gapPx}px` : undefined,
                  backgroundColor: pillBg,
                  borderRadius: pillBg ? '8px' : undefined,
                  opacity: isWordMasked ? 0.08 : 1,
                  filter: isWordMasked && !isLightMode ? 'blur(5px)' : undefined,
                }}
                className={`relative inline-flex items-center justify-center shrink-0 ${
                  seg.kind === 'word' ? 'cursor-pointer' : ''
                }`}
              >
                <svg
                  viewBox={item.viewBox}
                  data-edition={mushafEdition}
                  width={item.widthPx}
                  height={item.heightPx}
                  preserveAspectRatio="xMidYMid meet"
                  className="block w-full h-full overflow-visible pointer-events-none"
                  aria-hidden={seg.kind !== 'word'}
                >
                  <g
                    transform={seg.parentTransformCss}
                    dangerouslySetInnerHTML={{__html: seg.rawMarkup}}
                  />
                </svg>
              </span>
            );
          })}
        </div>
      ))}

      {/* Subtle centered horizontal page separator (zero vertical/side borders) */}
      <div
        aria-hidden="true"
        className="w-full flex items-center justify-center gap-3 pt-4 pb-2 opacity-45"
        style={{color: theme.muted}}
      >
        <span className="h-px w-12" style={{backgroundColor: theme.border}} />
        <span className="text-[11px] font-semibold tabular-nums">{fmtNum(pageNumber)}</span>
        <span className="h-px w-12" style={{backgroundColor: theme.border}} />
      </div>
    </section>
  );
});

/**
 * Automatic Adaptive Vector Mushaf Zoom Stage.
 * - Activates automatically once fingers lift off a pinch-to-zoom gesture.
 * - During active pinch (while fingers touch screen), freezes reflow and scales smoothly via GPU
 *   so calligraphy expands freely beyond screen edges.
 * - The instant BOTH fingers lift, reflows pure SVG paths into center-aligned RTL rows inside screen bounds.
 * - Strictly vertical multi-page scrolling (1..604), zero horizontal page-turn, zero %/arrow overlays, zero side scrollbars.
 */
export const AdaptiveMushafZoomStage = memo(function AdaptiveMushafZoomStage({
  initialPage,
  jumpRequest = null,
  theme,
  mushafEdition,
  zoom,
  performanceProfile,
  uiVisible = true,
  highlightedAyah,
  highlightedAyahPage,
  contextMenuAyah,
  contextMenuPage,
  tasmeeMode = false,
  tasmeeTargetRange = null,
  revealedWordMaxByAyah = EMPTY_WORD_REVEAL_MAP,
  revealedAyahKeys = EMPTY_STRING_SET,
  errorAyahKeys = EMPTY_STRING_SET,
  recitedAyahKeys = EMPTY_STRING_SET,
  activeAyahKey,
  trackedWord = null,
  strings = getAppStrings('ar'),
  onZoomChange,
  onActivePageChange,
  onQuickTapAyah,
  onLongPressAyah,
  onSaveBookmark,
  onOpenTafsir,
  onCopyAyah,
}: Props) {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const contentWrapRef = useRef<HTMLDivElement | null>(null);
  const [containerWidth, setContainerWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? Math.max(260, window.innerWidth - 32) : 358
  );

  const isLightMode = performanceProfile === 'light';
  const maxWindowPages = isLightMode ? 4 : 6;
  const effectiveZoom = clampAdaptiveZoom(zoom);
  const isRtl = strings.dir === 'rtl';

  // Dynamic Liquid Glass dock clearance: the scroll canvas always spans the full
  // height so real Mushaf words flow behind the 100% transparent glass dock.
  // The measured value is used ONLY as end-of-scroll padding, never as an opaque
  // reserved region, so the glass reflects the true Mushaf background.
  const [dockClearancePx, setDockClearancePx] = useState<number>(() =>
    measureDockReservedHeight(uiVisible)
  );

  useLayoutEffect(() => {
    const updateInsets = () => {
      setDockClearancePx(measureDockReservedHeight(uiVisible));
    };

    updateInsets();
    window.addEventListener('resize', updateInsets, {passive: true});

    const dockEl = document.querySelector('[data-bottom-dock="true"]');
    const blurEl = document.querySelector('[data-bottom-blur="true"]');
    const dockWrapEl = document.querySelector('[data-bottom-dock-wrapper="true"]');
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => {
        updateInsets();
      });
      if (dockEl) ro.observe(dockEl);
      if (blurEl) ro.observe(blurEl);
      if (dockWrapEl) ro.observe(dockWrapEl);
    }

    return () => {
      window.removeEventListener('resize', updateInsets);
      ro?.disconnect();
    };
  }, [uiVisible]);

  const [windowRange, setWindowRange] = useState<{start: number; end: number}>(() => ({
    start: Math.max(1, initialPage - 1),
    end: Math.min(604, initialPage + 1),
  }));
  const [activePage, setActivePage] = useState<number>(initialPage);
  const [loadedSegments, setLoadedSegments] = useState<Record<number, SegmentedMushafPage>>({});
  const [pageErrors, setPageErrors] = useState<Record<number, string>>({});
  const [livePinch, setLivePinch] = useState<{
    scale: number;
    tx: number;
    ty: number;
    originX: number;
    originY: number;
  } | null>(null);
  const [menuPosition, setMenuPosition] = useState<{
    x: number;
    y: number;
    placement: 'above' | 'below';
  } | null>(null);

  const activePageRef = useRef(activePage);
  const windowRangeRef = useRef(windowRange);
  const effectiveZoomRef = useRef(effectiveZoom);
  const loadedSegmentsRef = useRef(loadedSegments);
  const onZoomChangeRef = useRef(onZoomChange);
  const onActivePageChangeRef = useRef(onActivePageChange);
  activePageRef.current = activePage;
  windowRangeRef.current = windowRange;
  effectiveZoomRef.current = effectiveZoom;
  loadedSegmentsRef.current = loadedSegments;
  onZoomChangeRef.current = onZoomChange;
  onActivePageChangeRef.current = onActivePageChange;

  // Reset loaded segments when switching Mushaf edition (Clean <-> Tajweed)
  useEffect(() => {
    setLoadedSegments({});
    setPageErrors({});
  }, [mushafEdition]);

  // Anchor stabilizer keeps visible reading page/Ayah rock-solid across async page loads, prepends & zoom reflows
  const stableAnchorRef = useRef<{
    type: 'page' | 'ayah';
    page: number;
    ayahKey?: string;
    offsetInScroller: number;
    stickyUntilPrevPagesLoaded?: boolean;
  } | null>({
    type: 'page',
    page: initialPage,
    offsetInScroller: 0,
    stickyUntilPrevPagesLoaded: initialPage > 1,
  });

  // Measure container inner width accurately
  useLayoutEffect(() => {
    const el = contentWrapRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth;
      if (w > 100) setContainerWidth(w);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure, {passive: true});
      return () => window.removeEventListener('resize', measure);
    }
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const windowPages = useMemo(() => {
    const pages: number[] = [];
    for (let p = windowRange.start; p <= windowRange.end; p++) {
      pages.push(p);
    }
    return pages;
  }, [windowRange.start, windowRange.end]);

  // Fetch visible window pages (+ silent lookahead prefetch)
  const inFlightPagesRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    let active = true;
    const prefetchList = [...windowPages];
    if (windowRange.start > 1) prefetchList.push(windowRange.start - 1);
    if (windowRange.end < 604) prefetchList.push(windowRange.end + 1);

    for (const p of prefetchList) {
      const key = `${mushafEdition}:${p}`;
      if (loadedSegmentsRef.current[p] || inFlightPagesRef.current.has(key)) continue;
      inFlightPagesRef.current.add(key);
      loadSegmentedPageVectors(p, mushafEdition)
        .then((seg) => {
          inFlightPagesRef.current.delete(key);
          if (!active) return;
          setLoadedSegments((prev) => {
            if (prev[p] === seg) return prev;
            const next: Record<number, SegmentedMushafPage> = {...prev, [p]: seg};
            for (const kStr of Object.keys(next)) {
              const k = Number(kStr);
              if (k < windowRangeRef.current.start - 2 || k > windowRangeRef.current.end + 2) {
                delete next[k];
              }
            }
            return next;
          });
        })
        .catch((err) => {
          inFlightPagesRef.current.delete(key);
          if (!active) return;
          if (p >= windowRangeRef.current.start && p <= windowRangeRef.current.end) {
            setPageErrors((prev) => ({
              ...prev,
              [p]: err instanceof Error ? err.message : 'تعذر تحميل الصفحة',
            }));
          }
        });
    }

    return () => {
      active = false;
    };
  }, [windowPages, windowRange.start, windowRange.end, mushafEdition]);

  // Apply explicit Bookmark / Search jump requests seamlessly
  useEffect(() => {
    if (!jumpRequest) return;
    const p = Math.max(1, Math.min(604, jumpRequest.page));
    stableAnchorRef.current = {
      type: 'page',
      page: p,
      offsetInScroller: 0,
      stickyUntilPrevPagesLoaded: p > 1,
    };
    setActivePage(p);
    onActivePageChangeRef.current?.(p);
    setWindowRange({
      start: Math.max(1, p - 1),
      end: Math.min(604, p + 1),
    });
  }, [jumpRequest]);

  // Synchronously maintain exact scroll anchor across window prepends, async page loads, and reflow zoom
  useLayoutEffect(() => {
    const anchor = stableAnchorRef.current;
    const scroller = scrollContainerRef.current;
    if (!anchor || !scroller || livePinch) return;

    let targetEl: HTMLElement | null = null;
    if (anchor.type === 'ayah' && anchor.ayahKey) {
      targetEl = scroller.querySelector<HTMLElement>(
        `[data-adaptive-page="${anchor.page}"] [data-ayah-key="${anchor.ayahKey}"]`
      );
    }
    if (!targetEl) {
      targetEl = scroller.querySelector<HTMLElement>(`[data-adaptive-page="${anchor.page}"]`);
    }

    if (targetEl) {
      const sRect = scroller.getBoundingClientRect();
      const tRect = targetEl.getBoundingClientRect();
      const currentTopInScroller = tRect.top - sRect.top;
      const delta = currentTopInScroller - anchor.offsetInScroller;
      if (Math.abs(delta) > 1.5) {
        scroller.scrollTop = Math.max(0, scroller.scrollTop + delta);
      }
    }

    if (anchor.stickyUntilPrevPagesLoaded) {
      let allPrevReady = true;
      for (let p = windowRange.start; p < anchor.page; p++) {
        if (!loadedSegments[p] && !pageErrors[p]) {
          allPrevReady = false;
          break;
        }
      }
      if (allPrevReady && loadedSegments[anchor.page]) {
        stableAnchorRef.current = null;
      }
    } else {
      stableAnchorRef.current = null;
    }
  }, [windowRange.start, windowRange.end, loadedSegments, pageErrors, effectiveZoom, containerWidth, livePinch]);

  const captureReadingAnchorNearY = useCallback((clientY?: number) => {
    const scroller = scrollContainerRef.current;
    if (!scroller) return;
    const sRect = scroller.getBoundingClientRect();
    const probeY = clientY ?? sRect.top + Math.min(180, sRect.height * 0.28);
    const wordEls = scroller.querySelectorAll<HTMLElement>('[data-ayah-key][data-ayah-page]');
    for (let i = 0; i < wordEls.length; i++) {
      const el = wordEls[i];
      const r = el.getBoundingClientRect();
      if (r.bottom >= probeY) {
        const pageNum = Number.parseInt(el.dataset.ayahPage ?? '', 10);
        const ayahKey = el.dataset.ayahKey;
        if (Number.isFinite(pageNum) && ayahKey) {
          stableAnchorRef.current = {
            type: 'ayah',
            page: pageNum,
            ayahKey,
            offsetInScroller: r.top - sRect.top,
          };
          return;
        }
      }
    }
    const pageEl = scroller.querySelector<HTMLElement>(
      `[data-adaptive-page="${activePageRef.current}"]`
    );
    if (pageEl) {
      stableAnchorRef.current = {
        type: 'page',
        page: activePageRef.current,
        offsetInScroller: pageEl.getBoundingClientRect().top - sRect.top,
      };
    }
  }, []);

  // Track vertical scrolling across pages (strictly vertical; zero horizontal flip)
  const handleScroll = useCallback(() => {
    const scroller = scrollContainerRef.current;
    if (!scroller || livePinch) return;

    const sRect = scroller.getBoundingClientRect();
    const probeY = sRect.top + Math.min(160, sRect.height * 0.25);
    const pageEls = scroller.querySelectorAll<HTMLElement>('[data-adaptive-page]');
    let detectedPage = activePageRef.current;

    for (let i = 0; i < pageEls.length; i++) {
      const el = pageEls[i];
      const r = el.getBoundingClientRect();
      const pNum = Number.parseInt(el.dataset.adaptivePage ?? '', 10);
      if (!Number.isFinite(pNum)) continue;
      if (r.top <= probeY && r.bottom >= probeY) {
        detectedPage = pNum;
        break;
      }
      if (r.top > probeY) {
        detectedPage = pNum;
        break;
      }
      detectedPage = pNum;
    }

    if (detectedPage !== activePageRef.current) {
      activePageRef.current = detectedPage;
      setActivePage(detectedPage);
      onActivePageChangeRef.current?.(detectedPage);
    }

    // Dynamically extend / slide page window smoothly as user scrolls vertically
    const curRange = windowRangeRef.current;
    const distFromBottom = scroller.scrollHeight - (scroller.scrollTop + scroller.clientHeight);
    if (distFromBottom < 620 && curRange.end < 604) {
      const nextEnd = Math.min(604, curRange.end + 1);
      const nextStart =
        nextEnd - curRange.start + 1 > maxWindowPages
          ? nextEnd - maxWindowPages + 1
          : curRange.start;
      if (nextStart !== curRange.start) {
        captureReadingAnchorNearY();
      }
      setWindowRange({start: nextStart, end: nextEnd});
      return;
    }

    if (scroller.scrollTop < 480 && curRange.start > 1) {
      const nextStart = Math.max(1, curRange.start - 1);
      const nextEnd =
        curRange.end - nextStart + 1 > maxWindowPages
          ? nextStart + maxWindowPages - 1
          : curRange.end;
      captureReadingAnchorNearY();
      setWindowRange({start: nextStart, end: nextEnd});
    }
  }, [livePinch, maxWindowPages, captureReadingAnchorNearY]);

  // Native non-passive Pinch-to-Zoom & Ctrl+Wheel inside Adaptive Stage:
  // While fingers stay on screen -> live GPU scale overflowing edges (NO reflow!).
  // Instant BOTH fingers lift (touches.length === 0) -> immediate centered RTL reflow!
  const pinchSessionRef = useRef<{
    active: boolean;
    scaleActive: boolean;
    startDist: number;
    startMidX: number;
    startMidY: number;
    lastMidX: number;
    lastMidY: number;
    originX: number;
    originY: number;
    baseZoom: number;
    currentRatio: number;
  } | null>(null);
  const wheelSessionRef = useRef<{
    active: boolean;
    baseZoom: number;
    currentRatio: number;
    originX: number;
    originY: number;
    cursorY: number;
    timerId: number | null;
  } | null>(null);

  const longPressTimerRef = useRef<number | null>(null);
  const pressOriginRef = useRef<{
    x: number;
    y: number;
    page: number;
    ayah: RawAyahEntry | null;
    longPressed: boolean;
  } | null>(null);
  const lastTapRef = useRef<{time: number; x: number; y: number} | null>(null);
  const pendingTapTimerRef = useRef<number | null>(null);

  const clearLongPress = useCallback(() => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    const scroller = scrollContainerRef.current;
    if (!scroller) return;

    const getPair = (touches: TouchList) => {
      const t1 = touches[0];
      const t2 = touches[1];
      return {
        dist: Math.max(12, Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY)),
        midX: (t1.clientX + t2.clientX) / 2,
        midY: (t1.clientY + t2.clientY) / 2,
      };
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length < 2) return;
      e.preventDefault();
      // Synchronously forbid the browser from claiming the gesture (pan/zoom).
      // The React `touchAction` state is async; this DOM write closes the race
      // window where the browser could take over mid-pinch and fire touchcancel
      // while fingers are still on screen.
      if (scrollContainerRef.current) {
        scrollContainerRef.current.style.touchAction = 'none';
      }
      clearLongPress();
      pressOriginRef.current = null;
      if (pendingTapTimerRef.current !== null) {
        window.clearTimeout(pendingTapTimerRef.current);
        pendingTapTimerRef.current = null;
      }
      lastTapRef.current = null;

      const pair = getPair(e.touches);
      const wrapRect = contentWrapRef.current?.getBoundingClientRect();
      const existing = pinchSessionRef.current;

      if (existing && existing.active) {
        // User lifted 1 finger briefly and put 2nd finger back before lifting both
        const curEffectiveRatio = existing.currentRatio;
        const originX = wrapRect ? pair.midX - wrapRect.left : 180;
        const originY = wrapRect ? pair.midY - wrapRect.top : 240;
        pinchSessionRef.current = {
          active: true,
          scaleActive: true,
          startDist: pair.dist / Math.max(0.4, curEffectiveRatio),
          startMidX: pair.midX,
          startMidY: pair.midY,
          lastMidX: pair.midX,
          lastMidY: pair.midY,
          originX: existing.originX || originX,
          originY: existing.originY || originY,
          baseZoom: existing.baseZoom,
          currentRatio: curEffectiveRatio,
        };
      } else {
        const originX = wrapRect ? pair.midX - wrapRect.left : 180;
        const originY = wrapRect ? pair.midY - wrapRect.top : 240;
        pinchSessionRef.current = {
          active: true,
          scaleActive: true,
          startDist: pair.dist,
          startMidX: pair.midX,
          startMidY: pair.midY,
          lastMidX: pair.midX,
          lastMidY: pair.midY,
          originX,
          originY,
          baseZoom: effectiveZoomRef.current,
          currentRatio: 1,
        };
        setLivePinch({scale: 1, tx: 0, ty: 0, originX, originY});
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      const session = pinchSessionRef.current;
      if (!session || !session.active) return;
      if (session.scaleActive && e.touches.length >= 2) {
        e.preventDefault();
        const pair = getPair(e.touches);
        const minRatio = 0.65 / Math.max(1, session.baseZoom);
        const maxRatio = 5.0 / Math.max(1, session.baseZoom);
        const ratio = Math.max(minRatio, Math.min(maxRatio, pair.dist / session.startDist));
        const tx = pair.midX - session.startMidX;
        const ty = pair.midY - session.startMidY;

        session.currentRatio = ratio;
        session.lastMidX = pair.midX;
        session.lastMidY = pair.midY;

        setLivePinch({
          scale: ratio,
          tx,
          ty,
          originX: session.originX,
          originY: session.originY,
        });
      } else if (e.touches.length === 1) {
        // 1 finger remains from pinch: block scroll/reflow until BOTH fingers are lifted off screen
        e.preventDefault();
      }
    };

    // Finalize the adaptive reflow. Called ONLY from a genuine `touchend`:
    // `touchcancel` never triggers a reflow because the browser fires it while
    // the fingers may still be physically on the screen (gesture takeover).
    const finalizePinchSession = (session: NonNullable<typeof pinchSessionRef.current>) => {
      const targetZoom = clampAdaptiveZoom(session.baseZoom * session.currentRatio);
      const midY = session.lastMidY;
      pinchSessionRef.current = null;
      if (scrollContainerRef.current) {
        scrollContainerRef.current.style.touchAction = 'pan-y';
      }
      captureReadingAnchorNearY(midY);
      setLivePinch(null);
      // Zoom-out back to 100% reverts to the normal horizontal page-flip stage.
      onZoomChangeRef.current(targetZoom <= 1.04 ? 1.0 : targetZoom);
    };

    const onTouchEnd = (e: TouchEvent) => {
      const session = pinchSessionRef.current;
      if (!session || !session.active) return;

      if (e.touches.length < 2) {
        session.scaleActive = false;
      }

      // Trigger adaptive reflow ONLY when ALL fingers are genuinely lifted
      // (touchend with zero remaining touches — never touchcancel).
      if (e.touches.length === 0) {
        finalizePinchSession(session);
      }
    };

    // The browser took over the gesture (e.g. a scroll started with the first
    // finger before the second landed). Fingers are still on screen, so the
    // reflow MUST NOT run: freeze safely back to the current zoom layout and
    // let the native gesture proceed. The next pinch starts a fresh session.
    const onTouchCancel = () => {
      if (!pinchSessionRef.current) return;
      pinchSessionRef.current = null;
      if (scrollContainerRef.current) {
        scrollContainerRef.current.style.touchAction = 'pan-y';
      }
      setLivePinch(null);
    };

    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const wrapRect = contentWrapRef.current?.getBoundingClientRect();
      const factor = Math.exp(-e.deltaY * 0.0042);

      let ws = wheelSessionRef.current;
      if (!ws || !ws.active) {
        const originX = wrapRect ? e.clientX - wrapRect.left : 180;
        const originY = wrapRect ? e.clientY - wrapRect.top : 240;
        ws = {
          active: true,
          baseZoom: effectiveZoomRef.current,
          currentRatio: 1,
          originX,
          originY,
          cursorY: e.clientY,
          timerId: null,
        };
        wheelSessionRef.current = ws;
      }

      const minRatio = 0.7 / Math.max(1, ws.baseZoom);
      const maxRatio = 5.0 / Math.max(1, ws.baseZoom);
      ws.currentRatio = Math.max(minRatio, Math.min(maxRatio, ws.currentRatio * factor));
      ws.cursorY = e.clientY;

      setLivePinch({
        scale: ws.currentRatio,
        tx: 0,
        ty: 0,
        originX: ws.originX,
        originY: ws.originY,
      });

      if (ws.timerId !== null) window.clearTimeout(ws.timerId);
      ws.timerId = window.setTimeout(() => {
        const done = wheelSessionRef.current;
        if (!done) return;
        const targetZoom = clampAdaptiveZoom(done.baseZoom * done.currentRatio);
        const cursorY = done.cursorY;
        wheelSessionRef.current = null;
        captureReadingAnchorNearY(cursorY);
        setLivePinch(null);
        onZoomChangeRef.current(targetZoom <= 1.04 ? 1.0 : targetZoom);
      }, 150);
    };

    scroller.addEventListener('touchstart', onTouchStart, {passive: false});
    scroller.addEventListener('touchmove', onTouchMove, {passive: false});
    scroller.addEventListener('touchend', onTouchEnd, {passive: false});
    scroller.addEventListener('touchcancel', onTouchCancel, {passive: false});
    scroller.addEventListener('wheel', onWheel, {passive: false});

    return () => {
      scroller.removeEventListener('touchstart', onTouchStart);
      scroller.removeEventListener('touchmove', onTouchMove);
      scroller.removeEventListener('touchend', onTouchEnd);
      scroller.removeEventListener('touchcancel', onTouchCancel);
      scroller.removeEventListener('wheel', onWheel);
      if (wheelSessionRef.current?.timerId) {
        window.clearTimeout(wheelSessionRef.current.timerId);
      }
      if (pendingTapTimerRef.current !== null) {
        window.clearTimeout(pendingTapTimerRef.current);
      }
    };
  }, [clearLongPress, captureReadingAnchorNearY]);

  // Keep active tracked recitation word smoothly visible during Tilawa tracking
  useEffect(() => {
    if (!trackedWord || !scrollContainerRef.current) return;
    if (trackedWord.page < windowRange.start || trackedWord.page > windowRange.end) {
      stableAnchorRef.current = {
        type: 'page',
        page: trackedWord.page,
        offsetInScroller: 0,
        stickyUntilPrevPagesLoaded: trackedWord.page > 1,
      };
      setActivePage(trackedWord.page);
      onActivePageChangeRef.current?.(trackedWord.page);
      setWindowRange({
        start: Math.max(1, trackedWord.page - 1),
        end: Math.min(604, trackedWord.page + 1),
      });
      return;
    }

    const svgWordKey = `${trackedWord.ayahKey}:${trackedWord.wordIndexInAyah + 1}`;
    const selector = `[data-adaptive-page="${trackedWord.page}"] [data-word-key="${svgWordKey}"]`;
    const target = scrollContainerRef.current.querySelector<HTMLElement>(selector);
    if (!target) return;
    const scroller = scrollContainerRef.current;
    const sRect = scroller.getBoundingClientRect();
    const tRect = target.getBoundingClientRect();
    if (tRect.top < sRect.top + 84 || tRect.bottom > sRect.bottom - 110) {
      target.scrollIntoView({
        block: 'center',
        behavior: isLightMode ? 'auto' : 'smooth',
      });
    }
  }, [trackedWord, windowRange.start, windowRange.end, isLightMode]);

  // Compute floating AyahMiniActions coordinates relative to scroll container viewport
  useLayoutEffect(() => {
    if (!contextMenuAyah || !scrollContainerRef.current) {
      setMenuPosition(null);
      return;
    }
    const targetPage = contextMenuPage ?? activePageRef.current;
    const key = `${contextMenuAyah.surahNumber}:${contextMenuAyah.ayahNumber}`;
    const wordEl = scrollContainerRef.current.querySelector<HTMLElement>(
      `[data-adaptive-page="${targetPage}"] [data-ayah-key="${key}"]`
    );
    if (!wordEl) {
      setMenuPosition(null);
      return;
    }
    const rect = wordEl.getBoundingClientRect();
    const vw = typeof window !== 'undefined' ? window.innerWidth : 390;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 844;
    const x = Math.max(92, Math.min(vw - 92, rect.left + rect.width / 2));
    const placeBelow = rect.top < 110;
    const y = placeBelow
      ? Math.min(vh - 130, rect.bottom + 10)
      : Math.max(64, rect.top - 10);
    setMenuPosition({
      x,
      y,
      placement: placeBelow ? 'below' : 'above',
    });
  }, [contextMenuAyah, contextMenuPage, effectiveZoom, containerWidth, loadedSegments]);

  // Pointer tap, double-tap (quick unzoom to 1.0x), and long-press Ayah menu
  const handlePointerDownStage = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (pinchSessionRef.current?.active) return;
    if ((e.target as HTMLElement | null)?.closest('[data-ayah-menu="true"]')) {
      return;
    }
    const wordEl = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-ayah-key]');
    let ayah: RawAyahEntry | null = null;
    let ayahPage = activePageRef.current;
    if (wordEl?.dataset.ayahKey) {
      const [sStr, aStr] = wordEl.dataset.ayahKey.split(':');
      const surahNumber = Number.parseInt(sStr, 10);
      const ayahNumber = Number.parseInt(aStr, 10);
      const parsedPage = Number.parseInt(wordEl.dataset.ayahPage ?? '', 10);
      if (Number.isFinite(parsedPage)) ayahPage = parsedPage;
      if (Number.isFinite(surahNumber) && Number.isFinite(ayahNumber)) {
        ayah = {surahNumber, ayahNumber, x: 0, y: 0, polygon: ''};
      }
    }
    pressOriginRef.current = {
      x: e.clientX,
      y: e.clientY,
      page: ayahPage,
      ayah,
      longPressed: false,
    };
    clearLongPress();
    if (ayah) {
      longPressTimerRef.current = window.setTimeout(() => {
        if (pressOriginRef.current && !pinchSessionRef.current?.active) {
          pressOriginRef.current.longPressed = true;
          onLongPressAyah(ayah!, pressOriginRef.current.page);
        }
      }, LONG_PRESS_DURATION_MS);
    }
  };

  const handlePointerMoveStage = (e: React.PointerEvent<HTMLDivElement>) => {
    const po = pressOriginRef.current;
    if (!po) return;
    if (Math.hypot(e.clientX - po.x, e.clientY - po.y) > TAP_MOVE_TOLERANCE_PX) {
      clearLongPress();
      pressOriginRef.current = null;
    }
  };

  const handlePointerUpStage = (e: React.PointerEvent<HTMLDivElement>) => {
    clearLongPress();
    const po = pressOriginRef.current;
    pressOriginRef.current = null;
    if (!po || po.longPressed || pinchSessionRef.current?.active) return;
    if (Math.hypot(e.clientX - po.x, e.clientY - po.y) <= TAP_MOVE_TOLERANCE_PX) {
      const now = performance.now();
      const prevTap = lastTapRef.current;
      const isDoubleTap =
        prevTap !== null &&
        now - prevTap.time <= 280 &&
        Math.hypot(e.clientX - prevTap.x, e.clientY - prevTap.y) <= 28;
      if (isDoubleTap) {
        if (pendingTapTimerRef.current !== null) {
          window.clearTimeout(pendingTapTimerRef.current);
          pendingTapTimerRef.current = null;
        }
        lastTapRef.current = null;
        onZoomChange(1.0);
        return;
      }

      lastTapRef.current = {time: now, x: e.clientX, y: e.clientY};
      if (pendingTapTimerRef.current !== null) {
        window.clearTimeout(pendingTapTimerRef.current);
      }
      const tappedAyah = po.ayah;
      pendingTapTimerRef.current = window.setTimeout(() => {
        pendingTapTimerRef.current = null;
        onQuickTapAyah(tappedAyah);
      }, 240);
    }
  };

  const highlightedKey = highlightedAyah
    ? `${highlightedAyah.surahNumber}:${highlightedAyah.ayahNumber}`
    : null;

  const editionCleanClass =
    mushafEdition === 'madinah-clean' ? 'mushaf-edition-clean' : '';

  const inkVars: CSSProperties = {
    ['--mushaf-ink' as string]: theme.ink,
    ['--mushaf-ornament' as string]: theme.ornament,
  };

  const rowGapPx = Math.max(8, Math.round(11 * Math.min(2.4, effectiveZoom)));

  return (
    <div
      className={`relative w-full h-full overflow-hidden select-none ${editionCleanClass}`}
      style={{
        backgroundColor: theme.bg,
        backgroundImage: theme.bgGradient ?? 'none',
        ...inkVars,
      }}
    >
      {/* Exclusively vertical scrolling vector canvas: full-height so real Mushaf words
          stay visible behind the transparent Liquid Glass dock (blur only, no color layer) */}
      <div
        ref={scrollContainerRef}
        dir="rtl"
        onScroll={handleScroll}
        onPointerDown={handlePointerDownStage}
        onPointerMove={handlePointerMoveStage}
        onPointerUp={handlePointerUpStage}
        onPointerCancel={clearLongPress}
        className="absolute top-0 inset-x-0 bottom-0 overflow-y-auto overflow-x-hidden no-scrollbar px-3.5 sm:px-7 pt-14"
        style={{
          paddingBottom: `${dockClearancePx}px`,
          touchAction: livePinch ? 'none' : 'pan-y',
          overscrollBehaviorX: 'none',
        }}
      >
        <div
          ref={contentWrapRef}
          className="mushaf-svg-stage mx-auto w-full max-w-4xl flex flex-col items-center"
          style={{
            gap: `${Math.max(16, rowGapPx * 1.4)}px`,
            transformOrigin: livePinch ? `${livePinch.originX}px ${livePinch.originY}px` : undefined,
            transform: livePinch
              ? `translate3d(${livePinch.tx.toFixed(1)}px, ${livePinch.ty.toFixed(1)}px, 0) scale(${livePinch.scale.toFixed(4)})`
              : undefined,
            willChange: livePinch ? 'transform' : undefined,
          }}
        >
          {windowPages.map((p) => (
            <AdaptiveSegmentedPageBlock
              key={p}
              pageNumber={p}
              segmentedPage={loadedSegments[p]}
              errorMsg={pageErrors[p]}
              containerWidth={containerWidth}
              effectiveZoom={effectiveZoom}
              rowGapPx={rowGapPx}
              theme={theme}
              mushafEdition={mushafEdition}
              isLightMode={isLightMode}
              isRtl={isRtl}
              loadingLabel={strings.margins.loadingPage}
              highlightedKey={
                highlightedAyahPage === undefined || highlightedAyahPage === p
                  ? highlightedKey
                  : null
              }
              activeAyahKey={activeAyahKey}
              trackedWord={trackedWord}
              tasmeeMode={tasmeeMode}
              tasmeeTargetRange={tasmeeTargetRange}
              revealedWordMaxByAyah={revealedWordMaxByAyah}
              revealedAyahKeys={revealedAyahKeys}
              errorAyahKeys={errorAyahKeys}
              recitedAyahKeys={recitedAyahKeys}
            />
          ))}
        </div>
      </div>

      {/* Ayah Context Actions Menu */}
      {contextMenuAyah && menuPosition && (
        <AyahMiniActions
          xPx={menuPosition.x}
          yPx={menuPosition.y}
          placement={menuPosition.placement}
          performanceProfile={performanceProfile}
          strings={strings}
          onSaveBookmark={() => onSaveBookmark(contextMenuAyah, contextMenuPage ?? activePage)}
          onOpenTafsir={() => onOpenTafsir(contextMenuAyah, contextMenuPage ?? activePage)}
          onCopyAyah={
            onCopyAyah
              ? () => onCopyAyah(contextMenuAyah, contextMenuPage ?? activePage)
              : undefined
          }
        />
      )}
    </div>
  );
});
