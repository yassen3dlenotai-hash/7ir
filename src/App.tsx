import {CheckCircle2} from 'lucide-react';
import {AnimatePresence, motion, MotionConfig} from 'motion/react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {IOS_SCRIM_TRANSITION} from './lib/iosMotion';
import {AutoScrollPill, type AutoScrollSpeed} from './components/AutoScrollPill';
import {BookmarksFloatingPanel} from './components/BookmarksFloatingPanel';
import {BottomControlDock, type DockAction} from './components/BottomControlDock';
import {ContinuousMushafStage} from './components/ContinuousMushafStage';
import {FloatingSettingsSheet} from './components/FloatingSettingsSheet';
import {GenieMotionBox} from './components/GenieMotion';
import {LiquidGlassSurface} from './components/LiquidGlassSurface';
import {MotivationalBanner} from './components/MotivationalBanner';
import {MushafSvgStage} from './components/MushafSvgStage';
import {OnboardingStepOne} from './components/OnboardingStepOne';
import {IntroSplashSequence} from './components/IntroSplashSequence';
import {QuranSearchPanel} from './components/QuranSearchPanel';

import {TafsirFloatingCard} from './components/TafsirFloatingCard';
import {MushafBackdropProvider} from './contexts/MushafBackdropContext';
import {useOnlineStatus} from './hooks/usePWAInstall';
import {createProgressBookmark} from './lib/bookmarks';
import {
  clearFullIntroPlayed,
  clearOnboardingStep1,
  getAppStrings,
  hasCompletedOnboardingStep1,
  loadAppLanguage,
  markOnboardingStep1Completed,
  resolveTafsirPatchForLanguage,
  saveAppLanguage,
  type AppLanguage,
} from './lib/i18n';
import {
  pushLivingGlassAudioLevel,
  setLivingGlassListening,
  triggerLivingGlassActionBloom,
  triggerLivingGlassWordBloom,
} from './lib/livingGlassEngine';
import type {ReadingInteractionMode} from './lib/gestureEngine';
import {
  buildKhatmahCompletionMessage,
  completeTodayKhatmahWird,
  computeKhatmahStatus,
  evaluateKhatmahAutoCompletion,
  formatKhatmahPagesPhrase,
  loadKhatmahPlan,
  saveKhatmahPlan,
  type KhatmahPlan,
} from './lib/khatmah';
import {LIQUID_GLASS} from './lib/liquidGlass';
import {parseViewBox} from './lib/polygonUtils';
import {
  loadPerformanceProfile,
  savePerformanceProfile,
  subscribeDynamicPerformance,
  type PerformanceProfile,
} from './lib/performanceProfile';
import {
  computeReadingMotivation,
  loadReadingActivity,
  recordReadingProgress,
  registerBoslahServiceWorker,
  sendMotivationalNotificationIfEligible,
  type ReadingActivityState,
} from './lib/readingMotivation';
import {
  createReadingPositionForPage,
  loadReadingPosition,
  resolveClosestAyahAtPageRatio,
  saveReadingPosition,
  type ReadingPosition,
} from './lib/readingPosition';
import {
  deleteBookmarkById,
  getAllBookmarks,
  loadPageResilient,
  loadPageWordsTextResilient,
  loadReadingSettings,
  MushafLruCache,
  saveBookmark,
  saveReadingSettings,
} from './lib/mushafStore';
import {
  buildEstimatedPageWordLayout,
  refinePageWordLayoutWithSvgInk,
  type MushafWordBox,
} from './lib/mushafWordLayout';
import {
  RecitationAudioStreamer,
  type TrackerConnectionStatus,
} from './lib/recitationAudioStreamer';
import {
  advanceWordTracker,
  createInitialWordTrackerState,
  type WordTrackerState,
} from './lib/wordTrackingEngine';
import {
  clampPan,
  computeBasePageLayout,
  DEFAULT_READING_INSETS,
  getSpreadGapForViewport,
  zoomAroundFocalPoint,
  type PageBaseLayout,
  type PanOffset,
  type ViewportSize,
} from './lib/zoomMath';
import {
  getPageMeta,
  getSurah,
  mushafIndex,
  MUSHAF_THEMES,
  toArabicIndic,
  type MushafPagePayload,
  type ProgressBookmark,
  type RawAyahEntry,
  type ReadingSettings,
} from './types/mushaf';

function findMushafPageForAyah(surah: number, ayah: number): number {
  const pages = mushafIndex.pages;
  let matched = 1;
  for (let i = 0; i < pages.length; i++) {
    const p = pages[i];
    if (p.startSurah < surah || (p.startSurah === surah && p.startAyah <= ayah)) {
      matched = p.page;
    } else {
      break;
    }
  }
  return matched;
}

function resolveWordBoxFromTilawaRef(
  words: MushafWordBox[],
  ref: {surah: number; ayah: number; word: number}
): {wordBox: MushafWordBox; globalIdx: number} | null {
  const ayahIndices: number[] = [];
  for (let i = 0; i < words.length; i++) {
    if (words[i].surahNumber === ref.surah && words[i].ayahNumber === ref.ayah) {
      ayahIndices.push(i);
    }
  }
  if (ayahIndices.length === 0) return null;

  // quran-uthmani prepends Basmalah (4 words) to Ayah 1 of all Surahs except 1 and 9,
  // while Tilawa ref-v3 indexes Ayah 1 starting from the first Surah word.
  const firstBox = words[ayahIndices[0]];
  const hasPrependedBasmalah =
    ref.surah !== 1 &&
    ref.surah !== 9 &&
    ref.ayah === 1 &&
    ayahIndices.length > 4 &&
    firstBox.norm === 'بسم' &&
    words[ayahIndices[1]].norm === 'الله';

  const offset = hasPrependedBasmalah ? 4 : 0;
  const targetInAyah = Math.max(
    0,
    Math.min(ayahIndices.length - 1, offset + Math.max(0, ref.word - 1))
  );
  const globalIdx = ayahIndices[targetInAyah];
  return {wordBox: words[globalIdx], globalIdx};
}

