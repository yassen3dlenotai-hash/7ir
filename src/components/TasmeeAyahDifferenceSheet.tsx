import {CheckCircle, HelpCircle, Volume2} from 'lucide-react';
import {AnimatePresence} from 'motion/react';
import {memo} from 'react';
import {LIQUID_GLASS} from '../lib/liquidGlass';
import type {PerformanceProfile} from '../lib/performanceProfile';
import type {TasmeeWordDifference} from '../lib/quranComparisonEngine';
import {getSurah, toArabicIndic} from '../types/mushaf';
import {LiquidGlassSurface} from './LiquidGlassSurface';
import {MotionSurface} from './MotionSurface';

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
  const [surahNumStr, ayahNumStr] = (activeAyahKey ?? '1:1').split(':');
  const surahNum = Number(surahNumStr) || 1;
  const ayahNum = Number(ayahNumStr) || 1;
  const surahInfo = getSurah(surahNum);

  const ayahDiffs = activeAyahKey
    ? differences.filter(
        (d) => d.surahNumber === surahNum && d.ayahNumber === ayahNum
      )
    : [];

  return (
    <AnimatePresence>
      {open && activeAyahKey && (
        <div
          key="tasmee-diff-backdrop"
          dir="rtl"
          className="fixed inset-x-0 bottom-24 z-[65] px-3 sm:px-4 flex justify-center pointer-events-none"
        >
          <MotionSurface
            surfaceId="tasmee-diff-sheet"
            role="dialog"
            aria-label="تقرير مطابقة التلاوة"
            anchorEdge="bottom"
            travelPx={36}
            preset="panelSpring"
            cornerRadiusPx={28}
            enableDragDismiss={true}
            showDragHandle={true}
            onRequestDismiss={onClose}
            dir="rtl"
            performanceProfile={performanceProfile}
            style={{color: LIQUID_GLASS.textPrimary}}
            className={`liquid-glass-sheet relative w-full max-w-md rounded-[28px] border overflow-hidden px-4 pb-4 sm:px-5 sm:pb-5 shadow-2xl ${
              open && activeAyahKey ? 'pointer-events-auto' : 'pointer-events-none'
            }`}
          >
            <LiquidGlassSurface
              performanceProfile={performanceProfile}
              tier="frosted"
              cornerRadius={28}
              active={open && Boolean(activeAyahKey)}
            />

            {/* Header */}
            <div
              data-motion-drag-zone="true"
              className="relative z-10 flex items-center justify-between pt-1 pb-3 border-b touch-none cursor-grab active:cursor-grabbing"
              style={{borderColor: LIQUID_GLASS.divider}}
            >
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
          </MotionSurface>
        </div>
      )}
    </AnimatePresence>
  );
});
