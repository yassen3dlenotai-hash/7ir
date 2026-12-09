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
  computePanBounds,
  reclampPanOnResize,
  stepVerticalAutoScroll,
  zoomAroundFocalPoint,
} from '../src/lib/zoomMath.ts';
import {
  AUTO_SCROLL_SPEED_OPTIONS,
  getAutoScrollPxPerSec,
} from '../src/components/AutoScrollPill.tsx';
import {resolveTasmeeBadgePosition} from '../src/components/TasmeeSvgMaskOverlay.tsx';
import {parseTajweedTaggedText, stripTajweedTags} from '../src/lib/tajweedParser.ts';
import {computeReadingMotivation} from '../src/lib/readingMotivation.ts';
import {
  getMushafEditionMeta,
  MUSHAF_EDITIONS,
  MUSHAF_THEMES,
} from '../src/types/mushaf.ts';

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

test('ZoomMath clamps 100%-300%, restores exact center at 100%, and reclamps on resize', () => {
  assert.equal(clampZoom(0.5), 1.0);
  assert.equal(clampZoom(4.2), 3.0);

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

test('MUSHAF_EDITIONS exposes Clean SVG, Maknoon Hafs, and Madinah Tajweed editions', () => {
  assert.equal(MUSHAF_EDITIONS.length, 3);
  assert.equal(MUSHAF_EDITIONS[0].id, 'madinah-clean');
  assert.equal(MUSHAF_EDITIONS[1].id, 'maknoon-hafs');
  assert.equal(MUSHAF_EDITIONS[2].id, 'madinah-tajweed');
  assert.equal(getMushafEditionMeta('madinah-clean').svgSource, 'hafs');
  assert.equal(getMushafEditionMeta('maknoon-hafs').svgSource, 'maknoon');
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

  // 2. Mid-transition (progress = 0.55) produces a smooth 42-vertex S-funnel + active drop-shadow
  const midSettings = computeGenieFrame({
    progress: 0.55,
    anchorEdge: 'bottom',
    anchorX: DOCK_FALLBACK_ANCHOR_X.settings,
    travelPx: 52,
  });
  assert.ok(midSettings.clipPath.startsWith('polygon('));
  const vertexMatches = midSettings.clipPath.match(/%/g);
  assert.equal(vertexMatches?.length, 84); // 42 vertices * (x% + y%)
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
    assert.ok(locale.settings.maknoonMushafTitle.trim().length > 0);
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





