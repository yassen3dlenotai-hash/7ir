import {BookOpen, FileText, Loader2, Search, X} from 'lucide-react';
import {AnimatePresence, motion} from 'motion/react';
import {memo, useEffect, useMemo, useRef, useState} from 'react';
import {useMotionEngine} from '../contexts/MotionEngineContext';
import {resolveTargetPageForSurahAyah, searchSurahs} from '../lib/bookmarks';
import {getAppStrings, type AppStrings} from '../lib/i18n';
import {IOS_TAB_PILL_SPRING} from '../lib/iosMotion';
import {LIQUID_GLASS} from '../lib/liquidGlass';
import {publishScrollProgress, type SheetDetentState} from '../lib/motionEngine';
import type {PerformanceProfile} from '../lib/performanceProfile';
import type {QuranAyahSearchHit, QuranSearchResponse} from '../lib/quranSearch';
import {getPageMeta, getSurah, mushafIndex, toArabicIndic} from '../types/mushaf';
import {LiquidGlassSurface} from './LiquidGlassSurface';
import {MotionStaggerGroup, MotionStaggerItem, MotionViewSwitch} from './MotionStagger';
import {MotionSurface} from './MotionSurface';

interface Props {
  open: boolean;
  currentPage: number;
  performanceProfile: PerformanceProfile;
  strings?: AppStrings;
  onJumpToTarget: (params: {
    page: number;
    highlightAyah?: {surahNumber: number; ayahNumber: number};
  }) => void;
  onClose: () => void;
}

