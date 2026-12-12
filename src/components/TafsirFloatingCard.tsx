import {AnimatePresence, motion} from 'motion/react';
import {memo, useEffect, useRef, useState} from 'react';
import {useMotionEngine} from '../contexts/MotionEngineContext';
import {getAppStrings, type AppStrings} from '../lib/i18n';
import {IOS_TAB_PILL_SPRING} from '../lib/iosMotion';
import {LIQUID_GLASS} from '../lib/liquidGlass';
import {
  loadAyahWordMeaningsResilient,
  loadPageTranslationResilient,
  loadTafsirResilient,
} from '../lib/mushafStore';
import type {PerformanceProfile} from '../lib/performanceProfile';
import type {SheetDetentState} from '../lib/motionEngine';
import {
  getSurah,
  getTrustedTranslationById,
  toArabicIndic,
  type RawAyahEntry,
  type TafsirAyahItem,
  type TafsirLanguageMode,
  type WordMeaningEntry,
} from '../types/mushaf';
import {LiquidGlassSurface} from './LiquidGlassSurface';
import {MotionStaggerGroup, MotionStaggerItem, MotionViewSwitch} from './MotionStagger';
import {MotionSurface} from './MotionSurface';

interface Props {
  page: number;
  ayah: RawAyahEntry | null;
  performanceProfile: PerformanceProfile;
  tafsirLanguageMode: TafsirLanguageMode;
  foreignTranslationEdition: string;
  strings?: AppStrings;
  onClose: () => void;
}

type ArabicExplanationTab = 'muyassar' | 'words';

