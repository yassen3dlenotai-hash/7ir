import {
  ArrowDownToLine,
  AudioLines,
  Bookmark,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import {motion} from 'motion/react';
import {memo, useEffect, useRef, useState} from 'react';
import {useMotionEngine} from '../contexts/MotionEngineContext';
import {useMushafBackdrop} from '../contexts/MushafBackdropContext';
import {getAppStrings, type AppStrings} from '../lib/i18n';
import {LIQUID_GLASS} from '../lib/liquidGlass';
import {triggerLivingGlassActionBloom} from '../lib/livingGlassEngine';
import {toFramerSpring} from '../lib/motionEngine';
import type {PerformanceProfile} from '../lib/performanceProfile';
import type {TrackerConnectionStatus} from '../lib/recitationAudioStreamer';
import {
  getReciteProgress,
  subscribeReciteAudioLevel,
  subscribeReciteProgress,
} from '../lib/reciteStatusStore';
import {toArabicIndic} from '../types/mushaf';
import {LiquidGlassSurface} from './LiquidGlassSurface';
import {MotionSurface} from './MotionSurface';

export type DockAction = 'bookmarks' | 'reciteTrack' | 'autoscroll' | 'search' | 'settings';

const PANEL_SHEET_ACTIONS = new Set<DockAction>(['bookmarks', 'search', 'settings']);

function hexToRgbTriplet(hex: string | undefined, fallback: string): string {
  if (!hex) return fallback;
  const match = hex.trim().match(/^#([0-9a-f]{6})$/i);
  if (!match) return fallback;
  const n = parseInt(match[1], 16);
  return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
}

interface Props {
  visible: boolean;
  bookmarksOpen: boolean;
  bookmarkCount: number;
  khatmahPending?: boolean;
  reciteTrackActive?: boolean;
  reciteTrackLoading?: boolean;
  reciteTrackStatus?: TrackerConnectionStatus;
  autoScrollActive: boolean;
  searchOpen: boolean;
  settingsOpen: boolean;
  performanceProfile: PerformanceProfile;
  strings?: AppStrings;
  onSelectAction: (action: DockAction) => void;
}

export const BottomControlDock = memo(function BottomControlDock({
  visible,
  bookmarksOpen,
  bookmarkCount,
  khatmahPending = false,
  reciteTrackActive = false,
  reciteTrackLoading = false,
  reciteTrackStatus = 'idle',
  autoScrollActive,
  searchOpen,
  settingsOpen,
  performanceProfile,
  strings = getAppStrings('ar'),
  onSelectAction,
}: Props) {
  const backdrop = useMushafBackdrop();
  const {isMotionEnabled, registerAnchor} = useMotionEngine();
  const isDark = backdrop?.theme.isDark ?? false;
  const fallbackRgb = isDark ? '14, 14, 12' : '248, 241, 223';
  const themeRgb = hexToRgbTriplet(backdrop?.theme.bg, fallbackRgb);
  const bottomFadeRgb = themeRgb;
  const topFadeRgb = themeRgb;

  const trackIconWrapRef = useRef<HTMLDivElement | null>(null);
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

  useEffect(() => {
    if (!reciteTrackActive || reciteTrackStatus !== 'listening') {
      if (trackIconWrapRef.current) {
        trackIconWrapRef.current.style.transform = '';
      }
      return;
    }
    return subscribeReciteAudioLevel((lvl) => {
      if (!trackIconWrapRef.current) return;
      trackIconWrapRef.current.style.transform =
        lvl > 0.03 ? `scale(${(1 + lvl * 0.14).toFixed(3)})` : '';
    });
  }, [reciteTrackActive, reciteTrackStatus]);

  const dockItems: Array<{
    id: DockAction;
    label: string;
    icon: typeof Bookmark;
  }> = [
    {id: 'bookmarks', label: strings.dock.bookmarks, icon: Bookmark},
    {id: 'reciteTrack', label: strings.dock.reciteTrack, icon: AudioLines},
    {id: 'autoscroll', label: strings.dock.autoscroll, icon: ArrowDownToLine},
    {id: 'search', label: strings.dock.search, icon: Search},
    {id: 'settings', label: strings.dock.settings, icon: SlidersHorizontal},
  ];

  const isItemActive = (id: DockAction): boolean => {
    switch (id) {
      case 'bookmarks':
        return bookmarksOpen;
      case 'reciteTrack':
        return reciteTrackActive;
      case 'autoscroll':
        return autoScrollActive;
      case 'search':
        return searchOpen;
      case 'settings':
        return settingsOpen;
    }
  };

  return (
    <>
      {/* Permanent top edge progressive blur + background gradient fade (zero hard edges) */}
      <div
        aria-hidden="true"
        className="fixed inset-x-0 top-0 h-[48px] sm:h-[56px] pointer-events-none z-[19]"
      >
        <div
          className="absolute inset-0"
          style={{
            backdropFilter: performanceProfile === 'performance' ? 'blur(6px)' : 'blur(4px)',
            WebkitBackdropFilter: performanceProfile === 'performance' ? 'blur(6px)' : 'blur(4px)',
            maskImage:
              'linear-gradient(to top, rgba(0,0,0,0) 0%, rgba(0,0,0,0.45) 48%, rgba(0,0,0,1) 100%)',
            WebkitMaskImage:
              'linear-gradient(to top, rgba(0,0,0,0) 0%, rgba(0,0,0,0.45) 48%, rgba(0,0,0,1) 100%)',
          }}
        />
        <div
          className="absolute inset-0"
          style={{
            background: `linear-gradient(to top, rgba(${topFadeRgb}, 0) 0%, rgba(${topFadeRgb}, 0.10) 26%, rgba(${topFadeRgb}, 0.40) 56%, rgba(${topFadeRgb}, 0.72) 82%, rgba(${topFadeRgb}, 0.88) 100%)`,
          }}
        />
      </div>

      {/* Permanent bottom edge progressive blur + background gradient fade (zero hard edges) */}
      <div
        aria-hidden="true"
        className="fixed inset-x-0 bottom-0 h-[78px] sm:h-[84px] pointer-events-none z-[32]"
      >
        <div
          className="absolute inset-0"
          style={{
            backdropFilter: performanceProfile === 'performance' ? 'blur(6px)' : 'blur(4px)',
            WebkitBackdropFilter: performanceProfile === 'performance' ? 'blur(6px)' : 'blur(4px)',
            maskImage:
              'linear-gradient(to bottom, rgba(0,0,0,0) 0%, rgba(0,0,0,0.45) 48%, rgba(0,0,0,1) 100%)',
            WebkitMaskImage:
              'linear-gradient(to bottom, rgba(0,0,0,0) 0%, rgba(0,0,0,0.45) 48%, rgba(0,0,0,1) 100%)',
          }}
        />
        <div
          className="absolute inset-0"
          style={{
            background: `linear-gradient(to bottom, rgba(${bottomFadeRgb}, 0) 0%, rgba(${bottomFadeRgb}, 0.10) 26%, rgba(${bottomFadeRgb}, 0.40) 56%, rgba(${bottomFadeRgb}, 0.72) 82%, rgba(${bottomFadeRgb}, 0.88) 100%)`,
          }}
        />
      </div>

      <div
        dir={strings.dir}
        className="fixed inset-x-0 bottom-0 z-[56] px-1.5 sm:px-2.5 pb-2 sm:pb-2.5 flex items-center justify-center gap-2 pointer-events-none"
      >
        <MotionSurface
          as="nav"
          surfaceId="bottom-control-dock"
          open={visible}
          anchorEdge="bottom"
          anchorX={0.5}
          travelPx={36}
          preset="gentleSettle"
          cornerRadiusPx={999}
          dir={strings.dir}
          performanceProfile={performanceProfile}
          aria-label={strings.dock.ariaLabel}
          style={{color: LIQUID_GLASS.textPrimary}}
          className={`apple-optical-dock relative max-w-[calc(100vw-12px)] rounded-full overflow-hidden ${
            reciteTrackActive && reciteTrackStatus !== 'error'
              ? 'apple-optical-dock-active'
              : 'apple-optical-dock-idle'
          } ${visible ? 'pointer-events-auto' : 'pointer-events-none'}`}
        >
          <LiquidGlassSurface
            performanceProfile={performanceProfile}
            tier="pill"
            cornerRadius="pill"
            active={visible}
          />
          {performanceProfile === 'performance' && (
            <span aria-hidden="true" className="apple-optical-rim-host">
              <span className="apple-optical-rim-arc apple-optical-rim-arc-a" />
              <span className="apple-optical-rim-arc apple-optical-rim-arc-b" />
            </span>
          )}
          {performanceProfile === 'performance' && reciteTrackActive && reciteTrackStatus !== 'error' && (
            <div
              aria-hidden="true"
              className="apple-optical-orbs transition-opacity duration-500 opacity-90"
            >
              <span className="apple-optical-orb apple-optical-orb-cyan" />
              <span className="apple-optical-orb apple-optical-orb-magenta" />
              <span className="apple-optical-orb apple-optical-orb-violet" />
            </div>
          )}
          <div className="relative z-10 flex items-center justify-center gap-0.5 sm:gap-1 p-1">
            {dockItems.map((item) => {
              const Icon = item.icon;
              const active = isItemActive(item.id);
              const isSheetAction = PANEL_SHEET_ACTIONS.has(item.id);
              const isTrackItem = item.id === 'reciteTrack';
              const isTrackHealthy =
                isTrackItem && reciteTrackActive && reciteTrackStatus === 'listening';
              const isTrackError = isTrackItem && reciteTrackStatus === 'error';
              const isTrackLoading = isTrackItem && reciteTrackActive && reciteTrackLoading;
              const isTrackPrismActive = isTrackItem && reciteTrackActive && !isTrackError;

              const iconColor = isTrackPrismActive
                ? LIQUID_GLASS.textPrimary
                : isTrackError
                  ? '#F87171'
                  : active
                    ? LIQUID_GLASS.textPrimary
                    : LIQUID_GLASS.textSecondary;

              const labelColor = isTrackPrismActive
                ? LIQUID_GLASS.textPrimary
                : isTrackError
                  ? '#FCA5A5'
                  : active
                    ? LIQUID_GLASS.textPrimary
                    : LIQUID_GLASS.textMuted;

              const iconFilter = isTrackError
                ? 'drop-shadow(0 0 8px rgba(248, 113, 113, 0.45))'
                : undefined;

              return (
                <motion.button
                  key={item.id}
                  ref={(el) => registerAnchor(item.id, el)}
                  type="button"
                  data-dock-action={item.id}
                  whileTap={isMotionEnabled ? {scale: 0.93} : undefined}
                  transition={toFramerSpring('tactileTap')}
                  onClick={(e) => {
                    e.stopPropagation();
                    triggerLivingGlassActionBloom(isTrackItem ? 1.0 : 0.95);
                    onSelectAction(item.id);
                  }}
                  aria-pressed={active}
                  style={{
                    color: iconColor,
                  }}
                  className={`liquid-glass-interactive relative overflow-hidden min-h-[44px] min-w-[48px] sm:min-w-[64px] px-2 sm:px-3 py-1 rounded-full flex flex-col items-center justify-center gap-[3px] whitespace-nowrap shrink-0 ${
                    isTrackError
                      ? 'lg-rim-edge lg-rim-error border'
                      : 'border border-transparent'
                  } ${active ? 'opacity-100' : 'hover:opacity-100 opacity-90'}`}
                >
                  {/* Shared-element morphing pill for mutually exclusive sheet panels (Bookmarks | Search | Settings) */}
                  {active && isSheetAction && (
                    <motion.span
                      layoutId={isMotionEnabled ? 'dock-sheet-active-pill' : undefined}
                      transition={toFramerSpring('morphSpring')}
                      className="liquid-glass-pill-active lg-rim-edge lg-rim-edge-active absolute inset-0 rounded-full border pointer-events-none"
                    />
                  )}
                  {/* Independent toggleable active droplet for continuous modes (Recite Track | AutoScroll) */}
                  {active && !isSheetAction && (
                    <motion.span
                      initial={isMotionEnabled ? {opacity: 0, scale: 0.84} : false}
                      animate={{opacity: 1, scale: 1}}
                      transition={toFramerSpring('morphSpring')}
                      className={`${
                        isTrackItem && !isTrackError
                          ? 'apple-optical-recite-active'
                          : 'liquid-glass-pill-active lg-rim-edge lg-rim-edge-active'
                      } absolute inset-0 rounded-full border pointer-events-none`}
                    />
                  )}

                  <div className="relative z-10 flex items-center justify-center">
                    <div
                      ref={isTrackItem ? trackIconWrapRef : undefined}
                      className="transition-transform duration-100"
                    >
                      <Icon
                        className="w-[17px] h-[17px] shrink-0"
                        style={{
                          color: iconColor,
                          filter: iconFilter,
                        }}
                        strokeWidth={active || isTrackError ? 2.05 : 1.65}
                      />
                    </div>
                    {item.id === 'bookmarks' && bookmarkCount > 0 && (
                      <span
                        aria-label={`${bookmarkCount}`}
                        style={{color: active ? LIQUID_GLASS.textPrimary : LIQUID_GLASS.textMuted}}
                        className="absolute -top-1 -left-3 text-[9.5px] font-bold leading-none tabular-nums"
                      >
                        {strings.dir === 'rtl' ? toArabicIndic(bookmarkCount) : bookmarkCount}
                      </span>
                    )}
                    {isTrackLoading && typeof downloadProgress === 'number' && (
                      <span
                        aria-label={`${downloadProgress}%`}
                        style={{
                          color: LIQUID_GLASS.textPrimary,
                        }}
                        className="absolute -top-1 -left-4 text-[9px] font-bold leading-none tabular-nums"
                      >
                        {strings.dir === 'rtl'
                          ? `${toArabicIndic(downloadProgress)}٪`
                          : `${downloadProgress}%`}
                      </span>
                    )}
                    {isTrackHealthy && (
                      <span
                        aria-hidden="true"
                        className="absolute -top-0.5 -right-1.5 w-1.5 h-1.5 rounded-full bg-sky-200 shadow-[0_0_6px_rgba(244,114,182,0.85)]"
                      />
                    )}
                    {isTrackError && (
                      <span
                        aria-hidden="true"
                        className="absolute -top-0.5 -right-1.5 w-1.5 h-1.5 rounded-full bg-red-400"
                      />
                    )}
                    {item.id === 'bookmarks' && khatmahPending && (
                      <span
                        aria-hidden="true"
                        className="absolute -top-0.5 -right-1.5 w-1.5 h-1.5 rounded-full bg-emerald-500"
                      />
                    )}
                  </div>
                  <span
                    className="relative z-10 text-[9.5px] sm:text-[10px] font-semibold leading-none whitespace-nowrap"
                    style={{
                      color: labelColor,
                    }}
                  >
                    {item.label}
                  </span>
                </motion.button>
              );
            })}
          </div>
        </MotionSurface>
      </div>
    </>
  );
});
