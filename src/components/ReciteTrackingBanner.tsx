import {AnimatePresence} from 'motion/react';
import {CheckCircle2, Loader2} from 'lucide-react';
import {memo, useEffect, useState} from 'react';
import type {AppStrings} from '../lib/i18n';
import {LIQUID_GLASS} from '../lib/liquidGlass';
import type {PerformanceProfile} from '../lib/performanceProfile';
import type {TrackerConnectionStatus} from '../lib/recitationAudioStreamer';
import {getReciteProgress, subscribeReciteProgress} from '../lib/reciteStatusStore';
import {toArabicIndic} from '../types/mushaf';
import {LiquidGlassSurface} from './LiquidGlassSurface';
import {MotionSurface} from './MotionSurface';

interface Props {
  reciteTrackActive: boolean;
  reciteTrackStatus: TrackerConnectionStatus;
  trackedWordText?: string | null;
  bookmarkToast: string | null;
  performanceProfile: PerformanceProfile;
  strings: AppStrings;
}

/**
 * Isolated top Dynamic Island toast:
 * - Shows brief confirmation toasts (`bookmarkToast`), OR
 * - Shows ONLY the recitation model download / microphone connecting pill while loading,
 *   then disappears once listening begins (no intrusive menus during recitation).
 */
export const ReciteTrackingBanner = memo(function ReciteTrackingBanner({
  reciteTrackActive,
  reciteTrackStatus,
  bookmarkToast,
  performanceProfile,
  strings,
}: Props) {
  const showLoadingIsland =
    !bookmarkToast &&
    reciteTrackActive &&
    (reciteTrackStatus === 'loading_model' || reciteTrackStatus === 'connecting');

  const [downloadProgress, setDownloadProgress] = useState<number | null>(() =>
    reciteTrackActive && reciteTrackStatus === 'loading_model'
      ? (getReciteProgress()?.progress ?? 0)
      : null
  );

  useEffect(() => {
    if (!reciteTrackActive || reciteTrackStatus !== 'loading_model') {
      setDownloadProgress(null);
      return;
    }
    setDownloadProgress(getReciteProgress()?.progress ?? 0);
    return subscribeReciteProgress((info) => {
      setDownloadProgress(info?.progress ?? 0);
    });
  }, [reciteTrackActive, reciteTrackStatus]);

  const isRtl = strings.dir === 'rtl';
  const progressText =
    reciteTrackStatus === 'loading_model' && typeof downloadProgress === 'number'
      ? isRtl
        ? `${toArabicIndic(downloadProgress)}٪`
        : `${downloadProgress}%`
      : null;

  return (
    <AnimatePresence>
      {bookmarkToast ? (
        <div
          key="dynamic-island-toast-backdrop"
          dir={strings.dir}
          className="fixed inset-x-0 top-9 z-50 px-4 flex justify-center pointer-events-none"
        >
          <MotionSurface
            surfaceId="bookmark-toast"
            role="status"
            anchorEdge="top"
            anchorX={0.5}
            travelPx={24}
            preset="gentleSettle"
            cornerRadiusPx={999}
            dir={strings.dir}
            performanceProfile={performanceProfile}
            style={{color: LIQUID_GLASS.textPrimary}}
            className="liquid-glass-lens relative rounded-full border overflow-hidden max-w-full"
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
          </MotionSurface>
        </div>
      ) : showLoadingIsland ? (
        <div
          key="dynamic-island-recite-loading"
          dir={strings.dir}
          className="fixed inset-x-0 top-9 z-50 px-4 flex justify-center pointer-events-none"
        >
          <MotionSurface
            surfaceId="recite-loading-island"
            role="status"
            anchorEdge="top"
            anchorX={0.5}
            travelPx={24}
            preset="gentleSettle"
            cornerRadiusPx={999}
            dir={strings.dir}
            performanceProfile={performanceProfile}
            style={{color: LIQUID_GLASS.textPrimary}}
            className="liquid-glass-lens relative rounded-full border overflow-hidden max-w-[min(92vw,340px)]"
          >
            <LiquidGlassSurface
              performanceProfile={performanceProfile}
              tier="lens"
              cornerRadius="pill"
              active={showLoadingIsland}
            />
            <div className="relative z-10 px-4 py-2 flex items-center gap-2.5 text-xs font-semibold">
              <Loader2
                className={`w-4 h-4 shrink-0 ${
                  performanceProfile === 'performance' ? 'animate-spin' : ''
                }`}
                style={{color: '#60A5FA'}}
                strokeWidth={2.1}
              />
              <span className="truncate">
                {reciteTrackStatus === 'loading_model'
                  ? strings.reciteCapsule.loading
                  : strings.reciteCapsule.connecting}
              </span>
              {progressText && (
                <span
                  className="tabular-nums text-[11px] font-bold shrink-0 opacity-85"
                  style={{color: LIQUID_GLASS.textPrimary}}
                >
                  {progressText}
                </span>
              )}
            </div>
            {reciteTrackStatus === 'loading_model' && typeof downloadProgress === 'number' && (
              <div
                aria-hidden="true"
                className="absolute bottom-0 inset-x-3 h-[2px] rounded-full overflow-hidden z-20 opacity-90"
                style={{backgroundColor: 'rgba(148, 163, 184, 0.2)'}}
              >
                <div
                  className="h-full rounded-full transition-all duration-200"
                  style={{
                    width: `${Math.max(4, Math.min(100, downloadProgress))}%`,
                    background:
                      'linear-gradient(90deg, #60A5FA 0%, #A78BFA 50%, #F472B6 100%)',
                  }}
                />
              </div>
            )}
          </MotionSurface>
        </div>
      ) : null}
    </AnimatePresence>
  );
});
