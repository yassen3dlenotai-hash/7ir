import {AnimatePresence} from 'motion/react';
import {CheckCircle2} from 'lucide-react';
import {memo, useEffect, useState} from 'react';
import type {AppStrings} from '../lib/i18n';
import {LIQUID_GLASS} from '../lib/liquidGlass';
import type {PerformanceProfile} from '../lib/performanceProfile';
import type {TrackerConnectionStatus} from '../lib/recitationAudioStreamer';
import {
  getReciteProgress,
  subscribeReciteProgress,
  type ReciteTrackProgressInfo,
} from '../lib/reciteStatusStore';
import {toArabicIndic} from '../types/mushaf';
import {GenieMotionBox} from './GenieMotion';
import {LiquidGlassSurface} from './LiquidGlassSurface';

interface Props {
  reciteTrackActive: boolean;
  reciteTrackStatus: TrackerConnectionStatus;
  trackedWordText?: string | null;
  bookmarkToast: string | null;
  performanceProfile: PerformanceProfile;
  strings: AppStrings;
}

function formatMbNumber(bytes: number, isRtlUi: boolean): string {
  const mb = bytes / 1048576;
  const formatted = mb >= 10 ? String(Math.round(mb)) : mb.toFixed(1);
  if (!isRtlUi) return formatted;
  return formatted
    .split('')
    .map((ch) =>
      ch >= '0' && ch <= '9' ? toArabicIndic(Number(ch)) : ch === '.' ? '٫' : ch
    )
    .join('');
}

/**
 * Isolated recitation telemetry banner & toast island.
 * Subscribes directly to `reciteStatusStore` for loading progress so <App /> and the Mushaf SVG stage
 * NEVER re-render on progress ticks; hides automatically once the model enters active listening.
 */
export const ReciteTrackingBanner = memo(function ReciteTrackingBanner({
  reciteTrackActive,
  reciteTrackStatus,
  bookmarkToast,
  performanceProfile,
  strings,
}: Props) {
  const isRtlUi = strings.dir === 'rtl';
  const showBanner =
    reciteTrackActive &&
    (reciteTrackStatus === 'connecting' || reciteTrackStatus === 'loading_model');

  const [progressInfo, setProgressInfo] = useState<ReciteTrackProgressInfo | null>(() =>
    getReciteProgress()
  );

  useEffect(() => {
    if (!reciteTrackActive || reciteTrackStatus !== 'loading_model') {
      setProgressInfo(null);
      return;
    }
    setProgressInfo(getReciteProgress());
    return subscribeReciteProgress(setProgressInfo);
  }, [reciteTrackActive, reciteTrackStatus]);

  const showByteTotals =
    typeof progressInfo?.totalBytes === 'number' && progressInfo.totalBytes >= 1048576;

  return (
    <AnimatePresence>
      {showBanner ? (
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
              active={showBanner}
            />
            {reciteTrackStatus === 'connecting' ? (
              <div className="relative z-10 px-4 py-2 flex items-center gap-2 text-xs font-semibold whitespace-nowrap">
                <span className="inline-block w-2 h-2 rounded-full bg-amber-400 animate-pulse shrink-0" />
                <span>
                  {isRtlUi ? 'جاري تهيئة متابعة التلاوة...' : 'Preparing live recitation...'}
                </span>
              </div>
            ) : (
              <>
                <div className="relative z-10 px-4 py-2 flex items-center gap-2 text-xs font-semibold whitespace-nowrap">
                  <span className="inline-block w-2 h-2 rounded-full bg-amber-400 animate-pulse shrink-0" />
                  <span>{isRtlUi ? 'جاري تحميل النموذج' : 'Loading Quran model'}</span>
                  <span
                    style={{color: LIQUID_GLASS.textPrimary}}
                    className="tabular-nums font-bold px-1.5 py-0.5 rounded-full bg-white/10"
                  >
                    {isRtlUi
                      ? `${toArabicIndic(progressInfo?.progress ?? 0)}٪`
                      : `${progressInfo?.progress ?? 0}%`}
                  </span>
                  {showByteTotals && progressInfo?.totalBytes ? (
                    <span
                      style={{color: LIQUID_GLASS.textSecondary}}
                      className="tabular-nums text-[11px] font-medium"
                    >
                      {isRtlUi
                        ? `(${formatMbNumber(progressInfo.loadedBytes ?? 0, true)} / ${formatMbNumber(progressInfo.totalBytes, true)} م.ب)`
                        : `(${formatMbNumber(progressInfo.loadedBytes ?? 0, false)}/${formatMbNumber(progressInfo.totalBytes, false)} MB)`}
                    </span>
                  ) : null}
                </div>
                <div aria-hidden="true" className="relative z-10 h-[2px] bg-white/10 w-full">
                  <div
                    className="h-full bg-amber-300/80 transition-[width] duration-150"
                    style={{width: `${Math.max(2, progressInfo?.progress ?? 0)}%`}}
                  />
                </div>
              </>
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
            <LiquidGlassSurface
              performanceProfile={performanceProfile}
              tier="lens"
              cornerRadius="pill"
              active={Boolean(bookmarkToast)}
            />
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
  );
});
