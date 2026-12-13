import assert from 'node:assert/strict';
import test from 'node:test';
import {
  APP_LOCALES,
  getAppStrings,
  isSupportedAppLanguage,
  resolveTafsirPatchForLanguage,
} from '../src/lib/i18n.ts';
import {
  compareQuranicPosition,
  createProgressBookmark,
  findFurthestBookmarkId,
  normalizeTasmeeAyahRange,
  resolveTargetPageForSurahAyah,
  searchSurahs,
} from '../src/lib/bookmarks.ts';
import {
  computeContinuousSlotMetrics,
  computeScrollTopForPage,
  computeVisiblePageWindow,
  reprojectScrollTopOnZoomChange,
  resolveVisiblePageFromScrollTop,
} from '../src/lib/continuousScrollMath.ts';
import {
  classifyPressRelease,
  evaluateCurlDragState,
  evaluatePageSwipe,
  resolveSinglePointerIntent,
} from '../src/lib/gestureEngine.ts';
import {
  applyViewBoxToSvg,
  computeViewportClampedMenuPosition,
  findAyahAtSvgPoint,
  getAyahAnchorNormalized,
  getAyahGlassRects,
  parsePolygonSubpaths,
  parseViewBox,
  projectAyahBoxToViewport,
} from '../src/lib/polygonUtils.ts';
import {computePhysicalCurlGeometry} from '../src/lib/pageCurlMath.ts';
import {
  computeGenieFrame,
  DOCK_FALLBACK_ANCHOR_X,
} from '../src/lib/macGenie.ts';
import {
  getDynamicPerformanceState,
  setDynamicPerformanceTier,
} from '../src/lib/dynamicPerformanceEngine.ts';
import {
  loadPerformanceProfile,
  savePerformanceProfile,
} from '../src/lib/performanceProfile.ts';
import {
  resolveClosestAyahAtPageRatio,
  resolveContinuousReadingPosition,
} from '../src/lib/readingPosition.ts';
import {
  completeTodayKhatmahWird,
  computeKhatmahStatus,
  createKhatmahPlan,
  evaluateKhatmahAutoCompletion,
  formatKhatmahPagesPhrase,
  previewDailyPagesForTarget,
} from '../src/lib/khatmah.ts';
import {
  computeGlassSurfaceSample,
  getOpticalTierConfig,
} from '../src/lib/opticalGlassMaps.ts';
import {
  clampPan,
  clampZoom,
  computeBasePageLayout,
  computeDoubleTapZoomTarget,
  computePanBounds,
  DOUBLE_TAP_ZOOM_LEVEL,
  reclampPanOnResize,
  stepVerticalAutoScroll,
  zoomAroundFocalPoint,
} from '../src/lib/zoomMath.ts';
import {
  AUTO_SCROLL_SPEED_OPTIONS,
  getAutoScrollPxPerSec,
} from '../src/components/AutoScrollPill.tsx';
import {
  computeTasmeeMaskRectsForAyah,
  isAyahInTasmeeRange,
  resolveTasmeeBadgePosition,
} from '../src/components/TasmeeSvgMaskOverlay.tsx';
import {
  buildEstimatedPageWordLayout,
  resolveMedallionRadius,
  stripPrependedBasmalahTokens,
} from '../src/lib/mushafWordLayout.ts';
import {
  alignAyahsForTajweedPage,
  parseArabicWordMeanings,
  TAJWEED_FATIHAT_OFFSET_X,
  TAJWEED_FATIHAT_OFFSET_Y,
} from '../src/lib/mushafStore.ts';
import {
  clampWordOverlayRect,
  stepCriticalSpring,
} from '../src/components/WordLiquidGlassOverlay.tsx';
import {
  buildQuranSearchIndex,
  searchQuranAyahs,
} from '../src/lib/quranSearch.ts';
import {parseTajweedTaggedText, stripTajweedTags} from '../src/lib/tajweedParser.ts';
import {computeReadingMotivation} from '../src/lib/readingMotivation.ts';
import {
  computeContrastRatio,
  getMushafEditionMeta,
  getThemeRenderKey,
  MUSHAF_EDITIONS,
  MUSHAF_THEMES,
  normalizeHexColor,
  resolveEffectiveMushafTheme,
} from '../src/types/mushaf.ts';
import {
  MOTION_SPRINGS,
  MOTION_TIMING,
  PointerVelocityTracker,
  applyRubberBand,
  computeFlipMorphFrame,
  evaluateDragDismiss,
  evaluateSheetDetentSnap,
  clampFloatingSheetOffset,
  isFloatingSheetWidth,
  getSurfaceSnapshot,
  isSpringSettled,
  publishScrollProgress,
  stepDampedSpring,
  subscribeReactiveGlassMotion,
  transitionSurfacePhase,
} from '../src/lib/motionEngine/index.ts';
import {
  computeAdaptivePopoverPosition,
  evaluateHorizontalSwipeAction,
  formatCopiedAyahText,
} from '../src/lib/adaptiveOverlay.ts';
import {
  computePathBoundsTransformed,
  computeVectorRtlReflowRows,
  multiplySvgMatrix,
  parseSvgTransform,
  segmentLettersSvgPage,
  type SvgMatrix,
} from '../src/lib/vectorMushafSegmentation.ts';

test('PolygonParser handles page 1 point-list polygon and exact hit-testing', () => {
  const ayahs = [
    {
      surahNumber: 1,
      ayahNumber: 1,
      x: 66.48,
      y: 34.46,
      polygon: '181.08,18.31 57.54,18.31 57.54,48.94 181.08,48.94',
    },
  ];
  const subpaths = parsePolygonSubpaths(ayahs[0].polygon);
  assert.equal(subpaths.length, 1);
  assert.equal(findAyahAtSvgPoint(ayahs, 100, 30)?.ayahNumber, 1);
  assert.equal(findAyahAtSvgPoint(ayahs, 10, 10), null);

  const vb = parseViewBox('<svg viewBox="-53.31 -198.48 345 550"></svg>', 1, ayahs);
  const anchor = getAyahAnchorNormalized(ayahs[0], vb);
  assert.ok(anchor.xPct >= 0.1 && anchor.xPct <= 0.88);
  assert.ok(anchor.yPct >= 0.08 && anchor.yPct <= 0.88);

  const preserved = applyViewBoxToSvg('<svg viewBox="0 0 345 550"></svg>', 4, []);
  assert.ok(preserved.includes('preserveAspectRatio="xMidYMid meet"'));
});

test('PolygonParser handles page 4 multi-line M..L..Z polygon accurately', () => {
  const ayahs = [
    {
      surahNumber: 2,
      ayahNumber: 17,
      x: 48.91,
      y: 64.28,
      polygon:
        'M 0.0 0.0 L 341.75 0.0 L 341.75 38.5 L 0.0 38.5 Z M 38.12 38.5 L 341.75 38.5 L 341.75 79.5 L 38.12 79.5 Z',
    },
  ];
  const subpaths = parsePolygonSubpaths(ayahs[0].polygon);
  assert.equal(subpaths.length, 2);
  assert.equal(findAyahAtSvgPoint(ayahs, 160, 20)?.ayahNumber, 17);
  assert.equal(findAyahAtSvgPoint(ayahs, 160, 55)?.ayahNumber, 17);
  assert.equal(findAyahAtSvgPoint(ayahs, 10, 55), null);
});

test('GestureEngine evaluates physical RTL Mushaf swipe 1->2->3 (dx > 0) and 3->2->1 (dx < 0)', () => {
  assert.equal(evaluatePageSwipe(110, 400, 240, 408), 'next');
  assert.equal(evaluatePageSwipe(230, 400, 100, 405), 'prev');
  assert.equal(evaluatePageSwipe(280, 830, 375, 825), 'next');

  let page = 1;
  for (const dir of [
    evaluatePageSwipe(140, 400, 300, 400),
    evaluatePageSwipe(140, 400, 300, 400),
  ]) {
    if (dir === 'next') page += 1;
  }
  assert.equal(page, 3);

  for (const dir of [
    evaluatePageSwipe(300, 400, 140, 400),
    evaluatePageSwipe(300, 400, 140, 400),
  ]) {
    if (dir === 'prev') page -= 1;
  }
  assert.equal(page, 1);
});

test('GestureEngine classifies quick-tap vs long-press vs drag cleanly', () => {
  assert.equal(classifyPressRelease(140, 3), 'quick-tap');
  assert.equal(classifyPressRelease(460, 4), 'long-press');
  assert.equal(classifyPressRelease(500, 24), 'drag');
});

test('CurlDragState supports commit, velocity flick, and clean cancel before threshold', () => {
  const cancelled = evaluateCurlDragState({
    dx: 42,
    viewportWidth: 400,
    velocityXPxPerMs: 0.1,
    canGoNext: true,
    canGoPrev: true,
  });
  assert.ok(cancelled);
  assert.equal(cancelled.direction, 'next');
  assert.equal(cancelled.commit, false);

  const committed = evaluateCurlDragState({
    dx: 120,
    viewportWidth: 400,
    velocityXPxPerMs: 0.2,
    canGoNext: true,
    canGoPrev: true,
  });
  assert.ok(committed);
  assert.equal(committed.commit, true);

  const flickPrev = evaluateCurlDragState({
    dx: -40,
    viewportWidth: 400,
    velocityXPxPerMs: -0.6,
    canGoNext: true,
    canGoPrev: true,
  });
  assert.ok(flickPrev);
  assert.equal(flickPrev.direction, 'prev');
  assert.equal(flickPrev.commit, true);

  assert.equal(
    evaluateCurlDragState({
      dx: -120,
      viewportWidth: 400,
      velocityXPxPerMs: -0.3,
      canGoNext: true,
      canGoPrev: false,
    }),
    null
  );
});

test('ZoomMath centers Mushaf identically on widescreen, small desktop, portrait & landscape phone', () => {
  const ratio = 345 / 550;
  const zeroInsets = {top: 0, bottom: 0, horizontal: 0};

  const desktopVp = {width: 1440, height: 900};
  const desktopBase = computeBasePageLayout(desktopVp, ratio, 'contain', zeroInsets);
  const desktopPan = clampPan({x: 0, y: 0}, desktopVp, desktopBase, 1);
  const leftGap = desktopPan.x;
  const rightGap = desktopVp.width - (desktopPan.x + desktopBase.baseWidth);
  assert.ok(Math.abs(leftGap - rightGap) < 0.01);
  assert.ok(leftGap > 400);
  assert.equal(desktopPan.y, 0);

  // Default reading insets keep page cleanly inside top/bottom safe zones
  const safeDesktopBase = computeBasePageLayout(desktopVp, ratio, 'contain');
  const safeDesktopPan = clampPan({x: 0, y: 0}, desktopVp, safeDesktopBase, 1);
  assert.equal(safeDesktopPan.y, safeDesktopBase.safeTop);

  const smallVp = {width: 720, height: 600};
  const smallBase = computeBasePageLayout(smallVp, ratio, 'contain', zeroInsets);
  const smallPan = clampPan({x: 0, y: 0}, smallVp, smallBase, 1);
  assert.ok(Math.abs(smallPan.x - (smallVp.width - smallBase.baseWidth) / 2) < 0.01);
  assert.ok(smallBase.baseWidth <= smallVp.width && smallBase.baseHeight <= smallVp.height);

  const portraitVp = {width: 390, height: 844};
  const portraitBase = computeBasePageLayout(portraitVp, ratio, 'contain', zeroInsets);
  const portraitPan = clampPan({x: 0, y: 0}, portraitVp, portraitBase, 1);
  assert.equal(portraitPan.x, 0);
  assert.ok(Math.abs(portraitPan.y - (portraitVp.height - portraitBase.baseHeight) / 2) < 0.01);

  const landscapeVp = {width: 844, height: 390};
  const landscapeBase = computeBasePageLayout(landscapeVp, ratio, 'contain', zeroInsets);
  const landscapePan = clampPan({x: 0, y: 0}, landscapeVp, landscapeBase, 1);
  assert.ok(Math.abs(landscapePan.x - (landscapeVp.width - landscapeBase.baseWidth) / 2) < 0.01);
  assert.equal(landscapePan.y, 0);
});

