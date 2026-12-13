import {X} from 'lucide-react';
import {AnimatePresence, motion} from 'motion/react';
import {memo, useEffect, useState} from 'react';
import {getAppStrings, type AppStrings} from '../lib/i18n';
import {IOS_SCRIM_TRANSITION} from '../lib/iosMotion';
import {LIQUID_GLASS} from '../lib/liquidGlass';
import {loadPageTranslationResilient, loadTafsirResilient} from '../lib/mushafStore';
import {useDraggablePanel} from '../lib/useDraggablePanel';
import type {PerformanceProfile} from '../lib/performanceProfile';
import {
  getSurah,
  getTrustedTranslationById,
  toArabicIndic,
  type RawAyahEntry,
  type TafsirAyahItem,
  type TafsirLanguageMode,
} from '../types/mushaf';
import {GenieMotionBox} from './GenieMotion';
import {LiquidGlassSurface} from './LiquidGlassSurface';

interface Props {
  page: number;
  ayah: RawAyahEntry | null;
  performanceProfile: PerformanceProfile;
  tafsirLanguageMode: TafsirLanguageMode;
  foreignTranslationEdition: string;
  strings?: AppStrings;
  onClose: () => void;
}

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
  const [foreignText, setForeignText] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const editionMeta = getTrustedTranslationById(foreignTranslationEdition);
  const isForeign = tafsirLanguageMode === 'foreign';

  useEffect(() => {
    if (!ayah) return;
    let active = true;
    setLoading(true);
    setError(null);
    setForeignText(null);

    const tafsirPromise = loadTafsirResilient(page);
    const translationPromise = isForeign
      ? loadPageTranslationResilient(page, editionMeta.identifier)
      : Promise.resolve(null);

    Promise.all([tafsirPromise, translationPromise])
      .then(([payload, translationPayload]) => {
        if (!active) return;
        const found =
          payload.ayahs.find(
            (a) => a.surahNumber === ayah.surahNumber && a.ayahNumber === ayah.ayahNumber
          ) ?? null;
        setItem(found);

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
  const drag = useDraggablePanel(Boolean(ayah));
  const surahLabel = strings.dir === 'rtl' ? surah?.nameArabic : surah?.nameEnglish ?? surah?.nameArabic;
  const ayahNumLabel =
    ayah && (strings.dir === 'rtl' ? toArabicIndic(ayah.ayahNumber) : String(ayah.ayahNumber));

  return (
    <AnimatePresence>
      {ayah && (
        <motion.div
          key="tafsir-backdrop"
          dir={strings.dir}
          initial={{opacity: 0}}
          animate={{opacity: 1}}
          exit={{opacity: 0}}
          transition={IOS_SCRIM_TRANSITION}
          style={{backgroundColor: LIQUID_GLASS.scrimBg}}
          className="fixed inset-0 z-50 pointer-events-auto flex items-end sm:items-center justify-center p-3 sm:p-6"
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
            anchorEdge="bottom"
            anchorX={0.5}
            travelPx={52}
            performanceProfile={performanceProfile}
            onClick={(e) => e.stopPropagation()}
            style={{color: LIQUID_GLASS.textPrimary}}
            className="liquid-glass-frosted lg-rim-edge relative w-full rounded-[28px] border max-h-[76dvh] flex flex-col overflow-hidden"
          >
            <LiquidGlassSurface
              performanceProfile={performanceProfile}
              tier="frosted"
              cornerRadius={28}
              active={Boolean(ayah)}
            />

        <div className="relative z-10 p-5 space-y-4 overflow-y-auto liquid-glass-scroll">
          <div className="flex items-center justify-between gap-3">
            <div className="text-sm font-bold" style={{color: LIQUID_GLASS.textPrimary}}>
              {strings.tafsir.surahPrefix} {surahLabel} · {strings.tafsir.ayahPrefix} {ayahNumLabel}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={strings.tafsir.closeAria}
              style={{color: LIQUID_GLASS.textMuted}}
              className="liquid-glass-interactive w-10 h-10 rounded-full flex items-center justify-center"
            >
              <X className="w-4 h-4" strokeWidth={1.85} />
            </button>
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
            <div className="space-y-4">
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
                <div className="space-y-1.5" dir="rtl">
                  <div className="text-xs font-semibold" style={{color: LIQUID_GLASS.textMuted}}>
                    {strings.tafsir.tafsirTitle}
                  </div>
                  <p className="text-sm leading-relaxed text-right" style={{color: LIQUID_GLASS.textPrimary}}>
                    {item.tafsirMuyassar}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      </GenieMotionBox>
      </div>
    </motion.div>
      )}
    </AnimatePresence>
  );
});
