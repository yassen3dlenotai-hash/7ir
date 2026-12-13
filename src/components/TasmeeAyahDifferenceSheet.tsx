import {AlertCircle, CheckCircle, HelpCircle, Volume2, X} from 'lucide-react';
import {motion} from 'motion/react';
import {memo} from 'react';
import {IOS_DETENT_SPRING} from '../lib/iosMotion';
import {LIQUID_GLASS} from '../lib/liquidGlass';
import type {PerformanceProfile} from '../lib/performanceProfile';
import type {TasmeeWordDifference} from '../lib/quranComparisonEngine';
import {getSurah, toArabicIndic} from '../types/mushaf';
import {LiquidGlassSurface} from './LiquidGlassSurface';
import {useDraggablePanel} from '../lib/useDraggablePanel';

interface Props {
  open: boolean;
  activeAyahKey: string | null;
  differences: TasmeeWordDifference[];
  performanceProfile: PerformanceProfile;
  onClose: () => void;
}

export const TasmeeAyahDifferenceSheet = memo(function TasmeeAyahDifferenceSheet({
  open,
  activeAyahKey,
  differences,
  performanceProfile,
  onClose,
}: Props) {
  const drag = useDraggablePanel(open && Boolean(activeAyahKey));

  if (!open || !activeAyahKey) return null;

  const [surahNumStr, ayahNumStr] = activeAyahKey.split(':');
  const surahNum = Number(surahNumStr) || 1;
  const ayahNum = Number(ayahNumStr) || 1;
  const surahInfo = getSurah(surahNum);

  const ayahDiffs = differences.filter(
    (d) => d.surahNumber === surahNum && d.ayahNumber === ayahNum
  );

  return (
    <div
      dir="rtl"
      className="fixed inset-x-0 bottom-24 z-[65] px-3 sm:px-4 flex justify-center pointer-events-none"
    >
      <div
        ref={drag.wrapperRef}
        {...drag.dragHandlers}
        style={drag.dragStyle}
        className={`w-full max-w-md flex justify-center pointer-events-auto ${
          drag.dragging ? 'cursor-grabbing select-none' : ''
        }`}
      >
        <motion.div
          role="dialog"
          aria-label="تقرير مطابقة التلاوة"
          initial={{opacity: 0, y: 16, scale: 0.96}}
          animate={{opacity: 1, y: 0, scale: 1}}
          exit={{opacity: 0, y: 12, scale: 0.96}}
          transition={IOS_DETENT_SPRING}
          style={{color: LIQUID_GLASS.textPrimary}}
          className="liquid-glass-sheet lg-rim-edge relative w-full rounded-[28px] border overflow-hidden p-4 sm:p-5 shadow-2xl backdrop-blur-2xl"
        >
        <LiquidGlassSurface
          performanceProfile={performanceProfile}
          tier="frosted"
          cornerRadius={28}
          active={true}
        />

        {/* Header */}
        <div className="relative z-10 flex items-center justify-between pb-3 border-b" style={{borderColor: LIQUID_GLASS.divider}}>
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-full bg-amber-500/15 flex items-center justify-center text-amber-400">
              <Volume2 className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold">
                تحقق التلاوة — {surahInfo?.nameArabic ?? `سورة ${surahNum}`}
              </h3>
              <p className="text-[11px]" style={{color: LIQUID_GLASS.textMuted}}>
                الآية الكريمة {toArabicIndic(ayahNum)}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="liquid-glass-interactive w-8 h-8 rounded-full flex items-center justify-center opacity-70 hover:opacity-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Differences List */}
        <div className="relative z-10 mt-3.5 space-y-2.5 max-h-[50vh] overflow-y-auto pe-1">
          {ayahDiffs.length === 0 ? (
            <div className="py-4 text-center">
              <CheckCircle className="w-6 h-6 text-emerald-400 mx-auto mb-1.5" />
              <p className="text-xs font-medium text-emerald-300">
                تلاوة مطابقة للنص القرآني في هذه الآية
              </p>
            </div>
          ) : (
            ayahDiffs.map((diff, idx) => {
              const isUncertain = diff.status === 'uncertain';
              const isMissing = diff.status === 'missing';
              const isSubstituted = diff.status === 'substituted';
              const isRepeated = diff.status === 'repeated';

              const badgeColor = isUncertain
                ? 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                : isMissing
                ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                : isSubstituted
                ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                : 'bg-orange-500/15 text-orange-300 border-orange-500/30';

              const badgeLabel = isUncertain
                ? 'غير واضح'
                : isMissing
                ? 'كلمة محذوفة / فائتة'
                : isSubstituted
                ? 'استبدال كلمة'
                : 'تكرار / زيادة';

              return (
                <div
                  key={`diff-${idx}`}
                  className="rounded-2xl p-3 border"
                  style={{
                    backgroundColor: 'rgba(0, 0, 0, 0.22)',
                    borderColor: LIQUID_GLASS.divider,
                  }}
                >
                  <div className="flex items-center justify-between mb-2">
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${badgeColor}`}>
                      {badgeLabel}
                    </span>
                    <span className="text-[10.5px] font-mono tabular-nums opacity-75">
                      {isUncertain
                        ? `وضوح الإشارة: ${Math.round(diff.confidence * 100)}%`
                        : `ثقة التقدير: ${Math.round(diff.confidence * 100)}%`}
                    </span>
                  </div>

                  <div className="space-y-1 text-xs">
                    <div className="flex items-baseline gap-2">
                      <span className="opacity-70 text-[11px] shrink-0">المتوقع:</span>
                      <span className="font-semibold text-emerald-300 font-serif text-sm">
                        «{diff.expectedWord}»
                      </span>
                    </div>

                    {diff.heardWord && (
                      <div className="flex items-baseline gap-2">
                        <span className="opacity-70 text-[11px] shrink-0">المسموع:</span>
                        <span className="font-semibold text-amber-200">
                          «{diff.heardWord}»
                        </span>
                      </div>
                    )}

                    <p className="text-[11px] mt-1 pt-1 border-t opacity-75" style={{borderColor: LIQUID_GLASS.divider}}>
                      {diff.message}
                    </p>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Educational / Scope Disclaimer Footer */}
        <div
          className="relative z-10 mt-3 pt-2.5 border-t flex items-start gap-2 text-[10.5px]"
          style={{borderColor: LIQUID_GLASS.divider, color: LIQUID_GLASS.textMuted}}
        >
          <HelpCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 opacity-70" />
          <span>
            التحقق يقتصر على مقارنة الكلمات ومواضع الآيات (الحذف، الاستبدال، التكرار)، ولا يقيس أحكام التجويد أو الحركات أو مخارج الحروف في هذا الإصدار.
          </span>
        </div>
      </motion.div>
      </div>
    </div>
  );
});
