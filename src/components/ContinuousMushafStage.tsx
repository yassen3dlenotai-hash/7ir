import {AnimatePresence} from 'motion/react';
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {useMushafBackdrop} from '../contexts/MushafBackdropContext';
import {
  computeContinuousSlotMetrics,
  computeScrollTopForPage,
  computeVisiblePageWindow,
  reprojectScrollTopOnZoomChange,
  resolveVisiblePageFromScrollTop,
} from '../lib/continuousScrollMath';
import {LONG_PRESS_DURATION_MS, TAP_MOVE_TOLERANCE_PX} from '../lib/gestureEngine';
import type {MushafWordBox, PageWordLayout} from '../lib/mushafWordLayout';
import type {PerformanceProfile} from '../lib/performanceProfile';
import {
  applyViewBoxToSvg,
  computeViewportClampedMenuPosition,
  findAyahAtSvgPoint,
  parseViewBox,
  projectAyahBoxToViewport,
} from '../lib/polygonUtils';
import {
  resolveContinuousReadingPosition,
  type ReadingPosition,
} from '../lib/readingPosition';
import {
  computeBasePageLayout,
  DEFAULT_READING_INSETS,
  type ViewportSize,
} from '../lib/zoomMath';
import {
  toArabicIndic,
  type MushafEditionId,
  type MushafPagePayload,
  type MushafThemeConfig,
  type RawAyahEntry,
} from '../types/mushaf';
import {AyahGlassHighlightOverlay} from './AyahGlassHighlightOverlay';
import {AyahMiniActions} from './AyahMiniActions';
import {MushafSvgMarkup} from './MushafSvgMarkup';
import {TasmeeSvgMaskOverlay} from './TasmeeSvgMaskOverlay';
import {WordLiquidGlassOverlay} from './WordLiquidGlassOverlay';

interface Props {
  initialPage: number;
  initialIntraPageRatio?: number;
  jumpRequest: {page: number; seq: number} | null;
  theme: MushafThemeConfig;
  mushafEdition?: MushafEditionId;
  zoom: number;
  fitMode: 'contain' | 'fill-width';
  performanceProfile: PerformanceProfile;
  highlightedAyah: {page: number; surahNumber: number; ayahNumber: number} | null;
  contextMenuTarget: {page: number; ayah: RawAyahEntry} | null;
  tasmeeMode?: boolean;
  tasmeeTargetRange?: {surahNumber: number; startAyah: number; endAyah: number} | null;
  wordLayoutsByPage?: Record<number, PageWordLayout>;
  revealedWordMaxByAyah?: Record<string, number>;
  revealedAyahKeys?: Set<string>;
  errorAyahKeys?: Set<string>;
  uncertainAyahKeys?: Set<string>;
  recitedAyahKeys?: Set<string>;
  activeAyahKey?: string;
  trackedWord?: MushafWordBox | null;
  trackedGlideDurationMs?: number;
  stepHandlerRef: React.MutableRefObject<((deltaPx: number) => boolean) | null>;
  fetchPage: (page: number) => Promise<MushafPagePayload>;
  onReadingPositionChange: (pos: ReadingPosition) => void;
  onQuickTap: (ayah?: RawAyahEntry | null) => void;
  onLongPressAyah: (page: number, ayah: RawAyahEntry) => void;
  onSaveBookmark: (page: number, ayah: RawAyahEntry) => void;
  onOpenTafsir: (page: number, ayah: RawAyahEntry) => void;
}

const EMPTY_STRING_SET = new Set<string>();
const EMPTY_WORD_LAYOUTS: Record<number, PageWordLayout> = {};
const EMPTY_WORD_REVEAL_MAP: Record<string, number> = {};