export const QuranSearchPanel = memo(function QuranSearchPanel({
  open,
  currentPage,
  performanceProfile,
  strings = getAppStrings('ar'),
  onJumpToTarget,
  onClose,
}: Props) {
  const scrimRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const {isMotionEnabled} = useMotionEngine();
  const meta = getPageMeta(currentPage);
  const [searchTab, setSearchTab] = useState<'ayahs' | 'surahs'>('ayahs');
  const [sheetDetent, setSheetDetent] = useState<SheetDetentState>('compact');
  const [ayahTextQuery, setAyahTextQuery] = useState('');
  const [ayahSearchLoading, setAyahSearchLoading] = useState(false);
  const [ayahSearchError, setAyahSearchError] = useState<string | null>(null);
  const [ayahSearchResult, setAyahSearchResult] = useState<QuranSearchResponse | null>(null);


  const [query, setQuery] = useState('');
  const [selectedSurah, setSelectedSurah] = useState<number>(meta.startSurah);
  const [ayahInput, setAyahInput] = useState<string>(String(meta.startAyah));
  const [pageInput, setPageInput] = useState<string>(String(currentPage));

  const isRtl = strings.dir === 'rtl';
  const fmtNum = (n: number) => (isRtl ? toArabicIndic(n) : String(n));

  useEffect(() => {
    const trimmed = ayahTextQuery.trim();
    if (trimmed.length < 2) {
      setAyahSearchLoading(false);
      setAyahSearchError(null);
      setAyahSearchResult(null);
      return;
    }

    const controller = new AbortController();
    setAyahSearchLoading(true);
    setAyahSearchError(null);

    const timerId = window.setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/quran/search?q=${encodeURIComponent(trimmed)}&limit=40`,
          {signal: controller.signal}
        );
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as QuranSearchResponse;
        if (!controller.signal.aborted) {
          setAyahSearchResult(data);
          setAyahSearchLoading(false);
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        if (err instanceof Error && err.name === 'AbortError') return;
        setAyahSearchError(strings.search.ayahTextError);
        setAyahSearchLoading(false);
      }
    }, 180);

    return () => {
      window.clearTimeout(timerId);
      controller.abort();
    };
  }, [ayahTextQuery, strings.search.ayahTextError]);

  const filteredSurahs = useMemo(() => searchSurahs(query), [query]);
  const smartSurahMatches = useMemo(() => {
    const trimmed = ayahTextQuery.trim();
    if (!trimmed) {
      // Surface current Surah & favorite anchor Surahs instantaneously for one-tap jump
      const quickIds = new Set([meta.startSurah, 1, 18, 36, 55, 67]);
      return mushafIndex.surahs.filter((s) => quickIds.has(s.number)).slice(0, 6);
    }
    return searchSurahs(trimmed).slice(0, 4);
  }, [ayahTextQuery, meta.startSurah]);

  const surahInfo = getSurah(selectedSurah) ?? mushafIndex.surahs[0];
  const parsedAyah = Number.parseInt(ayahInput, 10);
  const clampedAyah =
    Number.isFinite(parsedAyah) && parsedAyah >= 1
      ? Math.min(surahInfo.ayahCount, parsedAyah)
      : 1;
  const resolvedPage = resolveTargetPageForSurahAyah(surahInfo.number, clampedAyah);

  const handleJumpAyah = (e: React.FormEvent) => {
    e.preventDefault();
    onJumpToTarget({
      page: resolvedPage,
      highlightAyah: {surahNumber: surahInfo.number, ayahNumber: clampedAyah},
    });
    onClose();
  };

  const handleJumpPage = (e: React.FormEvent) => {
    e.preventDefault();
    const p = Number.parseInt(pageInput, 10);
    if (!Number.isFinite(p) || p < 1 || p > 604) return;
    onJumpToTarget({page: p});
    onClose();
  };

  const handleSelectAyahHit = (hit: QuranAyahSearchHit) => {
    onJumpToTarget({
      page: hit.page,
      highlightAyah: {surahNumber: hit.surahNumber, ayahNumber: hit.ayahNumber},
    });
    onClose();
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          key="search-sheet-backdrop"
          dir={strings.dir}
          className={`fixed inset-x-0 top-0 bottom-[70px] z-35 flex items-end justify-center px-3 sm:px-4 pb-2 ${
            open ? 'pointer-events-auto' : 'pointer-events-none'
          }`}
          onClick={open ? onClose : undefined}
        >
          <div
            ref={scrimRef}
            aria-hidden="true"
            style={{backgroundColor: LIQUID_GLASS.scrimBg, opacity: 0}}
            className="fixed inset-0 pointer-events-none"
          />
          <MotionSurface
            surfaceId="search-sheet"
            originId="search"
            anchorEdge="bottom"
            travelPx={44}
            preset="panelSpring"
            cornerRadiusPx={28}
            enableDragDismiss={true}
            enableMultiDetent={true}
            detent={sheetDetent}
            onDetentChange={setSheetDetent}
            showDragHandle={true}
            onRequestDismiss={onClose}
            scrimRef={scrimRef}
            scrimMaxOpacity={0.75}
            dir={strings.dir}
            performanceProfile={performanceProfile}
            onClick={(e) => e.stopPropagation()}
            style={{
              color: LIQUID_GLASS.textPrimary,
              height: sheetDetent === 'expanded' ? '84dvh' : undefined,
              maxHeight: sheetDetent === 'expanded' ? '88dvh' : '68dvh',
            }}
            className="liquid-glass-frosted relative z-10 w-full max-w-lg rounded-[28px] border flex flex-col overflow-hidden"
          >
            <LiquidGlassSurface
              performanceProfile={performanceProfile}
              tier="frosted"
              cornerRadius={28}
              active={open}
            />

        <div className="relative z-10 px-5 pb-5 pt-1 flex flex-col gap-3.5 min-h-0 flex-1">
          <div
            data-motion-drag-zone="true"
            className="flex items-center justify-between gap-3 touch-none cursor-grab active:cursor-grabbing"
          >
            <div>
              <h2 className="text-sm font-bold" style={{color: LIQUID_GLASS.textPrimary}}>
                {strings.search.title}
              </h2>
              <p className="text-[11px] mt-0.5" style={{color: LIQUID_GLASS.textMuted}}>
                {searchTab === 'ayahs'
                  ? strings.search.fullTextDesc
                  : strings.search.subtitle}
              </p>
            </div>
          </div>

          {/* 2-Tab Mode Switcher: Ayah Text Search | Surahs & Page Jump */}
          <div className="liquid-glass-nested p-1 rounded-[20px] border grid grid-cols-2 gap-1">
            <button
              type="button"
              onClick={() => setSearchTab('ayahs')}
              style={{
                color:
                  searchTab === 'ayahs' ? LIQUID_GLASS.textPrimary : LIQUID_GLASS.textMuted,
              }}
              className="liquid-glass-interactive relative py-2 px-3 rounded-2xl text-xs font-semibold flex items-center justify-center gap-1.5"
            >
              {searchTab === 'ayahs' && (
                <motion.span
                  layoutId={
                    performanceProfile === 'performance' ? 'search-main-tab' : undefined
                  }
                  transition={IOS_TAB_PILL_SPRING}
                  className="liquid-glass-pill-active absolute inset-0 rounded-2xl border"
                />
              )}
              <FileText className="w-3.5 h-3.5 relative z-10" strokeWidth={1.8} />
              <span className="relative z-10">{strings.search.ayahTextTab}</span>
            </button>
            <button
              type="button"
              onClick={() => setSearchTab('surahs')}
              style={{
                color:
                  searchTab === 'surahs' ? LIQUID_GLASS.textPrimary : LIQUID_GLASS.textMuted,
              }}
              className="liquid-glass-interactive relative py-2 px-3 rounded-2xl text-xs font-semibold flex items-center justify-center gap-1.5"
            >
              {searchTab === 'surahs' && (
                <motion.span
                  layoutId={
                    performanceProfile === 'performance' ? 'search-main-tab' : undefined
                  }
                  transition={IOS_TAB_PILL_SPRING}
                  className="liquid-glass-pill-active absolute inset-0 rounded-2xl border"
                />
              )}
              <BookOpen className="w-3.5 h-3.5 relative z-10" strokeWidth={1.8} />
              <span className="relative z-10">{strings.search.surahDirTab}</span>
            </button>
          </div>

          <MotionViewSwitch
            viewKey={searchTab}
            direction={searchTab === 'surahs' ? 1 : -1}
            dir={strings.dir}
            className="flex-1 flex flex-col min-h-0"
          >
          {searchTab === 'ayahs' ? (
            <div className="flex-1 flex flex-col gap-3 min-h-0">
              <div className="relative">
                <Search
                  className={`w-4 h-4 absolute top-1/2 -translate-y-1/2 pointer-events-none ${
                    isRtl ? 'right-3' : 'left-3'
                  }`}
                  style={{color: LIQUID_GLASS.textMuted}}
                  strokeWidth={1.75}
                />
                <input
                  ref={searchInputRef}
                  type="text"
                  dir="rtl"
                  value={ayahTextQuery}
                  onChange={(e) => setAyahTextQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && ayahSearchResult?.results[0]) {
                      e.preventDefault();
                      handleSelectAyahHit(ayahSearchResult.results[0]);
                    }
                  }}
                  placeholder={strings.search.ayahTextPlaceholder}
                  className={`lg-input w-full py-2.5 rounded-2xl border text-xs ${
                    isRtl ? 'pr-9 pl-9' : 'pl-9 pr-9'
                  }`}
                />
                {ayahTextQuery.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setAyahTextQuery('')}
                    aria-label={strings.search.closeAria}
                    className={`absolute top-1/2 -translate-y-1/2 w-7 h-7 rounded-full flex items-center justify-center ${
                      isRtl ? 'left-1.5' : 'right-1.5'
                    }`}
                    style={{color: LIQUID_GLASS.textMuted}}
                  >
                    <X className="w-3.5 h-3.5" strokeWidth={1.8} />
                  </button>
                )}
              </div>

              {smartSurahMatches.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {smartSurahMatches.map((s) => (
                    <button
                      key={`quick-surah-${s.number}`}
                      type="button"
                      onClick={() => {
                        onJumpToTarget({page: s.startPage});
                        onClose();
                      }}
                      style={{color: LIQUID_GLASS.textPrimary}}
                      className="liquid-glass-nested liquid-glass-interactive px-2.5 py-1 rounded-full border text-[11px] font-semibold flex items-center gap-1"
                    >
                      <BookOpen className="w-3 h-3 opacity-70" strokeWidth={1.8} />
                      <span>
                        {isRtl ? `سورة ${s.nameArabic}` : s.nameEnglish}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {ayahSearchResult && ayahSearchResult.total > 0 && (
                <div
                  className="text-[11px] font-medium px-1 tabular-nums"
                  style={{color: LIQUID_GLASS.textMuted}}
                >
                  {fmtNum(ayahSearchResult.total)} {strings.search.ayahTextCountSuffix}
                </div>
              )}

              <div
                onScroll={(e) =>
                  publishScrollProgress(
                    'search-scroll',
                    e.currentTarget.scrollTop,
                    Math.max(1, e.currentTarget.scrollHeight - e.currentTarget.clientHeight)
                  )
                }
                className="flex-1 overflow-y-auto liquid-glass-scroll space-y-2 pr-0.5 min-h-0"
              >
                {ayahTextQuery.trim().length < 2 ? (
                  <div className="liquid-glass-nested p-4 rounded-[20px] border text-center space-y-1.5">
                    <Search
                      className="w-5 h-5 mx-auto"
                      style={{color: LIQUID_GLASS.textMuted}}
                      strokeWidth={1.7}
                    />
                    <p className="text-xs" style={{color: LIQUID_GLASS.textSecondary}}>
                      {strings.search.ayahTextHint}
                    </p>
                  </div>
                ) : ayahSearchLoading ? (
                  <div className="liquid-glass-nested p-6 rounded-[20px] border flex items-center justify-center gap-2 text-xs">
                    <Loader2 className="w-4 h-4 animate-spin" style={{color: LIQUID_GLASS.textMuted}} />
                    <span style={{color: LIQUID_GLASS.textSecondary}}>
                      {strings.search.ayahTextSearching}
                    </span>
                  </div>
                ) : ayahSearchError ? (
                  <div className="liquid-glass-nested p-4 rounded-[20px] border text-center text-xs text-red-400">
                    {ayahSearchError}
                  </div>
                ) : !ayahSearchResult || ayahSearchResult.results.length === 0 ? (
                  <div className="liquid-glass-nested p-5 rounded-[20px] border text-center text-xs" style={{color: LIQUID_GLASS.textMuted}}>
                    {strings.search.ayahTextNoResults}
                  </div>
                ) : (
                  <MotionStaggerGroup className="space-y-2">
                  {ayahSearchResult.results.slice(0, 12).map((hit) => (
                    <MotionStaggerItem key={`${hit.surahNumber}:${hit.ayahNumber}`}>
                    <button
                      type="button"
                      onClick={() => handleSelectAyahHit(hit)}
                      className="liquid-glass-nested lg-hover-surface liquid-glass-interactive w-full p-3.5 rounded-[20px] border text-start space-y-1.5 transition-colors"
                    >
                      <p
                        dir="rtl"
                        className="text-sm sm:text-[15px] leading-relaxed font-medium text-right"
                        style={{
                          color: LIQUID_GLASS.textPrimary,
                          fontFamily: "'Amiri Quran', 'Amiri', serif",
                        }}
                      >
                        {hit.text}
                      </p>
                      <div
                        className="text-[11px] font-medium tabular-nums flex items-center justify-between gap-2"
                        style={{color: LIQUID_GLASS.textMuted}}
                      >
                        <span>
                          {isRtl
                            ? `سورة ${hit.surahNameArabic} · الآية ${toArabicIndic(hit.ayahNumber)}`
                            : `${hit.surahNameEnglish} · ${strings.bookmarks.ayahLabel} ${hit.ayahNumber}`}
                        </span>
                        <span style={{color: LIQUID_GLASS.textSecondary}}>
                          {strings.bookmarks.pageShort} {fmtNum(hit.page)}
                        </span>
                      </div>
                    </button>
                    </MotionStaggerItem>
                  ))}
                  {ayahSearchResult.results.slice(12).map((hit) => (
                    <button
                      key={`${hit.surahNumber}:${hit.ayahNumber}`}
                      type="button"
                      onClick={() => handleSelectAyahHit(hit)}
                      className="liquid-glass-nested lg-hover-surface liquid-glass-interactive w-full p-3.5 rounded-[20px] border text-start space-y-1.5 transition-colors"
                    >
                      <p
                        dir="rtl"
                        className="text-sm sm:text-[15px] leading-relaxed font-medium text-right"
                        style={{
                          color: LIQUID_GLASS.textPrimary,
                          fontFamily: "'Amiri Quran', 'Amiri', serif",
                        }}
                      >
                        {hit.text}
                      </p>
                      <div
                        className="text-[11px] font-medium tabular-nums flex items-center justify-between gap-2"
                        style={{color: LIQUID_GLASS.textMuted}}
                      >
                        <span>
                          {isRtl
                            ? `سورة ${hit.surahNameArabic} · الآية ${toArabicIndic(hit.ayahNumber)}`
                            : `${hit.surahNameEnglish} · ${strings.bookmarks.ayahLabel} ${hit.ayahNumber}`}
                        </span>
                        <span style={{color: LIQUID_GLASS.textSecondary}}>
                          {strings.bookmarks.pageShort} {fmtNum(hit.page)}
                        </span>
                      </div>
                    </button>
                  ))}
                  </MotionStaggerGroup>
                )}
              </div>
            </div>
          ) : (
            <MotionStaggerGroup className="flex-1 overflow-y-auto liquid-glass-scroll space-y-4 pr-0.5 text-xs min-h-0">
              {/* 1. Direct Surah + Ayah Jump */}
              <MotionStaggerItem>
              <form
                onSubmit={handleJumpAyah}
                className="liquid-glass-nested p-3.5 rounded-[20px] border space-y-2.5"
              >
                <div className="text-[11px] font-semibold" style={{color: LIQUID_GLASS.textMuted}}>
                  {strings.search.jumpSurahAyahTitle}
                </div>
                <div className="grid grid-cols-12 gap-2">
                  <div className="col-span-6">
                    <select
                      aria-label={strings.search.selectSurahAria}
                      value={selectedSurah}
                      onChange={(e) => {
                        const num = Number(e.target.value);
                        setSelectedSurah(num);
                        setAyahInput('1');
                      }}
                      className="lg-input w-full px-2.5 py-2 rounded-xl border text-xs"
                    >
                      {mushafIndex.surahs.map((s) => (
                        <option key={s.number} value={s.number}>
                          {isRtl
                            ? `${toArabicIndic(s.number)}. ${s.nameArabic}`
                            : `${s.number}. ${s.nameEnglish}`}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="col-span-3">
                    <input
                      type="number"
                      aria-label={strings.search.ayahInputPlaceholder}
                      min={1}
                      max={surahInfo.ayahCount}
                      value={ayahInput}
                      onChange={(e) => setAyahInput(e.target.value)}
                      placeholder={strings.search.ayahInputPlaceholder}
                      className="lg-input w-full px-2.5 py-2 rounded-xl border text-xs font-mono tabular-nums text-center"
                    />
                  </div>
                  <div className="col-span-3">
                    <button
                      type="submit"
                      style={{color: LIQUID_GLASS.textPrimary}}
                      className="liquid-glass-pill-active liquid-glass-interactive w-full h-full py-2 rounded-xl border text-xs font-semibold"
                    >
                      {strings.search.goPagePrefix}{' '}
                      {fmtNum(resolvedPage)}
                    </button>
                  </div>
                </div>
              </form>
              </MotionStaggerItem>


              {/* 3. Instant Surah Directory Filter */}
              <MotionStaggerItem>
              <div className="space-y-2">
                <div className="relative">
                  <Search
                    className={`w-4 h-4 absolute top-1/2 -translate-y-1/2 pointer-events-none ${
                      isRtl ? 'right-3' : 'left-3'
                    }`}
                    style={{color: LIQUID_GLASS.textMuted}}
                    strokeWidth={1.75}
                  />
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={strings.search.surahSearchPlaceholder}
                    className={`lg-input w-full py-2.5 rounded-2xl border text-xs ${
                      isRtl ? 'pr-9 pl-3' : 'pl-9 pr-3'
                    }`}
                  />
                </div>

                <div
                  className="liquid-glass-nested max-h-48 overflow-y-auto liquid-glass-scroll rounded-[20px] border divide-y"
                  style={{borderColor: LIQUID_GLASS.borderHairline}}
                >
                  {filteredSurahs.length === 0 ? (
                    <div className="p-4 text-center text-xs" style={{color: LIQUID_GLASS.textMuted}}>
                      {strings.search.noSurahMatch}
                    </div>
                  ) : (
                    filteredSurahs.map((s) => (
                      <button
                        key={s.number}
                        type="button"
                        onClick={() => {
                          onJumpToTarget({page: s.startPage});
                          onClose();
                        }}
                        style={{borderColor: LIQUID_GLASS.divider}}
                        className="lg-hover-surface w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-start transition-colors"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <BookOpen
                            className="w-3.5 h-3.5 shrink-0"
                            style={{color: LIQUID_GLASS.textMuted}}
                            strokeWidth={1.7}
                          />
                          <span className="font-medium truncate" style={{color: LIQUID_GLASS.textPrimary}}>
                            {isRtl
                              ? `${toArabicIndic(s.number)}. سورة ${s.nameArabic}`
                              : `${s.number}. ${s.nameEnglish}`}
                          </span>
                        </span>
                        <span
                          className="text-[11px] shrink-0 tabular-nums font-medium"
                          style={{color: LIQUID_GLASS.textSecondary}}
                        >
                          {isRtl
                            ? `${toArabicIndic(s.ayahCount)} ${strings.search.ayahUnit} · ص ${toArabicIndic(s.startPage)}`
                            : `${s.ayahCount} ${strings.search.ayahUnit} · p. ${s.startPage}`}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              </div>
              </MotionStaggerItem>
            </MotionStaggerGroup>
          )}
          </MotionViewSwitch>
        </div>
      </MotionSurface>
    </div>
      )}
    </AnimatePresence>
  );
});
