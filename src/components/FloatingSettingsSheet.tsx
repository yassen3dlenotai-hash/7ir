import {
  Bell,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Download,
  Globe,
  Languages,
  MonitorDown,
  Moon,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  SunDim,
  Trash2,
  X,
  ZoomIn,
} from 'lucide-react';
import {HighContrastOpticsPattern, type OpticsPatternKind} from './HighContrastOpticsPattern';
import {LiquidGlassSlider, LiquidGlassSwitch} from './InteractiveGlassControls';
import {AnimatePresence, motion} from 'motion/react';
import {memo, useCallback, useEffect, useId, useMemo, useRef, useState} from 'react';
import {usePWAInstall} from '../hooks/usePWAInstall';
import {
  APP_LOCALES,
  getAppStrings,
  resolveTafsirPatchForLanguage,
  type AppLanguage,
  type AppStrings,
} from '../lib/i18n';
import {IOS_TAB_PILL_SPRING} from '../lib/iosMotion';
import {LIQUID_GLASS} from '../lib/liquidGlass';
import {useDraggablePanel} from '../lib/useDraggablePanel';
import {getLiquidGlassCapabilities} from '../lib/liquidGlass/browserGlassSupport';
import {getOrGenerateDisplacementMap} from '../lib/liquidGlass/displacementMapGenerator';
import {
  ensureLiquidGlassSvgFilter,
  getOrGenerateSpecularHighlight,
  removeLiquidGlassSvgFilter,
} from '../lib/liquidGlass/specularHighlight';
import {
  clearAllOfflineMushafData,
  getOfflineInventory,
  loadPageResilient,
  loadTafsirResilient,
} from '../lib/mushafStore';
import type {PerformanceProfile} from '../lib/performanceProfile';
import {
  getBrowserNotificationPermission,
  loadReadingActivity,
  patchReadingActivity,
  requestBoslahNotificationPermission,
} from '../lib/readingMotivation';
import {
  MUSHAF_EDITIONS,
  MUSHAF_THEMES,
  TRUSTED_QURAN_TRANSLATIONS,
  getTrustedTranslationById,
  toArabicIndic,
  type MushafThemeId,
  type ReadingSettings,
} from '../types/mushaf';
import {GenieMotionBox} from './GenieMotion';
import {LiquidGlassSurface} from './LiquidGlassSurface';

interface Props {
  open: boolean;
  currentPage: number;
  settings: ReadingSettings;
  performanceProfile: PerformanceProfile;
  appLanguage?: AppLanguage;
  strings?: AppStrings;
  onChangeAppLanguage?: (lang: AppLanguage) => void;
  onUpdateSettings: (patch: Partial<ReadingSettings>) => void;
  onUpdatePerformanceProfile?: (profile: PerformanceProfile) => void;
  onSetZoomLevel: (zoom: number) => void;
  onSelectPage?: (page: number) => void;
  onRestartIntro?: () => void;
  onClose: () => void;
}

type SettingsView = 'main' | 'advanced';
type AdvancedExpandedRow = 'none' | 'zoom' | 'tafsirLang' | 'appLang';

const TAJWEED_LEGEND_RULES = [
  {id: 'madd_long', color: '#dc2626', labelAr: 'مد واجب ومتصل (٦/٥)', labelEn: 'Long Madd (6/5)'},
  {id: 'madd_medium', color: '#ea580c', labelAr: 'مد منفصل وعارض (٤/٢)', labelEn: 'Medium Madd (4/2)'},
  {id: 'madd_normal', color: '#b45309', labelAr: 'مد طبيعي وصلة (٢)', labelEn: 'Normal Madd (2)'},
  {id: 'ghunnah', color: '#15803d', labelAr: 'غنة مشددة', labelEn: 'Ghunnah'},
  {id: 'idgham_ghunnah', color: '#1d4ed8', labelAr: 'إدغام بغنة', labelEn: 'Idgham w/ Ghunnah'},
  {id: 'ikhfa', color: '#c2410c', labelAr: 'إخفاء', labelEn: 'Ikhfa'},
  {id: 'iqlab', color: '#0e7490', labelAr: 'إقلاب', labelEn: 'Iqlab'},
  {id: 'qalqalah', color: '#047857', labelAr: 'قلقلة', labelEn: 'Qalqalah'},
  {id: 'idgham_no_ghunnah', color: '#6b7280', labelAr: 'إدغام بلا غنة', labelEn: 'Idgham no Ghunnah'},
] as const;