export const ContinuousMushafStage = memo(function ContinuousMushafStage({
  initialPage,
  initialIntraPageRatio = 0,
  jumpRequest,
  theme,
  mushafEdition: _mushafEdition = 'madinah-clean',
  zoom,
  fitMode,
  performanceProfile,
  highlightedAyah,
  contextMenuTarget,
  tasmeeMode = false,
  tasmeeTargetRange = null,
  wordLayoutsByPage = EMPTY_WORD_LAYOUTS,
  revealedWordMaxByAyah = EMPTY_WORD_REVEAL_MAP,
  revealedAyahKeys = EMPTY_STRING_SET,
  errorAyahKeys = EMPTY_STRING_SET,
  uncertainAyahKeys = EMPTY_STRING_SET,
  recitedAyahKeys = EMPTY_STRING_SET,
  activeAyahKey,
  trackedWord = null,
  trackedGlideDurationMs = 145,
  stepHandlerRef,
  fetchPage,
  onReadingPositionChange,
  onQuickTap,
  onLongPressAyah,
  onSaveBookmark,
  onOpenTafsir,
}: Props) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const backdrop = useMushafBackdrop();
  const [viewport, setViewport] = useState<ViewportSize>(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 390,
    height: typeof window !== 'undefined' ? window.innerHeight : 844,
  }));

  const [activePage, setActivePage] = useState<number>(initialPage);
  const [loadedPages, setLoadedPages] = useState<Record<number, MushafPagePayload>>({});
  const [menuScrollOffset, setMenuScrollOffset] = useState<{top: number; left: number}>({
    top: 0,
    left: 0,
  });

  const baseLayout = useMemo(
    () => computeBasePageLayout(viewport, 345 / 550, fitMode, DEFAULT_READING_INSETS),
    [viewport, fitMode]
  );
  const metrics = useMemo(
    () => computeContinuousSlotMetrics(baseLayout, zoom),
    [baseLayout, zoom]
  );

  const preciseScrollRef = useRef<number>(0);
  const initializedRef = useRef<boolean>(false);
  const prevStrideRef = useRef<number>(metrics.stride);
  const activePageRef = useRef<number>(activePage);
  const viewportHeightRef = useRef<number>(viewport.height);
  const strideRef = useRef<number>(metrics.stride);
  const loadedPagesRef = useRef<Record<number, MushafPagePayload>>(loadedPages);
  const onReadingPositionChangeRef = useRef(onReadingPositionChange);
  const contextMenuOpenRef = useRef<boolean>(Boolean(contextMenuTarget));
  const lastEmitTsRef = useRef<number>(0);

  activePageRef.current = activePage;
  viewportHeightRef.current = viewport.height;
  strideRef.current = metrics.stride;
  loadedPagesRef.current = loadedPages;
  onReadingPositionChangeRef.current = onReadingPositionChange;
  contextMenuOpenRef.current = Boolean(contextMenuTarget);

  useLayoutEffect(() => {
    if (!contextMenuTarget || !scrollRef.current) return;
    setMenuScrollOffset({
      top: scrollRef.current.scrollTop,
      left: scrollRef.current.scrollLeft,
    });
  }, [contextMenuTarget, metrics.stride]);

  const commitReadingPositionFromScrollTop = useCallback(
    (scrollTopValue: number, forceEmit = false) => {
      const vpH = viewportHeightRef.current;
      const curStride = strideRef.current;
      const preliminaryPage = resolveVisiblePageFromScrollTop(scrollTopValue, vpH, curStride);
      const payload = loadedPagesRef.current[preliminaryPage];
      const viewBox = payload
        ? parseViewBox(payload.svg, payload.page, payload.ayahs)
        : undefined;

      const pos = resolveContinuousReadingPosition({
        scrollTop: scrollTopValue,
        viewportHeight: vpH,
        stride: curStride,
        pageAyahs: payload?.ayahs,
        viewBox,
      });

      const pageChanged = pos.page !== activePageRef.current;
      if (pageChanged) {
        activePageRef.current = pos.page;
        setActivePage(pos.page);
      }

      const now = performance.now();
      if (forceEmit || pageChanged || now - lastEmitTsRef.current >= 140) {
        lastEmitTsRef.current = now;
        onReadingPositionChangeRef.current(pos);
      }
    },
    []
  );

  // Measure viewport cleanly on resize/orientation change
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setViewport({width: rect.width, height: rect.height});
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener('orientationchange', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('orientationchange', measure);
    };
  }, []);

  // Align scrollTop cleanly to initialPage (+ optional intraPageRatio) on first mount without flashing page 1
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el || initializedRef.current) return;
    const clampedRatio = Math.max(0, Math.min(0.85, initialIntraPageRatio));
    const startY =
      computeScrollTopForPage(initialPage, metrics.stride) + clampedRatio * metrics.stride;
    el.scrollTop = startY;
    preciseScrollRef.current = startY;
    prevStrideRef.current = metrics.stride;
    initializedRef.current = true;
    commitReadingPositionFromScrollTop(startY, true);
  }, [initialPage, initialIntraPageRatio, metrics.stride, commitReadingPositionFromScrollTop]);

  // Preserve reading position when zoom or viewport stride changes
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || !initializedRef.current) return;
    if (Math.abs(prevStrideRef.current - metrics.stride) < 0.5) return;

    const nextTop = reprojectScrollTopOnZoomChange({
      oldScrollTop: preciseScrollRef.current,
      oldStride: prevStrideRef.current,
      newStride: metrics.stride,
    });
    el.scrollTop = nextTop;
    preciseScrollRef.current = nextTop;
    prevStrideRef.current = metrics.stride;
    commitReadingPositionFromScrollTop(nextTop, true);
  }, [metrics.stride, commitReadingPositionFromScrollTop]);

  // Support direct page jumps (Bookmarks / Search) while in Continuous Mode
  useEffect(() => {
    if (!jumpRequest) return;
    const el = scrollRef.current;
    if (!el) return;
    const targetTop = computeScrollTopForPage(jumpRequest.page, metrics.stride);
    el.scrollTop = targetTop;
    preciseScrollRef.current = targetTop;
    commitReadingPositionFromScrollTop(targetTop, true);
  }, [jumpRequest, metrics.stride, commitReadingPositionFromScrollTop]);

  // Gently keep the actively recited word inside comfortable reading bounds in Vertical Mode
  useEffect(() => {
    if (!trackedWord) return;
    const el = scrollRef.current;
    const payload = loadedPages[trackedWord.page];
    if (!el || !payload) return;

    const padX = viewport.width >= 640 ? 16 : 6;
    const padY = viewport.width >= 640 ? 28 : 24;
    const innerW = Math.max(10, metrics.slotWidth - padX * 2);
    const innerH = Math.max(10, metrics.slotHeight - padY * 2);
    const vb = parseViewBox(payload.svg, payload.page, payload.ayahs);
    const scale = Math.min(innerW / Math.max(1, vb.width), innerH / Math.max(1, vb.height));
    const drawnH = vb.height * scale;
    const originY = (innerH - drawnH) / 2;
    const wordCenterY =
      computeScrollTopForPage(trackedWord.page, metrics.stride) +
      padY +
      originY +
      (trackedWord.rect.y + trackedWord.rect.height * 0.5 - vb.minY) * scale;

    const viewTop = el.scrollTop;
    const viewBottom = viewTop + viewport.height;
    if (wordCenterY > viewBottom - viewport.height * 0.2 || wordCenterY < viewTop + viewport.height * 0.1) {
      const nextTop = Math.max(0, wordCenterY - viewport.height * 0.34);
      el.scrollTo({top: nextTop, behavior: 'smooth'});
    }
  }, [trackedWord, loadedPages, metrics.slotWidth, metrics.slotHeight, metrics.stride, viewport.width, viewport.height]);

  // Flush final reading position synchronously on unmount so exiting Continuous Mode NEVER loses final page
  useEffect(() => {
    return () => {
      commitReadingPositionFromScrollTop(preciseScrollRef.current, true);
    };
  }, [commitReadingPositionFromScrollTop]);

  // Expose fractional auto-scroll stepper directly for AutoScrollPill rAF
  useEffect(() => {
    stepHandlerRef.current = (deltaPx: number) => {
      const el = scrollRef.current;
      if (!el) return true;
      const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
      if (el.clientHeight <= 0 || maxScroll <= 10) return true;

      const nextTop = Math.min(maxScroll, preciseScrollRef.current + deltaPx);
      preciseScrollRef.current = nextTop;
      el.scrollTop = nextTop;
      if (backdrop?.enabled) {
        backdrop.setLiveOffset({x: -el.scrollLeft, y: -nextTop});
      }
      if (contextMenuOpenRef.current) {
        setMenuScrollOffset({top: nextTop, left: el.scrollLeft});
      }
      commitReadingPositionFromScrollTop(nextTop, false);
      return nextTop < maxScroll - 0.5;
    };
    return () => {
      stepHandlerRef.current = null;
    };
  }, [stepHandlerRef, commitReadingPositionFromScrollTop, backdrop]);

  // Keep active page & manual scroll sync accurate
  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const currentTop = el.scrollTop;
    if (Math.abs(currentTop - preciseScrollRef.current) > 2.5) {
      preciseScrollRef.current = currentTop;
    }
    if (backdrop?.enabled) {
      backdrop.setLiveOffset({x: -el.scrollLeft, y: -currentTop});
    }
    if (contextMenuOpenRef.current) {
      setMenuScrollOffset({top: currentTop, left: el.scrollLeft});
    }
    commitReadingPositionFromScrollTop(currentTop, false);
  }, [commitReadingPositionFromScrollTop, backdrop]);

  const visiblePages = useMemo(() => computeVisiblePageWindow(activePage, 3, 4), [activePage]);

  // Publish visible page snapshots and world coordinates for synchronized glass refraction
  useLayoutEffect(() => {
    if (!backdrop || !backdrop.enabled) return;
    const padX = viewport.width >= 640 ? 16 : 6;
    const padY = viewport.width >= 640 ? 28 : 24;
    const containerW = Math.max(viewport.width, metrics.slotWidth);
    const slotLeft = (containerW - metrics.slotWidth) / 2;

    const slots = visiblePages
      .map((p) => {
        const payload = loadedPages[p];
        if (!payload) return null;
        return {
          key: `cont-${p}`,
          page: p,
          payload,
          x: slotLeft + padX,
          y: computeScrollTopForPage(p, metrics.stride) + padY,
          width: Math.max(10, metrics.slotWidth - padX * 2),
          height: Math.max(10, metrics.slotHeight - padY * 2),
        };
      })
      .filter((s): s is NonNullable<typeof s> => s !== null);

    backdrop.setScene({theme, viewport, slots});
    const el = scrollRef.current;
    backdrop.setLiveOffset({
      x: el ? -el.scrollLeft : 0,
      y: el ? -el.scrollTop : -preciseScrollRef.current,
    });
  }, [backdrop, theme, viewport, metrics, visiblePages, loadedPages]);

  // Fetch visible window pages from LRU/IndexedDB and prune distant pages from RAM
  useEffect(() => {
    let active = true;
    for (const p of visiblePages) {
      if (!loadedPages[p]) {
        void fetchPage(p)
          .then((payload) => {
            if (!active) return;
            setLoadedPages((prev) => {
              const next: Record<number, MushafPagePayload> = {...prev, [p]: payload};
              for (const kStr of Object.keys(next)) {
                const k = Number(kStr);
                if (Math.abs(k - activePageRef.current) > 7) {
                  delete next[k];
                }
              }
              return next;
            });
          })
          .catch(() => {});
      }
    }
    return () => {
      active = false;
    };
  }, [visiblePages, loadedPages, fetchPage]);

  // Long-press Ayah detection & quick-tap handler within continuous scroll
  const pressRef = useRef<{
    pointerId: number | null;
    startX: number;
    startY: number;
    startTime: number;
    timerId: number | null;
    longPressFired: boolean;
    page: number;
    ayah: RawAyahEntry | null;
  }>({
    pointerId: null,
    startX: 0,
    startY: 0,
    startTime: 0,
    timerId: null,
    longPressFired: false,
    page: initialPage,
    ayah: null,
  });

  const clearTimer = useCallback(() => {
    if (pressRef.current.timerId !== null) {
      window.clearTimeout(pressRef.current.timerId);
      pressRef.current.timerId = null;
    }
  }, []);

  const resolveAyahInPage = useCallback(
    (
      pagePayload: MushafPagePayload,
      svgEl: SVGSVGElement | null,
      clientX: number,
      clientY: number
    ): RawAyahEntry | null => {
      if (!svgEl) return null;
      const rect = svgEl.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      const viewBox = parseViewBox(pagePayload.svg, pagePayload.page, pagePayload.ayahs);
      const scale = Math.min(rect.width / viewBox.width, rect.height / viewBox.height);
      const drawnW = viewBox.width * scale;
      const drawnH = viewBox.height * scale;
      const offsetX = rect.left + (rect.width - drawnW) / 2;
      const offsetY = rect.top + (rect.height - drawnH) / 2;
      const svgX = (clientX - offsetX) / scale + viewBox.minX;
      const svgY = (clientY - offsetY) / scale + viewBox.minY;
      return findAyahAtSvgPoint(pagePayload.ayahs, svgX, svgY);
    },
    []
  );

  const onLongPressAyahRef = useRef(onLongPressAyah);
  const onQuickTapRef = useRef(onQuickTap);
  onLongPressAyahRef.current = onLongPressAyah;
  onQuickTapRef.current = onQuickTap;

  const handlePagePointerDown = useCallback(
    (
      e: React.PointerEvent<HTMLDivElement>,
      pageNumber: number,
      pagePayload: MushafPagePayload | undefined
    ) => {
      if ((e.target as Element | null)?.closest('[data-ayah-menu="true"]')) {
        return;
      }
      clearTimer();
      const svgEl = e.currentTarget.querySelector('svg');
      const hitAyah = pagePayload
        ? resolveAyahInPage(pagePayload, svgEl, e.clientX, e.clientY)
        : null;
      const pageNum = pagePayload?.page ?? pageNumber;

      pressRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        startTime: performance.now(),
        timerId: null,
        longPressFired: false,
        page: pageNum,
        ayah: hitAyah,
      };

      if (hitAyah) {
        pressRef.current.timerId = window.setTimeout(() => {
          if (
            pressRef.current.pointerId === e.pointerId &&
            pressRef.current.ayah
          ) {
            pressRef.current.longPressFired = true;
            onLongPressAyahRef.current(pressRef.current.page, pressRef.current.ayah);
          }
        }, LONG_PRESS_DURATION_MS);
      }
    },
    [clearTimer, resolveAyahInPage]
  );

  const handlePagePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (pressRef.current.pointerId !== e.pointerId) return;
      const dist = Math.hypot(
        e.clientX - pressRef.current.startX,
        e.clientY - pressRef.current.startY
      );
      if (dist > TAP_MOVE_TOLERANCE_PX) {
        clearTimer();
      }
    },
    [clearTimer]
  );

  const handlePagePointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (pressRef.current.pointerId !== e.pointerId) return;
      clearTimer();
      const {longPressFired, startX, startY, startTime} = pressRef.current;
      pressRef.current.pointerId = null;
      if (longPressFired) return;

      const dist = Math.hypot(e.clientX - startX, e.clientY - startY);
      const elapsed = performance.now() - startTime;
      if (dist <= TAP_MOVE_TOLERANCE_PX && elapsed < LONG_PRESS_DURATION_MS) {
        onQuickTapRef.current(pressRef.current.ayah);
      }
    },
    [clearTimer]
  );

  const isCleanEdition = true;

  const horizontalOverflow = metrics.slotWidth > viewport.width + 1;

  const continuousMenuPos = useMemo(() => {
    if (!contextMenuTarget) return null;
    const targetPayload = loadedPages[contextMenuTarget.page];
    if (!targetPayload) return null;

    const padX = viewport.width >= 640 ? 16 : 6;
    const padY = viewport.width >= 640 ? 28 : 24;
    const containerW = Math.max(viewport.width, metrics.slotWidth);
    const slotLeftContainer = (containerW - metrics.slotWidth) / 2;
    const slotTopContainer = computeScrollTopForPage(contextMenuTarget.page, metrics.stride);

    const innerLeft = slotLeftContainer - menuScrollOffset.left + padX;
    const innerTop = slotTopContainer - menuScrollOffset.top + padY;
    const innerWidth = Math.max(10, metrics.slotWidth - padX * 2);
    const innerHeight = Math.max(10, metrics.slotHeight - padY * 2);

    const vb = parseViewBox(
      targetPayload.svg,
      targetPayload.page,
      targetPayload.ayahs
    );
    const box = projectAyahBoxToViewport({
      ayah: contextMenuTarget.ayah,
      viewBox: vb,
      innerLeft,
      innerTop,
      innerWidth,
      innerHeight,
    });

    return computeViewportClampedMenuPosition({
      centerXPx: box.centerXPx,
      topYPx: box.topYPx,
      bottomYPx: box.bottomYPx,
      viewportWidth: viewport.width,
      viewportHeight: viewport.height,
    });
  }, [
    contextMenuTarget,
    loadedPages,
    viewport.width,
    viewport.height,
    metrics.slotWidth,
    metrics.slotHeight,
    metrics.stride,
    menuScrollOffset.left,
    menuScrollOffset.top,
  ]);

  return (
    <div className="relative w-full h-full overflow-hidden">
      <div
        ref={scrollRef}
        dir="ltr"
        onScroll={handleScroll}
        style={
          {
            '--mushaf-ink': theme.ink,
            '--mushaf-ornament': isCleanEdition ? theme.ink : theme.ornament,
            '--mushaf-highlight': theme.highlight,
            touchAction: horizontalOverflow ? 'pan-x pan-y' : 'pan-y',
          } as React.CSSProperties
        }
        className={`mushaf-svg-stage relative w-full h-full overflow-y-auto liquid-glass-scroll ${
          isCleanEdition ? 'mushaf-edition-clean' : ''
        } ${horizontalOverflow ? 'overflow-x-auto' : 'overflow-x-hidden'}`}
      >
        <div
          className="relative mx-auto"
          style={{
            width: `${Math.max(viewport.width, metrics.slotWidth)}px`,
            height: `${metrics.totalHeight + DEFAULT_READING_INSETS.bottom + 24}px`,
          }}
        >
          {visiblePages.map((p) => {
            const payload = loadedPages[p];
            const topY = computeScrollTopForPage(p, metrics.stride);

            return (
              <ContinuousPageItem
                key={p}
                pageNumber={p}
                payload={payload}
                topY={topY}
                slotWidth={metrics.slotWidth}
                slotHeight={metrics.slotHeight}
                theme={theme}
                performanceProfile={performanceProfile}
                highlightedAyah={
                  highlightedAyah && highlightedAyah.page === p ? highlightedAyah : null
                }
                tasmeeMode={tasmeeMode}
                tasmeeTargetRange={tasmeeTargetRange}
                wordLayout={wordLayoutsByPage[p] ?? null}
                revealedWordMaxByAyah={revealedWordMaxByAyah}
                revealedAyahKeys={revealedAyahKeys}
                errorAyahKeys={errorAyahKeys}
                uncertainAyahKeys={uncertainAyahKeys}
                recitedAyahKeys={recitedAyahKeys}
                activeAyahKey={activeAyahKey}
                trackedWord={trackedWord && trackedWord.page === p ? trackedWord : null}
                trackedGlideDurationMs={trackedGlideDurationMs}
                onPointerDown={handlePagePointerDown}
                onPointerMove={handlePagePointerMove}
                onPointerUp={handlePagePointerUp}
              />
            );
          })}
        </div>
      </div>

      <AnimatePresence>
        {contextMenuTarget && continuousMenuPos && (
          <div
            key={`cont-ayah-menu-${contextMenuTarget.page}-${contextMenuTarget.ayah.surahNumber}-${contextMenuTarget.ayah.ayahNumber}`}
            className="pointer-events-none absolute inset-0 z-30"
          >
            <AyahMiniActions
              xPx={continuousMenuPos.xPx}
              yPx={continuousMenuPos.yPx}
              placement={continuousMenuPos.placement}
              performanceProfile={performanceProfile}
              onSaveBookmark={() =>
                onSaveBookmark(contextMenuTarget.page, contextMenuTarget.ayah)
              }
              onOpenTafsir={() =>
                onOpenTafsir(contextMenuTarget.page, contextMenuTarget.ayah)
              }
            />
          </div>
        )}
      </AnimatePresence>
    </div>
  );
});