test('ZoomMath clamps 100%-600%, restores exact center at 100%, and reclamps on resize', () => {
  assert.equal(clampZoom(0.5), 1.0);
  assert.equal(clampZoom(7.2), 6.0);

  const vp = {width: 1440, height: 900};
  const base = computeBasePageLayout(vp, 345 / 550, 'contain');
  const centered = clampPan({x: 0, y: 0}, vp, base, 1);

  const zoomed = zoomAroundFocalPoint({
    oldZoom: 1,
    newZoom: 2.2,
    oldPan: centered,
    focalX: 720,
    focalY: 450,
    viewport: vp,
    base,
  });
  assert.equal(zoomed.zoom, 2.2);

  const zoomedBackOut = zoomAroundFocalPoint({
    oldZoom: zoomed.zoom,
    newZoom: 1.0,
    oldPan: zoomed.pan,
    focalX: 720,
    focalY: 450,
    viewport: vp,
    base,
  });
  assert.equal(zoomedBackOut.zoom, 1.0);
  assert.ok(Math.abs(zoomedBackOut.pan.x - centered.x) < 0.01);
  assert.ok(Math.abs(zoomedBackOut.pan.y - centered.y) < 0.01);

  const smallVp = {width: 800, height: 600};
  const smallBase = computeBasePageLayout(smallVp, 345 / 550, 'contain');
  const reclamped = reclampPanOnResize({
    oldViewport: vp,
    newViewport: smallVp,
    oldBase: base,
    newBase: smallBase,
    oldPan: zoomed.pan,
    zoom: zoomed.zoom,
  });
  assert.ok(Number.isFinite(reclamped.x) && Number.isFinite(reclamped.y));
});

test('AutoScroll steps strictly vertically without changing horizontal pan or zoom', () => {
  const vp = {width: 400, height: 800};
  const base = computeBasePageLayout(vp, 345 / 550, 'contain');

  const fitResult = stepVerticalAutoScroll({
    pan: {x: 0, y: 0},
    deltaPx: 20,
    viewport: vp,
    base,
    zoom: 1,
  });
  assert.equal(fitResult.moved, false);
  assert.equal(fitResult.pan.x, 0);

  const zoomedResult = stepVerticalAutoScroll({
    pan: {x: -55, y: 0},
    deltaPx: 30,
    viewport: vp,
    base,
    zoom: 2,
  });
  assert.equal(zoomedResult.moved, true);
  assert.equal(zoomedResult.pan.x, -55);
  assert.equal(zoomedResult.pan.y, -30);

  assert.equal(
    resolveSinglePointerIntent({
      startX: 200,
      dx: -40,
      dy: 4,
      viewportWidth: 400,
      hasHorizontalPanRoom: true,
      hasVerticalScrollRoom: true,
    }),
    'pan'
  );
  assert.equal(
    resolveSinglePointerIntent({
      startX: 385,
      dx: -40,
      dy: 4,
      viewportWidth: 400,
      hasHorizontalPanRoom: true,
      hasVerticalScrollRoom: true,
    }),
    'page_turn'
  );
});

test('ProgressBookmarks awards furthest star strictly by Quranic order and recalculates on delete', () => {
  // Saved earlier in time, yet furthest in Quranic order (Surah 18 Ayah 10)
  const kahf = createProgressBookmark({
    surahNumber: 18,
    ayahNumber: 10,
    page: 294,
    createdAt: 1000,
  });
  // Saved later in time, earlier in Quranic order (Surah 2 Ayah 27)
  const baqara27 = createProgressBookmark({
    surahNumber: 2,
    ayahNumber: 27,
    page: 5,
    createdAt: 2000,
  });
  // Saved last in time, earliest in Quranic order (Surah 1 Ayah 5)
  const fatiha5 = createProgressBookmark({
    surahNumber: 1,
    ayahNumber: 5,
    page: 1,
    createdAt: 3000,
  });
  // Same surah, earlier ayah than baqara27
  const baqara17 = createProgressBookmark({
    surahNumber: 2,
    ayahNumber: 17,
    page: 4,
    createdAt: 4000,
  });

  assert.notEqual(kahf.id, baqara27.id);
  assert.equal(baqara27.surahName, 'البقرة');
  assert.equal(baqara27.juz, 1);
  assert.ok(compareQuranicPosition(kahf, baqara27) > 0);
  assert.ok(compareQuranicPosition(baqara27, baqara17) > 0);

  const list = [fatiha5, baqara27, kahf, baqara17];
  assert.equal(findFurthestBookmarkId(list), kahf.id);

  // Deleting kahf moves the star to baqara27 (NOT baqara17 even though baqara17 has newer createdAt)
  const afterDeleteKahf = list.filter((b) => b.id !== kahf.id);
  assert.equal(findFurthestBookmarkId(afterDeleteKahf), baqara27.id);
  assert.equal(findFurthestBookmarkId([]), null);
});

test('QuranSearch resolves exact pages for Surah+Ayah and normalizes Arabic Surah queries', () => {
  assert.equal(resolveTargetPageForSurahAyah(1, 1), 1);
  assert.equal(resolveTargetPageForSurahAyah(2, 1), 2);
  assert.equal(resolveTargetPageForSurahAyah(2, 27), 5);
  assert.equal(resolveTargetPageForSurahAyah(18, 10), 294);
  assert.equal(resolveTargetPageForSurahAyah(114, 1), 604);

  const imran = searchSurahs('ال عمران');
  assert.ok(imran.some((s) => s.number === 3));

  const baqara = searchSurahs('البقره');
  assert.ok(baqara.some((s) => s.number === 2));

  const byNum = searchSurahs('18');
  assert.equal(byNum[0]?.number, 18);
});

test('ContinuousMushafMode stacks pages vertically with invariant aspect ratio and preserves page/zoom across toggles', () => {
  const ratio = 345 / 550;
  const mobileVp = {width: 390, height: 844};
  const desktopVp = {width: 1440, height: 900};

  const mobileBase = computeBasePageLayout(mobileVp, ratio, 'contain');
  const desktopBase = computeBasePageLayout(desktopVp, ratio, 'contain');

  // Zoom 1.0 and 2.5 preserve exact SVG aspect ratio without distortion
  const m1 = computeContinuousSlotMetrics(mobileBase, 1.0);
  const m2 = computeContinuousSlotMetrics(mobileBase, 2.5);
  assert.ok(Math.abs(m1.slotWidth / m1.slotHeight - ratio) < 0.01);
  assert.ok(Math.abs(m2.slotWidth / m2.slotHeight - ratio) < 0.01);

  const d1 = computeContinuousSlotMetrics(desktopBase, 1.0);
  assert.ok(Math.abs(d1.slotWidth / d1.slotHeight - ratio) < 0.01);

  // Entering continuous mode at page 18 positions scrollTop directly at page 18 (not page 1)
  const startScroll = computeScrollTopForPage(18, m1.stride);
  assert.equal(resolveVisiblePageFromScrollTop(startScroll, mobileVp.height, m1.stride), 18);

  // Scrolling vertically advances from 18 -> 19 -> 20 cleanly
  const afterScrollDown = startScroll + m1.stride * 2;
  const currentContinuousPage = resolveVisiblePageFromScrollTop(
    afterScrollDown,
    mobileVp.height,
    m1.stride
  );
  assert.equal(currentContinuousPage, 20);

  // Re-entering continuous mode from 20 and zooming preserves page 20
  const reprojected = reprojectScrollTopOnZoomChange({
    oldScrollTop: afterScrollDown,
    oldStride: m1.stride,
    newStride: m2.stride,
  });
  assert.equal(resolveVisiblePageFromScrollTop(reprojected, mobileVp.height, m2.stride), 20);

  // DOM window stays strictly bounded <= 8 pages
  const win = computeVisiblePageWindow(currentContinuousPage);
  assert.ok(win.length <= 8);
  assert.ok(win.includes(19) && win.includes(20) && win.includes(21));
});

test('UnifiedReadingPosition tracks page 27->30 scroll progression + closest Ayah and AutoScroll supports 0.5x..3x speeds without 4x', () => {
  const ratio = 345 / 550;
  const vp = {width: 390, height: 844};
  const base = computeBasePageLayout(vp, ratio, 'contain');
  const metrics = computeContinuousSlotMetrics(base, 1.0);

  // Start at page 27
  const startScroll = computeScrollTopForPage(27, metrics.stride);
  const startPos = resolveContinuousReadingPosition({
    scrollTop: startScroll,
    viewportHeight: vp.height,
    stride: metrics.stride,
  });
  assert.equal(startPos.page, 27);

  // Scroll down 3 pages to page 30
  const page30Ayahs = [
    {
      surahNumber: 2,
      ayahNumber: 191,
      x: 100,
      y: 80,
      polygon: 'M 0 20 L 340 20 L 340 120 L 0 120 Z',
    },
    {
      surahNumber: 2,
      ayahNumber: 194,
      x: 100,
      y: 340,
      polygon: 'M 0 260 L 340 260 L 340 420 L 0 420 Z',
    },
  ];
  const scrollAt30Middle = computeScrollTopForPage(30, metrics.stride) + metrics.stride * 0.28;
  const posAt30 = resolveContinuousReadingPosition({
    scrollTop: scrollAt30Middle,
    viewportHeight: vp.height,
    stride: metrics.stride,
    pageAyahs: page30Ayahs,
    viewBox: {minX: 0, minY: 0, width: 345, height: 550},
  });

  // Exiting Continuous Mode uses posAt30.page (30), never reverts to start page (27)
  assert.equal(posAt30.page, 30);
  assert.equal(posAt30.surahNumber, 2);
  assert.equal(posAt30.ayahNumber, 194);

  const closestTop = resolveClosestAyahAtPageRatio(
    page30Ayahs,
    {minX: 0, minY: 0, width: 345, height: 550},
    0.12
  );
  assert.equal(closestTop?.ayahNumber, 191);

  // Verify updated speed scale: 0.5x, 1x, 2x, 3x (no 4x)
  const levels = AUTO_SCROLL_SPEED_OPTIONS.map((o) => o.level);
  assert.deepEqual(levels, [0.5, 1, 2, 3]);
  assert.ok(getAutoScrollPxPerSec(0.5) < getAutoScrollPxPerSec(1));
  assert.equal(getAutoScrollPxPerSec(1), 14);
  assert.equal(getAutoScrollPxPerSec(2), 26);
  assert.equal(getAutoScrollPxPerSec(3), 42);
});

test('Khatmah planner computes exact daily pages and next-day stop pages across days', () => {
  // 604 pages in 121 days -> 5 pages/day (Day 1 stops at page 5, Day 2 reads 5 pages 6..10)
  const preview = previewDailyPagesForTarget(121, 1);
  assert.equal(preview.dailyPages, 5);
  assert.equal(preview.firstDayStopPage, 5);

  const plan = createKhatmahPlan({targetDays: 121, startPage: 1, todayKey: '2026-11-24'});
  const day1Status = computeKhatmahStatus(plan, '2026-11-24');
  assert.equal(day1Status.todayDone, false);
  assert.equal(day1Status.todayPagesCount, 5);
  assert.equal(day1Status.todayStartPage, 1);
  assert.equal(day1Status.todayStopPage, 5);

  const afterDay1 = completeTodayKhatmahWird(plan, undefined, '2026-11-24');
  assert.equal(afterDay1.completedUntilPage, 5);

  const sameDayStatus = computeKhatmahStatus(afterDay1, '2026-11-24');
  assert.equal(sameDayStatus.todayDone, true);
  assert.equal(sameDayStatus.nextPagesCount, 5);
  assert.equal(sameDayStatus.nextStartPage, 6);
  assert.equal(sameDayStatus.nextStopPage, 10);

  // Next day reminder automatically proposes reading 5 more pages stopping at page 10
  const day2Status = computeKhatmahStatus(afterDay1, '2026-11-25');
  assert.equal(day2Status.todayDone, false);
  assert.equal(day2Status.currentDayNumber, 2);
  assert.equal(day2Status.todayPagesCount, 5);
  assert.equal(day2Status.todayStartPage, 6);
  assert.equal(day2Status.todayStopPage, 10);
});

test('Spread mode on rotated landscape phone provides vertical scroll and horizontal pan bounds', () => {
  const landscapeVp = {width: 844, height: 390};
  const ratio = 345 / 550;

  // Fill-width in landscape spread scales each page to half viewport width -> taller than 390px
  const fillWidthSpread = computeBasePageLayout(landscapeVp, ratio, 'fill-width', undefined, 'spread');
  const fillBounds = computePanBounds(landscapeVp, fillWidthSpread, 1, 'spread');
  assert.ok(fillBounds.maxY - fillBounds.minY > 150);

  // Contain in landscape spread when zoomed in (3x) exposes both horizontal & vertical pan room
  const containSpread = computeBasePageLayout(landscapeVp, ratio, 'contain', undefined, 'spread');
  const zoomedBounds = computePanBounds(landscapeVp, containSpread, 3, 'spread');
  assert.ok(zoomedBounds.maxX - zoomedBounds.minX > 100);
  assert.ok(zoomedBounds.maxY - zoomedBounds.minY > 100);
});