function StudioGlassSandboxPill({
  performanceProfile,
  settings,
  opticsPattern,
}: {
  performanceProfile: PerformanceProfile;
  settings: ReadingSettings;
  opticsPattern: OpticsPatternKind;
}) {
  const pillRef = useRef<HTMLDivElement | null>(null);
  const rawId = useId();
  const cloneFilterId = `boslah_studio_clone_${rawId.replace(/:/g, '_')}`;
  const [size, setSize] = useState({w: 280, h: 64});
  const [cloneFilterReady, setCloneFilterReady] = useState(false);

  const capabilities = useMemo(() => getLiquidGlassCapabilities(), []);
  const needsCloneFallback =
    performanceProfile === 'performance' && !capabilities.svgBackdropFilter;

  useEffect(() => {
    const el = pillRef.current;
    if (!el) return;
    const update = () => {
      setSize({
        w: Math.max(48, Math.round(el.offsetWidth || 280)),
        h: Math.max(36, Math.round(el.offsetHeight || 64)),
      });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const cornerRadius =
    settings.surfaceType === 'pill' || settings.surfaceType === 'lens'
      ? Math.min(size.w, size.h) / 2
      : 16;

  useEffect(() => {
    if (!needsCloneFallback) {
      setCloneFilterReady(false);
      return;
    }

    let cancelled = false;
    const isDark =
      typeof document !== 'undefined' ? document.documentElement.classList.contains('dark') : true;
    const dispMap = getOrGenerateDisplacementMap({
      width: size.w,
      height: size.h,
      cornerRadius,
      bezelWidth: settings.bezelWidth,
      glassThickness: settings.glassThickness,
      refractionStrength: 22,
      surfaceType: settings.surfaceType,
    });
    const specular = getOrGenerateSpecularHighlight({
      width: size.w,
      height: size.h,
      cornerRadius,
      bezelWidth: settings.bezelWidth,
      specularOpacity: settings.specularOpacity,
      specularSaturation: settings.specularSaturation,
      surfaceType: settings.surfaceType,
      isDark,
    });

    const inject = () => {
      if (cancelled) return;
      const ok = ensureLiquidGlassSvgFilter({
        filterId: cloneFilterId,
        dispMap,
        specular,
        blurRadius: 0.8,
        targetWidth: size.w,
        targetHeight: size.h,
      });
      setCloneFilterReady(ok);
    };

    if (dispMap.isDecoded && specular.isDecoded) {
      inject();
    } else {
      void Promise.all([dispMap.waitDecoded(), specular.waitDecoded()]).then(inject);
    }

    return () => {
      cancelled = true;
    };
  }, [
    needsCloneFallback,
    cloneFilterId,
    size.w,
    size.h,
    cornerRadius,
    settings.bezelWidth,
    settings.glassThickness,
    settings.surfaceType,
    settings.specularOpacity,
    settings.specularSaturation,
  ]);

  useEffect(() => {
    return () => removeLiquidGlassSvgFilter(cloneFilterId);
  }, [cloneFilterId]);

  const borderRadiusStyle =
    settings.surfaceType === 'pill' || settings.surfaceType === 'lens'
      ? '9999px'
      : '16px';

  return (
    <div
      ref={pillRef}
      style={{borderRadius: borderRadiusStyle}}
      className="relative z-10 my-auto mx-auto w-[88%] max-w-[320px] py-3.5 px-4 border lg-rim-edge text-center shadow-lg overflow-hidden flex flex-col items-center justify-center gap-1.5"
    >
      {/* Non-Chromium Fallback Clone Layer: CSS `filter: url(#...)` works on Android/Safari/Firefox */}
      {needsCloneFallback && cloneFilterReady && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -inset-6 overflow-hidden"
          style={{
            filter: `url(#${cloneFilterId})`,
            WebkitFilter: `url(#${cloneFilterId})`,
          }}
        >
          <HighContrastOpticsPattern pattern={opticsPattern} />
        </div>
      )}

      <LiquidGlassSurface
        performanceProfile={performanceProfile}
        tier="pill"
        backdropMode="dom"
        cornerRadius={
          settings.surfaceType === 'pill' || settings.surfaceType === 'lens' ? 'pill' : 16
        }
        glassThickness={settings.glassThickness}
        bezelWidth={settings.bezelWidth}
        specularOpacity={settings.specularOpacity}
        specularSaturation={settings.specularSaturation}
        surfaceType={settings.surfaceType}
      />
      <div className="relative z-10 text-xs font-bold" style={{color: LIQUID_GLASS.textPrimary}}>
        انكسار ضوئي حقيقي (Snell Displacement)
      </div>
      <div className="relative z-10 text-[10px] font-mono text-amber-300/90">
        {settings.surfaceType.toUpperCase()} • {settings.glassThickness.toFixed(1)}x •{' '}
        {settings.bezelWidth}px
      </div>
    </div>
  );
}

export const FloatingSettingsSheet = memo(function FloatingSettingsSheet({
  open,
  settings,
  performanceProfile,
  appLanguage = 'ar',
  strings = getAppStrings('ar'),
  onChangeAppLanguage,
  onUpdateSettings,
  onUpdatePerformanceProfile,
  onSetZoomLevel,
  onRestartIntro,
  onClose,
}: Props) {
  const {isInstallable, isInstalled, isIOS, install} = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  const [view, setView] = useState<SettingsView>('main');
  const [advExpanded, setAdvExpanded] = useState<AdvancedExpandedRow>('none');
  const [opticsPattern, setOpticsPattern] = useState<OpticsPatternKind>('checkerboard');
  const [studioSlider, setStudioSlider] = useState<number>(65);
  const [studioSwitch, setStudioSwitch] = useState<boolean>(true);

  const [savedPages, setSavedPages] = useState<number[]>([]);
  const [savedTafsir, setSavedTafsir] = useState<number[]>([]);
  const [downloadingPack, setDownloadingPack] = useState(false);
  const [activeDownloadPage, setActiveDownloadPage] = useState<number | null>(null);
  const [lastSha, setLastSha] = useState<string>('');
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [notifEnabled, setNotifEnabled] = useState<boolean>(
    () =>
      getBrowserNotificationPermission() === 'granted' &&
      loadReadingActivity().notificationsEnabled
  );
  const [notifPerm, setNotifPerm] = useState(() => getBrowserNotificationPermission());
  const abortDownloadRef = useRef(false);

  const activeEdition = settings.mushafEdition;

  const refreshInventory = useCallback(async () => {
    const inv = await getOfflineInventory(activeEdition);
    setSavedPages(inv.pages);
    setSavedTafsir(inv.tafsirPages);
  }, [activeEdition]);

  useEffect(() => {
    if (open) {
      setNotifPerm(getBrowserNotificationPermission());
      setNotifEnabled(
        getBrowserNotificationPermission() === 'granted' &&
          loadReadingActivity().notificationsEnabled
      );
      void refreshInventory();
    } else {
      setView('main');
      setAdvExpanded('none');
      setShowIOSGuide(false);
    }
  }, [open, refreshInventory]);

  // Abort any in-flight pack download if the user switches Mushaf edition mid-download
  useEffect(() => {
    abortDownloadRef.current = true;
    setDownloadingPack(false);
    setActiveDownloadPage(null);
    setLastSha('');
    setDownloadError(null);
    void refreshInventory();
  }, [activeEdition, refreshInventory]);

  const startOrResumePack = async () => {
    if (downloadingPack) return;
    const editionSnapshot = settings.mushafEdition;
    abortDownloadRef.current = false;
    setDownloadingPack(true);
    setDownloadError(null);

    try {
      const inv = await getOfflineInventory(editionSnapshot);
      const pageSet = new Set(inv.pages);
      const tafsirSet = new Set(inv.tafsirPages);

      for (let p = 1; p <= 604; p++) {
        if (abortDownloadRef.current) break;
        const needPage = !pageSet.has(p);
        const needTafsir = !tafsirSet.has(p);
        if (!needPage && !needTafsir) continue;

        setActiveDownloadPage(p);

        if (needPage) {
          const pageData = await loadPageResilient(p, editionSnapshot);
          if (abortDownloadRef.current) break;
          pageSet.add(p);
          setSavedPages(Array.from(pageSet).sort((a, b) => a - b));
          if (pageData.sha256Svg) setLastSha(pageData.sha256Svg);
        }

        if (needTafsir) {
          await loadTafsirResilient(p);
          if (abortDownloadRef.current) break;
          tafsirSet.add(p);
          setSavedTafsir(Array.from(tafsirSet).sort((a, b) => a - b));
        }
      }
    } catch (err) {
      setDownloadError(
        err instanceof Error ? err.message : 'توقف التنزيل مؤقتاً، يمكنك الاستكمال لاحقاً.'
      );
    } finally {
      setDownloadingPack(false);
      setActiveDownloadPage(null);
    }
  };

  const pausePack = () => {
    abortDownloadRef.current = true;
    setDownloadingPack(false);
  };

  const clearPack = async () => {
    abortDownloadRef.current = true;
    setDownloadingPack(false);
    await clearAllOfflineMushafData(activeEdition);
    setSavedPages([]);
    setSavedTafsir([]);
    setLastSha('');
  };

  const packPct = Math.round((Math.min(savedPages.length, savedTafsir.length) / 604) * 100);
  const isRtl = strings.dir === 'rtl';
  const fmtNum = (n: number) => (isRtl ? toArabicIndic(n) : String(n));
  const ForwardChevron = isRtl ? ChevronLeft : ChevronRight;
  const BackChevron = isRtl ? ChevronRight : ChevronLeft;

  const activeForeignTranslation = getTrustedTranslationById(settings.foreignTranslationEdition);
  const activeTafsirSummary =
    settings.tafsirLanguageMode === 'arabic'
      ? isRtl
        ? 'العربية'
        : 'Arabic'
      : activeForeignTranslation.languageNameAr;

  const showPwaInstall = !isInstalled && (isInstallable || isIOS);
  const hasSystemRows = showPwaInstall || Boolean(onRestartIntro);
  const drag = useDraggablePanel(open);

  return (
    <AnimatePresence>
      {open && (
        <div
          key="settings-sheet-backdrop"
          dir={strings.dir}
          className="fixed inset-x-0 top-0 bottom-[74px] z-35 flex items-end justify-center px-3 sm:px-4 pb-2"
          onClick={onClose}
        >
          <div
            ref={drag.wrapperRef}
            {...drag.dragHandlers}
            style={drag.dragStyle}
            className={`w-full max-w-lg flex justify-center ${
              drag.dragging ? 'cursor-grabbing select-none' : ''
            }`}
          >
          <GenieMotionBox
            dockAction="settings"
            anchorEdge="bottom"
            travelPx={52}
            performanceProfile={performanceProfile}
            onClick={(e) => e.stopPropagation()}
            style={{color: LIQUID_GLASS.textPrimary}}
            className="liquid-glass-frosted lg-rim-edge relative w-full max-h-[68dvh] rounded-[28px] border flex flex-col overflow-hidden"
          >
            <LiquidGlassSurface
              performanceProfile={performanceProfile}
              tier="frosted"
              cornerRadius={28}
              active={open}
            />

            {/* Header */}
            <div
              className="relative z-10 flex items-center justify-between px-5 pt-4 pb-3 border-b"
              style={{borderColor: LIQUID_GLASS.divider}}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                {view === 'advanced' && (
                  <button
                    type="button"
                    onClick={() => {
                      setView('main');
                      setAdvExpanded('none');
                    }}
                    aria-label={strings.settings.backAria}
                    style={{
                      color: LIQUID_GLASS.textPrimary,
                      borderColor: LIQUID_GLASS.borderHairline,
                    }}
                    className="liquid-glass-nested liquid-glass-interactive w-9 h-9 rounded-full border flex items-center justify-center shrink-0"
                  >
                    <BackChevron className="w-4 h-4" strokeWidth={2} />
                  </button>
                )}
                <div className="text-sm font-bold truncate" style={{color: LIQUID_GLASS.textPrimary}}>
                  {view === 'advanced' ? strings.settings.advancedTitle : strings.settings.title}
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label={strings.settings.closeAria}
                style={{color: LIQUID_GLASS.textMuted}}
                className="liquid-glass-interactive w-10 h-10 rounded-full flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" strokeWidth={1.85} />
              </button>
            </div>

            {/* Body */}
            <div className="relative z-10 flex-1 overflow-y-auto liquid-glass-scroll px-5 py-4 space-y-6 text-xs sm:text-sm min-h-0">
              {view === 'main' ? (
                <>
                  {/* 1. Theme selection & Focused Night Mode */}
                  <section className="space-y-2.5">
                    <div className="font-bold text-xs" style={{color: LIQUID_GLASS.textSecondary}}>
                      {strings.settings.sectionThemes}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {(['classic-dark', 'classic-light'] as MushafThemeId[]).map((id) => {
                        const item = MUSHAF_THEMES[id];
                        const active = settings.themeId === id && !settings.focusedNightMode;
                        return (
                          <button
                            key={id}
                            type="button"
                            onClick={() =>
                              onUpdateSettings({
                                themeId: id,
                                focusedNightMode: false,
                              })
                            }
                            style={{
                              backgroundColor: item.bg,
                              backgroundImage: item.previewGradient,
                              color: item.ink,
                              borderColor: active ? LIQUID_GLASS.accent : LIQUID_GLASS.borderHairline,
                              boxShadow: active ? `0 0 0 2px ${LIQUID_GLASS.accent}` : 'none',
                            }}
                            className="liquid-glass-interactive relative overflow-hidden px-3 py-3 rounded-[18px] border text-right text-xs font-semibold flex items-center justify-between gap-2"
                          >
                            <div className="relative z-10 min-w-0 text-start">
                              <div className="truncate">
                                {id === 'classic-dark'
                                  ? strings.settings.themeDarkLabel
                                  : strings.settings.themeLightLabel}
                              </div>
                              <div className="text-[10px] font-normal opacity-75 truncate">
                                {id === 'classic-dark'
                                  ? strings.settings.themeDarkSub
                                  : strings.settings.themeLightSub}
                              </div>
                            </div>
                            <span
                              className="relative z-10 w-3 h-3 rounded-full shrink-0"
                              style={{backgroundColor: item.ornament}}
                            />
                          </button>
                        );
                      })}
                    </div>

                    <div className="liquid-glass-nested p-3.5 rounded-[20px] border space-y-2.5">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateSettings({
                            focusedNightMode: !settings.focusedNightMode,
                            themeId: !settings.focusedNightMode ? 'classic-dark' : settings.themeId,
                          })
                        }
                        aria-pressed={settings.focusedNightMode}
                        className="w-full flex items-center justify-between gap-2 text-right"
                      >
                        <span className="flex items-center gap-2 text-xs font-semibold">
                          <Moon className="w-4 h-4 shrink-0" strokeWidth={1.85} />
                          <span>{strings.settings.focusedNight}</span>
                        </span>
                        <span
                          className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                            settings.focusedNightMode
                              ? 'liquid-glass-pill-active text-amber-500'
                              : 'border-transparent'
                          }`}
                          style={
                            !settings.focusedNightMode
                              ? {color: LIQUID_GLASS.textMuted}
                              : undefined
                          }
                        >
                          {settings.focusedNightMode
                            ? strings.settings.enabled
                            : strings.settings.disabled}
                        </span>
                      </button>

                      {settings.focusedNightMode && (
                        <div className="space-y-1.5 pt-1">
                          <div className="flex items-center justify-between text-[11px] font-semibold">
                            <span
                              className="flex items-center gap-1.5"
                              style={{color: LIQUID_GLASS.textSecondary}}
                            >
                              <SunDim className="w-3.5 h-3.5" strokeWidth={1.85} />
                              {strings.settings.dimLevel}
                            </span>
                            <span className="font-mono tabular-nums">
                              {isRtl
                                ? `${toArabicIndic(Math.round(settings.nightDimLevel * 100))}٪`
                                : `${Math.round(settings.nightDimLevel * 100)}%`}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0.15}
                            max={0.85}
                            step={0.05}
                            value={settings.nightDimLevel}
                            onChange={(e) =>
                              onUpdateSettings({nightDimLevel: Number(e.target.value)})
                            }
                            style={{accentColor: LIQUID_GLASS.accent}}
                            className="w-full cursor-pointer"
                            aria-label={strings.settings.dimLevel}
                          />
                        </div>
                      )}
                    </div>
                  </section>

                  {/* 2. Mushaf Edition (Madinah Clean & Madinah Tajweed) */}
                  <section className="space-y-2.5">
                    <div className="font-bold text-xs" style={{color: LIQUID_GLASS.textSecondary}}>
                      {strings.settings.sectionMushaf}
                    </div>
                    <div className="space-y-2">
                      {MUSHAF_EDITIONS.map((edition) => {
                        const selected = settings.mushafEdition === edition.id;
                        const title =
                          edition.id === 'madinah-tajweed'
                            ? strings.settings.tajweedMushafTitle
                            : strings.settings.cleanMushafTitle;
                        const desc =
                          edition.id === 'madinah-tajweed'
                            ? strings.settings.tajweedMushafDesc
                            : strings.settings.cleanMushafDesc;

                        return (
                          <button
                            key={edition.id}
                            type="button"
                            onClick={() => onUpdateSettings({mushafEdition: edition.id})}
                            aria-pressed={selected}
                            style={{
                              borderColor: selected
                                ? LIQUID_GLASS.accent
                                : LIQUID_GLASS.borderHairline,
                              boxShadow: selected ? `0 0 0 1px ${LIQUID_GLASS.accent}` : 'none',
                            }}
                            className={`liquid-glass-nested liquid-glass-interactive w-full p-3.5 rounded-[20px] border text-start flex items-center justify-between gap-3 ${
                              selected ? 'liquid-glass-pill-active' : ''
                            }`}
                          >
                            <div className="min-w-0">
                              <div
                                className="text-xs font-bold"
                                style={{color: LIQUID_GLASS.textPrimary}}
                              >
                                {title}
                              </div>
                              <div
                                className="text-[11px] mt-0.5 leading-relaxed"
                                style={{color: LIQUID_GLASS.textMuted}}
                              >
                                {desc}
                              </div>
                            </div>
                            {selected ? (
                              <CheckCircle2
                                className="w-4 h-4 shrink-0"
                                style={{color: LIQUID_GLASS.accent}}
                                strokeWidth={2}
                              />
                            ) : (
                              <span
                                className="w-4 h-4 rounded-full border shrink-0"
                                style={{borderColor: LIQUID_GLASS.borderHairline}}
                              />
                            )}
                          </button>
                        );
                      })}

                      {settings.mushafEdition === 'madinah-tajweed' && (
                        <div className="liquid-glass-nested p-3.5 rounded-[20px] border space-y-2.5 mt-2">
                          <div
                            className="text-[11px] font-bold flex items-center justify-between"
                            style={{color: LIQUID_GLASS.textSecondary}}
                          >
                            <span>{strings.settings.tajweedLegendTitle}</span>
                            <span className="text-[10px] font-normal opacity-70">
                              {isRtl ? 'رواية حفص عن عاصم' : 'Hafs an Asim'}
                            </span>
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 pt-0.5">
                            {TAJWEED_LEGEND_RULES.map((rule) => (
                              <div
                                key={rule.id}
                                className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl border"
                                style={{
                                  borderColor: LIQUID_GLASS.borderHairline,
                                  backgroundColor: 'rgba(255, 255, 255, 0.03)',
                                }}
                              >
                                <span
                                  className="w-2.5 h-2.5 rounded-full shrink-0 shadow-sm"
                                  style={{backgroundColor: rule.color}}
                                />
                                <span
                                  className="text-[10px] font-medium leading-tight truncate"
                                  style={{color: LIQUID_GLASS.textPrimary}}
                                >
                                  {isRtl ? rule.labelAr : rule.labelEn}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </section>

                  {/* 3. Device Performance Mode: Strong vs Weak Device */}
                  <section className="space-y-2.5">
                    <div
                      className="font-bold text-xs flex items-center gap-1.5"
                      style={{color: LIQUID_GLASS.textSecondary}}
                    >
                      <Cpu className="w-3.5 h-3.5" strokeWidth={1.85} />
                      <span>{strings.settings.sectionDevice}</span>
                    </div>
                    <div className="liquid-glass-nested p-1 rounded-[20px] border grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => onUpdatePerformanceProfile?.('performance')}
                        style={{
                          color:
                            performanceProfile === 'performance'
                              ? LIQUID_GLASS.textPrimary
                              : LIQUID_GLASS.textMuted,
                        }}
                        className={`liquid-glass-interactive relative py-2.5 px-3 rounded-2xl border text-xs font-semibold text-center ${
                          performanceProfile === 'performance'
                            ? 'liquid-glass-pill-active'
                            : 'border-transparent'
                        }`}
                      >
                        <div className="font-bold">{strings.settings.deviceStrong}</div>
                        <div className="text-[10px] opacity-75 mt-0.5">
                          {strings.settings.deviceStrongDesc}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdatePerformanceProfile?.('light')}
                        style={{
                          color:
                            performanceProfile === 'light'
                              ? LIQUID_GLASS.textPrimary
                              : LIQUID_GLASS.textMuted,
                        }}
                        className={`liquid-glass-interactive relative py-2.5 px-3 rounded-2xl border text-xs font-semibold text-center ${
                          performanceProfile === 'light'
                            ? 'liquid-glass-pill-active'
                            : 'border-transparent'
                        }`}
                      >
                        <div className="font-bold">{strings.settings.deviceWeak}</div>
                        <div className="text-[10px] opacity-75 mt-0.5">
                          {strings.settings.deviceWeakDesc}
                        </div>
                      </button>
                    </div>
                  </section>

                  {/* 4. Mushaf layout & reading preferences */}
                  <section className="space-y-2.5">
                    <div className="font-bold text-xs" style={{color: LIQUID_GLASS.textSecondary}}>
                      {strings.settings.sectionDisplay}
                    </div>
                    <div className="space-y-2.5">
                      <label className="liquid-glass-nested flex items-center justify-between p-3.5 rounded-[20px] border cursor-pointer">
                        <span className="text-xs font-medium">
                          {strings.settings.marginalIndicators}
                        </span>
                        <input
                          type="checkbox"
                          checked={settings.showMarginalIndicators}
                          onChange={(e) =>
                            onUpdateSettings({showMarginalIndicators: e.target.checked})
                          }
                          style={{accentColor: LIQUID_GLASS.accent}}
                          className="w-4 h-4"
                        />
                      </label>

                      <button
                        type="button"
                        onClick={async () => {
                          if (notifEnabled) {
                            patchReadingActivity({notificationsEnabled: false});
                            setNotifEnabled(false);
                            return;
                          }
                          const perm = await requestBoslahNotificationPermission();
                          setNotifPerm(perm);
                          setNotifEnabled(perm === 'granted');
                        }}
                        style={{color: LIQUID_GLASS.textPrimary}}
                        className="liquid-glass-nested liquid-glass-interactive w-full flex items-center justify-between gap-2 p-3.5 rounded-[20px] border text-right"
                      >
                        <span className="flex items-center gap-2 text-xs font-medium">
                          <Bell className="w-4 h-4 shrink-0" strokeWidth={1.8} />
                          <span>{strings.settings.notificationsLabel}</span>
                        </span>
                        <span
                          className={`text-[11px] font-bold ${
                            notifEnabled
                              ? 'text-emerald-600 dark:text-emerald-300'
                              : notifPerm === 'denied'
                              ? 'text-amber-700 dark:text-amber-300'
                              : ''
                          }`}
                          style={
                            !notifEnabled && notifPerm !== 'denied'
                              ? {color: LIQUID_GLASS.textMuted}
                              : undefined
                          }
                        >
                          {notifEnabled
                            ? strings.settings.enabled
                            : notifPerm === 'denied'
                            ? strings.settings.notifDenied
                            : notifPerm === 'unsupported'
                            ? strings.settings.notifUnsupported
                            : strings.settings.notifActivate}
                        </span>
                      </button>

                      <div className="liquid-glass-nested p-1 rounded-[20px] border grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => onUpdateSettings({fitMode: 'contain'})}
                          style={{
                            color:
                              settings.fitMode === 'contain'
                                ? LIQUID_GLASS.textPrimary
                                : LIQUID_GLASS.textMuted,
                          }}
                          className="liquid-glass-interactive relative py-2 px-3 rounded-2xl text-xs font-semibold"
                        >
                          {settings.fitMode === 'contain' && (
                            <motion.span
                              layoutId={
                                performanceProfile === 'performance'
                                  ? 'settings-fit-pill'
                                  : undefined
                              }
                              transition={IOS_TAB_PILL_SPRING}
                              className="liquid-glass-pill-active absolute inset-0 rounded-2xl border"
                            />
                          )}
                          <span className="relative z-10">{strings.settings.fitContain}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onUpdateSettings({fitMode: 'fill-width'})}
                          style={{
                            color:
                              settings.fitMode === 'fill-width'
                                ? LIQUID_GLASS.textPrimary
                                : LIQUID_GLASS.textMuted,
                          }}
                          className="liquid-glass-interactive relative py-2 px-3 rounded-2xl text-xs font-semibold"
                        >
                          {settings.fitMode === 'fill-width' && (
                            <motion.span
                              layoutId={
                                performanceProfile === 'performance'
                                  ? 'settings-fit-pill'
                                  : undefined
                              }
                              transition={IOS_TAB_PILL_SPRING}
                              className="liquid-glass-pill-active absolute inset-0 rounded-2xl border"
                            />
                          )}
                          <span className="relative z-10">{strings.settings.fitFillWidth}</span>
                        </button>
                      </div>

                      <div className="liquid-glass-nested p-1 rounded-[20px] border grid grid-cols-3 gap-1">
                        {(
                          [
                            {id: 'single', label: strings.settings.modeSingle},
                            {id: 'spread', label: strings.settings.modeSpread},
                            {id: 'vertical', label: strings.settings.modeVertical},
                          ] as const
                        ).map((item) => {
                          const active = settings.displayMode === item.id;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => onUpdateSettings({displayMode: item.id})}
                              style={{
                                color: active
                                  ? LIQUID_GLASS.textPrimary
                                  : LIQUID_GLASS.textMuted,
                              }}
                              className="liquid-glass-interactive relative py-2 px-2 rounded-2xl text-xs font-semibold"
                            >
                              {active && (
                                <motion.span
                                  layoutId={
                                    performanceProfile === 'performance'
                                      ? 'settings-display-pill'
                                      : undefined
                                  }
                                  transition={IOS_TAB_PILL_SPRING}
                                  className="liquid-glass-pill-active absolute inset-0 rounded-2xl border"
                                />
                              )}
                              <span className="relative z-10">{item.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </section>

                  {/* Offline 604-page Mushaf + Tafsir Downloader ONLY */}
                  <section className="space-y-2.5">
                    <div className="font-bold text-xs" style={{color: LIQUID_GLASS.textSecondary}}>
                      {strings.settings.sectionDownloadOnly}
                    </div>
                    <div className="liquid-glass-nested p-3.5 rounded-[20px] border space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold">{strings.settings.offlineTitle}</div>
                          <div
                            className="text-[11px] mt-0.5 tabular-nums"
                            style={{color: LIQUID_GLASS.textMuted}}
                          >
                            {strings.settings.pagesLabel}: {fmtNum(savedPages.length)}/{fmtNum(604)} ·{' '}
                            {strings.settings.tafsirLabel}: {fmtNum(savedTafsir.length)}/{fmtNum(604)}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {downloadingPack ? (
                            <button
                              type="button"
                              onClick={pausePack}
                              style={{borderColor: LIQUID_GLASS.borderHairline}}
                              className="liquid-glass-interactive px-3 py-1.5 rounded-full border text-xs flex items-center gap-1"
                            >
                              <Pause className="w-3.5 h-3.5" strokeWidth={1.75} />
                              {strings.settings.btnPause}
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={startOrResumePack}
                              style={{color: LIQUID_GLASS.textPrimary}}
                              className="liquid-glass-pill-active liquid-glass-interactive px-3 py-1.5 rounded-full border text-xs font-semibold flex items-center gap-1"
                            >
                              {savedPages.length === 604 && savedTafsir.length === 604 ? (
                                <>
                                  <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.8} />
                                  {strings.settings.btnDone}
                                </>
                              ) : savedPages.length > 0 ? (
                                <>
                                  <Play className="w-3.5 h-3.5" strokeWidth={1.8} />
                                  {strings.settings.btnResume}
                                </>
                              ) : (
                                <>
                                  <Download className="w-3.5 h-3.5" strokeWidth={1.8} />
                                  {strings.settings.btnDownloadAll}
                                </>
                              )}
                            </button>
                          )}

                          {(savedPages.length > 0 || savedTafsir.length > 0) && (
                            <button
                              type="button"
                              onClick={clearPack}
                              aria-label={strings.settings.clearOfflineAria}
                              style={{color: LIQUID_GLASS.textMuted}}
                              className="liquid-glass-interactive w-8 h-8 rounded-full flex items-center justify-center hover:text-red-500 dark:hover:text-red-300"
                            >
                              <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                            </button>
                          )}
                        </div>
                      </div>

                      <div
                        className="w-full h-1.5 rounded-full overflow-hidden"
                        style={{backgroundColor: LIQUID_GLASS.trackBg}}
                      >
                        <div
                          className="h-full transition-all duration-200 rounded-full"
                          style={{width: `${packPct}%`, backgroundColor: LIQUID_GLASS.accent}}
                        />
                      </div>

                      {activeDownloadPage !== null && (
                        <div className="text-[11px] tabular-nums" style={{color: LIQUID_GLASS.textMuted}}>
                          {strings.settings.downloadingPageHint} {fmtNum(activeDownloadPage)}...
                        </div>
                      )}

                      {lastSha && (
                        <div
                          className="flex items-center gap-1.5 text-[10px] font-mono truncate"
                          style={{color: LIQUID_GLASS.textMuted}}
                        >
                          <ShieldCheck
                            className="w-3.5 h-3.5 shrink-0"
                            style={{color: LIQUID_GLASS.textPrimary}}
                          />
                          <span className="truncate">SHA-256: {lastSha}</span>
                        </div>
                      )}

                      {downloadError && (
                        <div className="text-[11px] text-red-500 dark:text-red-400">
                          {downloadError}
                        </div>
                      )}
                    </div>
                  </section>

                  {/* Quick Floating Lens Toggle & Advanced Settings */}
                  <section className="pt-1 pb-2 space-y-2.5">
                    <div
                      className="liquid-glass-nested p-3.5 rounded-[20px] border flex items-center justify-between gap-3"
                      style={{borderColor: LIQUID_GLASS.borderHairline}}
                    >
                      <div className="flex items-center gap-2.5">
                        <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
                        <div>
                          <div className="text-xs font-bold" style={{color: LIQUID_GLASS.textPrimary}}>
                            عدسة الزجاج البصري العائمة
                          </div>
                          <div className="text-[10px]" style={{color: LIQUID_GLASS.textMuted}}>
                            سحب عدسة زجاجية حقيقية فوق المصحف لتكبير وانكسار الكلمات
                          </div>
                        </div>
                      </div>
                      <LiquidGlassSwitch
                        checked={settings.draggableLensActive}
                        performanceProfile={performanceProfile}
                        onChange={(checked) => {
                          onUpdateSettings({draggableLensActive: checked});
                          if (checked) onClose();
                        }}
                        ariaLabel="عدسة الزجاج البصري العائمة"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => setView('advanced')}
                      style={{
                        color: LIQUID_GLASS.textPrimary,
                        borderColor: LIQUID_GLASS.borderHairline,
                      }}
                      className="liquid-glass-nested liquid-glass-interactive w-full min-h-[52px] px-4 py-3 rounded-[20px] border flex items-center justify-between gap-3"
                    >
                      <span className="flex items-center gap-2.5 text-xs font-bold">
                        <SlidersHorizontal className="w-4 h-4 shrink-0" strokeWidth={1.85} />
                        <span>{strings.settings.advancedBtn}</span>
                      </span>
                      <ForwardChevron
                        className="w-4 h-4 shrink-0"
                        style={{color: LIQUID_GLASS.textMuted}}
                        strokeWidth={2}
                      />
                    </button>
                  </section>
                </>
              ) : (
                /* Advanced View ("المتقدم") — grouped hairline-divided layout in Liquid Glass styling */
                <div className="space-y-5 pb-2">
                  {/* Liquid Glass Studio / معمل الزجاج البصري */}
                  <section className="space-y-2">
                    <div
                      className="px-1.5 text-[11px] font-semibold flex items-center justify-between gap-2"
                      style={{color: LIQUID_GLASS.textMuted}}
                    >
                      <span className="flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                        <span>معمل الزجاج البصري (Liquid Glass Studio)</span>
                      </span>
                      <span className="text-[9.5px] font-mono opacity-80">
                        {performanceProfile === 'light'
                          ? 'Light Mode (Static)'
                          : getLiquidGlassCapabilities().svgBackdropFilter
                          ? 'SVG Backdrop Filter'
                          : 'WebGL Snell + Clone'}
                      </span>
                    </div>
                    <div
                      className="liquid-glass-nested rounded-[22px] border p-3.5 sm:p-4 space-y-4"
                      style={{borderColor: LIQUID_GLASS.borderHairline}}
                    >
                      {/* High-Contrast Interactive Optical Playground */}
                      <div
                        className="relative rounded-[18px] border overflow-hidden p-3.5 flex flex-col gap-3 min-h-[170px]"
                        style={{borderColor: LIQUID_GLASS.divider}}
                      >
                        {/* Background High-Contrast Pattern for Displacement Demonstration */}
                        <div className="absolute inset-0 z-0 overflow-hidden">
                          <HighContrastOpticsPattern
                            pattern={opticsPattern}
                          />
                        </div>

                        {/* Top pattern switcher */}
                        <div className="relative z-10 flex items-center justify-between gap-1.5 bg-black/45 backdrop-blur-md p-1 rounded-xl border border-white/10">
                          {(
                            [
                              {id: 'checkerboard', label: 'شطرنج بصري'},
                              {id: 'grid', label: 'أشعة سنيل'},
                              {id: 'stripes', label: 'خطوط حادة'},
                              {id: 'quran', label: 'آيات مذهبة'},
                            ] as const
                          ).map((pat) => {
                            const active = opticsPattern === pat.id;
                            return (
                              <button
                                key={pat.id}
                                type="button"
                                onClick={() => setOpticsPattern(pat.id)}
                                className={`px-2 py-1 rounded-lg text-[10.5px] font-semibold transition-all ${
                                  active
                                    ? 'bg-amber-400/20 text-amber-300 border border-amber-400/40'
                                    : 'text-white/70 hover:text-white'
                                }`}
                              >
                                {pat.label}
                              </button>
                            );
                          })}
                        </div>

                        {/* Refractive Glass Element Suspended Over Pattern */}
                        <StudioGlassSandboxPill
                          performanceProfile={performanceProfile}
                          settings={settings}
                          opticsPattern={opticsPattern}
                        />
                      </div>

                      {/* Surface Type selector (5 Geometric Profiles including Lip) */}
                      <div className="space-y-1.5">
                        <div className="text-xs font-semibold" style={{color: LIQUID_GLASS.textPrimary}}>
                          شكل السطح البصري (Surface Type)
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                          {(
                            [
                              {id: 'squircle', label: 'مربع محدب', sub: 'Squircle'},
                              {id: 'lip', label: 'شفة تفاعلية', sub: 'Lip'},
                              {id: 'pill', label: 'كبسولة ناعمة', sub: 'Pill'},
                              {id: 'lens', label: 'عدسة محدبة', sub: 'Dome Lens'},
                              {id: 'chamfer', label: 'حافة مائلة', sub: 'Chamfer'},
                            ] as const
                          ).map((st) => {
                            const active = settings.surfaceType === st.id;
                            return (
                              <button
                                key={st.id}
                                type="button"
                                onClick={() => onUpdateSettings({surfaceType: st.id})}
                                style={{
                                  color: active ? LIQUID_GLASS.textPrimary : LIQUID_GLASS.textMuted,
                                }}
                                className={`liquid-glass-interactive px-2 py-2 rounded-xl border text-xs font-semibold flex flex-col items-center justify-center gap-0.5 ${
                                  active ? 'liquid-glass-pill-active' : 'lg-hover-surface'
                                }`}
                              >
                                <span>{st.label}</span>
                                <span className="text-[9px] font-mono opacity-70">{st.sub}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* 4 Optical Sliders */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1">
                        {/* 1. Glass Thickness */}
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-xs font-semibold" style={{color: LIQUID_GLASS.textPrimary}}>
                            <span>سمك الزجاج (Thickness)</span>
                            <span className="font-mono text-[11px]" style={{color: LIQUID_GLASS.textMuted}}>{settings.glassThickness.toFixed(1)}x</span>
                          </div>
                          <input
                            type="range"
                            min={0.5}
                            max={2.5}
                            step={0.1}
                            value={settings.glassThickness}
                            onChange={(e) => onUpdateSettings({glassThickness: Number(e.target.value)})}
                            className="w-full cursor-pointer"
                            style={{accentColor: LIQUID_GLASS.accent}}
                            aria-label="سمك الزجاج"
                          />
                        </div>

                        {/* 2. Bezel Width */}
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-xs font-semibold" style={{color: LIQUID_GLASS.textPrimary}}>
                            <span>عرض الحافة (Bezel Width)</span>
                            <span className="font-mono text-[11px]" style={{color: LIQUID_GLASS.textMuted}}>{settings.bezelWidth}px</span>
                          </div>
                          <input
                            type="range"
                            min={10}
                            max={44}
                            step={2}
                            value={settings.bezelWidth}
                            onChange={(e) => onUpdateSettings({bezelWidth: Number(e.target.value)})}
                            className="w-full cursor-pointer"
                            style={{accentColor: LIQUID_GLASS.accent}}
                            aria-label="عرض الحافة"
                          />
                        </div>

                        {/* 3. Specular Opacity */}
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-xs font-semibold" style={{color: LIQUID_GLASS.textPrimary}}>
                            <span>اللمعان الانعكاسي (Specular)</span>
                            <span className="font-mono text-[11px]" style={{color: LIQUID_GLASS.textMuted}}>{Math.round(settings.specularOpacity * 100)}%</span>
                          </div>
                          <input
                            type="range"
                            min={0.2}
                            max={1.4}
                            step={0.05}
                            value={settings.specularOpacity}
                            onChange={(e) => onUpdateSettings({specularOpacity: Number(e.target.value)})}
                            className="w-full cursor-pointer"
                            style={{accentColor: LIQUID_GLASS.accent}}
                            aria-label="اللمعان الانعكاسي"
                          />
                        </div>

                        {/* 4. Specular Saturation (Reducing Color Refraction) */}
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-xs font-semibold" style={{color: LIQUID_GLASS.textPrimary}}>
                            <span>تشبع ألوان اللمعان (Saturation)</span>
                            <span className="font-mono text-[11px]" style={{color: LIQUID_GLASS.textMuted}}>{Math.round(settings.specularSaturation * 100)}%</span>
                          </div>
                          <input
                            type="range"
                            min={0.0}
                            max={1.0}
                            step={0.05}
                            value={settings.specularSaturation}
                            onChange={(e) => onUpdateSettings({specularSaturation: Number(e.target.value)})}
                            className="w-full cursor-pointer"
                            style={{accentColor: LIQUID_GLASS.accent}}
                            aria-label="تشبع ألوان اللمعان"
                          />
                        </div>
                      </div>

                      {/* Practical Live Interactive Glass Controls Showcase */}
                      <div className="space-y-2.5 pt-2 border-t" style={{borderColor: LIQUID_GLASS.divider}}>
                        <div className="text-xs font-semibold" style={{color: LIQUID_GLASS.textPrimary}}>
                          تطبيقات تفاعلية حية (Interactive Glass Controls)
                        </div>

                        {/* Interactive Glass Slider */}
                        <div className="p-3 rounded-xl bg-black/20 border border-white/5 space-y-1.5">
                          <LiquidGlassSlider
                            value={studioSlider}
                            onChange={setStudioSlider}
                            min={0}
                            max={100}
                            performanceProfile={performanceProfile}
                            label="شريط تمرير زجاجي تفاعلي مع انكسار حقيقي"
                          />
                        </div>

                        {/* Interactive Glass Switch */}
                        <div className="p-3 rounded-xl bg-black/20 border border-white/5 flex items-center justify-between gap-3">
                          <span className="text-xs" style={{color: LIQUID_GLASS.textPrimary}}>
                            مفتاح زجاجي بانزلاق انكساري (Glass Lip Switch)
                          </span>
                          <LiquidGlassSwitch
                            checked={studioSwitch}
                            onChange={setStudioSwitch}
                            performanceProfile={performanceProfile}
                            ariaLabel="مفتاح زجاجي"
                          />
                        </div>
                      </div>

                      {/* Launcher Button for Floating Draggable Lens */}
                      <button
                        type="button"
                        onClick={() => {
                          onUpdateSettings({draggableLensActive: true});
                          onClose();
                        }}
                        style={{
                          background: 'linear-gradient(135deg, rgba(245, 158, 11, 0.18) 0%, rgba(217, 119, 6, 0.12) 100%)',
                          borderColor: LIQUID_GLASS.accentBorder,
                          color: LIQUID_GLASS.textPrimary,
                        }}
                        className="liquid-glass-interactive w-full py-3 px-4 rounded-2xl border font-bold text-xs flex items-center justify-center gap-2.5 shadow-md active:scale-[0.98] transition-transform"
                      >
                        <Sparkles className="w-4 h-4 text-amber-400 animate-pulse" />
                        <span>تشغيل العدسة العائمة القابلة للسحب فوق المصحف</span>
                      </button>
                    </div>
                  </section>

                  {/* Group 1: Quran & Tafsir */}
                  <section className="space-y-2">
                    <div
                      className="px-1.5 text-[11px] font-semibold"
                      style={{color: LIQUID_GLASS.textMuted}}
                    >
                      {strings.settings.advGroupQuran}
                    </div>
                    <div
                      className="liquid-glass-nested rounded-[22px] border overflow-hidden divide-y"
                      style={{borderColor: LIQUID_GLASS.borderHairline}}
                    >
                      {/* Row: Display Zoom */}
                      <div style={{borderColor: LIQUID_GLASS.divider}}>
                        <button
                          type="button"
                          onClick={() =>
                            setAdvExpanded((cur) => (cur === 'zoom' ? 'none' : 'zoom'))
                          }
                          aria-expanded={advExpanded === 'zoom'}
                          className="lg-hover-surface w-full min-h-[52px] px-4 py-3 flex items-center justify-between gap-3"
                        >
                          <span className="flex items-center gap-3 min-w-0">
                            <ZoomIn
                              className="w-4 h-4 shrink-0"
                              style={{color: LIQUID_GLASS.textSecondary}}
                              strokeWidth={1.85}
                            />
                            <span
                              className="text-xs font-semibold truncate"
                              style={{color: LIQUID_GLASS.textPrimary}}
                            >
                              {strings.settings.advZoomRow}
                            </span>
                          </span>
                          <span className="flex items-center gap-2 shrink-0">
                            <span
                              className="text-xs font-mono tabular-nums"
                              style={{color: LIQUID_GLASS.textMuted}}
                            >
                              {isRtl
                                ? `${toArabicIndic(Math.round(settings.zoom * 100))}٪`
                                : `${Math.round(settings.zoom * 100)}%`}
                            </span>
                            {advExpanded === 'zoom' ? (
                              <ChevronDown
                                className="w-4 h-4"
                                style={{color: LIQUID_GLASS.textMuted}}
                                strokeWidth={1.9}
                              />
                            ) : (
                              <ForwardChevron
                                className="w-4 h-4"
                                style={{color: LIQUID_GLASS.textMuted}}
                                strokeWidth={1.9}
                              />
                            )}
                          </span>
                        </button>

                        {advExpanded === 'zoom' && (
                          <div
                            className="px-4 pb-3.5 pt-2 space-y-2.5 border-t"
                            style={{borderColor: LIQUID_GLASS.divider}}
                          >
                            <input
                              type="range"
                              min={1}
                              max={3}
                              step={0.05}
                              value={settings.zoom}
                              onChange={(e) => onSetZoomLevel(Number(e.target.value))}
                              style={{accentColor: LIQUID_GLASS.accent}}
                              className="w-full cursor-pointer"
                              aria-label={strings.settings.advZoomRow}
                            />
                            <div className="liquid-glass-nested p-1 rounded-[16px] border grid grid-cols-4 gap-1">
                              {[1, 1.5, 2, 3].map((z) => {
                                const active = Math.abs(settings.zoom - z) < 0.06;
                                return (
                                  <button
                                    key={z}
                                    type="button"
                                    onClick={() => onSetZoomLevel(z)}
                                    style={{
                                      color: active
                                        ? LIQUID_GLASS.textPrimary
                                        : LIQUID_GLASS.textMuted,
                                    }}
                                    className={`liquid-glass-interactive py-1.5 rounded-xl border text-xs font-mono font-semibold tabular-nums ${
                                      active ? 'liquid-glass-pill-active' : 'border-transparent'
                                    }`}
                                  >
                                    {Math.round(z * 100)}%
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Row: Tafsir & Translation Language */}
                      <div style={{borderColor: LIQUID_GLASS.divider}}>
                        <button
                          type="button"
                          onClick={() =>
                            setAdvExpanded((cur) => (cur === 'tafsirLang' ? 'none' : 'tafsirLang'))
                          }
                          aria-expanded={advExpanded === 'tafsirLang'}
                          className="lg-hover-surface w-full min-h-[52px] px-4 py-3 flex items-center justify-between gap-3"
                        >
                          <span className="flex items-center gap-3 min-w-0">
                            <Languages
                              className="w-4 h-4 shrink-0"
                              style={{color: LIQUID_GLASS.textSecondary}}
                              strokeWidth={1.85}
                            />
                            <span
                              className="text-xs font-semibold truncate"
                              style={{color: LIQUID_GLASS.textPrimary}}
                            >
                              {strings.settings.advTafsirLangRow}
                            </span>
                          </span>
                          <span className="flex items-center gap-2 shrink-0 max-w-[46%]">
                            <span
                              className="text-xs truncate"
                              style={{color: LIQUID_GLASS.textMuted}}
                            >
                              {activeTafsirSummary}
                            </span>
                            {advExpanded === 'tafsirLang' ? (
                              <ChevronDown
                                className="w-4 h-4 shrink-0"
                                style={{color: LIQUID_GLASS.textMuted}}
                                strokeWidth={1.9}
                              />
                            ) : (
                              <ForwardChevron
                                className="w-4 h-4 shrink-0"
                                style={{color: LIQUID_GLASS.textMuted}}
                                strokeWidth={1.9}
                              />
                            )}
                          </span>
                        </button>

                        {advExpanded === 'tafsirLang' && (
                          <div
                            className="px-3.5 pb-3.5 pt-2.5 space-y-2.5 border-t"
                            style={{borderColor: LIQUID_GLASS.divider}}
                          >
                            <div className="liquid-glass-nested p-1 rounded-[18px] border grid grid-cols-2 gap-1.5">
                              <button
                                type="button"
                                onClick={() => onUpdateSettings({tafsirLanguageMode: 'arabic'})}
                                style={{
                                  color:
                                    settings.tafsirLanguageMode === 'arabic'
                                      ? LIQUID_GLASS.textPrimary
                                      : LIQUID_GLASS.textMuted,
                                }}
                                className={`liquid-glass-interactive py-2 px-3 rounded-2xl border text-xs font-semibold text-center ${
                                  settings.tafsirLanguageMode === 'arabic'
                                    ? 'liquid-glass-pill-active'
                                    : 'border-transparent'
                                }`}
                              >
                                {strings.settings.tafsirArabicBtn}
                              </button>
                              <button
                                type="button"
                                onClick={() => onUpdateSettings({tafsirLanguageMode: 'foreign'})}
                                style={{
                                  color:
                                    settings.tafsirLanguageMode === 'foreign'
                                      ? LIQUID_GLASS.textPrimary
                                      : LIQUID_GLASS.textMuted,
                                }}
                                className={`liquid-glass-interactive py-2 px-3 rounded-2xl border text-xs font-semibold text-center ${
                                  settings.tafsirLanguageMode === 'foreign'
                                    ? 'liquid-glass-pill-active'
                                    : 'border-transparent'
                                }`}
                              >
                                {strings.settings.tafsirForeignBtn}
                              </button>
                            </div>

                            {settings.tafsirLanguageMode === 'foreign' && (
                              <div className="space-y-1.5">
                                <div
                                  className="text-[11px] px-1"
                                  style={{color: LIQUID_GLASS.textMuted}}
                                >
                                  {strings.settings.tafsirForeignHint}
                                </div>
                                <div className="max-h-48 overflow-y-auto liquid-glass-scroll space-y-1 pr-0.5">
                                  {TRUSTED_QURAN_TRANSLATIONS.map((tr) => {
                                    const selected =
                                      settings.foreignTranslationEdition === tr.identifier;
                                    return (
                                      <button
                                        key={tr.identifier}
                                        type="button"
                                        onClick={() =>
                                          onUpdateSettings({
                                            tafsirLanguageMode: 'foreign',
                                            foreignTranslationEdition: tr.identifier,
                                          })
                                        }
                                        style={{
                                          color: selected
                                            ? LIQUID_GLASS.textPrimary
                                            : LIQUID_GLASS.textSecondary,
                                          borderColor: selected
                                            ? LIQUID_GLASS.accent
                                            : 'transparent',
                                        }}
                                        className={`liquid-glass-interactive w-full px-3 py-2 rounded-xl border text-start flex items-center justify-between gap-2 ${
                                          selected ? 'liquid-glass-pill-active' : 'lg-hover-surface'
                                        }`}
                                      >
                                        <div className="min-w-0">
                                          <div className="text-xs font-semibold truncate">
                                            {tr.languageNameAr}
                                          </div>
                                          <div
                                            className="text-[10.5px] truncate"
                                            style={{color: LIQUID_GLASS.textMuted}}
                                          >
                                            {tr.translatorAr}
                                          </div>
                                        </div>
                                        {selected && (
                                          <CheckCircle2
                                            className="w-4 h-4 shrink-0"
                                            style={{color: LIQUID_GLASS.textPrimary}}
                                            strokeWidth={2}
                                          />
                                        )}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </section>

                  {/* Group 2: App Appearance */}
                  <section className="space-y-2">
                    <div
                      className="px-1.5 text-[11px] font-semibold"
                      style={{color: LIQUID_GLASS.textMuted}}
                    >
                      {strings.settings.advGroupApp}
                    </div>
                    <div
                      className="liquid-glass-nested rounded-[22px] border overflow-hidden divide-y"
                      style={{borderColor: LIQUID_GLASS.borderHairline}}
                    >
                      {/* Row: App Language */}
                      <div style={{borderColor: LIQUID_GLASS.divider}}>
                        <button
                          type="button"
                          onClick={() =>
                            setAdvExpanded((cur) => (cur === 'appLang' ? 'none' : 'appLang'))
                          }
                          aria-expanded={advExpanded === 'appLang'}
                          className="lg-hover-surface w-full min-h-[52px] px-4 py-3 flex items-center justify-between gap-3"
                        >
                          <span className="flex items-center gap-3 min-w-0">
                            <Globe
                              className="w-4 h-4 shrink-0"
                              style={{color: LIQUID_GLASS.textSecondary}}
                              strokeWidth={1.85}
                            />
                            <span
                              className="text-xs font-semibold truncate"
                              style={{color: LIQUID_GLASS.textPrimary}}
                            >
                              {strings.settings.advAppLangRow}
                            </span>
                          </span>
                          <span className="flex items-center gap-2 shrink-0">
                            <span className="text-xs" style={{color: LIQUID_GLASS.textMuted}}>
                              {strings.nativeName}
                            </span>
                            {advExpanded === 'appLang' ? (
                              <ChevronDown
                                className="w-4 h-4"
                                style={{color: LIQUID_GLASS.textMuted}}
                                strokeWidth={1.9}
                              />
                            ) : (
                              <ForwardChevron
                                className="w-4 h-4"
                                style={{color: LIQUID_GLASS.textMuted}}
                                strokeWidth={1.9}
                              />
                            )}
                          </span>
                        </button>

                        {advExpanded === 'appLang' && (
                          <div
                            className="p-2.5 grid grid-cols-2 sm:grid-cols-3 gap-1.5 border-t"
                            style={{borderColor: LIQUID_GLASS.divider}}
                          >
                            {(Object.keys(APP_LOCALES) as AppLanguage[]).map((code) => {
                              const loc = APP_LOCALES[code];
                              const selected = appLanguage === code;
                              return (
                                <button
                                  key={code}
                                  type="button"
                                  onClick={() => {
                                    onChangeAppLanguage?.(code);
                                    onUpdateSettings(resolveTafsirPatchForLanguage(code));
                                  }}
                                  style={{
                                    color: selected
                                      ? LIQUID_GLASS.textPrimary
                                      : LIQUID_GLASS.textMuted,
                                    borderColor: selected ? LIQUID_GLASS.accent : 'transparent',
                                  }}
                                  className={`liquid-glass-interactive px-2.5 py-2 rounded-xl border text-xs font-semibold truncate ${
                                    selected ? 'liquid-glass-pill-active' : 'lg-hover-surface'
                                  }`}
                                >
                                  {loc.nativeName}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  </section>

                  {/* Group 3: App & System */}
                  {hasSystemRows && (
                    <section className="space-y-2">
                      <div
                        className="px-1.5 text-[11px] font-semibold"
                        style={{color: LIQUID_GLASS.textMuted}}
                      >
                        {strings.settings.advGroupSystem}
                      </div>
                      <div
                        className="liquid-glass-nested rounded-[22px] border overflow-hidden divide-y"
                        style={{borderColor: LIQUID_GLASS.borderHairline}}
                      >
                        {showPwaInstall && (
                          <div style={{borderColor: LIQUID_GLASS.divider}}>
                            <button
                              type="button"
                              onClick={() => {
                                if (isInstallable) void install();
                                else setShowIOSGuide((v) => !v);
                              }}
                              className="lg-hover-surface w-full min-h-[52px] px-4 py-3 flex items-center justify-between gap-3"
                            >
                              <span className="flex items-center gap-3 min-w-0">
                                <MonitorDown
                                  className="w-4 h-4 shrink-0"
                                  style={{color: LIQUID_GLASS.textSecondary}}
                                  strokeWidth={1.85}
                                />
                                <span
                                  className="text-xs font-semibold truncate"
                                  style={{color: LIQUID_GLASS.textPrimary}}
                                >
                                  {strings.settings.installPwaBtn}
                                </span>
                              </span>
                              <ForwardChevron
                                className="w-4 h-4 shrink-0"
                                style={{color: LIQUID_GLASS.textMuted}}
                                strokeWidth={1.9}
                              />
                            </button>
                            {showIOSGuide && (
                              <p
                                className="text-[11px] leading-relaxed px-4 py-2.5 border-t"
                                style={{
                                  color: LIQUID_GLASS.textMuted,
                                  borderColor: LIQUID_GLASS.divider,
                                }}
                              >
                                في متصفح Safari على iPhone/iPad: اضغط زر المشاركة ثم اختر «إضافة إلى الشاشة الرئيسية».
                              </p>
                            )}
                          </div>
                        )}

                        {onRestartIntro && (
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onRestartIntro();
                            }}
                            style={{borderColor: LIQUID_GLASS.divider}}
                            className="lg-hover-surface w-full min-h-[52px] px-4 py-3 flex items-center justify-between gap-3"
                          >
                            <span className="flex items-center gap-3 min-w-0">
                              <RotateCcw
                                className="w-4 h-4 shrink-0"
                                style={{color: LIQUID_GLASS.textSecondary}}
                                strokeWidth={1.85}
                              />
                              <span
                                className="text-xs font-semibold truncate"
                                style={{color: LIQUID_GLASS.textPrimary}}
                              >
                                {strings.settings.restartIntroBtn}
                              </span>
                            </span>
                            <ForwardChevron
                              className="w-4 h-4 shrink-0"
                              style={{color: LIQUID_GLASS.textMuted}}
                              strokeWidth={1.9}
                            />
                          </button>
                        )}
                      </div>
                    </section>
                  )}
                </div>
              )}
            </div>
          </GenieMotionBox>
          </div>
        </div>
      )}
    </AnimatePresence>
  );
});