export const TafsirFloatingCard = memo(function TafsirFloatingCard({
  page,
  ayah,
  performanceProfile,
  tafsirLanguageMode,
  foreignTranslationEdition,
  strings = getAppStrings('ar'),
  onClose,
}: Props) {
  const [item, setItem] = useState<TafsirAyahItem | null>(null);
  const [wordMeanings, setWordMeanings] = useState<WordMeaningEntry[] | null>(null);
  const [arabicTab, setArabicTab] = useState<ArabicExplanationTab>('muyassar');
  const [foreignText, setForeignText] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sheetDetent, setSheetDetent] = useState<SheetDetentState>('compact');
  const scrimRef = useRef<HTMLDivElement | null>(null);
  const {isMotionEnabled} = useMotionEngine();

  const editionMeta = getTrustedTranslationById(foreignTranslationEdition);
  const isForeign = tafsirLanguageMode === 'foreign';

  useEffect(() => {
    if (!ayah) {
      setSheetDetent('compact');
      return;
    }
    let active = true;
    setLoading(true);
    setError(null);
    setForeignText(null);
    setWordMeanings(null);
    setArabicTab('muyassar');

    const tafsirPromise = loadTafsirResilient(page);
    const wordMeaningsPromise = !isForeign
      ? loadAyahWordMeaningsResilient(ayah.surahNumber, ayah.ayahNumber).catch(() => null)
      : Promise.resolve(null);
    const translationPromise = isForeign
      ? loadPageTranslationResilient(page, editionMeta.identifier)
      : Promise.resolve(null);

    Promise.all([tafsirPromise, wordMeaningsPromise, translationPromise])
      .then(([payload, meanings, translationPayload]) => {
        if (!active) return;
        const found =
          payload.ayahs.find(
            (a) => a.surahNumber === ayah.surahNumber && a.ayahNumber === ayah.ayahNumber
          ) ?? null;
        setItem(found);
        setWordMeanings(meanings && meanings.length > 0 ? meanings : null);

        if (isForeign && translationPayload) {
          const tFound = translationPayload.ayahs.find(
            (a) => a.surahNumber === ayah.surahNumber && a.ayahNumber === ayah.ayahNumber
          );
          setForeignText(tFound?.text ?? null);
          if (!tFound?.text) {
            setError(strings.tafsir.notFoundForeign);
          }
        } else if (!found) {
          setError(strings.tafsir.notFoundArabic);
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : isForeign
              ? strings.tafsir.errorForeign
              : strings.tafsir.errorArabic
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [page, ayah, isForeign, editionMeta.identifier, strings.tafsir]);

  const surah = ayah ? getSurah(ayah.surahNumber) : null;
  const surahLabel =
    strings.dir === 'rtl' ? surah?.nameArabic : surah?.nameEnglish ?? surah?.nameArabic;
  const ayahNumLabel =
    ayah && (strings.dir === 'rtl' ? toArabicIndic(ayah.ayahNumber) : String(ayah.ayahNumber));
  const hasWordMeanings = !isForeign && Boolean(wordMeanings && wordMeanings.length > 0);
  const activeTab: ArabicExplanationTab = hasWordMeanings ? arabicTab : 'muyassar';

  return (
    <AnimatePresence>
      {ayah && (
        <div
          key="tafsir-backdrop"
          dir={strings.dir}
          className={`fixed inset-0 z-50 flex items-end sm:items-center justify-center p-3 sm:p-6 ${
            ayah ? 'pointer-events-auto' : 'pointer-events-none'
          }`}
          onClick={ayah ? onClose : undefined}
        >
          <div
            ref={scrimRef}
            aria-hidden="true"
            style={{backgroundColor: LIQUID_GLASS.scrimBg, opacity: 0}}
            className="fixed inset-0 pointer-events-none"
          />
          <MotionSurface
            surfaceId="tafsir-card"
            originId="ayah-origin"
            anchorEdge="center"
            anchorX={0.5}
            travelPx={52}
            preset="gentleSettle"
            cornerRadiusPx={28}
            enableDragDismiss={true}
            enableMultiDetent={true}
            detent={sheetDetent}
            onDetentChange={setSheetDetent}
            showDragHandle={true}
            onRequestDismiss={onClose}
            scrimRef={scrimRef}
            scrimMaxOpacity={1}
            dir={strings.dir}
            performanceProfile={performanceProfile}
            onClick={(e) => e.stopPropagation()}
            style={{
              color: LIQUID_GLASS.textPrimary,
              height: sheetDetent === 'expanded' ? '84dvh' : undefined,
              maxHeight: sheetDetent === 'expanded' ? '88dvh' : '74dvh',
            }}
            className="liquid-glass-frosted relative z-10 w-full max-w-lg rounded-[28px] border flex flex-col overflow-hidden"
          >
            <LiquidGlassSurface
              performanceProfile={performanceProfile}
              tier="frosted"
              cornerRadius={28}
              active={Boolean(ayah)}
            />

            <div className="relative z-10 px-5 pb-5 pt-2 space-y-4 overflow-y-auto liquid-glass-scroll">
              <div
                data-motion-drag-zone="true"
                className="flex items-center justify-between gap-3 touch-none cursor-grab active:cursor-grabbing"
              >
                <div className="text-sm font-bold" style={{color: LIQUID_GLASS.textPrimary}}>
                  {strings.tafsir.surahPrefix} {surahLabel} · {strings.tafsir.ayahPrefix}{' '}
                  {ayahNumLabel}
                </div>
              </div>

              {loading && (
                <div className="text-xs py-6 text-center" style={{color: LIQUID_GLASS.textMuted}}>
                  {isForeign ? strings.tafsir.loadingForeign : strings.tafsir.loadingArabic}
                </div>
              )}

              {error && !loading && (
                <div className="text-xs py-4 text-red-500 dark:text-red-400">{error}</div>
              )}

              {item && !loading && (
                <MotionStaggerGroup className="space-y-4">
                  <MotionStaggerItem>
                  <div
                    dir="rtl"
                    className="liquid-glass-nested p-4 rounded-[20px] border text-base leading-loose text-right"
                    style={{
                      fontFamily: "'Amiri Quran', serif",
                      color: LIQUID_GLASS.textPrimary,
                    }}
                  >
                    {item.text}
                  </div>
                  </MotionStaggerItem>

                  <MotionStaggerItem>
                  {isForeign && foreignText ? (
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-semibold" style={{color: LIQUID_GLASS.textMuted}}>
                          {strings.tafsir.translationPrefix} · {editionMeta.languageNameAr}
                        </span>
                        <span className="text-[11px]" style={{color: LIQUID_GLASS.textMuted}}>
                          {editionMeta.translatorAr}
                        </span>
                      </div>
                      <p
                        dir={editionMeta.dir}
                        className={`text-sm leading-relaxed ${
                          editionMeta.dir === 'ltr' ? 'text-left' : 'text-right'
                        }`}
                        style={{color: LIQUID_GLASS.textPrimary}}
                      >
                        {foreignText}
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2.5" dir="rtl">
                      {hasWordMeanings ? (
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div
                            className="liquid-glass-nested inline-flex items-center gap-1 p-1 rounded-xl border"
                            style={{borderColor: LIQUID_GLASS.borderHairline}}
                            role="tablist"
                            aria-label={strings.tafsir.tafsirTitle}
                          >
                            <button
                              type="button"
                              role="tab"
                              aria-selected={activeTab === 'muyassar'}
                              onClick={() => setArabicTab('muyassar')}
                              style={{
                                color:
                                  activeTab === 'muyassar'
                                    ? LIQUID_GLASS.textPrimary
                                    : LIQUID_GLASS.textMuted,
                              }}
                              className="liquid-glass-interactive relative px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap shrink-0"
                            >
                              {activeTab === 'muyassar' && (
                                <motion.span
                                  layoutId={isMotionEnabled ? 'tafsir-tab-pill' : undefined}
                                  transition={IOS_TAB_PILL_SPRING}
                                  className="liquid-glass-pill-active absolute inset-0 rounded-lg border"
                                />
                              )}
                              <span className="relative z-10">{strings.tafsir.tafsirTitle}</span>
                            </button>
                            <button
                              type="button"
                              role="tab"
                              aria-selected={activeTab === 'words'}
                              onClick={() => setArabicTab('words')}
                              style={{
                                color:
                                  activeTab === 'words'
                                    ? LIQUID_GLASS.textPrimary
                                    : LIQUID_GLASS.textMuted,
                              }}
                              className="liquid-glass-interactive relative px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap shrink-0"
                            >
                              {activeTab === 'words' && (
                                <motion.span
                                  layoutId={isMotionEnabled ? 'tafsir-tab-pill' : undefined}
                                  transition={IOS_TAB_PILL_SPRING}
                                  className="liquid-glass-pill-active absolute inset-0 rounded-lg border"
                                />
                              )}
                              <span className="relative z-10">{strings.tafsir.wordMeaningsTab}</span>
                            </button>
                          </div>
                          {activeTab === 'words' && (
                            <span
                              className="text-[11px]"
                              style={{color: LIQUID_GLASS.textMuted}}
                            >
                              {strings.tafsir.wordMeaningsSource}
                            </span>
                          )}
                        </div>
                      ) : (
                        <div
                          className="text-xs font-semibold"
                          style={{color: LIQUID_GLASS.textMuted}}
                        >
                          {strings.tafsir.tafsirTitle}
                        </div>
                      )}

                      <MotionViewSwitch
                        viewKey={activeTab}
                        direction={activeTab === 'words' ? 1 : -1}
                        dir="rtl"
                      >
                      {activeTab === 'words' && wordMeanings ? (
                        <div
                          className="divide-y"
                          style={{borderColor: LIQUID_GLASS.divider}}
                        >
                          {wordMeanings.map((entry, idx) => (
                            <div
                              key={`${entry.word}-${idx}`}
                              style={{borderColor: LIQUID_GLASS.divider}}
                              className="py-2 first:pt-0.5 last:pb-0 text-sm leading-relaxed text-right"
                            >
                              {entry.word && (
                                <span
                                  className="font-bold text-base ml-1.5"
                                  style={{
                                    fontFamily: "'Amiri Quran', serif",
                                    color: LIQUID_GLASS.textPrimary,
                                  }}
                                >
                                  {entry.word}:
                                </span>
                              )}
                              <span style={{color: LIQUID_GLASS.textSecondary}}>
                                {entry.meaning}
                              </span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p
                          className="text-sm leading-relaxed text-right"
                          style={{color: LIQUID_GLASS.textPrimary}}
                        >
                          {item.tafsirMuyassar}
                        </p>
                      )}
                      </MotionViewSwitch>
                    </div>
                  )}
                  </MotionStaggerItem>
                </MotionStaggerGroup>
              )}
            </div>
          </MotionSurface>
        </div>
      )}
    </AnimatePresence>
  );
});