test('OpticalGlass surface geometry keeps center flat and curves rim normals with distinct tier calibration', () => {
  // Center plateau must remain optically flat (zero lateral normal, full dome height)
  const centerSample = computeGlassSurfaceSample({
    x: 180,
    y: 28,
    width: 360,
    height: 56,
    cornerRadius: 28,
    bevelPx: 16,
  });
  assert.equal(centerSample.t, 0);
  assert.equal(centerSample.nx, 0);
  assert.equal(centerSample.ny, 0);
  assert.equal(centerSample.nz, 1);

  // Top edge rim curves upward (negative ny), bottom edge rim curves downward (positive ny)
  const topRim = computeGlassSurfaceSample({
    x: 180,
    y: 2,
    width: 360,
    height: 56,
    cornerRadius: 28,
    bevelPx: 16,
  });
  const bottomRim = computeGlassSurfaceSample({
    x: 180,
    y: 54,
    width: 360,
    height: 56,
    cornerRadius: 28,
    bevelPx: 16,
  });
  assert.ok(topRim.t > 0.8);
  assert.ok(topRim.ny < -0.5);
  assert.ok(bottomRim.ny > 0.5);

  // Distinct optical profiles across pill, lens, and frosted tiers:
  // compact pills/lenses remain crystal clear in center with stronger magnification,
  // while large frosted sheets use smooth soft-blur + non-streaking bevel refraction (<= 0.42 * bevel)
  const pillCfg = getOpticalTierConfig('pill', 360, 56);
  const lensCfg = getOpticalTierConfig('lens', 64, 34);
  const frostedCfg = getOpticalTierConfig('frosted', 366, 574);
  assert.ok(lensCfg.magnify > pillCfg.magnify);
  assert.ok(pillCfg.magnify > frostedCfg.magnify);
  assert.equal(pillCfg.blurCenterPx, 0);
  assert.ok(frostedCfg.blurCenterPx >= 4.0);
  assert.ok(frostedCfg.blurCenterPx > frostedCfg.blurEdgePx);
  assert.ok(pillCfg.refractPx / pillCfg.maxBevelPx > frostedCfg.refractPx / frostedCfg.maxBevelPx);
  assert.ok(frostedCfg.refractPx <= frostedCfg.maxBevelPx * 0.42);
  assert.equal(pillCfg.animateSweep, true);
  assert.equal(frostedCfg.animateSweep, false);

  // Verify rounded static glass selection rects for multi-line Ayahs
  const glassRects = getAyahGlassRects(
    'M 0.0 0.0 L 341.75 0.0 L 341.75 38.5 L 0.0 38.5 Z M 38.12 38.5 L 341.75 38.5 L 341.75 79.5 L 38.12 79.5 Z'
  );
  assert.equal(glassRects.length, 2);
  assert.ok(glassRects[0].rx >= 2.5 && glassRects[0].rx <= 6.0);
  assert.ok(glassRects[1].width < glassRects[0].width);
});

test('PhysicalPageCurl adapts fold tilt dynamically to finger Y and tracks RTL swipe 1:1', () => {
  const topCorner = computePhysicalCurlGeometry({
    width: 390,
    height: 844,
    direction: 'next',
    progress: 0.25,
    startY: 110,
    pointerY: 180,
  });
  const bottomCorner = computePhysicalCurlGeometry({
    width: 390,
    height: 844,
    direction: 'next',
    progress: 0.25,
    startY: 740,
    pointerY: 660,
  });
  assert.ok(topCorner.normal.y > 0);
  assert.ok(bottomCorner.normal.y < 0);
  assert.ok(topCorner.hasBackFlap && bottomCorner.hasBackFlap);
  assert.ok(topCorner.reflectMatrixCss.startsWith('matrix('));

  // 'next' crease progresses left->right, 'prev' crease progresses right->left
  const nextLate = computePhysicalCurlGeometry({
    width: 390,
    height: 844,
    direction: 'next',
    progress: 0.75,
    startY: 422,
    pointerY: 422,
  });
  const prevEarly = computePhysicalCurlGeometry({
    width: 390,
    height: 844,
    direction: 'prev',
    progress: 0.2,
    startY: 422,
    pointerY: 422,
  });
  const prevLate = computePhysicalCurlGeometry({
    width: 390,
    height: 844,
    direction: 'prev',
    progress: 0.8,
    startY: 422,
    pointerY: 422,
  });
  assert.ok(nextLate.creasePoint.x > topCorner.creasePoint.x);
  assert.ok(prevLate.creasePoint.x < prevEarly.creasePoint.x);
});

test('Khatmah auto-completes dynamically via bookmark across arbitrary page targets', () => {
  // Plan A: 121 days -> 5 pages/day (page 1..5 -> tomorrow reads 5 pages until 10)
  const plan5 = createKhatmahPlan({targetDays: 121, startPage: 1, todayKey: '2026-11-24'});

  // Saving bookmark on page 3 does NOT prematurely complete page 5 target
  const earlyBookmark = evaluateKhatmahAutoCompletion(
    plan5,
    {source: 'bookmark', page: 3},
    '2026-11-24'
  );
  assert.equal(earlyBookmark, null);

  // Saving bookmark on page 5 DOES auto-complete day 1 and prints dynamic next-day target (page 10)
  const done5 = evaluateKhatmahAutoCompletion(
    plan5,
    {source: 'bookmark', page: 5},
    '2026-11-24'
  );
  assert.ok(done5?.completed);
  assert.equal(done5?.completedPagesCount, 5);
  assert.equal(done5?.reachedPage, 5);
  assert.ok(done5?.message?.includes('تم قراءة ٥ صفحات'));
  assert.ok(done5?.message?.includes('١٠'));

  // Plan B: 60 days -> 11 pages/day initially (NOT hardcoded to 5!) completed via bookmark on stop page
  const plan11 = createKhatmahPlan({targetDays: 60, startPage: 1, todayKey: '2026-11-24'});
  const st11 = computeKhatmahStatus(plan11, '2026-11-24');
  assert.equal(st11.todayPagesCount, 11);
  assert.equal(st11.todayStopPage, 11);

  const bookmarkDone = evaluateKhatmahAutoCompletion(
    plan11,
    {source: 'bookmark', page: 11},
    '2026-11-24'
  );
  assert.ok(bookmarkDone?.completed);
  assert.equal(bookmarkDone?.completedPagesCount, 11);
  assert.ok(bookmarkDone?.message?.includes(formatKhatmahPagesPhrase(11, 'object')));
  assert.ok(bookmarkDone?.message?.includes(String.fromCharCode(0x0660 + 2, 0x0660 + 2)));
});

test('TasmeeSvgMaskOverlay places verse badge at exact Mushaf medallion (ayah.x, ayah.y) and RTL end fallback', () => {
  // Real coordinates from page 3 Ayah 6 where ayah.x/y mark the exact verse-end ornament
  const rects = [
    {x: 0, y: 0.75, width: 337.75, height: 40.25, rx: 4},
    {x: 254.12, y: 41.0, width: 83.63, height: 41.5, rx: 4},
  ];
  const exactPos = resolveTasmeeBadgePosition({x: 265.17, y: 64.13}, rects);
  assert.deepEqual(exactPos, {x: 265.17, y: 64.13});

  // Fallback when x/y are zero picks the RTL end (left side of the LAST line rect, not start of line 1)
  const fallbackPos = resolveTasmeeBadgePosition({x: 0, y: 0}, rects);
  assert.ok(fallbackPos);
  assert.ok(fallbackPos.x < 270);
  assert.ok(fallbackPos.y > 41);

  // Only classic-dark and classic-light themes remain active (aged-parchment migrates to classic-light)
  assert.equal(MUSHAF_THEMES['classic-dark'].id, 'classic-dark');
  assert.equal(MUSHAF_THEMES['classic-light'].id, 'classic-light');
  assert.equal(
    (MUSHAF_THEMES as unknown as Record<string, {id: string}>)['aged-parchment'].id,
    'classic-light'
  );
});

test('TajweedParser parses nested quran-tajweed annotations cleanly without leaving raw brackets', () => {
  const sample = 'بِسْمِ [h:1[ٱ]للَّهِ [h:2[ٱ][l[ل]رَّحْمَ[n[ـٰ]نِ [h:3[ٱ][l[ل]رَّح[p[ِي]مِ';
  const segments = parseTajweedTaggedText(sample);
  assert.ok(segments.length > 5);
  assert.ok(segments.some((s) => s.rule === 'madd_normal' && s.text === 'ـٰ'));
  assert.ok(segments.some((s) => s.rule === 'madd_medium' && s.text === 'ِي'));
  assert.ok(segments.some((s) => s.rule === 'silent' && s.text === 'ٱ'));

  const stripped = stripTajweedTags(sample);
  assert.equal(stripped, 'بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ');
  assert.ok(!stripped.includes('[') && !stripped.includes(']'));
});

test('MUSHAF_EDITIONS exposes Clean SVG and Madinah Tajweed editions', () => {
  assert.equal(MUSHAF_EDITIONS.length, 2);
  assert.equal(MUSHAF_EDITIONS[0].id, 'madinah-clean');
  assert.equal(MUSHAF_EDITIONS[1].id, 'madinah-tajweed');
  assert.equal(getMushafEditionMeta('madinah-clean').svgSource, 'hafs');
  assert.equal(getMushafEditionMeta('madinah-tajweed').svgSource, 'hafs-tajweed');
});

test('ReadingMotivation computes concise Hadith encouragement for unstarted and dynamic remaining% for paused progress', () => {
  const baseActivity = {
    hasStarted: false,
    highestPage: 0,
    lastReadAt: null,
    lastReadDayKey: null,
    notificationsEnabled: true,
    permissionsPrompted: true,
    lastNotificationAt: 0,
  };

  // 1. User has not started reading yet -> motivates gently with "even 1 page" + consistency Hadith
  const unstarted = computeReadingMotivation({
    khatmahPlan: null,
    currentPage: 1,
    bookmarks: [],
    activity: baseActivity,
    todayKey: '2026-11-28',
  });
  assert.equal(unstarted.status, 'not_started');
  assert.equal(unstarted.completedPct, 0);
  assert.equal(unstarted.remainingPct, 100);
  assert.ok(unstarted.title.includes('صفحة'));
  assert.ok(unstarted.body.includes('أحبُّ الأعمال إلى الله أدومُها وإن قلّ'));

  // 2. User reached ~25% (page 151) on an earlier day and paused -> dynamic remaining 75% (٧٥٪)
  const quarterDone = computeReadingMotivation({
    khatmahPlan: null,
    currentPage: 151,
    bookmarks: [],
    activity: {
      ...baseActivity,
      hasStarted: true,
      highestPage: 151,
      lastReadDayKey: '2026-11-25',
    },
    todayKey: '2026-11-28',
  });
  assert.equal(quarterDone.status, 'in_progress_paused');
  assert.equal(quarterDone.completedPct, 25);
  assert.equal(quarterDone.remainingPct, 75);
  assert.ok(quarterDone.title.includes('فاضلك ٧٥٪'));
  assert.ok(quarterDone.body.includes('أحبُّ الأعمال إلى الله أدومُها وإن قلّ'));

  // 3. User reached ~50% (page 302) -> dynamic remaining changes to 50% (٥٠٪)
  const halfDone = computeReadingMotivation({
    khatmahPlan: null,
    currentPage: 302,
    bookmarks: [],
    activity: {
      ...baseActivity,
      hasStarted: true,
      highestPage: 302,
      lastReadDayKey: '2026-11-26',
    },
    todayKey: '2026-11-28',
  });
  assert.equal(halfDone.completedPct, 50);
  assert.equal(halfDone.remainingPct, 50);
  assert.ok(halfDone.title.includes('فاضلك ٥٠٪'));

  // 4. Completed page 604 -> 100% completed, 0% remaining
  const finished = computeReadingMotivation({
    khatmahPlan: null,
    currentPage: 604,
    bookmarks: [],
    activity: {
      ...baseActivity,
      hasStarted: true,
      highestPage: 604,
      lastReadDayKey: '2026-11-28',
    },
    todayKey: '2026-11-28',
  });
  assert.equal(finished.status, 'completed');
  assert.equal(finished.completedPct, 100);
  assert.equal(finished.remainingPct, 0);
});