export default function App() {
  const [settings, setSettings] = useState<ReadingSettings>(() => loadReadingSettings());
  const [performanceProfile, setPerformanceProfile] = useState<PerformanceProfile>(() => {
    return loadPerformanceProfile() ?? 'performance';
  });

  // Automatically update visual fidelity in real time as dynamicPerformanceEngine analyzes FPS and device load
  useEffect(() => {
    return subscribeDynamicPerformance((state) => {
      setPerformanceProfile(state.tier);
    });
  }, []);

  const [appLanguage, setAppLanguage] = useState<AppLanguage>(() => loadAppLanguage());
  const strings = useMemo(() => getAppStrings(appLanguage), [appLanguage]);
  const [readingActivity, setReadingActivity] = useState<ReadingActivityState>(() =>
    loadReadingActivity()
  );
  const [motivationBannerDismissed, setMotivationBannerDismissed] = useState<boolean>(false);

  const [initialPosition] = useState<ReadingPosition>(() => loadReadingPosition(1));
  const [readingPosition, setReadingPosition] = useState<ReadingPosition>(initialPosition);
  const [currentPage, setCurrentPage] = useState<number>(initialPosition.page);

  const initialViewport: ViewportSize = {
    width: typeof window !== 'undefined' ? window.innerWidth : 390,
    height: typeof window !== 'undefined' ? window.innerHeight : 844,
  };
  const initialBaseLayout = computeBasePageLayout(
    initialViewport,
    345 / 550,
    settings.fitMode,
    DEFAULT_READING_INSETS,
    settings.displayMode
  );

  const [pageData, setPageData] = useState<MushafPagePayload | null>(null);
  const [prevPageData, setPrevPageData] = useState<MushafPagePayload | null>(null);
  const [nextPageData, setNextPageData] = useState<MushafPagePayload | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [uiVisible, setUiVisible] = useState<boolean>(true);
  const [highlightedAyah, setHighlightedAyah] = useState<RawAyahEntry | null>(null);
  const [highlightedAyahPage, setHighlightedAyahPage] = useState<number | undefined>(undefined);
  const [contextMenuAyah, setContextMenuAyah] = useState<RawAyahEntry | null>(null);
  const [contextMenuPage, setContextMenuPage] = useState<number | undefined>(undefined);
  const [tafsirState, setTafsirState] = useState<{
    page: number;
    ayah: RawAyahEntry;
  } | null>(null);

  // Continuous Mode ayah highlight & context menu state
  const [continuousHighlight, setContinuousHighlight] = useState<{
    page: number;
    surahNumber: number;
    ayahNumber: number;
  } | null>(null);
  const [continuousContextMenu, setContinuousContextMenu] = useState<{
    page: number;
    ayah: RawAyahEntry;
  } | null>(null);

  const [bookmarks, setBookmarks] = useState<ProgressBookmark[]>([]);
  const [khatmahPlan, setKhatmahPlan] = useState<KhatmahPlan | null>(() => loadKhatmahPlan());
  const [bookmarkToast, setBookmarkToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const [bookmarksOpen, setBookmarksOpen] = useState<boolean>(false);
  const [searchOpen, setSearchOpen] = useState<boolean>(false);
  const [settingsSheetOpen, setSettingsSheetOpen] = useState<boolean>(false);
  const [showIntroVideo, setShowIntroVideo] = useState<boolean>(true);
  const [introOpen, setIntroOpen] = useState<boolean>(false);
  const [mountedModals, setMountedModals] = useState({
    bookmarks: false,
    search: false,
    settings: false,
    tafsir: false,
  });

  useEffect(() => {
    if (bookmarksOpen && !mountedModals.bookmarks) {
      setMountedModals((m) => (m.bookmarks ? m : {...m, bookmarks: true}));
    }
  }, [bookmarksOpen, mountedModals.bookmarks]);

  useEffect(() => {
    if (searchOpen && !mountedModals.search) {
      setMountedModals((m) => (m.search ? m : {...m, search: true}));
    }
  }, [searchOpen, mountedModals.search]);

  useEffect(() => {
    if (settingsSheetOpen && !mountedModals.settings) {
      setMountedModals((m) => (m.settings ? m : {...m, settings: true}));
    }
  }, [settingsSheetOpen, mountedModals.settings]);

  useEffect(() => {
    if (tafsirState !== null && !mountedModals.tafsir) {
      setMountedModals((m) => (m.tafsir ? m : {...m, tafsir: true}));
    }
  }, [tafsirState, mountedModals.tafsir]);

  // Live streaming recitation word-tracking state
  const [reciteTrackActive, setReciteTrackActive] = useState<boolean>(false);
  const [reciteTrackStatus, setReciteTrackStatus] = useState<TrackerConnectionStatus>('idle');
  const [reciteTrackProgress, setReciteTrackProgress] = useState<{
    progress: number;
    loadedBytes?: number;
    totalBytes?: number;
  } | null>(null);
  const [reciteTrackAudioLevel, setReciteTrackAudioLevel] = useState<number>(0);
  const [trackedWord, setTrackedWord] = useState<MushafWordBox | null>(null);
  const [trackedGlideDurationMs, setTrackedGlideDurationMs] = useState<number>(145);
  const [reciteTrackLastText, setReciteTrackLastText] = useState<string>('');

  const streamerRef = useRef<RecitationAudioStreamer | null>(null);
  const trackerStateRef = useRef<WordTrackerState>(createInitialWordTrackerState());
  const visibleWordsRef = useRef<MushafWordBox[]>([]);
  const visibleAnchorPagesRef = useRef<number[]>([]);
  const trackedPageKeyRef = useRef<string>('');
  const wordGlideQueueRef = useRef<MushafWordBox[]>([]);
  const glideTimerRef = useRef<number | null>(null);
  const lastTranscriptDelayMsRef = useRef<number>(0);
  const trackedWordRef = useRef<MushafWordBox | null>(null);
  const reciteTrackActiveRef = useRef<boolean>(false);
  const pendingTilawaWordRef = useRef<{surah: number; ayah: number; word: number} | null>(null);
  const lastAudioUiEmitRef = useRef<{atMs: number; value: number}>({atMs: 0, value: -1});

  trackedWordRef.current = trackedWord;
  reciteTrackActiveRef.current = reciteTrackActive;

  // Two completely independent reading modes:
  // false -> Single-Page Mode (horizontal RTL page turning)
  // true  -> Continuous Vertical Mode (stacked vertical pages + auto-scroll)
  const [autoScrollActive, setAutoScrollActive] = useState<boolean>(false);
  const [autoScrollRunning, setAutoScrollRunning] = useState<boolean>(false);
  const [autoScrollSpeed, setAutoScrollSpeed] = useState<AutoScrollSpeed>(1);
  const [continuousEntryPage, setContinuousEntryPage] = useState<number>(currentPage);
  const [continuousEntryRatio, setContinuousEntryRatio] = useState<number>(
    initialPosition.intraPageRatio
  );
  const [continuousJump, setContinuousJump] = useState<{page: number; seq: number} | null>(null);
  const continuousStepRef = useRef<((deltaPx: number) => boolean) | null>(null);
  const justExitedContinuousRef = useRef<boolean>(false);

  const [interactionMode, setInteractionMode] = useState<ReadingInteractionMode>('normal');
  const [viewport, setViewport] = useState<ViewportSize>(initialViewport);
  const [baseLayout, setBaseLayout] = useState<PageBaseLayout>(initialBaseLayout);
  const [pan, setPan] = useState<PanOffset>(() =>
    clampPan(
      {x: 0, y: 0},
      initialViewport,
      initialBaseLayout,
      settings.zoom,
      settings.displayMode
    )
  );

  const isOnline = useOnlineStatus();
  const lruRef = useRef(new MushafLruCache(8));
  const pendingHighlightRef = useRef<{
    page: number;
    surahNumber: number;
    ayahNumber: number;
  } | null>(null);

  const panRef = useRef(pan);
  const zoomRef = useRef(settings.zoom);
  const displayModeRef = useRef(settings.displayMode);
  const viewportRef = useRef(viewport);
  const baseLayoutRef = useRef(baseLayout);
  const currentPageRef = useRef(currentPage);
  const readingPositionRef = useRef<ReadingPosition>(readingPosition);

  panRef.current = pan;
  zoomRef.current = settings.zoom;
  displayModeRef.current = settings.displayMode;
  viewportRef.current = viewport;
  baseLayoutRef.current = baseLayout;
  currentPageRef.current = currentPage;
  readingPositionRef.current = readingPosition;

  const baseTheme = MUSHAF_THEMES[settings.themeId] ?? MUSHAF_THEMES['classic-dark'];
  const theme = useMemo(
    () =>
      settings.focusedNightMode
        ? {
            ...baseTheme,
            id: 'classic-dark' as const,
            bg: '#000000',
            bgGradient: 'none',
            surface: '#050505',
            surfaceElevated: '#0a0a09',
            border: '#171612',
            ink: '#D4CCB8',
            muted: '#6F695B',
            ornament: '#87703A',
            highlight: '#967C40',
            isDark: true,
          }
        : baseTheme,
    [baseTheme, settings.focusedNightMode]
  );
  const isVerticalMode = settings.displayMode === 'vertical';
  const isContinuousStage = isVerticalMode || autoScrollActive;
  const isContinuousStageRef = useRef<boolean>(isContinuousStage);
  isContinuousStageRef.current = isContinuousStage;
  const khatmahStatus = khatmahPlan ? computeKhatmahStatus(khatmahPlan) : null;
  const hasPendingKhatmah = Boolean(
    khatmahStatus && !khatmahStatus.todayDone && !khatmahStatus.isFinished
  );

  const updateSettings = useCallback(
    (patch: Partial<ReadingSettings>) => {
      if (patch.displayMode && patch.displayMode !== settings.displayMode) {
        const pos = readingPositionRef.current;
        if (patch.displayMode === 'vertical') {
          setContinuousEntryPage(pos.page);
          setContinuousEntryRatio(pos.intraPageRatio);
          setContinuousJump(null);
          setContextMenuAyah(null);
          setContinuousContextMenu(null);
        } else if (settings.displayMode === 'vertical') {
          justExitedContinuousRef.current = true;
          currentPageRef.current = pos.page;
          setCurrentPage(pos.page);
          setAutoScrollActive(false);
          setAutoScrollRunning(false);
          setContinuousContextMenu(null);
          setInteractionMode('normal');
        }
      }

      if (
        patch.mushafEdition &&
        patch.mushafEdition !== settings.mushafEdition &&
        isContinuousStageRef.current
      ) {
        const pos = readingPositionRef.current;
        setContinuousEntryPage(pos.page);
        setContinuousEntryRatio(pos.intraPageRatio);
        setContinuousJump(null);
        setContextMenuAyah(null);
        setContinuousContextMenu(null);
      }

      setSettings((prev) => {
        const next = {...prev, ...patch};
        saveReadingSettings(next);
        return next;
      });
    },
    [settings.displayMode, settings.mushafEdition]
  );

  const showToast = useCallback((message: string, durationMs = 2400) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setBookmarkToast(message);
    toastTimerRef.current = window.setTimeout(() => {
      setBookmarkToast(null);
      toastTimerRef.current = null;
    }, durationMs);
  }, []);

  // Load persisted progress bookmarks from IndexedDB on startup & register notification SW
  useEffect(() => {
    void getAllBookmarks().then((loaded) => {
      setBookmarks(loaded);
    });
    void registerBoslahServiceWorker();
    const initialPlan = loadKhatmahPlan();
    if (initialPlan) {
      const st = computeKhatmahStatus(initialPlan);
      if (!st.todayDone && !st.isFinished) {
        const unitPhrase = formatKhatmahPagesPhrase(st.todayPagesCount, 'object');
        showToast(
          `تذكير التختيم: اقرأ اليوم ${unitPhrase} وقف عند ص ${toArabicIndic(st.todayStopPage)}`,
          4200
        );
      }
    }
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, [showToast]);

  const readingMotivation = useMemo(
    () =>
      computeReadingMotivation({
        khatmahPlan,
        currentPage,
        bookmarks,
        activity: readingActivity,
      }),
    [khatmahPlan, currentPage, bookmarks, readingActivity]
  );

  // Trigger throttled motivational reminder when user returns to Boslah
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void sendMotivationalNotificationIfEligible(readingMotivation);
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [readingMotivation]);

  // Record actual reading progression when user advances beyond page 1
  useEffect(() => {
    if (currentPage > 1) {
      setReadingActivity(recordReadingProgress(currentPage));
    }
  }, [currentPage]);

  const handleChangeAppLanguage = useCallback((lang: AppLanguage) => {
    saveAppLanguage(lang);
    setAppLanguage(lang);
  }, []);

  // Sync <html lang> while preserving authentic RTL layout inside Mushaf canvas
  useEffect(() => {
    document.documentElement.lang = appLanguage;
  }, [appLanguage]);

  const updateReadingPosition = useCallback((pos: ReadingPosition) => {
    readingPositionRef.current = pos;
    setReadingPosition(pos);
    saveReadingPosition(pos);
  }, []);

  // Sync reading position in Single-Page/Spread mode whenever page/pan/pageData updates
  useEffect(() => {
    if (isContinuousStage) return;
    const totalHeight = baseLayoutRef.current.baseHeight * zoomRef.current;
    const vpCenterInPage =
      totalHeight > 0
        ? Math.max(0, Math.min(1, (-pan.y + viewportRef.current.height * 0.35) / totalHeight))
        : 0;
    const closest =
      pageData && pageData.page === currentPage
        ? resolveClosestAyahAtPageRatio(
            pageData.ayahs,
            parseViewBox(pageData.svg, pageData.page, pageData.ayahs),
            vpCenterInPage
          )
        : null;

    const pos = createReadingPositionForPage(currentPage, {
      surahNumber: closest?.surahNumber,
      ayahNumber: closest?.ayahNumber,
      intraPageRatio: vpCenterInPage,
    });
    updateReadingPosition(pos);
  }, [isContinuousStage, currentPage, pageData, pan.y, updateReadingPosition]);

  // Sync body/document theme color for PWA status bar & root background
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme.isDark);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', theme.bg);
  }, [theme]);

  // Sync performance profile class on document root synchronously before paint
  useLayoutEffect(() => {
    const isLight = performanceProfile === 'light';
    document.documentElement.classList.toggle('device-light-mode', isLight);
    document.documentElement.classList.toggle('device-performance-mode', !isLight);
  }, [performanceProfile]);

  const prevEditionRef = useRef(settings.mushafEdition);
  useEffect(() => {
    if (prevEditionRef.current !== settings.mushafEdition) {
      prevEditionRef.current = settings.mushafEdition;
      lruRef.current = new MushafLruCache(8);
      setPrevPageData(null);
      setNextPageData(null);
    }
  }, [settings.mushafEdition]);

  const fetchWithLru = useCallback(
    async (page: number): Promise<MushafPagePayload> => {
      const memHit = lruRef.current.get(page);
      if (memHit && (memHit.edition ?? 'madinah-clean') === settings.mushafEdition) {
        return memHit;
      }
      const loaded = await loadPageResilient(page, settings.mushafEdition);
      lruRef.current.set(page, loaded);
      return loaded;
    },
    [settings.mushafEdition]
  );

  const syncAdjacentPagesFromCache = useCallback((center: number) => {
    setPrevPageData(center > 1 ? lruRef.current.get(center - 1) ?? null : null);
    setNextPageData(center < 604 ? lruRef.current.get(center + 1) ?? null : null);
  }, []);

  const prefetchNeighbors = useCallback(
    async (center: number) => {
      const targets = [center + 1, center - 1, center + 2, center - 2].filter(
        (p) => p >= 1 && p <= 604
      );
      for (const p of targets) {
        if (!lruRef.current.get(p)) {
          try {
            const loaded = await fetchWithLru(p);
            if (currentPageRef.current === center) {
              if (p === center - 1) setPrevPageData(loaded);
              if (p === center + 1) setNextPageData(loaded);
            }
          } catch {
            // Silent background prefetch
          }
        }
      }
    },
    [fetchWithLru]
  );

  const ensureSingleNeighbor = useCallback(
    (targetPage: number) => {
      if (targetPage < 1 || targetPage > 604) return;
      const hit = lruRef.current.get(targetPage);
      if (hit) {
        if (targetPage === currentPageRef.current - 1) setPrevPageData(hit);
        if (targetPage === currentPageRef.current + 1) setNextPageData(hit);
        return;
      }
      void fetchWithLru(targetPage)
        .then((loaded) => {
          if (targetPage === currentPageRef.current - 1) setPrevPageData(loaded);
          if (targetPage === currentPageRef.current + 1) setNextPageData(loaded);
        })
        .catch(() => {});
    },
    [fetchWithLru]
  );

  const applyPendingHighlightIfPresent = useCallback((data: MushafPagePayload) => {
    const pending = pendingHighlightRef.current;
    if (!pending || pending.page !== data.page) return;
    const matched =
      data.ayahs.find(
        (a) => a.surahNumber === pending.surahNumber && a.ayahNumber === pending.ayahNumber
      ) ?? null;
    if (matched) {
      setHighlightedAyah(matched);
      setHighlightedAyahPage(data.page);
      pendingHighlightRef.current = null;
    }
  }, []);

  // Load Single-Page data whenever currentPage updates in Single-Page/Spread mode
  useEffect(() => {
    if (isContinuousStage) return;

    let active = true;
    const cached = lruRef.current.get(currentPage);

    setErrorMsg(null);
    setContextMenuAyah(null);
    setContextMenuPage(undefined);
    setTafsirState(null);

    if (pendingHighlightRef.current?.page !== currentPage) {
      setHighlightedAyah(null);
      setHighlightedAyahPage(undefined);
    }

    if (cached) {
      setPageData(cached);
      setLoading(false);
      applyPendingHighlightIfPresent(cached);
    } else {
      setLoading(true);
    }

    syncAdjacentPagesFromCache(currentPage);

    const exitedContinuous = justExitedContinuousRef.current;
    justExitedContinuousRef.current = false;
    const restoreY =
      exitedContinuous && zoomRef.current > 1
        ? -(readingPositionRef.current.intraPageRatio * baseLayoutRef.current.baseHeight * zoomRef.current - viewportRef.current.height * 0.32)
        : 0;

    const activeMode = displayModeRef.current;
    const contentWidth =
      activeMode === 'spread'
        ? baseLayoutRef.current.baseWidth * zoomRef.current * 2 +
          getSpreadGapForViewport(viewportRef.current.width)
        : baseLayoutRef.current.baseWidth * zoomRef.current;

    setPan(
      clampPan(
        {
          x: (viewportRef.current.width - contentWidth) / 2,
          y: restoreY,
        },
        viewportRef.current,
        baseLayoutRef.current,
        zoomRef.current,
        activeMode
      )
    );

    fetchWithLru(currentPage)
      .then((data) => {
        if (!active) return;
        setPageData(data);
        applyPendingHighlightIfPresent(data);
        syncAdjacentPagesFromCache(currentPage);
        void prefetchNeighbors(currentPage);
      })
      .catch((err) => {
        if (!active) return;
        setErrorMsg(err instanceof Error ? err.message : 'تعذر تحميل صفحة المصحف');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [
    isContinuousStage,
    currentPage,
    fetchWithLru,
    prefetchNeighbors,
    syncAdjacentPagesFromCache,
    applyPendingHighlightIfPresent,
  ]);

  // Keyboard navigation on desktop (Single-Page/Spread Mode: ArrowLeft -> next, ArrowRight -> prev)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSettingsSheetOpen(false);
        setBookmarksOpen(false);
        setSearchOpen(false);
        setContextMenuAyah(null);
        setContinuousContextMenu(null);
        setTafsirState(null);
        return;
      }
      if (isContinuousStage) return;
      if (settingsSheetOpen || bookmarksOpen || searchOpen || tafsirState) return;
      if (e.key === 'ArrowLeft') {
        setCurrentPage((p) => {
          if (displayModeRef.current === 'spread') {
            const rightOdd = p % 2 !== 0 ? p : Math.max(1, p - 1);
            return Math.min(604, rightOdd + 2);
          }
          return Math.min(604, p + 1);
        });
      } else if (e.key === 'ArrowRight') {
        setCurrentPage((p) => {
          if (displayModeRef.current === 'spread') {
            const rightOdd = p % 2 !== 0 ? p : Math.max(1, p - 1);
            return Math.max(1, rightOdd - 2);
          }
          return Math.max(1, p - 1);
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isContinuousStage, settingsSheetOpen, bookmarksOpen, searchOpen, tafsirState]);

  const handleViewportLayoutChange = useCallback(
    (nextVp: ViewportSize, nextBase: PageBaseLayout) => {
      setViewport(nextVp);
      setBaseLayout(nextBase);
    },
    []
  );

  const handleZoomPanChange = useCallback(
    (nextZoom: number, nextPan: PanOffset) => {
      setPan(nextPan);
      if (Math.abs(nextZoom - zoomRef.current) > 0.002) {
        updateSettings({zoom: nextZoom});
      }
    },
    [updateSettings]
  );

  const handleSetZoomFromSlider = useCallback(
    (targetZoom: number) => {
      const result = zoomAroundFocalPoint({
        oldZoom: zoomRef.current,
        newZoom: targetZoom,
        oldPan: panRef.current,
        focalX: viewportRef.current.width / 2,
        focalY: viewportRef.current.height / 2,
        viewport: viewportRef.current,
        base: baseLayoutRef.current,
        displayMode: displayModeRef.current,
      });
      setPan(result.pan);
      updateSettings({zoom: result.zoom});
    },
    [updateSettings]
  );

  const handleInteractionModeChange = useCallback((nextMode: ReadingInteractionMode) => {
    setInteractionMode(nextMode);
  }, []);

  const handleStepContinuousScroll = useCallback((deltaPx: number) => {
    if (!continuousStepRef.current) return true;
    const hasMore = continuousStepRef.current(deltaPx);
    if (!hasMore) {
      setAutoScrollRunning(false);
      return false;
    }
    return true;
  }, []);

  const handleQuickTapAyah = useCallback((_ayah?: RawAyahEntry | null) => {
    setContextMenuAyah(null);
    setContextMenuPage(undefined);
    setContinuousContextMenu(null);
    setBookmarksOpen(false);
    setSearchOpen(false);
    setSettingsSheetOpen(false);
    setHighlightedAyah(null);
    setHighlightedAyahPage(undefined);
    if (continuousHighlight) setContinuousHighlight(null);
    setUiVisible((v) => !v);
  }, [continuousHighlight]);

  const handleLongPressAyah = useCallback((ayah: RawAyahEntry, page?: number) => {
    const targetPage = page ?? currentPageRef.current;
    setHighlightedAyah(ayah);
    setHighlightedAyahPage(targetPage);
    setContextMenuAyah(ayah);
    setContextMenuPage(targetPage);
  }, []);

  const handleSaveBookmarkFromAyah = useCallback(
    async (page: number, ayah: RawAyahEntry) => {
      triggerLivingGlassActionBloom(1.0);
      const bookmark = createProgressBookmark({
        surahNumber: ayah.surahNumber,
        ayahNumber: ayah.ayahNumber,
        page,
      });
      setContextMenuAyah(null);
      setContextMenuPage(undefined);
      setContinuousContextMenu(null);
      await saveBookmark(bookmark);
      setBookmarks((prev) => [...prev, bookmark]);
      setReadingActivity(recordReadingProgress(page));

      if (khatmahPlan) {
        const outcome = evaluateKhatmahAutoCompletion(khatmahPlan, {
          source: 'bookmark',
          page,
        });
        if (outcome?.completed && outcome.message) {
          saveKhatmahPlan(outcome.updatedPlan);
          setKhatmahPlan(outcome.updatedPlan);
          showToast(outcome.message, 5600);
          return;
        }
        const activeStatus = computeKhatmahStatus(khatmahPlan);
        if (!activeStatus.todayDone && !activeStatus.isFinished && page < activeStatus.todayStopPage) {
          const remainingForToday = activeStatus.todayStopPage - page;
          showToast(
            `تم حفظ الموضع: ${bookmark.surahName} (${toArabicIndic(bookmark.ayahNumber)}) · متبقي ${formatKhatmahPagesPhrase(remainingForToday, 'subject')} لورد اليوم حتى ص ${toArabicIndic(activeStatus.todayStopPage)}`,
            3600
          );
          return;
        }
      }

      showToast(
        `تم حفظ موضع التقدم: سورة ${bookmark.surahName} — الآية ${toArabicIndic(bookmark.ayahNumber)}`
      );
    },
    [khatmahPlan, showToast]
  );

  const handleDeleteBookmark = useCallback(async (id: string) => {
    await deleteBookmarkById(id);
    setBookmarks((prev) => prev.filter((b) => b.id !== id));
  }, []);

  const handleStartKhatmahPlan = useCallback(
    (plan: KhatmahPlan) => {
      saveKhatmahPlan(plan);
      setKhatmahPlan(plan);
      const st = computeKhatmahStatus(plan);
      const unitPhrase = formatKhatmahPagesPhrase(st.todayPagesCount, 'object');
      showToast(
        `تم اعتماد خطة التختيم: ${unitPhrase} يومياً — قف عند ص ${toArabicIndic(st.todayStopPage)}`,
        3600
      );
    },
    [showToast]
  );

  const handleCompleteTodayKhatmah = useCallback(
    (reachedPage?: number) => {
      if (!khatmahPlan) return;
      const updated = completeTodayKhatmahWird(khatmahPlan, reachedPage);
      saveKhatmahPlan(updated);
      setKhatmahPlan(updated);
      const nextSt = computeKhatmahStatus(updated);
      const msg = buildKhatmahCompletionMessage({
        pagesCompletedCount:
          updated.lastCompletedPagesCount ?? Math.max(1, updated.completedUntilPage - khatmahPlan.completedUntilPage),
        reachedPage: updated.completedUntilPage,
        nextStatus: nextSt,
      });
      showToast(msg, 5200);
    },
    [khatmahPlan, showToast]
  );

  const handleResetKhatmahPlan = useCallback(() => {
    saveKhatmahPlan(null);
    setKhatmahPlan(null);
    showToast('تم حذف خطة التختيم');
  }, [showToast]);

  const handleJumpToTarget = useCallback(
    (params: {page: number; highlightAyah?: {surahNumber: number; ayahNumber: number}}) => {
      setContextMenuAyah(null);
      setContextMenuPage(undefined);
      setContinuousContextMenu(null);

      if (isContinuousStage) {
        setCurrentPage(params.page);
        setContinuousJump({page: params.page, seq: Date.now()});
        setContinuousHighlight(
          params.highlightAyah
            ? {
                page: params.page,
                surahNumber: params.highlightAyah.surahNumber,
                ayahNumber: params.highlightAyah.ayahNumber,
              }
            : null
        );
        return;
      }

      if (params.highlightAyah) {
        pendingHighlightRef.current = {
          page: params.page,
          surahNumber: params.highlightAyah.surahNumber,
          ayahNumber: params.highlightAyah.ayahNumber,
        };
        if (params.page === currentPageRef.current && pageData) {
          applyPendingHighlightIfPresent(pageData);
        }
      } else {
        pendingHighlightRef.current = null;
        setHighlightedAyah(null);
        setHighlightedAyahPage(undefined);
      }
      setCurrentPage(params.page);
    },
    [isContinuousStage, pageData, applyPendingHighlightIfPresent]
  );

  const handleJumpToBookmark = useCallback(
    (bookmark: ProgressBookmark) => {
      handleJumpToTarget({
        page: bookmark.page,
        highlightAyah: {
          surahNumber: bookmark.surahNumber,
          ayahNumber: bookmark.ayahNumber,
        },
      });
    },
    [handleJumpToTarget]
  );

  const handleCommitPageTurn = useCallback((dir: 'next' | 'prev') => {
    setCurrentPage((p) => {
      if (displayModeRef.current === 'spread') {
        const rightOdd = p % 2 !== 0 ? p : Math.max(1, p - 1);
        return dir === 'next' ? Math.min(604, rightOdd + 2) : Math.max(1, rightOdd - 2);
      }
      return dir === 'next' ? Math.min(604, p + 1) : Math.max(1, p - 1);
    });
  }, []);

  const handleContinuousReadingPositionChange = useCallback(
    (pos: ReadingPosition) => {
      updateReadingPosition(pos);
      if (pos.page !== currentPageRef.current) {
        currentPageRef.current = pos.page;
        setCurrentPage(pos.page);
      }
    },
    [updateReadingPosition]
  );

  const exitContinuousAutoScroll = useCallback(() => {
    const finalPos = readingPositionRef.current;
    if (!isVerticalMode) {
      justExitedContinuousRef.current = true;
      currentPageRef.current = finalPos.page;
      setCurrentPage(finalPos.page);
    }
    setAutoScrollActive(false);
    setAutoScrollRunning(false);
    setContinuousContextMenu(null);
    setInteractionMode('normal');
  }, [isVerticalMode]);

  const toggleContinuousAutoScroll = useCallback(() => {
    if (autoScrollActive) {
      exitContinuousAutoScroll();
      return;
    }

    if (!isVerticalMode) {
      const pos = readingPositionRef.current;
      setContinuousEntryPage(pos.page);
      setContinuousEntryRatio(pos.intraPageRatio);
      setContinuousJump(null);
    }
    setContinuousContextMenu(null);
    setContextMenuAyah(null);
    setAutoScrollActive(true);
    setAutoScrollRunning(true);
    setInteractionMode('auto_scroll');
  }, [autoScrollActive, isVerticalMode, exitContinuousAutoScroll]);

  const handleContinuousLongPressAyah = useCallback((page: number, ayah: RawAyahEntry) => {
    setContinuousHighlight({
      page,
      surahNumber: ayah.surahNumber,
      ayahNumber: ayah.ayahNumber,
    });
    setContinuousContextMenu({page, ayah});
  }, []);

  const handleContinuousSaveBookmark = useCallback(
    (page: number, ayah: RawAyahEntry) => {
      void handleSaveBookmarkFromAyah(page, ayah);
    },
    [handleSaveBookmarkFromAyah]
  );

  const handleContinuousOpenTafsir = useCallback((page: number, ayah: RawAyahEntry) => {
    setContinuousContextMenu(null);
    setTafsirState({page, ayah});
  }, []);

  const handleSingleSaveBookmark = useCallback(
    (ayah: RawAyahEntry, page: number) => {
      void handleSaveBookmarkFromAyah(page, ayah);
    },
    [handleSaveBookmarkFromAyah]
  );

  const handleSingleOpenTafsir = useCallback((ayah: RawAyahEntry, page: number) => {
    setContextMenuAyah(null);
    setContextMenuPage(undefined);
    setTafsirState({page, ayah});
  }, []);

  const applyActiveTrackedWord = useCallback(
    (word: MushafWordBox) => {
      setTrackedWord(word);
      triggerLivingGlassWordBloom();

      if (!isContinuousStage) {
        const activeMode = displayModeRef.current;
        if (activeMode === 'spread') {
          const rightOdd =
            currentPageRef.current % 2 !== 0
              ? currentPageRef.current
              : Math.max(1, currentPageRef.current - 1);
          if (word.page !== rightOdd && word.page !== rightOdd + 1) {
            setCurrentPage(word.page);
          }
        } else if (word.page !== currentPageRef.current) {
          setCurrentPage(word.page);
        }
      }
    },
    [isContinuousStage]
  );

  const clearWordGlideQueue = useCallback(() => {
    if (glideTimerRef.current !== null) {
      window.clearTimeout(glideTimerRef.current);
      glideTimerRef.current = null;
    }
    wordGlideQueueRef.current = [];
  }, []);

  const computeAdaptiveStepMs = useCallback((remainingQueueLen: number): number => {
    const asrDelay = lastTranscriptDelayMsRef.current;
    // Heavy delay or large queue backlog -> speed up ~58-70% to catch up smoothly
    if (remainingQueueLen >= 9 || asrDelay > 1750) return 44;
    if (remainingQueueLen >= 6 || asrDelay > 1400) return 56;
    if (remainingQueueLen >= 4) return 68;
    // Moderate delay or small backlog -> speed up ~28-40%
    if (remainingQueueLen >= 2 || asrDelay > 850) return 72;
    if (remainingQueueLen === 1) return 84;
    // Live caught-up word-by-word cadence
    return 95;
  }, []);

  const pumpWordGlideQueue = useCallback(() => {
    glideTimerRef.current = null;
    if (!reciteTrackActiveRef.current) {
      wordGlideQueueRef.current = [];
      return;
    }
    const prevWord = trackedWordRef.current;
    const nextWord = wordGlideQueueRef.current.shift();
    if (!nextWord) return;

    const qLen = wordGlideQueueRef.current.length;
    const stepMs = computeAdaptiveStepMs(qLen);
    setTrackedGlideDurationMs(stepMs);
    applyActiveTrackedWord(nextWord);

    if (qLen > 0) {
      const isLineWrap =
        Boolean(prevWord) &&
        prevWord!.page === nextWord.page &&
        nextWord.rect.y - prevWord!.rect.y >=
          Math.min(prevWord!.rect.height, nextWord.rect.height) * 0.45;
      const speedRatio = Math.max(0.42, Math.min(1.1, stepMs / 145));
      const holdMs = isLineWrap ? Math.round(270 * speedRatio) : stepMs;
      glideTimerRef.current = window.setTimeout(pumpWordGlideQueue, holdMs);
    }
  }, [applyActiveTrackedWord, computeAdaptiveStepMs]);

  const enqueueTrackedWords = useCallback(
    (words: MushafWordBox[]) => {
      if (words.length === 0 || !reciteTrackActiveRef.current) return;
      for (const w of words) {
        const tailId =
          wordGlideQueueRef.current.length > 0
            ? wordGlideQueueRef.current[wordGlideQueueRef.current.length - 1].id
            : trackedWordRef.current?.id;
        if (w.id !== tailId) {
          wordGlideQueueRef.current.push(w);
        }
      }
      if (glideTimerRef.current === null && wordGlideQueueRef.current.length > 0) {
        pumpWordGlideQueue();
      }
    },
    [pumpWordGlideQueue]
  );

  const stopRecitationTracking = useCallback(
    (options?: {keepErrorStatus?: boolean}) => {
      const streamer = streamerRef.current;
      streamerRef.current = null;
      if (streamer) {
        streamer.stop();
      }
      clearWordGlideQueue();
      pendingTilawaWordRef.current = null;
      trackerStateRef.current = createInitialWordTrackerState();
      visibleWordsRef.current = [];
      visibleAnchorPagesRef.current = [];
      trackedPageKeyRef.current = '';
      setTrackedWord(null);
      setReciteTrackLastText('');
      setReciteTrackAudioLevel(0);
      setLivingGlassListening(false);
      setReciteTrackProgress(null);
      setReciteTrackActive(false);
      setReciteTrackStatus(options?.keepErrorStatus ? 'error' : 'idle');
    },
    [clearWordGlideQueue]
  );

  const startRecitationTracking = useCallback(async () => {
    if (streamerRef.current) {
      streamerRef.current.stop();
      streamerRef.current = null;
    }
    clearWordGlideQueue();
    pendingTilawaWordRef.current = null;
    trackerStateRef.current = createInitialWordTrackerState();
    setTrackedWord(null);
    setReciteTrackLastText('');
    setReciteTrackAudioLevel(0);
    setReciteTrackStatus('connecting');
    setReciteTrackProgress(null);
    setReciteTrackActive(true);
    setLivingGlassListening(true);

    const streamer = new RecitationAudioStreamer({
      onStatusChange: (status) => {
        if (!reciteTrackActiveRef.current && status !== 'idle' && status !== 'error') return;
        setReciteTrackStatus(status);
        if (status === 'loading_model') {
          setReciteTrackProgress((prev) => prev ?? {progress: 0});
        } else if (status === 'listening' || status === 'idle' || status === 'error') {
          setReciteTrackProgress(null);
        }
      },
      onProgress: (info) => {
        if (!reciteTrackActiveRef.current) return;
        if (typeof info.progress !== 'number') return;
        const pct = Math.max(0, Math.min(100, Math.round(info.progress)));
        setReciteTrackProgress({
          progress: pct,
          loadedBytes: info.loadedBytes,
          totalBytes: info.totalBytes,
        });
      },
      onAudioLevel: (lvl) => {
        if (!reciteTrackActiveRef.current) return;
        pushLivingGlassAudioLevel(lvl * 100);
        const now = performance.now();
        const quantized = Math.round(lvl * 12) / 12;
        const prev = lastAudioUiEmitRef.current;
        if (now - prev.atMs >= 120 && Math.abs(quantized - prev.value) >= 0.04) {
          lastAudioUiEmitRef.current = {atMs: now, value: quantized};
          setReciteTrackAudioLevel(quantized);
        }
      },
      onTranscript: (msg) => {
        if (!reciteTrackActiveRef.current) return;

        if (msg.wordRef) {
          const ref = msg.wordRef;
          const words = visibleWordsRef.current;
          const resolved = words.length > 0 ? resolveWordBoxFromTilawaRef(words, ref) : null;

          if (!resolved) {
            if (ref.state === 'locked') {
              const targetPage = findMushafPageForAyah(ref.surah, ref.ayah);
              pendingTilawaWordRef.current = ref;
              if (targetPage !== currentPageRef.current) {
                setCurrentPage(targetPage);
                if (isContinuousStageRef.current) {
                  setContinuousJump({page: targetPage, seq: Date.now()});
                }
              }
            }
            return;
          }

          pendingTilawaWordRef.current = null;
          setReciteTrackLastText(resolved.wordBox.text);
          lastTranscriptDelayMsRef.current = 0;

          const prevCursorIdx = trackerStateRef.current.cursorIndex;
          trackerStateRef.current = {
            anchored: true,
            cursorIndex: resolved.globalIdx,
            currentWord: resolved.wordBox,
            lastWindowTokens: [resolved.wordBox.norm],
            lastMatchedAtMs: Date.now(),
          };

          if (
            prevCursorIdx >= 0 &&
            resolved.globalIdx > prevCursorIdx &&
            resolved.globalIdx - prevCursorIdx <= 24
          ) {
            enqueueTrackedWords(words.slice(prevCursorIdx + 1, resolved.globalIdx + 1));
          } else if (resolved.globalIdx !== prevCursorIdx) {
            clearWordGlideQueue();
            enqueueTrackedWords([resolved.wordBox]);
          }
          return;
        }

        if (!msg.transcript) return;
        const cleanTranscript = msg.transcript.trim();
        if (cleanTranscript) {
          setReciteTrackLastText(cleanTranscript);
        }
        if (typeof msg.latencyMs === 'number' && Number.isFinite(msg.latencyMs)) {
          lastTranscriptDelayMsRef.current = msg.latencyMs;
        }
        const words = visibleWordsRef.current;
        if (words.length === 0) return;

        const prevCursorIdx = trackerStateRef.current.cursorIndex;
        const update = advanceWordTracker(
          trackerStateRef.current,
          cleanTranscript,
          words,
          Date.now(),
          {visiblePages: visibleAnchorPagesRef.current}
        );
        trackerStateRef.current = update.state;
        if (update.matched && update.advancedWords.length > 0) {
          const newCursorIdx = update.state.cursorIndex;
          const sequentialBridge =
            prevCursorIdx >= 0 &&
            newCursorIdx > prevCursorIdx &&
            newCursorIdx - prevCursorIdx <= 32
              ? words.slice(prevCursorIdx + 1, newCursorIdx + 1)
              : update.advancedWords;
          enqueueTrackedWords(sequentialBridge);
        }
      },
      onError: (msg) => {
        stopRecitationTracking({keepErrorStatus: true});
        showToast(msg, 3600);
      },
    });

    streamerRef.current = streamer;
    try {
      await streamer.start();
    } catch (err) {
      stopRecitationTracking({keepErrorStatus: true});
      showToast(
        err instanceof Error
          ? err.message
          : 'تعذر تشغيل الميكروفون لمتابعة التلاوة المباشرة',
        3600
      );
    }
  }, [clearWordGlideQueue, enqueueTrackedWords, showToast, stopRecitationTracking]);

  // Keep ordered Quran word boxes synchronized with visible Mushaf page(s) while tracking is active
  useEffect(() => {
    if (!reciteTrackActive) return;

    let cancelled = false;
    const anchorPages: number[] = (() => {
      if (!isContinuousStage && settings.displayMode === 'spread') {
        const rightOdd = currentPage % 2 !== 0 ? currentPage : Math.max(1, currentPage - 1);
        return rightOdd < 604 ? [rightOdd, rightOdd + 1] : [rightOdd];
      }
      return [currentPage];
    })();

    const pages: number[] = (() => {
      if (isContinuousStage) {
        return currentPage < 604 ? [currentPage, currentPage + 1] : [currentPage];
      }
      if (settings.displayMode === 'spread') {
        const rightOdd = currentPage % 2 !== 0 ? currentPage : Math.max(1, currentPage - 1);
        return rightOdd < 604 ? [rightOdd, rightOdd + 1] : [rightOdd];
      }
      return currentPage < 604 ? [currentPage, currentPage + 1] : [currentPage];
    })();

    const lookaheadPages = pages.filter((p) => !anchorPages.includes(p));
    const pageKey = pages.join(',');

    const loadPageEstimated = async (p: number) => {
      const [payload, textPayload] = await Promise.all([
        fetchWithLru(p),
        loadPageWordsTextResilient(p),
      ]);
      const estimated = buildEstimatedPageWordLayout(payload, textPayload.ayahs);
      return {payload, estimated};
    };

    const applyPageResults = (
      pageResults: Array<{
        payload: MushafPagePayload;
        estimated: ReturnType<typeof buildEstimatedPageWordLayout>;
      }>
    ) => {
      if (cancelled || !reciteTrackActiveRef.current || pageResults.length === 0) return;

      const combined: MushafWordBox[] = [];
      for (const {estimated} of pageResults) {
        for (const w of estimated.words) {
          combined.push({...w, globalWordIndex: combined.length});
        }
      }

      // Preserve anchored cursor if current tracked word stays on visible page(s); otherwise reset cleanly
      const currentTrackedId = trackerStateRef.current.currentWord?.id;
      const preservedIdx = currentTrackedId
        ? combined.findIndex((w) => w.id === currentTrackedId)
        : -1;

      visibleWordsRef.current = combined;
      visibleAnchorPagesRef.current = anchorPages;
      trackedPageKeyRef.current = pageKey;

      const pendingTilawa = pendingTilawaWordRef.current;
      const pendingResolved = pendingTilawa
        ? resolveWordBoxFromTilawaRef(combined, pendingTilawa)
        : null;

      if (pendingResolved) {
        pendingTilawaWordRef.current = null;
        trackerStateRef.current = {
          anchored: true,
          cursorIndex: pendingResolved.globalIdx,
          currentWord: pendingResolved.wordBox,
          lastWindowTokens: [pendingResolved.wordBox.norm],
          lastMatchedAtMs: Date.now(),
        };
        setReciteTrackLastText(pendingResolved.wordBox.text);
        enqueueTrackedWords([pendingResolved.wordBox]);
      } else if (preservedIdx >= 0) {
        trackerStateRef.current = {
          ...trackerStateRef.current,
          cursorIndex: preservedIdx,
          currentWord: combined[preservedIdx],
        };
      } else if (currentTrackedId) {
        clearWordGlideQueue();
        trackerStateRef.current = createInitialWordTrackerState();
        setTrackedWord(null);
      }

      // Refine word boxes against rendered SVG calligraphy ink in background without interrupting tracking
      for (const {payload, estimated} of pageResults) {
        void refinePageWordLayoutWithSvgInk(payload, estimated)
          .then((refined) => {
            if (
              cancelled ||
              !reciteTrackActiveRef.current ||
              trackedPageKeyRef.current !== pageKey ||
              !refined.refinedByInk
            ) {
              return;
            }
            const rectById = new Map(refined.words.map((w) => [w.id, w.rect]));
            visibleWordsRef.current = visibleWordsRef.current.map((w) => {
              const nextRect = rectById.get(w.id);
              return nextRect ? {...w, rect: nextRect} : w;
            });

            const anchorId = trackerStateRef.current.currentWord?.id;
            if (anchorId) {
              const updatedAnchor = visibleWordsRef.current.find((w) => w.id === anchorId);
              if (updatedAnchor) {
                trackerStateRef.current = {
                  ...trackerStateRef.current,
                  currentWord: updatedAnchor,
                };
              }
            }

            setTrackedWord((prev) => {
              if (!prev) return prev;
              const nextRect = rectById.get(prev.id);
              return nextRect ? {...prev, rect: nextRect} : prev;
            });
          })
          .catch(() => {});
      }
    };

    void (async () => {
      try {
        // Phase 1: Immediately load visible anchor page(s) so word tracking activates with zero lookahead wait
        const anchorSettled = await Promise.allSettled(anchorPages.map(loadPageEstimated));
        if (cancelled || !reciteTrackActiveRef.current) return;

        const anchorResults = anchorSettled
          .filter(
            (
              r
            ): r is PromiseFulfilledResult<{
              payload: MushafPagePayload;
              estimated: ReturnType<typeof buildEstimatedPageWordLayout>;
            }> => r.status === 'fulfilled'
          )
          .map((r) => r.value);

        if (anchorResults.length > 0) {
          applyPageResults(anchorResults);
        }

        // Phase 2: Quietly load next-page lookahead in the background for seamless page-turn spillover
        if (lookaheadPages.length > 0) {
          const lookaheadSettled = await Promise.allSettled(lookaheadPages.map(loadPageEstimated));
          if (cancelled || !reciteTrackActiveRef.current) return;

          const lookaheadResults = lookaheadSettled
            .filter(
              (
                r
              ): r is PromiseFulfilledResult<{
                payload: MushafPagePayload;
                estimated: ReturnType<typeof buildEstimatedPageWordLayout>;
              }> => r.status === 'fulfilled'
            )
            .map((r) => r.value);

          if (lookaheadResults.length > 0) {
            const orderedResults = [...anchorResults, ...lookaheadResults].sort(
              (a, b) => a.payload.page - b.payload.page
            );
            applyPageResults(orderedResults);
          }
        }
      } catch {
        // Keep current visible word list if offline and a neighbor page isn't cached
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    reciteTrackActive,
    currentPage,
    settings.displayMode,
    isContinuousStage,
    fetchWithLru,
    clearWordGlideQueue,
  ]);

  // Ensure microphone stream and timers stop cleanly on unmount
  useEffect(() => {
    return () => {
      stopRecitationTracking();
    };
  }, [stopRecitationTracking]);

  const handleSelectDockAction = useCallback(
    (action: DockAction) => {
      triggerLivingGlassActionBloom(0.95);
      setUiVisible(true);
      setContextMenuAyah(null);
      setContinuousContextMenu(null);

      if (action === 'bookmarks') {
        setSearchOpen(false);
        setSettingsSheetOpen(false);
        setBookmarksOpen((v) => !v);
      } else if (action === 'reciteTrack') {
        setBookmarksOpen(false);
        setSearchOpen(false);
        setSettingsSheetOpen(false);
        if (reciteTrackActiveRef.current) {
          stopRecitationTracking();
        } else {
          void startRecitationTracking();
        }
      } else if (action === 'autoscroll') {
        setBookmarksOpen(false);
        setSearchOpen(false);
        setSettingsSheetOpen(false);
        toggleContinuousAutoScroll();
      } else if (action === 'search') {
        setBookmarksOpen(false);
        setSettingsSheetOpen(false);
        setSearchOpen((v) => !v);
      } else if (action === 'settings') {
        setBookmarksOpen(false);
        setSearchOpen(false);
        setSettingsSheetOpen((v) => !v);
      }
    },
    [toggleContinuousAutoScroll, startRecitationTracking, stopRecitationTracking]
  );

  const meta = getPageMeta(currentPage);
  const currentSurah = getSurah(meta.startSurah);
  const showMargins = uiVisible && settings.showMarginalIndicators && !settings.focusedNightMode;
  const nightOverlayOpacity = settings.focusedNightMode
    ? Math.max(0.1, Math.min(0.82, settings.nightDimLevel * 0.88))
    : 0;

  const dockBaseOffset = uiVisible ? 'bottom-[74px]' : 'bottom-4';
  const autoScrollBottomOffset = dockBaseOffset;
  const showMotivationalBanner =
    !introOpen &&
    !motivationBannerDismissed &&
    !bookmarkToast &&
    (readingMotivation.status === 'not_started' ||
      readingMotivation.status === 'in_progress_paused');
  const isRtlUi = strings.dir === 'rtl';
  const fmtUiNum = (n: number) => (isRtlUi ? toArabicIndic(n) : String(n));

  return (
    <MotionConfig reducedMotion={performanceProfile === 'light' ? 'always' : 'user'}>
    <MushafBackdropProvider theme={theme} performanceProfile={performanceProfile}>
    <div
      style={{
        backgroundColor: theme.bg,
        backgroundImage: theme.bgGradient,
        color: theme.ink,
      }}
      className="relative w-screen h-[100dvh] overflow-hidden select-none transition-colors duration-200"
    >
      {/* Subtle marginal indicators at top edge (hide cleanly on quick tap, zero bars) */}
      <motion.div
        dir={strings.dir}
        initial={false}
        animate={{opacity: showMargins ? 0.72 : 0, y: showMargins ? 0 : -6}}
        transition={IOS_SCRIM_TRANSITION}
        style={{
          color: theme.ornament,
        }}
        className="pointer-events-none fixed top-2 left-4 right-4 z-20 flex items-center justify-between text-[11px] sm:text-xs font-medium"
      >
        <span>
          {strings.margins.surahPrefix}{' '}
          {isRtlUi ? currentSurah?.nameArabic : currentSurah?.nameEnglish ?? currentSurah?.nameArabic}
        </span>
        <span style={{color: theme.muted}} className="tabular-nums">
          {fmtUiNum(currentPage)} · {strings.margins.hizbPrefix} {fmtUiNum(meta.hizb)}
        </span>
        <span>
          {strings.margins.juzPrefix} {fmtUiNum(meta.juz)}
        </span>
      </motion.div>

      {/* Brief non-blocking confirmation toast or live recitation tracking glass pill */}
      <AnimatePresence>
        {reciteTrackActive &&
        (reciteTrackStatus === 'connecting' ||
          reciteTrackStatus === 'loading_model' ||
          (reciteTrackStatus === 'listening' && !bookmarkToast)) ? (
          <div
            key="recite-track-glass-backdrop"
            dir={strings.dir}
            className="fixed inset-x-0 top-9 z-50 px-4 flex justify-center pointer-events-none"
          >
            <GenieMotionBox
              role="status"
              anchorEdge="top"
              anchorX={0.5}
              travelPx={28}
              performanceProfile={performanceProfile}
              style={{color: LIQUID_GLASS.textPrimary}}
              className="liquid-glass-lens lg-rim-edge relative rounded-full border overflow-hidden max-w-full"
            >
              <LiquidGlassSurface
                performanceProfile={performanceProfile}
                tier="lens"
                cornerRadius="pill"
                audioActivity={reciteTrackStatus === 'listening' ? reciteTrackAudioLevel : 0}
              />
              {reciteTrackStatus === 'connecting' ? (
                <div className="relative z-10 px-4 py-2 flex items-center gap-2 text-xs font-semibold whitespace-nowrap">
                  <span className="inline-block w-2 h-2 rounded-full bg-amber-400 animate-pulse shrink-0" />
                  <span>
                    {isRtlUi ? 'جاري تهيئة متابعة التلاوة...' : 'Preparing live recitation...'}
                  </span>
                </div>
              ) : reciteTrackStatus === 'loading_model' ? (
                <>
                  <div className="relative z-10 px-4 py-2 flex items-center gap-2 text-xs font-semibold whitespace-nowrap">
                    <span className="inline-block w-2 h-2 rounded-full bg-amber-400 animate-pulse shrink-0" />
                    <span>{isRtlUi ? 'جاري تحميل النموذج' : 'Loading Quran model'}</span>
                    <span
                      style={{color: LIQUID_GLASS.textPrimary}}
                      className="tabular-nums font-bold px-1.5 py-0.5 rounded-full bg-white/10"
                    >
                      {isRtlUi
                        ? `${toArabicIndic(reciteTrackProgress?.progress ?? 0)}٪`
                        : `${reciteTrackProgress?.progress ?? 0}%`}
                    </span>
                    {reciteTrackProgress?.totalBytes && reciteTrackProgress.totalBytes > 0 ? (
                      <span
                        style={{color: LIQUID_GLASS.textSecondary}}
                        className="tabular-nums text-[11px] font-medium"
                      >
                        {isRtlUi
                          ? `(${toArabicIndic(Math.round((reciteTrackProgress.loadedBytes ?? 0) / 1048576))} / ${toArabicIndic(Math.round(reciteTrackProgress.totalBytes / 1048576))} م.ب)`
                          : `(${Math.round((reciteTrackProgress.loadedBytes ?? 0) / 1048576)}/${Math.round(reciteTrackProgress.totalBytes / 1048576)} MB)`}
                      </span>
                    ) : null}
                  </div>
                  <div
                    aria-hidden="true"
                    className="relative z-10 h-[2px] bg-white/10 w-full"
                  >
                    <div
                      className="h-full bg-amber-300/80 transition-[width] duration-150"
                      style={{width: `${Math.max(2, reciteTrackProgress?.progress ?? 0)}%`}}
                    />
                  </div>
                </>
              ) : (
                <div className="relative z-10 px-4 py-1.5 flex items-center gap-2 text-xs font-semibold max-w-[88vw]">
                  <span
                    className="inline-block w-2 h-2 rounded-full bg-emerald-400 shrink-0 transition-transform duration-100"
                    style={{
                      transform: `scale(${(1 + reciteTrackAudioLevel * 0.55).toFixed(2)})`,
                      boxShadow: '0 0 8px rgba(52, 211, 153, 0.75)',
                    }}
                  />
                  <span className="truncate">
                    {trackedWord
                      ? isRtlUi
                        ? `يتابع: ${trackedWord.text}`
                        : `Tracking: ${trackedWord.text}`
                      : reciteTrackLastText
                        ? `«${reciteTrackLastText.length > 34 ? reciteTrackLastText.slice(-34) : reciteTrackLastText}»`
                        : isRtlUi
                          ? 'نموذج التلاوة نشط · يستمع الآن...'
                          : 'Quran model active · Listening...'}
                  </span>
                </div>
              )}
            </GenieMotionBox>
          </div>
        ) : bookmarkToast ? (
          <div
            key="dynamic-island-toast-backdrop"
            dir={strings.dir}
            className="fixed inset-x-0 top-9 z-50 px-4 flex justify-center pointer-events-none"
          >
            <GenieMotionBox
              role="status"
              anchorEdge="top"
              anchorX={0.5}
              travelPx={28}
              performanceProfile={performanceProfile}
              style={{color: LIQUID_GLASS.textPrimary}}
              className="liquid-glass-lens lg-rim-edge relative rounded-full border overflow-hidden max-w-full"
            >
              <LiquidGlassSurface performanceProfile={performanceProfile} tier="lens" cornerRadius="pill" />
              <div className="relative z-10 px-4 py-2 flex items-center gap-2 text-xs font-semibold">
                <CheckCircle2
                  className="w-4 h-4 shrink-0"
                  style={{color: LIQUID_GLASS.textPrimary}}
                  strokeWidth={1.9}
                />
                <span className="truncate">{bookmarkToast}</span>
              </div>
            </GenieMotionBox>
          </div>
        ) : null}
      </AnimatePresence>

      {/* Main Reading Viewport: always authentic RTL Mushaf navigation & typography */}
      <main dir="rtl" className="w-full h-full">
        {isContinuousStage ? (
          <ContinuousMushafStage
            key={settings.mushafEdition}
            initialPage={continuousEntryPage}
            initialIntraPageRatio={continuousEntryRatio}
            jumpRequest={continuousJump}
            theme={theme}
            mushafEdition={settings.mushafEdition}
            zoom={settings.zoom}
            fitMode={settings.fitMode}
            performanceProfile={performanceProfile}
            highlightedAyah={continuousHighlight}
            contextMenuTarget={continuousContextMenu}
            trackedWord={reciteTrackActive ? trackedWord : null}
            trackedAudioLevel={reciteTrackAudioLevel}
            trackedGlideDurationMs={trackedGlideDurationMs}
            stepHandlerRef={continuousStepRef}
            fetchPage={fetchWithLru}
            onReadingPositionChange={handleContinuousReadingPositionChange}
            onQuickTap={handleQuickTapAyah}
            onLongPressAyah={handleContinuousLongPressAyah}
            onSaveBookmark={handleContinuousSaveBookmark}
            onOpenTafsir={handleContinuousOpenTafsir}
          />
        ) : (
          <>
            {loading && !pageData && (
              <div
                dir={strings.dir}
                className="w-full h-full flex flex-col items-center justify-center gap-3.5 select-none"
              >
                <div
                  className="w-9 h-9 rounded-full border-2 border-amber-600/30 border-t-amber-400 animate-spin"
                  aria-hidden="true"
                />
                <div className="flex flex-col items-center gap-1 text-center">
                  <span
                    style={{color: theme.ink}}
                    className="text-sm font-semibold tracking-wide"
                  >
                    {strings.margins.loadingPage} {fmtUiNum(currentPage)}
                  </span>
                  <span
                    style={{color: theme.muted}}
                    className="text-xs"
                  >
                    بوصلة — مصحف المدينة المنورة
                  </span>
                </div>
              </div>
            )}

            {errorMsg && !loading && (
              <div
                dir={strings.dir}
                className="w-full h-full flex flex-col items-center justify-center gap-3 p-6 text-center"
              >
                <p className="text-xs sm:text-sm text-red-400 max-w-sm">{errorMsg}</p>
                <button
                  type="button"
                  onClick={() => setCurrentPage((p) => p)}
                  style={{color: LIQUID_GLASS.textPrimary}}
                  className="liquid-glass-lens liquid-glass-interactive relative overflow-hidden px-5 py-2.5 rounded-full border text-xs font-semibold"
                >
                  <LiquidGlassSurface performanceProfile={performanceProfile} tier="lens" cornerRadius="pill" />
                  <span className="relative z-10">{strings.margins.retry}</span>
                </button>
              </div>
            )}

            {pageData && (
              <MushafSvgStage
                pageData={pageData}
                prevPageData={prevPageData}
                nextPageData={nextPageData}
                theme={theme}
                mushafEdition={settings.mushafEdition}
                zoom={settings.zoom}
                pan={pan}
                fitMode={settings.fitMode}
                displayMode={settings.displayMode === 'spread' ? 'spread' : 'single'}
                performanceProfile={performanceProfile}
                highlightedAyah={highlightedAyah}
                highlightedAyahPage={highlightedAyahPage}
                contextMenuAyah={contextMenuAyah}
                contextMenuPage={contextMenuPage}
                interactionMode={interactionMode}
                trackedWord={reciteTrackActive ? trackedWord : null}
                trackedAudioLevel={reciteTrackAudioLevel}
                trackedGlideDurationMs={trackedGlideDurationMs}
                onViewportLayoutChange={handleViewportLayoutChange}
                onZoomPanChange={handleZoomPanChange}
                onInteractionModeChange={handleInteractionModeChange}
                onQuickTapAyah={handleQuickTapAyah}
                onLongPressAyah={handleLongPressAyah}
                onSaveBookmark={handleSingleSaveBookmark}
                onOpenTafsir={handleSingleOpenTafsir}
                onCommitPageTurn={handleCommitPageTurn}
                onPrefetchPage={ensureSingleNeighbor}
              />
            )}
          </>
        )}
      </main>

      {/* Offline status indicator when disconnected */}
      <AnimatePresence>
        {!isOnline && uiVisible && !bookmarkToast && (
          <div
            key="offline-pill-backdrop"
            dir={strings.dir}
            className="fixed inset-x-0 top-8 z-30 px-4 flex justify-center pointer-events-none"
          >
            <GenieMotionBox
              anchorEdge="top"
              anchorX={0.5}
              travelPx={24}
              performanceProfile={performanceProfile}
              style={{color: LIQUID_GLASS.textPrimary}}
              className="liquid-glass-lens lg-rim-edge lg-rim-error relative rounded-full border overflow-hidden text-[11px] font-medium max-w-full"
            >
              <LiquidGlassSurface performanceProfile={performanceProfile} tier="lens" cornerRadius="pill" />
              <span className="relative z-10 block px-4 py-1.5 truncate">
                {strings.margins.offlineNotice}
              </span>
            </GenieMotionBox>
          </div>
        )}
      </AnimatePresence>



      {/* Liquid Glass Bottom Control Dock */}
      <BottomControlDock
        visible={uiVisible}
        bookmarksOpen={bookmarksOpen}
        bookmarkCount={bookmarks.length}
        khatmahPending={hasPendingKhatmah}
        reciteTrackActive={reciteTrackActive}
        reciteTrackLoading={
          reciteTrackStatus === 'connecting' || reciteTrackStatus === 'loading_model'
        }
        reciteTrackStatus={reciteTrackStatus}
        reciteTrackProgress={
          reciteTrackActive && reciteTrackStatus === 'loading_model'
            ? (reciteTrackProgress?.progress ?? 0)
            : null
        }
        reciteTrackAudioLevel={reciteTrackAudioLevel}
        autoScrollActive={autoScrollActive}
        searchOpen={searchOpen}
        settingsOpen={settingsSheetOpen}
        performanceProfile={performanceProfile}
        strings={strings}
        onSelectAction={handleSelectDockAction}
      />

      {/* Saved Progress Bookmarks & Khatmah Manager anchored above dock */}
      {(mountedModals.bookmarks || bookmarksOpen) && (
        <BookmarksFloatingPanel
          open={bookmarksOpen}
          bookmarks={bookmarks}
          currentPosition={readingPosition}
          performanceProfile={performanceProfile}
          khatmahPlan={khatmahPlan}
          strings={strings}
          onSaveCurrentPosition={() => {
            const pos = readingPositionRef.current;
            void handleSaveBookmarkFromAyah(pos.page, {
              surahNumber: pos.surahNumber,
              ayahNumber: pos.ayahNumber,
              x: 0,
              y: 0,
              polygon: '',
            });
          }}
          onJumpToBookmark={handleJumpToBookmark}
          onDeleteBookmark={(id) => {
            void handleDeleteBookmark(id);
          }}
          onJumpToPage={(page) => handleJumpToTarget({page})}
          onStartKhatmahPlan={handleStartKhatmahPlan}
          onCompleteTodayKhatmah={handleCompleteTodayKhatmah}
          onResetKhatmahPlan={handleResetKhatmahPlan}
          onClose={() => setBookmarksOpen(false)}
        />
      )}

      {/* Quran Search Panel anchored above dock */}
      {(mountedModals.search || searchOpen) && (
        <QuranSearchPanel
          open={searchOpen}
          currentPage={currentPage}
          performanceProfile={performanceProfile}
          strings={strings}
          onJumpToTarget={handleJumpToTarget}
          onClose={() => setSearchOpen(false)}
        />
      )}

      {/* Floating settings sub-panel anchored above dock */}
      {(mountedModals.settings || settingsSheetOpen) && (
        <FloatingSettingsSheet
          open={settingsSheetOpen}
          currentPage={currentPage}
          settings={settings}
          performanceProfile={performanceProfile}
          appLanguage={appLanguage}
          strings={strings}
          onChangeAppLanguage={handleChangeAppLanguage}
          onUpdateSettings={updateSettings}
          onUpdatePerformanceProfile={(nextProfile) => {
            savePerformanceProfile(nextProfile);
            setPerformanceProfile(nextProfile);
          }}
          onSetZoomLevel={handleSetZoomFromSlider}
          onSelectPage={(p) => handleJumpToTarget({page: p})}
          onRestartIntro={() => {
            clearOnboardingStep1();
            clearFullIntroPlayed();
            setSettingsSheetOpen(false);
            setIntroOpen(false);
            setShowIntroVideo(true);
          }}
          onClose={() => setSettingsSheetOpen(false)}
        />
      )}

      {/* Tafsir Al-Muyassar or Trusted Foreign Translation floating card (Highest z-index 60) */}
      {(mountedModals.tafsir || tafsirState !== null) && (
        <div className="fixed inset-0 z-60 pointer-events-auto">
          <TafsirFloatingCard
            page={tafsirState?.page ?? currentPage}
            ayah={tafsirState?.ayah ?? null}
            performanceProfile={performanceProfile}
            tafsirLanguageMode={settings.tafsirLanguageMode}
            foreignTranslationEdition={settings.foreignTranslationEdition}
            strings={strings}
            onClose={() => setTafsirState(null)}
          />
        </div>
      )}

      {/* Intro Video Sequence (Full video with sound on first launch; short reveal thereafter) */}
      <AnimatePresence>
        {showIntroVideo && (
          <IntroSplashSequence
            key="intro-splash-sequence"
            onComplete={() => {
              setShowIntroVideo(false);
              if (!hasCompletedOnboardingStep1()) {
                setIntroOpen(true);
              }
            }}
          />
        )}
      </AnimatePresence>

      {/* Intro Earth Globe Country & Language Selector */}
      <AnimatePresence>
        {introOpen && (
          <OnboardingStepOne
            key="onboarding-step-one"
            initialLanguage={appLanguage}
            performanceProfile={performanceProfile}
            onConfirm={(selectedLang) => {
              handleChangeAppLanguage(selectedLang as AppLanguage);
              updateSettings(resolveTafsirPatchForLanguage(selectedLang as AppLanguage));
              markOnboardingStep1Completed();
              setIntroOpen(false);
            }}
            onDismiss={
              hasCompletedOnboardingStep1() ? () => setIntroOpen(false) : undefined
            }
          />
        )}
      </AnimatePresence>
    </div>
    </MushafBackdropProvider>
    </MotionConfig>
  );
}