interface PageItemProps {
  pageNumber: number;
  payload: MushafPagePayload | undefined;
  topY: number;
  slotWidth: number;
  slotHeight: number;
  theme: MushafThemeConfig;
  performanceProfile: PerformanceProfile;
  highlightedAyah: {surahNumber: number; ayahNumber: number} | null;
  tasmeeMode: boolean;
  tasmeeTargetRange: {surahNumber: number; startAyah: number; endAyah: number} | null;
  wordLayout: PageWordLayout | null;
  revealedWordMaxByAyah: Record<string, number>;
  revealedAyahKeys: Set<string>;
  errorAyahKeys: Set<string>;
  uncertainAyahKeys: Set<string>;
  recitedAyahKeys: Set<string>;
  activeAyahKey?: string;
  trackedWord: MushafWordBox | null;
  trackedGlideDurationMs: number;
  onPointerDown: (
    e: React.PointerEvent<HTMLDivElement>,
    pageNumber: number,
    payload: MushafPagePayload | undefined
  ) => void;
  onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => void;
  onPointerUp: (e: React.PointerEvent<HTMLDivElement>) => void;
}

const ContinuousPageItem = memo(function ContinuousPageItem({
  pageNumber,
  payload,
  topY,
  slotWidth,
  slotHeight,
  theme,
  performanceProfile,
  highlightedAyah,
  tasmeeMode,
  tasmeeTargetRange,
  wordLayout,
  revealedWordMaxByAyah,
  revealedAyahKeys,
  errorAyahKeys,
  uncertainAyahKeys,
  recitedAyahKeys,
  activeAyahKey,
  trackedWord,
  trackedGlideDurationMs,
  onPointerDown,
  onPointerMove,
  onPointerUp,
}: PageItemProps) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);

  const framedSvg = useMemo(() => {
    if (!payload) return null;
    return applyViewBoxToSvg(payload.svg, payload.page, payload.ayahs);
  }, [payload]);

  const viewBox = useMemo(() => {
    if (!payload) return null;
    return parseViewBox(payload.svg, payload.page, payload.ayahs);
  }, [payload]);

  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;
    const polys = el.querySelectorAll<SVGPathElement>('path.ayahPolygon');
    polys.forEach((poly) => {
      const s = Number(poly.getAttribute('surah'));
      const a = Number(poly.getAttribute('ayah'));
      const active =
        highlightedAyah !== null &&
        highlightedAyah.surahNumber === s &&
        highlightedAyah.ayahNumber === a;
      poly.classList.toggle('is-selected', active);
    });
  }, [highlightedAyah, framedSvg]);

  return (
    <div
      onPointerDown={(e) => onPointerDown(e, pageNumber, payload)}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      style={{
        top: `${topY}px`,
        width: `${slotWidth}px`,
        height: `${slotHeight}px`,
        left: '50%',
        transform: 'translate3d(-50%, 0, 0)',
      }}
      className="mushaf-gpu-layer mushaf-continuous-slot absolute"
    >
      {framedSvg ? (
        <div
          ref={wrapperRef}
          className="relative z-10 w-full h-full px-1.5 py-6 sm:px-4 sm:py-7"
        >
          <div className="relative w-full h-full">
            <MushafSvgMarkup svgHtml={framedSvg} className="w-full h-full" />
            {payload && (tasmeeMode || errorAyahKeys.size > 0 || uncertainAyahKeys.size > 0 || recitedAyahKeys.size > 0 || Boolean(activeAyahKey)) && (
              <TasmeeSvgMaskOverlay
                payload={payload}
                theme={theme}
                tasmeeMode={tasmeeMode}
                tasmeeTargetRange={tasmeeTargetRange}
                wordLayout={wordLayout}
                revealedWordMaxByAyah={revealedWordMaxByAyah}
                revealedAyahKeys={revealedAyahKeys}
                errorAyahKeys={errorAyahKeys}
                uncertainAyahKeys={uncertainAyahKeys}
                recitedAyahKeys={recitedAyahKeys}
                activeAyahKey={activeAyahKey}
              />
            )}
            {highlightedAyah && payload && (
              <AyahGlassHighlightOverlay
                payload={payload}
                surahNumber={highlightedAyah.surahNumber}
                ayahNumber={highlightedAyah.ayahNumber}
                theme={theme}
                performanceProfile={performanceProfile}
              />
            )}
            {payload && viewBox && (
              <WordLiquidGlassOverlay
                activeWord={trackedWord && trackedWord.page === pageNumber ? trackedWord : null}
                viewBox={viewBox}
                theme={theme}
                performanceProfile={performanceProfile}
                glideDurationMs={trackedGlideDurationMs}
                clipToPage={true}
              />
            )}
          </div>
        </div>
      ) : (
        <div
          style={{color: theme.muted}}
          className="w-full h-full flex items-center justify-center text-xs tabular-nums"
        >
          {toArabicIndic(pageNumber)}
        </div>
      )}

      {/* Subtle hairline divider between vertical stacked Mushaf pages */}
      <div
        aria-hidden="true"
        style={{borderColor: theme.border, color: theme.muted}}
        className="pointer-events-none absolute bottom-0 inset-x-6 border-b opacity-45 flex justify-center"
      >
        <span className="translate-y-1/2 px-2 text-[10px] tabular-nums" style={{backgroundColor: theme.bg}}>
          {toArabicIndic(pageNumber)}
        </span>
      </div>
    </div>
  );
});