test('AyahMiniActions viewport projection and clamping stay strictly inside visible reading safe bounds', () => {
  const viewBox = {minX: 0, minY: 0, width: 345, height: 550};

  // 1. Ayah at very top of page flips menu cleanly BELOW instead of clipping off the top edge
  const topAyah = {
    surahNumber: 2,
    ayahNumber: 6,
    x: 20,
    y: 40,
    polygon: 'M 4 8 L 340 8 L 340 42 L 4 42 Z',
  };
  const topBox = projectAyahBoxToViewport({
    ayah: topAyah,
    viewBox,
    innerLeft: 12,
    innerTop: 32,
    innerWidth: 366,
    innerHeight: 620,
  });
  const topMenu = computeViewportClampedMenuPosition({
    centerXPx: topBox.centerXPx,
    topYPx: topBox.topYPx,
    bottomYPx: topBox.bottomYPx,
    viewportWidth: 390,
    viewportHeight: 844,
  });
  assert.equal(topMenu.placement, 'below');
  assert.ok(topMenu.yPx >= 48);
  assert.ok(topMenu.xPx >= 48 && topMenu.xPx <= 390 - 48);

  // 2. Ayah on extreme right/left edge when zoomed-in clamps horizontally inside viewport edges
  const sideAyah = {
    surahNumber: 2,
    ayahNumber: 12,
    x: 335,
    y: 300,
    polygon: 'M 300 260 L 342 260 L 342 300 L 300 300 Z',
  };
  const zoomedSideBox = projectAyahBoxToViewport({
    ayah: sideAyah,
    viewBox,
    innerLeft: 0,
    innerTop: 100,
    innerWidth: 780,
    innerHeight: 1240,
  });
  const clampedRight = computeViewportClampedMenuPosition({
    centerXPx: zoomedSideBox.centerXPx,
    topYPx: zoomedSideBox.topYPx,
    bottomYPx: zoomedSideBox.bottomYPx,
    viewportWidth: 390,
    viewportHeight: 844,
  });
  assert.ok(clampedRight.xPx <= 390 - 48);
  assert.ok(clampedRight.xPx >= 48);
  assert.ok(clampedRight.yPx <= 844 - 84);

  // 3. Ayah at very bottom keeps menu above the bottom dock safe zone
  const bottomAyah = {
    surahNumber: 2,
    ayahNumber: 16,
    x: 170,
    y: 540,
    polygon: 'M 40 510 L 300 510 L 300 546 L 40 546 Z',
  };
  const bottomBox = projectAyahBoxToViewport({
    ayah: bottomAyah,
    viewBox,
    innerLeft: 12,
    innerTop: 32,
    innerWidth: 366,
    innerHeight: 740,
  });
  const bottomMenu = computeViewportClampedMenuPosition({
    centerXPx: bottomBox.centerXPx,
    topYPx: bottomBox.topYPx,
    bottomYPx: bottomBox.bottomYPx,
    viewportWidth: 390,
    viewportHeight: 844,
  });
  assert.equal(bottomMenu.placement, 'above');
  assert.ok(bottomMenu.yPx <= 844 - 84);
});

test('Manual performanceProfile selection switches cleanly between Strong (performance) and Weak (light) modes', () => {
  setDynamicPerformanceTier('performance');
  assert.equal(loadPerformanceProfile(), 'performance');
  assert.equal(getDynamicPerformanceState().isThrottled, false);

  savePerformanceProfile('light');
  assert.equal(loadPerformanceProfile(), 'light');
  assert.equal(getDynamicPerformanceState().isThrottled, true);

  savePerformanceProfile('performance');
  assert.equal(loadPerformanceProfile(), 'performance');
});

test('MacGenie builds soft-cornered S-funnel polygon with continuous shadow handoff and unclips at rest', () => {
  // 1. Settled open state (progress = 1) unclips shadow & clears filter/transform cleanly
  const openFrame = computeGenieFrame({
    progress: 1,
    anchorEdge: 'bottom',
    anchorX: DOCK_FALLBACK_ANCHOR_X.settings,
  });
  assert.equal(openFrame.clipPath, 'none');
  assert.equal(openFrame.transform, 'none');
  assert.equal(openFrame.filter, 'none');
  assert.equal(openFrame.opacity, 1);

  // 2. Mid-transition (progress = 0.55) produces a smooth 22-vertex S-funnel + active drop-shadow
  const midSettings = computeGenieFrame({
    progress: 0.55,
    anchorEdge: 'bottom',
    anchorX: DOCK_FALLBACK_ANCHOR_X.settings,
    travelPx: 52,
  });
  assert.ok(midSettings.clipPath.startsWith('polygon('));
  const vertexMatches = midSettings.clipPath.match(/%/g);
  assert.equal(vertexMatches?.length, 44); // 22 vertices * (x% + y%)
  assert.ok(midSettings.transform.includes('translate3d('));
  assert.ok(midSettings.transformOrigin.startsWith(`${(DOCK_FALLBACK_ANCHOR_X.settings * 100).toFixed(1)}% 100%`));
  assert.ok(midSettings.filter.startsWith('drop-shadow('));
  assert.equal(midSettings.opacity, 1);

  // 3. Settling phase (progress = 0.92) expands shadow bleed outward and drops redundant filter
  const settlingFrame = computeGenieFrame({
    progress: 0.92,
    anchorEdge: 'bottom',
    anchorX: DOCK_FALLBACK_ANCHOR_X.bookmarks,
  });
  assert.ok(settlingFrame.clipPath.includes('-'));
  assert.equal(settlingFrame.filter, 'none');

  // 4. Top-anchored banner pulls upward (negative translateY) with origin at top
  const midTop = computeGenieFrame({
    progress: 0.45,
    anchorEdge: 'top',
    anchorX: 0.5,
    travelPx: 30,
  });
  assert.ok(midTop.transformOrigin.endsWith('0%'));
  assert.ok(midTop.transform.includes(', -'));

  // 5. Tucked state (progress = 0) fades to 0 inside anchor
  const closedFrame = computeGenieFrame({progress: 0, anchorEdge: 'bottom'});
  assert.equal(closedFrame.opacity, 0);
  assert.equal(closedFrame.filter, 'none');
});

test('App language list supports 13 locales and resolves tafsir translations cleanly', () => {
  const langs = Object.keys(APP_LOCALES);
  assert.equal(langs.length, 13);
  assert.ok(langs.includes('en'));
  assert.ok(langs.includes('ar'));
  assert.ok(langs.includes('fr'));
  assert.ok(langs.includes('de'));
  assert.ok(langs.includes('tr'));
  assert.ok(langs.includes('id'));
  assert.ok(langs.includes('ur'));

  assert.equal(isSupportedAppLanguage('ar'), true);
  assert.equal(isSupportedAppLanguage('xx'), false);
  assert.equal(getAppStrings('ar').dir, 'rtl');
  assert.equal(getAppStrings('en').dir, 'ltr');
  assert.equal(getAppStrings('fr').onboarding.confirmBtn, 'Confirmer');

  assert.equal(resolveTafsirPatchForLanguage('ar').tafsirLanguageMode, 'arabic');
  assert.deepEqual(resolveTafsirPatchForLanguage('fr'), {
    tafsirLanguageMode: 'foreign',
    foreignTranslationEdition: 'fr.hamidullah',
  });
  assert.deepEqual(resolveTafsirPatchForLanguage('en'), {
    tafsirLanguageMode: 'foreign',
    foreignTranslationEdition: 'en.sahih',
  });
});

test('Onboarding confirmation and Restart strings are cleanly localized across all 13 languages', () => {
  assert.equal(getAppStrings('ar').onboarding.confirmBtn, 'تأكيد');
  assert.equal(getAppStrings('ar').settings.restartIntroBtn, 'إعادة تشغيل المقدمة من البداية');

  assert.equal(getAppStrings('en').onboarding.confirmBtn, 'Confirm');
  assert.equal(getAppStrings('en').settings.restartIntroBtn, 'Restart Intro from Beginning');

  const locales = Object.values(APP_LOCALES);
  assert.equal(locales.length, 13);
  for (const locale of locales) {
    assert.ok(locale.onboarding.confirmBtn.trim().length > 0);
    assert.ok(locale.onboarding.languageMenuTitle.trim().length > 0);
    assert.ok(locale.onboarding.languageMenuSubtitle.trim().length > 0);
    assert.ok(locale.onboarding.confirmLanguageBtn.trim().length > 0);
    assert.ok(locale.settings.restartIntroBtn.trim().length > 0);
    assert.ok(locale.settings.advancedBtn.trim().length > 0);
    assert.ok(locale.settings.advancedTitle.trim().length > 0);
    assert.ok(locale.settings.cleanMushafTitle.trim().length > 0);
    assert.ok(locale.settings.tajweedMushafTitle.trim().length > 0);
    assert.ok(locale.settings.tajweedMushafDesc.trim().length > 0);
    assert.ok(locale.settings.tajweedLegendTitle.trim().length > 0);
  }
});

test('Tajweed letter colorizer tags glyphs with data-tj and sets madinah-tajweed edition', async () => {
  const {applyTajweedToLetterSvg} = await import('../src/lib/tajweedSvgColorizer.ts');
  const sampleSvg = `<svg viewBox="0 0 100 100"><g class="page" data-page="2"><g class="line"><g class="word" data-word-key="2:1:1" data-rasm-uthmani="الٓمٓ"><g class="letter" data-text="الٓمٓ" data-at="1"><path data-kind="body" d="M10 10"/></g></g></g></g></svg>`;
  const annotations = {
    ruleIds: ['madd-lazim-harfi'],
    spans: {
      '2:1': [[0, 4, 0]] as Array<[number, number, number]>,
    },
  };
  const colored = applyTajweedToLetterSvg(sampleSvg, annotations);
  assert.ok(colored.includes('data-edition="madinah-tajweed"'));
  assert.ok(colored.includes('data-tj="madd_long"'));
});

test('Madinah Tajweed Page 1-2 aligns kfqc Ayah polygons into letters SVG viewBox while preserving Page 3+', () => {
  const samplePage1 = [
    {
      surahNumber: 1,
      ayahNumber: 1,
      x: 66.48,
      y: 34.46,
      polygon: '181.08,18.31 57.54,18.31 57.54,48.94 181.08,48.94',
    },
  ];
  const aligned1 = alignAyahsForTajweedPage(1, samplePage1);
  assert.equal(aligned1.length, 1);
  assert.ok(Math.abs(aligned1[0].x - (66.48 + TAJWEED_FATIHAT_OFFSET_X)) < 0.02);
  assert.ok(Math.abs(aligned1[0].y - (34.46 + TAJWEED_FATIHAT_OFFSET_Y)) < 0.02);

  const subpaths1 = parsePolygonSubpaths(aligned1[0].polygon);
  assert.equal(subpaths1.length, 1);
  assert.ok(Math.abs(subpaths1[0][0].x - (181.08 + TAJWEED_FATIHAT_OFFSET_X)) < 0.02);
  assert.ok(Math.abs(subpaths1[0][0].y - (18.31 + TAJWEED_FATIHAT_OFFSET_Y)) < 0.02);

  const aligned2 = alignAyahsForTajweedPage(2, samplePage1);
  assert.ok(aligned2[0].y > 200);

  const page3Unchanged = alignAyahsForTajweedPage(3, samplePage1);
  assert.deepEqual(page3Unchanged, samplePage1);

  const vb = parseViewBox('<svg data-edition="madinah-tajweed" viewBox="0 0 345 550"></svg>', 1, aligned1);
  assert.ok(vb.minY <= 118);
  assert.ok(vb.minY + vb.height >= subpaths1[0][2].y);

  // Clean Madinah page 1 behavior remains independent of madinah-tajweed header inclusion
  const cleanVb = parseViewBox('<svg viewBox="-53.31 -198.48 345 550"></svg>', 1, samplePage1);
  assert.ok(cleanVb.minY < 0);
});

