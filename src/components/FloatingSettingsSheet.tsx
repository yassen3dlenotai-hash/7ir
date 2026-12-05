import {
  Bell,
  BookOpen,
  CheckCircle2,
  Cpu,
  Download,
  Languages,
  MonitorDown,
  Moon,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  SunDim,
  Trash2,
  X,
} from 'lucide-react';
import {AnimatePresence, motion} from 'motion/react';
import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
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
  MUSHAF_THEMES,
  TRUSTED_QURAN_TRANSLATIONS,
  mushafIndex,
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
  onSelectPage: (page: number) => void;
  onRestartIntro?: () => void;
  onClose: () => void;
}

export function FloatingSettingsSheet({
  open,
  currentPage,
  settings,
  performanceProfile,
  appLanguage = 'ar',
  strings = getAppStrings('ar'),
  onChangeAppLanguage,
  onUpdateSettings,
  onUpdatePerformanceProfile,
  onSetZoomLevel,
  onSelectPage,
  onRestartIntro,
  onClose,
}: Props) {
  const {isInstallable, isInstalled, isIOS, install} = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  const [navTab, setNavTab] = useState<'none' | 'surahs' | 'juzs' | 'page'>('none');
  const [surahSearch, setSurahSearch] = useState('');
  const [pageInput, setPageInput] = useState(String(currentPage));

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

  const refreshInventory = useCallback(async () => {
    const inv = await getOfflineInventory();
    setSavedPages(inv.pages);
    setSavedTafsir(inv.tafsirPages);
  }, []);

  useEffect(() => {
    if (open) {
      setPageInput(String(currentPage));
      setNotifPerm(getBrowserNotificationPermission());
      setNotifEnabled(
        getBrowserNotificationPermission() === 'granted' &&
          loadReadingActivity().notificationsEnabled
      );
      void refreshInventory();
    }
  }, [open, currentPage, refreshInventory]);

  const filteredSurahs = useMemo(() => {
    const q = surahSearch.trim();
    if (!q) return mushafIndex.surahs;
    return mushafIndex.surahs.filter(
      (s) =>
        s.nameArabic.includes(q) ||
        s.nameEnglish.toLowerCase().includes(q.toLowerCase()) ||
        String(s.number) === q
    );
  }, [surahSearch]);

  const startOrResumePack = async () => {
    if (downloadingPack) return;
    abortDownloadRef.current = false;
    setDownloadingPack(true);
    setDownloadError(null);

    try {
      const inv = await getOfflineInventory();
      const pageSet = new Set(inv.pages);
      const tafsirSet = new Set(inv.tafsirPages);

      for (let p = 1; p <= 604; p++) {
        if (abortDownloadRef.current) break;
        const needPage = !pageSet.has(p);
        const needTafsir = !tafsirSet.has(p);
        if (!needPage && !needTafsir) continue;

        setActiveDownloadPage(p);

        if (needPage) {
          const pageData = await loadPageResilient(p);
          pageSet.add(p);
          setSavedPages(Array.from(pageSet).sort((a, b) => a - b));
          if (pageData.sha256Svg) setLastSha(pageData.sha256Svg);
        }

        if (needTafsir) {
          await loadTafsirResilient(p);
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
    await clearAllOfflineMushafData();
    setSavedPages([]);
    setSavedTafsir([]);
    setLastSha('');
  };

  const packPct = Math.round((Math.min(savedPages.length, savedTafsir.length) / 604) * 100);

  const isRtl = strings.dir === 'rtl';

  return (
    <AnimatePresence>
      {open && (
        <div
          key="settings-sheet-backdrop"
          dir={strings.dir}
          className="fixed inset-x-0 top-0 bottom-[74px] z-35 flex items-end justify-center px-3 sm:px-4 pb-2"
          onClick={onClose}
        >
          <GenieMotionBox
            dockAction="settings"
            anchorEdge="bottom"
            travelPx={52}
            performanceProfile={performanceProfile}
            onClick={(e) => e.stopPropagation()}
            style={{color: LIQUID_GLASS.textPrimary}}
            className="liquid-glass-frosted lg-rim-edge relative w-full max-w-lg max-h-[68dvh] rounded-[28px] border flex flex-col overflow-hidden"
          >
            <LiquidGlassSurface
              performanceProfile={performanceProfile}
              tier="frosted"
              cornerRadius={28}
            />

        <div
          className="relative z-10 flex items-center justify-between px-5 pt-4 pb-3 border-b"
          style={{borderColor: LIQUID_GLASS.divider}}
        >
          <div className="text-sm font-bold" style={{color: LIQUID_GLASS.textPrimary}}>
            {strings.settings.title}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={strings.settings.closeAria}
            style={{color: LIQUID_GLASS.textMuted}}
            className="liquid-glass-interactive w-10 h-10 rounded-full flex items-center justify-center"
          >
            <X className="w-4 h-4" strokeWidth={1.85} />
          </button>
        </div>

        <div className="relative z-10 flex-1 overflow-y-auto liquid-glass-scroll px-5 py-4 space-y-6 text-xs sm:text-sm min-h-0">
          {/* 1. Theme selection & Focused Night Mode */}
          <section className="space-y-2.5">
            <div className="font-bold text-xs" style={{color: LIQUID_GLASS.textSecondary}}>
              {strings.settings.sectionThemes}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {(['classic-dark', 'classic-light'] as MushafThemeId[]).map(
                (id) => {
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
                        boxShadow: active
                          ? `0 0 0 2px ${LIQUID_GLASS.accent}`
                          : 'none',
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
                }
              )}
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
                    !settings.focusedNightMode ? {color: LIQUID_GLASS.textMuted} : undefined
                  }
                >
                  {settings.focusedNightMode ? strings.settings.enabled : strings.settings.disabled}
                </span>
              </button>

              {settings.focusedNightMode && (
                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center justify-between text-[11px] font-semibold">
                    <span className="flex items-center gap-1.5" style={{color: LIQUID_GLASS.textSecondary}}>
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
                    onChange={(e) => onUpdateSettings({nightDimLevel: Number(e.target.value)})}
                    style={{accentColor: LIQUID_GLASS.accent}}
                    className="w-full cursor-pointer"
                    aria-label={strings.settings.dimLevel}
                  />
                </div>
              )}
            </div>
          </section>

          {/* 2. Active Clean SVG Mushaf */}
          <section className="space-y-2">
            <div className="font-bold text-xs" style={{color: LIQUID_GLASS.textSecondary}}>
              {strings.settings.sectionMushaf}
            </div>
            <div className="liquid-glass-nested p-3.5 rounded-[20px] border flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-bold" style={{color: LIQUID_GLASS.textPrimary}}>
                  {strings.settings.cleanMushafTitle}
                </div>
                <div className="text-[11px] mt-0.5 leading-relaxed" style={{color: LIQUID_GLASS.textMuted}}>
                  {strings.settings.cleanMushafDesc}
                </div>
              </div>
              <CheckCircle2
                className="w-4 h-4 shrink-0"
                style={{color: LIQUID_GLASS.textPrimary}}
                strokeWidth={2}
              />
            </div>
          </section>

          {/* 3. Device Performance Mode: Strong vs Weak Device */}
          <section className="space-y-2.5">
            <div className="font-bold text-xs flex items-center gap-1.5" style={{color: LIQUID_GLASS.textSecondary}}>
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
                  onChange={(e) => onUpdateSettings({showMarginalIndicators: e.target.checked})}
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
                        performanceProfile === 'performance' ? 'settings-fit-pill' : undefined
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
                        performanceProfile === 'performance' ? 'settings-fit-pill' : undefined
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
                        color: active ? LIQUID_GLASS.textPrimary : LIQUID_GLASS.textMuted,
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

          {/* 5. Display size & zoom (100% - 300%) */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-xs" style={{color: LIQUID_GLASS.textSecondary}}>
                {strings.settings.sectionZoom}
              </span>
              <span
                className="font-mono text-xs font-semibold tabular-nums"
                style={{color: LIQUID_GLASS.textPrimary}}
              >
                {Math.round(settings.zoom * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={1}
              max={3}
              step={0.05}
              value={settings.zoom}
              onChange={(e) => onSetZoomLevel(Number(e.target.value))}
              style={{accentColor: LIQUID_GLASS.accent}}
              className="w-full"
            />
            <div className="liquid-glass-nested p-1 rounded-[18px] border grid grid-cols-4 gap-1">
              {[1, 1.5, 2, 3].map((z) => {
                const active = Math.abs(settings.zoom - z) < 0.06;
                return (
                  <button
                    key={z}
                    type="button"
                    onClick={() => onSetZoomLevel(z)}
                    style={{
                      color: active ? LIQUID_GLASS.textPrimary : LIQUID_GLASS.textMuted,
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
          </section>

          {/* 6. Reading, Surah/Page jump & Offline Full Pack */}
          <section className="space-y-3">
            <div className="font-bold text-xs" style={{color: LIQUID_GLASS.textSecondary}}>
              {strings.settings.sectionOffline}
            </div>

            <div className="liquid-glass-nested p-1 rounded-[20px] border grid grid-cols-3 gap-1">
              <button
                type="button"
                onClick={() => setNavTab(navTab === 'surahs' ? 'none' : 'surahs')}
                style={{
                  color: navTab === 'surahs' ? LIQUID_GLASS.textPrimary : LIQUID_GLASS.textMuted,
                }}
                className={`liquid-glass-interactive py-2 px-2 rounded-2xl border text-xs font-semibold flex items-center justify-center gap-1.5 ${
                  navTab === 'surahs' ? 'liquid-glass-pill-active' : 'border-transparent'
                }`}
              >
                <BookOpen className="w-3.5 h-3.5" strokeWidth={1.75} />
                {strings.settings.tabSurahs}
              </button>
              <button
                type="button"
                onClick={() => setNavTab(navTab === 'juzs' ? 'none' : 'juzs')}
                style={{
                  color: navTab === 'juzs' ? LIQUID_GLASS.textPrimary : LIQUID_GLASS.textMuted,
                }}
                className={`liquid-glass-interactive py-2 px-2 rounded-2xl border text-xs font-semibold ${
                  navTab === 'juzs' ? 'liquid-glass-pill-active' : 'border-transparent'
                }`}
              >
                {strings.settings.tabJuzs}
              </button>
              <button
                type="button"
                onClick={() => setNavTab(navTab === 'page' ? 'none' : 'page')}
                style={{
                  color: navTab === 'page' ? LIQUID_GLASS.textPrimary : LIQUID_GLASS.textMuted,
                }}
                className={`liquid-glass-interactive py-2 px-2 rounded-2xl border text-xs font-semibold ${
                  navTab === 'page' ? 'liquid-glass-pill-active' : 'border-transparent'
                }`}
              >
                {strings.settings.tabPage}
              </button>
            </div>

            {navTab === 'surahs' && (
              <div className="liquid-glass-nested rounded-[20px] border p-3 space-y-2">
                <input
                  type="text"
                  value={surahSearch}
                  onChange={(e) => setSurahSearch(e.target.value)}
                  placeholder="ابحث باسم السورة..."
                  className="lg-input w-full px-3 py-2 rounded-xl border text-xs"
                />
                <div
                  className="max-h-44 overflow-y-auto liquid-glass-scroll divide-y"
                  style={{borderColor: LIQUID_GLASS.divider}}
                >
                  {filteredSurahs.map((s) => (
                    <button
                      key={s.number}
                      type="button"
                      onClick={() => {
                        onSelectPage(s.startPage);
                        onClose();
                      }}
                      style={{borderColor: LIQUID_GLASS.divider}}
                      className="lg-hover-surface w-full py-2 px-2 flex items-center justify-between text-xs rounded-lg transition-colors"
                    >
                      <span>
                        {toArabicIndic(s.number)}. سورة {s.nameArabic}
                      </span>
                      <span className="font-semibold tabular-nums" style={{color: LIQUID_GLASS.textSecondary}}>
                        ص {toArabicIndic(s.startPage)}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {navTab === 'juzs' && (
              <div
                className="liquid-glass-nested rounded-[20px] border p-2 max-h-44 overflow-y-auto liquid-glass-scroll divide-y"
                style={{borderColor: LIQUID_GLASS.divider}}
              >
                {mushafIndex.juzs.map((j) => (
                  <button
                    key={j.number}
                    type="button"
                    onClick={() => {
                      onSelectPage(j.startPage);
                      onClose();
                    }}
                    style={{borderColor: LIQUID_GLASS.divider}}
                    className="lg-hover-surface w-full py-2 px-2.5 flex items-center justify-between text-xs rounded-lg transition-colors"
                  >
                    <span>الجزء {toArabicIndic(j.number)}</span>
                    <span className="font-semibold tabular-nums" style={{color: LIQUID_GLASS.textSecondary}}>
                      ص {toArabicIndic(j.startPage)}
                    </span>
                  </button>
                ))}
              </div>
            )}

            {navTab === 'page' && (
              <form
                className="flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  const p = Number.parseInt(pageInput, 10);
                  if (Number.isFinite(p) && p >= 1 && p <= 604) {
                    onSelectPage(p);
                    onClose();
                  }
                }}
              >
                <input
                  type="number"
                  min={1}
                  max={604}
                  value={pageInput}
                  onChange={(e) => setPageInput(e.target.value)}
                  className="lg-input flex-1 px-3 py-2 rounded-xl border text-xs font-mono tabular-nums"
                />
                <button
                  type="submit"
                  style={{color: LIQUID_GLASS.textPrimary}}
                  className="liquid-glass-pill-active liquid-glass-interactive px-4 py-2 rounded-xl border text-xs font-semibold"
                >
                  انتقال
                </button>
              </form>
            )}

            {/* Offline 604-page + Tafsir Al-Muyassar downloader */}
            <div className="liquid-glass-nested p-3.5 rounded-[20px] border space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold">تنزيل المصحف والتفسير الميسر (٦٠٤ صفحة)</div>
                  <div
                    className="text-[11px] mt-0.5 tabular-nums"
                    style={{color: LIQUID_GLASS.textMuted}}
                  >
                    الصفحات: {toArabicIndic(savedPages.length)}/٦٠٤ · التفسير: {toArabicIndic(savedTafsir.length)}/٦٠٤
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  {downloadingPack ? (
                    <button
                      type="button"
                      onClick={pausePack}
                      style={{borderColor: LIQUID_GLASS.borderHairline}}
                      className="liquid-glass-interactive px-3 py-1.5 rounded-full border text-xs flex items-center gap-1"
                    >
                      <Pause className="w-3.5 h-3.5" strokeWidth={1.75} />
                      إيقاف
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
                          مكتمل
                        </>
                      ) : savedPages.length > 0 ? (
                        <>
                          <Play className="w-3.5 h-3.5" strokeWidth={1.8} />
                          استكمال
                        </>
                      ) : (
                        <>
                          <Download className="w-3.5 h-3.5" strokeWidth={1.8} />
                          تنزيل الكل
                        </>
                      )}
                    </button>
                  )}

                  {(savedPages.length > 0 || savedTafsir.length > 0) && (
                    <button
                      type="button"
                      onClick={clearPack}
                      aria-label="حذف البيانات المحفوظة"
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
                  جاري تنزيل وحفظ الصفحة {toArabicIndic(activeDownloadPage)} والبيانات والتفسير...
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
                <div className="text-[11px] text-red-500 dark:text-red-400">{downloadError}</div>
              )}
            </div>

            {/* PWA Install Button */}
            {!isInstalled && (isInstallable || isIOS) && (
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => {
                    if (isInstallable) void install();
                    else setShowIOSGuide((v) => !v);
                  }}
                  style={{color: LIQUID_GLASS.textPrimary}}
                  className="liquid-glass-pill-active liquid-glass-interactive w-full py-2.5 px-3 rounded-[18px] border text-xs font-semibold flex items-center justify-center gap-2"
                >
                  <MonitorDown className="w-4 h-4" strokeWidth={1.8} />
                  تثبيت المصحف كتطبيق على الجهاز (PWA)
                </button>
                {showIOSGuide && (
                  <p
                    className="liquid-glass-nested text-[11px] leading-relaxed p-3 rounded-2xl border"
                    style={{color: LIQUID_GLASS.textMuted}}
                  >
                    في متصفح Safari على iPhone/iPad: اضغط زر المشاركة ثم اختر «إضافة إلى الشاشة الرئيسية».
                  </p>
                )}
              </div>
            )}
          </section>

          {/* 7. App UI Language Selector */}
          <section className="space-y-2.5">
            <div className="font-bold text-xs flex items-center gap-1.5" style={{color: LIQUID_GLASS.textSecondary}}>
              <Languages className="w-3.5 h-3.5" strokeWidth={1.8} />
              <span>{strings.settings.sectionAppLanguage}</span>
            </div>
            <div className="liquid-glass-nested rounded-[20px] border p-2 grid grid-cols-2 sm:grid-cols-3 gap-1.5">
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
                      color: selected ? LIQUID_GLASS.textPrimary : LIQUID_GLASS.textMuted,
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
          </section>

          {/* 8. Tafsir & Foreign Translation Language Selector */}
          <section className="space-y-2.5">
            <div className="font-bold text-xs flex items-center gap-1.5" style={{color: LIQUID_GLASS.textSecondary}}>
              <Languages className="w-3.5 h-3.5" strokeWidth={1.8} />
              <span>{strings.settings.sectionTafsirLang}</span>
            </div>

            <div className="liquid-glass-nested p-1 rounded-[20px] border grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => onUpdateSettings({tafsirLanguageMode: 'arabic'})}
                style={{
                  color:
                    settings.tafsirLanguageMode === 'arabic'
                      ? LIQUID_GLASS.textPrimary
                      : LIQUID_GLASS.textMuted,
                }}
                className={`liquid-glass-interactive py-2.5 px-3 rounded-2xl border text-xs font-semibold text-center ${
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
                className={`liquid-glass-interactive py-2.5 px-3 rounded-2xl border text-xs font-semibold text-center ${
                  settings.tafsirLanguageMode === 'foreign'
                    ? 'liquid-glass-pill-active'
                    : 'border-transparent'
                }`}
              >
                {strings.settings.tafsirForeignBtn}
              </button>
            </div>

            {settings.tafsirLanguageMode === 'foreign' && (
              <div className="liquid-glass-nested rounded-[20px] border p-2.5 space-y-1.5">
                <div className="text-[11px] px-1.5 pb-1" style={{color: LIQUID_GLASS.textMuted}}>
                  {strings.settings.tafsirForeignHint}
                </div>
                <div className="max-h-52 overflow-y-auto liquid-glass-scroll space-y-1 pr-0.5">
                  {TRUSTED_QURAN_TRANSLATIONS.map((tr) => {
                    const selected = settings.foreignTranslationEdition === tr.identifier;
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
                          color: selected ? LIQUID_GLASS.textPrimary : LIQUID_GLASS.textSecondary,
                          borderColor: selected ? LIQUID_GLASS.accent : 'transparent',
                        }}
                        className={`liquid-glass-interactive w-full px-3 py-2 rounded-xl border text-start flex items-center justify-between gap-2 ${
                          selected ? 'liquid-glass-pill-active' : 'lg-hover-surface'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold truncate">{tr.languageNameAr}</div>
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
          </section>

          {/* 9. Restart Intro Option */}
          {onRestartIntro && (
            <section className="pt-1 pb-2">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onRestartIntro();
                }}
                style={{
                  color: LIQUID_GLASS.textPrimary,
                  borderColor: LIQUID_GLASS.borderHairline,
                }}
                className="liquid-glass-nested liquid-glass-interactive w-full py-3 px-4 rounded-[20px] border text-xs font-semibold flex items-center justify-center gap-2"
              >
                <RotateCcw className="w-4 h-4 shrink-0" strokeWidth={1.85} />
                <span>{strings.settings.restartIntroBtn}</span>
              </button>
            </section>
          )}
        </div>
      </GenieMotionBox>
    </div>
      )}
    </AnimatePresence>
  );
}