test('Tasmee Ayah range normalizer and mask filter handle optional bounds, Arabic digits, and multi-surah pages', () => {
  // Both empty -> whole Surah
  const whole = normalizeTasmeeAyahRange({surahNumber: 1, startInput: '', endInput: ''});
  assert.equal(whole.surahNumber, 1);
  assert.equal(whole.startAyah, 1);
  assert.equal(whole.endAyah, 7);
  assert.equal(whole.isWholeSurah, true);
  assert.equal(whole.startPage, 1);

  // Start only -> start..maxAyah
  const startOnly = normalizeTasmeeAyahRange({surahNumber: 2, startInput: '٢٥٥', endInput: ''});
  assert.equal(startOnly.startAyah, 255);
  assert.equal(startOnly.endAyah, 286);
  assert.equal(startOnly.startPage, resolveTargetPageForSurahAyah(2, 255));
  assert.equal(startOnly.isWholeSurah, false);

  // End only -> 1..end
  const endOnly = normalizeTasmeeAyahRange({surahNumber: 2, startInput: null, endInput: '٥'});
  assert.equal(endOnly.startAyah, 1);
  assert.equal(endOnly.endAyah, 5);
  assert.equal(endOnly.totalAyahs, 5);

  // Swapped bounds -> automatically ordered
  const swapped = normalizeTasmeeAyahRange({surahNumber: 18, startInput: '20', endInput: '10'});
  assert.equal(swapped.startAyah, 10);
  assert.equal(swapped.endAyah, 20);
  assert.equal(swapped.totalAyahs, 11);

  // Range filter isolates targeted Surah & Ayahs on shared pages
  const range = {surahNumber: 113, startAyah: 1, endAyah: 5};
  assert.equal(isAyahInTasmeeRange({surahNumber: 113, ayahNumber: 3}, range), true);
  assert.equal(isAyahInTasmeeRange({surahNumber: 112, ayahNumber: 1}, range), false);
  assert.equal(isAyahInTasmeeRange({surahNumber: 114, ayahNumber: 1}, range), false);
  assert.equal(isAyahInTasmeeRange({surahNumber: 112, ayahNumber: 1}, null), true);
});

test('Quran Ayah text search matches Uthmani verses across standard Arabic queries with page numbers', () => {
  const index = buildQuranSearchIndex([
    {s: 1, a: 1, w: ['بِسْمِ', 'ٱللَّهِ', 'ٱلرَّحْمَـٰنِ', 'ٱلرَّحِيمِ']},
    {s: 2, a: 3, w: ['ٱلَّذِينَ', 'يُؤْمِنُونَ', 'بِٱلْغَيْبِ', 'وَيُقِيمُونَ', 'ٱلصَّلَوٰةَ']},
    {s: 2, a: 284, w: ['لِّلَّهِ', 'مَا', 'فِى', 'ٱلسَّمَـٰوَٰتِ', 'وَمَا', 'فِى', 'ٱلْأَرْضِ']},
  ]);

  const rahmanHits = searchQuranAyahs(index, 'الرحمن');
  assert.equal(rahmanHits.total, 1);
  assert.equal(rahmanHits.results[0].surahNumber, 1);
  assert.equal(rahmanHits.results[0].ayahNumber, 1);
  assert.equal(rahmanHits.results[0].page, 1);

  const salahHits = searchQuranAyahs(index, 'يقيمون الصلاة');
  assert.equal(salahHits.total, 1);
  assert.equal(salahHits.results[0].surahNumber, 2);
  assert.equal(salahHits.results[0].ayahNumber, 3);
  assert.equal(salahHits.results[0].page, 2);

  const samawatHits = searchQuranAyahs(index, 'السماوات');
  assert.equal(samawatHits.total, 1);
  assert.equal(samawatHits.results[0].surahNumber, 2);
  assert.equal(samawatHits.results[0].ayahNumber, 284);
  assert.equal(samawatHits.results[0].page, 49);
});

test('Basmalah stripping aligns Surah 68 Ayah 1 word boxes directly to ن والقلم without shifting', () => {
  const qalamTokens = ['بِسْمِ', 'ٱللَّهِ', 'ٱلرَّحْمَٰنِ', 'ٱلرَّحِيمِ', 'نٓ', 'وَٱلْقَلَمِ', 'وَمَا', 'يَسْطُرُونَ'];
  const stripped = stripPrependedBasmalahTokens(68, 1, qalamTokens);
  assert.deepEqual(stripped, ['نٓ', 'وَٱلْقَلَمِ', 'وَمَا', 'يَسْطُرُونَ']);

  // Surah 1 keeps Basmalah (it IS Ayah 1:1) and Surah 9 has no Basmalah
  const fatiha = stripPrependedBasmalahTokens(1, 1, ['بِسْمِ', 'ٱللَّهِ', 'ٱلرَّحْمَٰنِ', 'ٱلرَّحِيمِ']);
  assert.equal(fatiha.length, 4);

  const tawbah = stripPrependedBasmalahTokens(9, 1, ['بَرَآءَةٌۭ', 'مِّنَ', 'ٱللَّهِ']);
  assert.equal(tawbah.length, 3);
});

test('Tasmee rectangular background masks cover full Ayahs + medallions cleanly and peel away word-by-word RTL', () => {
  const payload = {
    page: 564,
    svg: '<svg viewBox="0 0 345 550"></svg>',
    sha256Svg: '',
    sha256Json: '',
    ayahs: [
      {
        surahNumber: 68,
        ayahNumber: 1,
        x: 203.33,
        y: 278.53,
        polygon: 'M 193.0 257.0 L 341.25 257.0 L 341.25 291.0 L 193.0 291.0 Z',
      },
      {
        surahNumber: 68,
        ayahNumber: 2,
        x: 40.31,
        y: 278.38,
        polygon: 'M 30.38 257.0 L 193.0 257.0 L 193.0 291.0 L 30.38 291.0 Z',
      },
      // Simulate Surah Al-Mulk adjacent-line geometry where Ayah 10's medallion sits just above Ayah 12's line
      {
        surahNumber: 67,
        ayahNumber: 10,
        x: 282.4,
        y: 495.8,
        polygon: 'M 271.0 476.3 L 341.3 476.3 L 341.3 510.0 L 271.0 510.0 Z',
      },
      {
        surahNumber: 67,
        ayahNumber: 12,
        x: 16.2,
        y: 531.8,
        polygon: 'M 0.0 508.0 L 341.3 508.0 L 341.3 550.0 L 0.0 550.0 Z',
      },
    ],
  };

  const layout = buildEstimatedPageWordLayout(payload, [
    {
      globalNumber: 5272,
      surahNumber: 68,
      surahName: 'القلم',
      ayahNumber: 1,
      text: 'بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ نٓ ۚ وَٱلْقَلَمِ وَمَا يَسْطُرُونَ',
      tafsirMuyassar: '',
    },
    {
      globalNumber: 5273,
      surahNumber: 68,
      surahName: 'القلم',
      ayahNumber: 2,
      text: 'مَآ أَنتَ بِنِعْمَةِ رَبِّكَ بِمَجْنُونٍۢ',
      tafsirMuyassar: '',
    },
  ]);

  const ayah1Words = layout.words.filter((w) => w.ayahKey === '68:1');
  assert.equal(ayah1Words.length, 4);
  assert.equal(ayah1Words[0].norm, 'ن');

  const medRadius = resolveMedallionRadius(34);

  // Before speaking any word -> whole Ayah AND verse medallion (x = 203.33) are completely hidden
  const unrevealedMasks = computeTasmeeMaskRectsForAyah({
    ayah: payload.ayahs[0],
    ayahWords: ayah1Words,
    revealedMaxWordIdx: -1,
  });
  assert.equal(unrevealedMasks.length, 1);
  assert.ok(unrevealedMasks[0].x <= 203.33 - medRadius);
  const fullRight = unrevealedMasks[0].x + unrevealedMasks[0].width;
  assert.ok(fullRight >= 341.0);

  // Glass moves onto word 0 ("نٓ") -> mask peels RTL from the right edge, words 1..3 + medallion stay hidden
  const afterWord0 = computeTasmeeMaskRectsForAyah({
    ayah: payload.ayahs[0],
    ayahWords: ayah1Words,
    revealedMaxWordIdx: 0,
  });
  assert.equal(afterWord0.length, 1);
  assert.ok(afterWord0[0].x + afterWord0[0].width < fullRight);
  assert.ok(afterWord0[0].x <= 203.33 - medRadius);

  // Glass moves onto word 1 -> mask shrinks even further
  const afterWord1 = computeTasmeeMaskRectsForAyah({
    ayah: payload.ayahs[0],
    ayahWords: ayah1Words,
    revealedMaxWordIdx: 1,
  });
  assert.equal(afterWord1.length, 1);
  assert.ok(afterWord1[0].x + afterWord1[0].width < afterWord0[0].x + afterWord0[0].width);

  // Glass reaches final word (word 3) -> entire mask (words + medallion) disappears cleanly
  const afterFinalWord = computeTasmeeMaskRectsForAyah({
    ayah: payload.ayahs[0],
    ayahWords: ayah1Words,
    revealedMaxWordIdx: 3,
  });
  assert.equal(afterFinalWord.length, 0);

  // Next-page / unlayouted fallback covers full width without adjacent-line medallions carving holes
  const mulk12Masks = computeTasmeeMaskRectsForAyah({
    ayah: payload.ayahs[3],
    revealedMaxWordIdx: -1,
  });
  assert.equal(mulk12Masks.length, 1);
  assert.ok(mulk12Masks[0].x <= 0.5);
  assert.ok(mulk12Masks[0].x + mulk12Masks[0].width >= 341.0);

  // Maknoon scale proportionally reduces medallion clearance
  assert.ok(resolveMedallionRadius(25) < resolveMedallionRadius(34));
});

test('WordLiquidGlassOverlay critically damped spring remains strictly bounded under dropped-frame dt', () => {
  let w = 44;
  let vw = 0;
  let h = 28;
  let vh = 0;
  const targetW = 92;
  const targetH = 32;
  const omega = 24 * 1.65; // max fast cadence

  // Simulate 60 dropped frames at dt = 0.04s where Forward Euler previously exploded
  for (let i = 0; i < 60; i++) {
    [w, vw] = stepCriticalSpring(w, vw, targetW, omega, 0.04);
    [h, vh] = stepCriticalSpring(h, vh, targetH, omega, 0.04);
    assert.ok(Number.isFinite(w) && w >= 43.9 && w <= targetW + 0.01, `Unexpected width: ${w}`);
    assert.ok(Number.isFinite(h) && h >= 27.9 && h <= targetH + 0.01, `Unexpected height: ${h}`);
  }
  assert.ok(Math.abs(w - targetW) < 0.01);
  assert.ok(Math.abs(h - targetH) < 0.01);

  // clampWordOverlayRect strictly prevents full-page/giant square glass dimensions
  const clamped = clampWordOverlayRect(
    {x: 350, y: 700, w: 9999, h: 9999, radius: 12},
    390,
    700
  );
  assert.ok(clamped.w <= 390 * 0.65 + 0.01);
  assert.ok(clamped.h <= 700 * 0.15 + 0.01);
  assert.ok(clamped.x + clamped.w <= 388.01);
  assert.ok(clamped.y + clamped.h <= 698.01);
});

test('parseArabicWordMeanings parses structured Quran word meanings cleanly', () => {
  const sample = `﴿ٱلۡقَيُّومُ﴾: القائمُ على كلِّ شيءٍ.

﴿سِنَةࣱ﴾: نُعاسٌ.

﴿وَلَا يَـُٔودُهُۥ﴾: ولا يُثْقِلُه.`;
  const parsed = parseArabicWordMeanings(sample);
  assert.equal(parsed.length, 3);
  assert.equal(parsed[0].word, 'ٱلۡقَيُّومُ');
  assert.equal(parsed[0].meaning, 'القائمُ على كلِّ شيءٍ.');
  assert.equal(parsed[1].word, 'سِنَةࣱ');
  assert.equal(parsed[1].meaning, 'نُعاسٌ.');
  assert.deepEqual(parseArabicWordMeanings('   '), []);
});

test('MotionEngine stepDampedSpring settles smoothly, resists NaN on large dt, and reverses mid-flight with velocity continuity', () => {
  const cfg = MOTION_SPRINGS.panelSpring;
  let state = {value: 0, velocity: 0};

  // Advance partway toward 1
  for (let i = 0; i < 12; i++) {
    state = stepDampedSpring(state, 1, cfg, 0.016);
    assert.ok(Number.isFinite(state.value) && Number.isFinite(state.velocity));
  }
  const midValue = state.value;
  const midVelocity = state.velocity;
  assert.ok(midValue > 0.15 && midValue < 1.15);
  assert.ok(midVelocity > 0);

  // Mid-flight interruption: reverse target back to 0 preserving exact position & velocity
  const firstReverseStep = stepDampedSpring(state, 0, cfg, 0.016);
  assert.ok(Number.isFinite(firstReverseStep.value) && Number.isFinite(firstReverseStep.velocity));
  // Because positive velocity carries slight momentum before spring pulls back, no discontinuous jump
  assert.ok(Math.abs(firstReverseStep.value - midValue) < 0.25);

  // Settle fully at 0
  let reversed = firstReverseStep;
  for (let i = 0; i < 180; i++) {
    reversed = stepDampedSpring(reversed, 0, cfg, 0.016);
  }
  assert.ok(isSpringSettled(reversed, 0, cfg));
  assert.ok(Math.abs(reversed.value) < 0.005);

  // Large / NaN dt clamping stability check
  const bigDt = stepDampedSpring({value: 0.2, velocity: 1.5}, 1, cfg, 99);
  assert.ok(Number.isFinite(bigDt.value) && Number.isFinite(bigDt.velocity));
  const nanDt = stepDampedSpring({value: 0.2, velocity: 1.5}, 1, cfg, Number.NaN);
  assert.ok(Number.isFinite(nanDt.value) && Number.isFinite(nanDt.velocity));
});

test('MotionEngine applyRubberBand applies logarithmic saturation bounded by maxExtent', () => {
  const dim = 120;
  const coeff = 0.55;
  const maxExtent = dim; // asymptote of (abs * c * dim) / (dim + c * abs) as abs -> inf is dim
  const small = applyRubberBand(20, dim, coeff);
  const medium = applyRubberBand(120, dim, coeff);
  const extreme = applyRubberBand(50000, dim, coeff);
  const negative = applyRubberBand(-50000, dim, coeff);

  assert.equal(applyRubberBand(0, dim, coeff), 0);
  assert.ok(small > 0 && small < 20);
  assert.ok(medium > small && medium < maxExtent);
  assert.ok(extreme > medium && extreme < maxExtent);
  assert.ok(negative < 0 && Math.abs(negative) < maxExtent);
});

test('MotionEngine surface lifecycle state machine and reactive glass energy bus work deterministically', () => {
  const energies: Array<{energy: number; activeId: string | null}> = [];
  const unsub = subscribeReactiveGlassMotion((snap) => {
    energies.push({energy: snap.motionEnergy, activeId: snap.activeSurfaceId});
  });

  transitionSurfacePhase('test-sheet', 'opening', {progress: 0.2, velocity: 1.2});
  assert.equal(getSurfaceSnapshot('test-sheet')?.phase, 'opening');
  assert.ok(energies[energies.length - 1].energy > 0);
  assert.equal(energies[energies.length - 1].activeId, 'test-sheet');

  transitionSurfacePhase('test-sheet', 'open', {progress: 1, velocity: 0, dragOffsetY: 0});
  assert.equal(getSurfaceSnapshot('test-sheet')?.phase, 'open');
  assert.equal(energies[energies.length - 1].energy, 0);

  transitionSurfacePhase('test-sheet', 'dragging', {progress: 0.7, dragOffsetY: 48, velocity: 0.4});
  assert.equal(getSurfaceSnapshot('test-sheet')?.phase, 'dragging');
  assert.ok(energies[energies.length - 1].energy > 0);

  transitionSurfacePhase('test-sheet', 'closing', {progress: 0.35, velocity: -0.9});
  assert.equal(getSurfaceSnapshot('test-sheet')?.phase, 'closing');
  assert.ok(energies[energies.length - 1].energy > 0);

  transitionSurfacePhase('test-sheet', 'closed');
  assert.equal(getSurfaceSnapshot('test-sheet'), undefined);
  assert.equal(energies[energies.length - 1].energy, 0);
  assert.equal(energies[energies.length - 1].activeId, null);

  unsub();
});

test('MotionEngine computeFlipMorphFrame bounds FLIP scale, formats transformOrigin, compensates corner radius, and delays inner content reveal', () => {
  const targetRect = {left: 40, top: 120, width: 320, height: 480};
  const tinySource = {left: 300, top: 760, width: 10, height: 10, radius: 5};

  const collapsed = computeFlipMorphFrame({
    progress: 0,
    targetRect,
    sourceRect: tinySource,
    dir: 'rtl',
  });
  const scaleMatch = collapsed.transform.match(/scale3d\(([^,]+),\s*([^,]+),/);
  assert.ok(scaleMatch, `Expected scale3d in ${collapsed.transform}`);
  const sx = Number.parseFloat(scaleMatch[1]);
  const sy = Number.parseFloat(scaleMatch[2]);
  assert.ok(sx >= 0.12 && sx <= 0.92);
  assert.ok(sy >= 0.07 && sy <= 0.88);
  assert.equal(collapsed.transformOrigin, '50% 50%');
  assert.ok(collapsed.borderRadiusCss.includes('px'));

  const preRevealMorph = computeFlipMorphFrame({
    progress: 0.08,
    targetRect,
    sourceRect: {left: 260, top: 740, width: 56, height: 44, radius: 22},
    dir: 'rtl',
  });
  // Crystal shell emerges immediately out of the origin while inner content begins revealing after 0.10
  assert.ok(preRevealMorph.opacity > 0.75 && preRevealMorph.opacity <= 1);
  assert.equal(preRevealMorph.contentOpacity, 0);
  assert.ok(preRevealMorph.contentOffsetY > 0);
  assert.ok(preRevealMorph.bezelBoost >= 0.2);

  const partialMorph = computeFlipMorphFrame({
    progress: 0.25,
    targetRect,
    sourceRect: {left: 260, top: 740, width: 56, height: 44, radius: 22},
    dir: 'rtl',
  });
  assert.equal(partialMorph.opacity, 1);
  assert.ok(partialMorph.contentOpacity > 0 && partialMorph.contentOpacity < 1);

  const rest = computeFlipMorphFrame({
    progress: 1,
    targetRect,
    sourceRect: tinySource,
    targetRadiusPx: 28,
    dir: 'ltr',
  });
  assert.equal(rest.transform, 'none');
  assert.equal(rest.opacity, 1);
  assert.equal(rest.contentOpacity, 1);
  assert.equal(rest.contentOffsetY, 0);
  assert.equal(rest.borderRadiusCss, '28px');
  assert.equal(rest.bezelBoost, 0);
});

test('MotionEngine PointerVelocityTracker, evaluateDragDismiss, and publishScrollProgress behave accurately', () => {
  const tracker = new PointerVelocityTracker(100);
  tracker.reset(100, 200, 1000);
  tracker.push(100, 240, 1050);
  const vel = tracker.getVelocity();
  assert.ok(Math.abs(vel.vy - 0.8) < 0.001);

  // Fast fling downward past 16px dismisses
  const fling = evaluateDragDismiss({
    offsetPx: 30,
    velocityPxPerMs: vel.vy,
    dismissDirection: 1,
  });
  assert.equal(fling.dismiss, true);

  // Pull-back cancel gesture overrides even large offset
  const cancelPullBack = evaluateDragDismiss({
    offsetPx: 140,
    velocityPxPerMs: -0.6,
    dismissDirection: 1,
  });
  assert.equal(cancelPullBack.dismiss, false);

  // Scroll normalization [0..1]
  assert.equal(publishScrollProgress('mushaf-continuous', -50, 1000), 0);
  assert.equal(publishScrollProgress('mushaf-continuous', 500, 1000), 0.5);
  assert.equal(publishScrollProgress('mushaf-continuous', 1800, 1000), 1);
  assert.equal(publishScrollProgress('mushaf-continuous', 100, 0), 0);
});

test('Double-tap zoom toggles smoothly between 1x and 1.85x anchored around focal point', () => {
  const viewport = {width: 390, height: 844};
  const base = computeBasePageLayout(viewport, 345 / 550, 'contain');

  const zoomedIn = computeDoubleTapZoomTarget({
    currentZoom: 1,
    oldPan: {x: 0, y: 0},
    focalX: 280,
    focalY: 220,
    viewport,
    base,
    displayMode: 'single',
  });
  assert.equal(zoomedIn.zoom, DOUBLE_TAP_ZOOM_LEVEL);
  assert.ok(zoomedIn.pan.x !== 0 || zoomedIn.pan.y !== 0);

  const zoomedOut = computeDoubleTapZoomTarget({
    currentZoom: zoomedIn.zoom,
    oldPan: zoomedIn.pan,
    focalX: 280,
    focalY: 220,
    viewport,
    base,
    displayMode: 'single',
  });
  const expectedCenterPan = clampPan({x: 0, y: 0}, viewport, base, 1, 'single');
  assert.equal(zoomedOut.zoom, 1);
  assert.equal(zoomedOut.pan.x, expectedCenterPan.x);
  assert.equal(zoomedOut.pan.y, expectedCenterPan.y);

  // Near-1x slight pinch resets to 1.0x cleanly or zooms in when <= 1.08
  const slightPinchIn = computeDoubleTapZoomTarget({
    currentZoom: 1.05,
    oldPan: {x: 4, y: -6},
    focalX: 195,
    focalY: 422,
    viewport,
    base,
    displayMode: 'single',
  });
  assert.equal(slightPinchIn.zoom, DOUBLE_TAP_ZOOM_LEVEL);
});

test('Custom Mushaf colors resolve contrast, gradients, highlight ink, and distinct renderKey', () => {
  const baseDark = MUSHAF_THEMES['classic-dark'];
  const defaultResolved = resolveEffectiveMushafTheme(baseDark, {
    focusedNightMode: false,
    customTheme: null,
  });
  assert.equal(getThemeRenderKey(defaultResolved), 'classic-dark');

  const customWarm = resolveEffectiveMushafTheme(baseDark, {
    focusedNightMode: false,
    customTheme: {
      enabled: true,
      paperBg: '#f2e5c7',
      inkColor: '#362115',
      highlightColor: '#0ea5e9',
    },
  });
  assert.equal(customWarm.bg, '#F2E5C7');
  assert.equal(customWarm.ink, '#362115');
  assert.equal(customWarm.highlight, '#0EA5E9');
  assert.equal(customWarm.isDark, false);
  assert.equal(getThemeRenderKey(customWarm), 'custom-F2E5C7-362115-0EA5E9');
  assert.ok(computeContrastRatio(customWarm.bg, customWarm.ink) > 7);

  // Focused night mode overrides custom theme
  const nightOverride = resolveEffectiveMushafTheme(baseDark, {
    focusedNightMode: true,
    customTheme: {
      enabled: true,
      paperBg: '#FAF4E6',
      inkColor: '#1A1611',
      highlightColor: '#0EA5E9',
    },
  });
  assert.equal(getThemeRenderKey(nightOverride), 'focused-night');
  assert.equal(nightOverride.bg, '#000000');
  assert.equal(normalizeHexColor('abc', '#000000'), '#AABBCC');
});

test('Interactive Liquid Glass: calibrated fast springs & zero bounce overshoot on menus/sheets', () => {
  assert.ok(MOTION_TIMING.microMs <= 140);
  assert.ok(MOTION_TIMING.smallPanelMs <= 200);
  assert.ok(MOTION_TIMING.menuMs <= 240);
  assert.ok(MOTION_TIMING.modalMs <= 260);
  assert.equal(MOTION_SPRINGS.panelSpring.clampOvershoot, true);
  assert.equal(MOTION_SPRINGS.morphSpring.clampOvershoot, true);
  assert.equal(MOTION_SPRINGS.interactiveSpring.clampOvershoot, true);
});

test('Interactive Liquid Glass: computeAdaptivePopoverPosition clamps edges and flips automatically', () => {
  // Bottom dock settings button with preferredSide: 'top' opens cleanly above dock
  const aboveDock = computeAdaptivePopoverPosition({
    anchorRect: {left: 16, top: 778, width: 44, height: 44},
    popoverWidth: 316,
    popoverHeight: 260,
    viewportWidth: 390,
    viewportHeight: 844,
    preferredSide: 'top',
  });
  assert.equal(aboveDock.originEdge, 'bottom');
  assert.ok(aboveDock.leftPx >= 12);
  assert.ok(aboveDock.topPx + 260 <= 778);
  assert.ok(aboveDock.originXRatio >= 0.14 && aboveDock.originXRatio <= 0.86);

  // Top bar pill opens below header cleanly inside safe frame
  const belowHeader = computeAdaptivePopoverPosition({
    anchorRect: {left: 140, top: 8, width: 110, height: 22},
    popoverWidth: 318,
    popoverHeight: 250,
    viewportWidth: 390,
    viewportHeight: 844,
    preferredSide: 'bottom',
  });
  assert.equal(belowHeader.originEdge, 'top');
  assert.ok(belowHeader.topPx >= 36);
});

test('Interactive Liquid Glass: evaluateSheetDetentSnap handles expand, collapse, and dismiss gestures', () => {
  assert.equal(
    evaluateSheetDetentSnap({currentDetent: 'compact', offsetPx: -46, velocityPxPerMs: -0.2}),
    'expanded'
  );
  assert.equal(
    evaluateSheetDetentSnap({currentDetent: 'expanded', offsetPx: 50, velocityPxPerMs: 0.15}),
    'compact'
  );
  assert.equal(
    evaluateSheetDetentSnap({currentDetent: 'expanded', offsetPx: 155, velocityPxPerMs: 0.25}),
    'dismiss'
  );
  assert.equal(
    evaluateSheetDetentSnap({currentDetent: 'expanded', offsetPx: 75, velocityPxPerMs: 0.9}),
    'dismiss'
  );
  assert.equal(
    evaluateSheetDetentSnap({currentDetent: 'compact', offsetPx: 96, velocityPxPerMs: 0.65}),
    'dismiss'
  );
  assert.equal(
    evaluateSheetDetentSnap({currentDetent: 'compact', offsetPx: 90, velocityPxPerMs: -0.5}),
    'compact'
  );
});

test('Interactive Liquid Glass: evaluateHorizontalSwipeAction & formatCopiedAyahText support RTL and LTR', () => {
  const swipeReveal = evaluateHorizontalSwipeAction({rawDx: -72, velocityPxPerMs: -0.4});
  assert.equal(swipeReveal.revealedSide, 'right');
  assert.equal(swipeReveal.snapTargetX, -108);
  assert.ok(swipeReveal.revealRatio > 0.6);

  const swipeCancel = evaluateHorizontalSwipeAction({rawDx: 18, velocityPxPerMs: 0});
  assert.equal(swipeCancel.snapTargetX, 0);

  const rtlCopy = formatCopiedAyahText({
    text: 'قُلْ هُوَ اللَّهُ أَحَدٌ',
    surahNameArabic: 'الإخلاص',
    surahNameEnglish: 'Al-Ikhlas',
    ayahNumber: 1,
    dir: 'rtl',
  });
  assert.equal(rtlCopy, '﴿قُلْ هُوَ اللَّهُ أَحَدٌ﴾\n[سورة الإخلاص: ١]');

  const ltrCopy = formatCopiedAyahText({
    text: 'قُلْ هُوَ اللَّهُ أَحَدٌ',
    surahNameArabic: 'الإخلاص',
    surahNameEnglish: 'Al-Ikhlas',
    ayahNumber: 1,
    dir: 'ltr',
  });
  assert.equal(ltrCopy, '"قُلْ هُوَ اللَّهُ أَحَدٌ"\n[Surah Al-Ikhlas: 1]');
});

test('Adaptive Mushaf Zoom strictly blocks page_turn even on edge drags or tiny zoom increments', () => {
  // At 1.0x near screen edge, horizontal swipe triggers page_turn
  assert.equal(
    resolveSinglePointerIntent({
      startX: 385,
      dx: -50,
      dy: 2,
      viewportWidth: 400,
      hasHorizontalPanRoom: false,
      hasVerticalScrollRoom: false,
      isZoomed: false,
    }),
    'page_turn'
  );

  // When zoomed in (e.g. 1.15x or 2.5x), even edge swipes with small horizontal room NEVER trigger page_turn
  assert.equal(
    resolveSinglePointerIntent({
      startX: 385,
      dx: -50,
      dy: 2,
      viewportWidth: 400,
      hasHorizontalPanRoom: false,
      hasVerticalScrollRoom: false,
      isZoomed: true,
    }),
    'pan'
  );
  assert.equal(
    resolveSinglePointerIntent({
      startX: 12,
      dx: 60,
      dy: -10,
      viewportWidth: 400,
      hasHorizontalPanRoom: true,
      hasVerticalScrollRoom: true,
      isZoomed: true,
    }),
    'pan'
  );
});

test('Sheet multi-detent collapseSpanPx cleanly distinguishes mild collapse from deep dismissal', () => {
  // Expanded sheet (e.g. 180px taller than compact): mild downward pull shrinks back to compact
  assert.equal(
    evaluateSheetDetentSnap({
      currentDetent: 'expanded',
      offsetPx: 110,
      velocityPxPerMs: 0.12,
      collapseSpanPx: 180,
    }),
    'compact'
  );

  // Deeper downward pull well past compact height dismisses cleanly
  assert.equal(
    evaluateSheetDetentSnap({
      currentDetent: 'expanded',
      offsetPx: 270,
      velocityPxPerMs: 0.25,
      collapseSpanPx: 180,
    }),
    'dismiss'
  );
});

test('Free-Drag Sheet Physics: classifies floating vs full-width sheets and clamps 2D coordinates safely inside viewport', () => {
  // Desktop floating sheet (360px inside 1440px viewport) -> true; Mobile edge sheet (370px inside 390px) -> false
  assert.equal(isFloatingSheetWidth(360, 1440), true);
  assert.equal(isFloatingSheetWidth(512, 1440), true);
  assert.equal(isFloatingSheetWidth(370, 390), false);

  const baseRect = {left: 540, top: 300, width: 360, height: 420};
  const vpW = 1440;
  const vpH = 900;

  // Extreme off-screen settled drag clamps cleanly inside safe margins & above dock (78px bottom reserved)
  const clampedTopLeft = clampFloatingSheetOffset({
    baseRect,
    rawOffsetX: -900,
    rawOffsetY: -600,
    viewportWidth: vpW,
    viewportHeight: vpH,
    elasticEdges: false,
  });
  assert.equal(baseRect.left + clampedTopLeft.x, 12);
  assert.equal(baseRect.top + clampedTopLeft.y, 12);
  assert.equal(clampedTopLeft.pastDismissBoundary, false);

  const clampedBottomRight = clampFloatingSheetOffset({
    baseRect,
    rawOffsetX: 900,
    rawOffsetY: 300,
    viewportWidth: vpW,
    viewportHeight: vpH,
    elasticEdges: false,
  });
  assert.equal(baseRect.left + clampedBottomRight.x + baseRect.width, vpW - 12);
  assert.equal(baseRect.top + clampedBottomRight.y + baseRect.height, vpH - 78);
  assert.equal(clampedBottomRight.pastDismissBoundary, true);

  // Elastic live drag softens overflow smoothly instead of jumping past dock
  const elasticPull = clampFloatingSheetOffset({
    baseRect,
    rawOffsetX: 60,
    rawOffsetY: 220,
    viewportWidth: vpW,
    viewportHeight: vpH,
    elasticEdges: true,
  });
  assert.ok(elasticPull.y > clampedBottomRight.maxY && elasticPull.y < 220);

  // Mild downward drag from compact does NOT accidentally dismiss
  assert.equal(
    evaluateSheetDetentSnap({
      currentDetent: 'compact',
      offsetPx: 52,
      velocityPxPerMs: 0.15,
    }),
    'compact'
  );
});

test('Vector Mushaf Segmentation computes transformed SVG glyph bounds, pairs Ayah marks, and preserves Tajweed attributes', () => {
  const flippedMatrix = multiplySvgMatrix(
    parseSvgTransform('translate(0 120)'),
    parseSvgTransform('scale(1 -1)')
  );
  const bounds = computePathBoundsTransformed('M 10 20 l 30 0 c 0 10 -10 20 -30 20 Z', flippedMatrix);
  assert.ok(bounds);
  assert.ok(Math.abs(bounds.minX - 10) < 0.01);
  assert.ok(Math.abs(bounds.maxX - 40) < 0.01);
  // scale(1, -1) + translate(0, 120): y in [20, 40] maps to [80, 100]
  assert.ok(Math.abs(bounds.minY - 80) < 0.01);
  assert.ok(Math.abs(bounds.maxY - 100) < 0.01);

  const samplePageSvg = `<svg viewBox="0 0 345 550">
    <g class="page" transform="translate(0 500) scale(1 -1)">
      <g class="line" data-line="1"><g class="surah-name"><path d="M 100 450 L 240 450 L 240 480 L 100 480 Z"/></g></g>
      <g class="line" data-line="2"><g class="basmalah"><path d="M 90 410 L 250 410 L 250 435 L 90 435 Z"/></g></g>
      <g class="line" data-line="3">
        <g class="word" data-word-key="2:1:1"><path data-tj="madd_long" d="M 260 360 L 310 360 L 310 385 L 260 385 Z"/><path data-kind="mark" d="M 270 387 L 300 387 L 300 392 L 270 392 Z"/></g>
        <g class="ayah-mark" data-ayah-key="2:1"><path d="M 235 362 L 255 362 L 255 384 L 235 384 Z"/></g>
        <g class="word" data-word-key="2:1:2"><path d="M 180 360 L 228 360 L 228 385 L 180 385 Z"/></g>
        <g class="word" data-word-key="2:2:1"><path d="M 100 360 L 160 360 L 160 385 L 100 385 Z"/></g>
      </g>
    </g>
  </svg>`;

  const segmented = segmentLettersSvgPage(2, samplePageSvg, 'madinah-tajweed');
  assert.equal(segmented.wordCount, 3);
  assert.deepEqual(segmented.ayahKeys, ['2:1', '2:2']);
  assert.equal(segmented.segments[0].kind, 'surah-name');
  assert.equal(segmented.segments[1].kind, 'basmalah');

  // Notice Ayah mark for 2:1 must be re-ordered AFTER word 2:1:2 (last word of 2:1), not left after 2:1:1!
  const kindsOrder = segmented.segments.map((s) => `${s.kind}:${s.wordKey ?? s.ayahKey ?? ''}`);
  assert.deepEqual(kindsOrder, [
    'surah-name:',
    'basmalah:',
    'word:2:1:1',
    'word:2:1:2',
    'ayah-mark:2:1',
    'word:2:2:1',
  ]);
  assert.ok(segmented.segments[2].rawMarkup.includes('data-tj="madd_long"'));
  assert.ok(segmented.segments[2].rawMarkup.includes('data-kind="mark"'));
});

test('Adaptive Vector RTL Reflow wraps lines strictly within containerWidthPx across 1x..3.5x zoom without horizontal overflow', () => {
  const sampleSvg = `<svg viewBox="0 0 345 550">
    <g class="page" transform="translate(0 500) scale(1 -1)">
      <g class="line" data-line="1">
        ${Array.from({length: 12})
          .map((_, idx) => {
            const x = 320 - idx * 25;
            return `<g class="word" data-word-key="2:1:${idx + 1}"><path d="M ${x - 20} 360 L ${x} 360 L ${x} 388 L ${x - 20} 388 Z"/></g>`;
          })
          .join('')}
        <g class="ayah-mark" data-ayah-key="2:1"><path d="M 5 362 L 22 362 L 22 384 L 5 384 Z"/></g>
      </g>
    </g>
  </svg>`;

  const segmented = segmentLettersSvgPage(3, sampleSvg, 'madinah-clean');
  const containerWidthPx = 360;

  const rows1x = computeVectorRtlReflowRows({
    segments: segmented.segments,
    referenceLineHeightUnits: segmented.referenceLineHeightUnits,
    containerWidthPx,
    zoom: 1.0,
  });
  const rows25x = computeVectorRtlReflowRows({
    segments: segmented.segments,
    referenceLineHeightUnits: segmented.referenceLineHeightUnits,
    containerWidthPx,
    zoom: 2.5,
  });
  const rows35x = computeVectorRtlReflowRows({
    segments: segmented.segments,
    referenceLineHeightUnits: segmented.referenceLineHeightUnits,
    containerWidthPx,
    zoom: 3.5,
  });

  // Higher zoom produces cleanly wrapped rows, every row strictly <= containerWidthPx
  assert.ok(rows25x.length > rows1x.length);
  assert.ok(rows35x.length >= rows25x.length);
  for (const row of [...rows1x, ...rows25x, ...rows35x]) {
    assert.ok(row.totalWidthPx <= containerWidthPx + 0.01);
  }

  // Last row never starts orphan-only with just an ayah-mark (medallion stays paired with its last word)
  const markRow = rows25x.find((r) => r.items.some((it) => it.segment.kind === 'ayah-mark'));
  assert.ok(markRow);
  assert.ok(markRow.items.length >= 2);
  assert.equal(markRow.items[markRow.items.length - 1].segment.kind, 'ayah-mark');
  assert.equal(markRow.items[markRow.items.length - 2].segment.kind, 'word');
});

test('Liquid Glass dynamic safe-area bounds and free-drag clamping guarantee reading safety and zero off-screen drift', () => {
  // Test floating sheet clamping within safe margins
  const viewportWidth = 400;
  const viewportHeight = 840;
  const baseRect = {left: 40, top: 400, width: 320, height: 350};

  // Clamping with safe margins (safeMarginX: 12, safeTopPx: 16, safeBottomReservedPx: 84)
  const clampedInside = clampFloatingSheetOffset({
    baseRect,
    rawOffsetX: 0,
    rawOffsetY: 0,
    viewportWidth,
    viewportHeight,
    safeMarginX: 12,
    safeTopPx: 16,
    safeBottomReservedPx: 84,
    elasticEdges: false,
  });

  // Settled sheet boundaries
  const settledLeft = baseRect.left + clampedInside.x;
  const settledRight = settledLeft + baseRect.width;
  const settledTop = baseRect.top + clampedInside.y;
  const settledBottom = settledTop + baseRect.height;

  assert.ok(settledLeft >= 12, 'Left edge must respect 12px safe margin');
  assert.ok(settledRight <= viewportWidth - 12, 'Right edge must respect 12px safe margin');
  assert.ok(settledTop >= 16, 'Top edge must respect 16px safe margin');
  assert.ok(settledBottom <= viewportHeight - 84, 'Bottom edge must never overlap the 84px bottom dock/blur zone');

  // Pulling past boundaries with elasticEdges provides soft resistance without instant dismiss
  const elasticPull = clampFloatingSheetOffset({
    baseRect,
    rawOffsetX: -100, // pull left past screen edge
    rawOffsetY: 100, // pull down toward bottom
    viewportWidth,
    viewportHeight,
    safeMarginX: 12,
    safeTopPx: 16,
    safeBottomReservedPx: 84,
    elasticEdges: true,
  });

  assert.ok(elasticPull.x < clampedInside.minX, 'Elastic drag extends slightly into resistance zone');
  assert.ok(elasticPull.x > -100, 'Resistance curve softens overflow delta');
});



test('Adaptive reflow paints uniform word gaps: item.gapBeforePx always matches reserved row width', () => {
  const sampleSvg = `<svg viewBox="0 0 345 550">
    <g class="page" transform="translate(0 500) scale(1 -1)">
      <g class="line" data-line="1">
        ${Array.from({length: 14})
          .map((_, idx) => {
            const x = 330 - idx * 23;
            return `<g class="word" data-word-key="2:1:${idx + 1}"><path d="M ${x - 18} 360 L ${x} 360 L ${x} 386 L ${x - 18} 386 Z"/></g>`;
          })
          .join('')}
        <g class="ayah-mark" data-ayah-key="2:1"><path d="M 5 362 L 22 362 L 22 384 L 5 384 Z"/></g>
      </g>
      <g class="line" data-line="2">
        ${Array.from({length: 10})
          .map((_, idx) => {
            const x = 330 - idx * 30;
            return `<g class="word" data-word-key="2:2:${idx + 1}"><path d="M ${x - 24} 300 L ${x} 300 L ${x} 330 L ${x - 24} 330 Z"/></g>`;
          })
          .join('')}
        <g class="ayah-mark" data-ayah-key="2:2"><path d="M 5 306 L 22 306 L 22 328 L 5 328 Z"/></g>
      </g>
    </g>
  </svg>`;

  const segmented = segmentLettersSvgPage(4, sampleSvg, 'madinah-clean');

  for (const zoom of [1.0, 1.8, 2.5, 3.5]) {
    const rows = computeVectorRtlReflowRows({
      segments: segmented.segments,
      referenceLineHeightUnits: segmented.referenceLineHeightUnits,
      maxLineHeightUnits: segmented.maxLineHeightUnits,
      containerWidthPx: 360,
      zoom,
    });

    let firstWordGapPx: number | null = null;
    for (const row of rows) {
      let paintedWidth = 0;
      for (const item of row.items) {
        paintedWidth += item.gapBeforePx + item.widthPx;
        if (item.segment.kind === 'word') {
          if (item.gapBeforePx > 0) {
            if (firstWordGapPx === null) firstWordGapPx = item.gapBeforePx;
            assert.equal(
              item.gapBeforePx,
              firstWordGapPx,
              `Every inter-word gap must be identical at zoom ${zoom}`
            );
          }
        }
        assert.ok(item.gapBeforePx >= 0, 'gapBeforePx must never be negative');
      }
      assert.ok(
        Math.abs(paintedWidth - row.totalWidthPx) < 0.02,
        `Painted row width must equal the layout engine totalWidthPx at zoom ${zoom}`
      );
      assert.ok(row.totalWidthPx <= 360 + 0.01, `Row must stay inside container at zoom ${zoom}`);
    }
    assert.ok(firstWordGapPx !== null && firstWordGapPx > 0, 'Words must have a positive uniform gap');
  }
});

test('Adaptive reflow word band fully contains the tallest measured line: zero SVG path overlap', () => {
  // Line 1 carries an extreme madd + stacked diacritics (very tall glyph box),
  // line 2 is a normal short line — the shared band must still contain line 1.
  const sampleSvg = `<svg viewBox="0 0 345 550">
    <g class="page" transform="translate(0 500) scale(1 -1)">
      <g class="line" data-line="1">
        <g class="word" data-word-key="2:1:1"><path d="M 300 250 L 325 250 L 325 400 L 300 400 Z"/></g>
        <g class="word" data-word-key="2:1:2"><path d="M 260 320 L 290 320 L 290 352 L 260 352 Z"/></g>
        <g class="ayah-mark" data-ayah-key="2:1"><path d="M 5 330 L 22 330 L 22 352 L 5 352 Z"/></g>
      </g>
      <g class="line" data-line="2">
        <g class="word" data-word-key="2:2:1"><path d="M 300 200 L 325 200 L 325 226 L 300 226 Z"/></g>
        <g class="word" data-word-key="2:2:2"><path d="M 260 200 L 290 200 L 290 226 L 260 226 Z"/></g>
        <g class="ayah-mark" data-ayah-key="2:2"><path d="M 5 204 L 22 204 L 22 226 L 5 226 Z"/></g>
      </g>
    </g>
  </svg>`;

  const segmented = segmentLettersSvgPage(5, sampleSvg, 'madinah-clean');
  const tallWord = segmented.segments.find((s) => s.kind === 'word' && s.wordKey === '2:1:1');
  assert.ok(tallWord);
  assert.ok(
    segmented.maxLineHeightUnits >= tallWord.tightBounds.height,
    'maxLineHeightUnits must record the tallest measured line'
  );

  const baseLineHeightPx = 40;
  for (const zoom of [1.0, 2.5, 4.0]) {
    const rows = computeVectorRtlReflowRows({
      segments: segmented.segments,
      referenceLineHeightUnits: segmented.referenceLineHeightUnits,
      maxLineHeightUnits: segmented.maxLineHeightUnits,
      containerWidthPx: 360,
      zoom,
      baseLineHeightPx,
    });

    const pxPerUnit = (baseLineHeightPx * zoom) / segmented.referenceLineHeightUnits;
    for (const row of rows) {
      for (const item of row.items) {
        if (item.segment.kind !== 'word') continue;
        const naturalGlyphHeightPx = item.segment.tightBounds.height * pxPerUnit;
        assert.ok(
          item.heightPx + 0.01 >= naturalGlyphHeightPx,
          `Word band (${item.heightPx.toFixed(2)}px) must contain the tall glyph (${naturalGlyphHeightPx.toFixed(2)}px) at zoom ${zoom} so paths never overlap neighbouring rows`
        );
      }
    }

    const textRowHeights = rows.filter((r) => !r.isHeader).map((r) => r.rowHeightPx);
    assert.ok(
      textRowHeights.every((h) => Math.abs(h - textRowHeights[0]) < 0.01),
      `All text rows must share one uniform line height at zoom ${zoom}`
    );
  }
});

test('computePathBoundsTransformed yields exact ink bounds (analytic extrema match dense numeric scan)', () => {
  const ID: SvgMatrix = [1, 0, 0, 1, 0, 0];

  // Cubic with strong interior extremes (control points far outside the curve)
  const cubicD = 'M 0 0 C 10 -50 30 80 50 10 C 70 -90 90 60 110 0';
  const cubicScan = (() => {
    const cubic = (t: number, p0: number, p1: number, p2: number, p3: number) => {
      const mt = 1 - t;
      return mt * mt * mt * p0 + 3 * mt * mt * t * p1 + 3 * mt * t * t * p2 + t * t * t * p3;
    };
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    const segs = [
      [[0, 0], [10, -50], [30, 80], [50, 10]],
      [[50, 10], [70, -90], [90, 60], [110, 0]],
    ];
    for (const s of segs) {
      for (let k = 0; k <= 20000; k++) {
        const t = k / 20000;
        const x = cubic(t, s[0][0], s[1][0], s[2][0], s[3][0]);
        const y = cubic(t, s[0][1], s[1][1], s[2][1], s[3][1]);
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
    return {minX, maxX, minY, maxY};
  })();
  const gotCubic = computePathBoundsTransformed(cubicD, ID)!;
  for (const key of ['minX', 'maxX', 'minY', 'maxY'] as const) {
    assert.ok(
      Math.abs(gotCubic[key] - cubicScan[key]) < 1e-3,
      `cubic ${key}: analytic ${gotCubic[key]} vs scan ${cubicScan[key]}`
    );
  }

  // Quadratic with interior extremum
  const quadD = 'M 0 0 Q 25 -70 50 20';
  const gotQuad = computePathBoundsTransformed(quadD, ID)!;
  assert.ok(Math.abs(gotQuad.minY - -30.625) < 1e-3, `quad minY ${gotQuad.minY}`);
  assert.ok(Math.abs(gotQuad.maxY - 20) < 1e-3);

  // Half-circle arc: exact ground truth known geometrically
  const arcD = 'M 0 0 A 50 50 0 0 1 100 0';
  const gotArc = computePathBoundsTransformed(arcD, ID)!;
  assert.ok(Math.abs(gotArc.minX - 0) < 1e-6);
  assert.ok(Math.abs(gotArc.maxX - 100) < 1e-6);
  assert.ok(Math.abs(gotArc.minY - -50) < 1e-6, `arc minY ${gotArc.minY}`);

  // Rotated elliptical arc: analytic must equal a dense center-parameterization scan
  const arc2D = 'M 0 0 A 40 25 30 1 1 80 10';
  const gotArc2 = computePathBoundsTransformed(arc2D, ID)!;
  const scanArc2 = (() => {
    const phi = (30 * Math.PI) / 180;
    const rx = 40, ry = 25;
    const dx2 = (0 - 80) / 2, dy2 = (0 - 10) / 2;
    const x1p = Math.cos(phi) * dx2 + Math.sin(phi) * dy2;
    const y1p = -Math.sin(phi) * dx2 + Math.cos(phi) * dy2;
    let rxa = rx, rya = ry;
    const lam = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
    if (lam > 1) {
      const s = Math.sqrt(lam);
      rxa *= s;
      rya *= s;
    }
    const sign = true !== true ? 1 : -1;
    const num = rxa * rxa * rya * rya - rxa * rxa * y1p * y1p - rya * rya * x1p * x1p;
    const den = rxa * rxa * y1p * y1p + rya * rya * x1p * x1p;
    const co = Math.sqrt(Math.max(0, num / den)) * sign;
    const cxp = (co * rxa * y1p) / rya;
    const cyp = (-co * rya * x1p) / rxa;
    const cx = Math.cos(phi) * cxp - Math.sin(phi) * cyp + 40;
    const cy = Math.sin(phi) * cxp + Math.cos(phi) * cyp + 5;
    const t1 = Math.atan2((y1p - cyp) / rya, (x1p - cxp) / rxa);
    const t2 = Math.atan2((-y1p - cyp) / rya, (-x1p - cxp) / rxa);
    let dth = t2 - t1;
    if (dth < 0) dth += 2 * Math.PI;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let k = 0; k <= 20000; k++) {
      const th = t1 + (dth * k) / 20000;
      const x = cx + rxa * Math.cos(phi) * Math.cos(th) - rya * Math.sin(phi) * Math.sin(th);
      const y = cy + rxa * Math.sin(phi) * Math.cos(th) + rya * Math.cos(phi) * Math.sin(th);
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    return {minX, maxX, minY, maxY};
  })();
  for (const key of ['minX', 'maxX', 'minY', 'maxY'] as const) {
    assert.ok(
      Math.abs(gotArc2[key] - scanArc2[key]) < 1e-3,
      `rotated arc ${key}: analytic ${gotArc2[key]} vs scan ${scanArc2[key]}`
    );
  }
});
