import {
  ArrowDownToLine,
  AudioLines,
  Bookmark,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import {memo} from 'react';
import {getAppStrings, type AppStrings} from '../lib/i18n';
import {LIQUID_GLASS} from '../lib/liquidGlass';
import {triggerLivingGlassActionBloom} from '../lib/livingGlassEngine';
import type {PerformanceProfile} from '../lib/performanceProfile';
import {toArabicIndic} from '../types/mushaf';
import {GenieMotionBox} from './GenieMotion';
import {LiquidGlassSurface} from './LiquidGlassSurface';

export type DockAction = 'bookmarks' | 'reciteTrack' | 'autoscroll' | 'search' | 'settings';

interface Props {
  visible: boolean;
  bookmarksOpen: boolean;
  bookmarkCount: number;
  khatmahPending?: boolean;
  reciteTrackActive?: boolean;
  reciteTrackLoading?: boolean;
  reciteTrackProgress?: number | null;
  reciteTrackAudioLevel?: number;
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
  reciteTrackProgress = null,
  reciteTrackAudioLevel = 0,
  autoScrollActive,
  searchOpen,
  settingsOpen,
  performanceProfile,
  strings = getAppStrings('ar'),
  onSelectAction,
}: Props) {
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
    <div
      dir={strings.dir}
      className="fixed inset-x-0 bottom-0 z-[56] px-1.5 sm:px-2.5 pb-2 sm:pb-2.5 flex items-center justify-center gap-2 pointer-events-none"
    >
      <GenieMotionBox
        as="nav"
        open={visible}
        anchorEdge="bottom"
        anchorX={0.5}
        travelPx={36}
        performanceProfile={performanceProfile}
        aria-label={strings.dock.ariaLabel}
        style={{color: LIQUID_GLASS.textPrimary}}
        className={`liquid-glass-pill lg-rim-edge relative max-w-[calc(100vw-12px)] rounded-full border overflow-hidden ${
          visible ? 'pointer-events-auto' : 'pointer-events-none'
        }`}
      >
        <LiquidGlassSurface
          performanceProfile={performanceProfile}
          tier="pill"
          cornerRadius="pill"
          active={visible}
          audioActivity={reciteTrackActive ? reciteTrackAudioLevel : 0}
        />
        <div className="relative z-10 flex items-center justify-center gap-0.5 sm:gap-1 p-1">
          {dockItems.map((item) => {
            const Icon = item.icon;
            const active = isItemActive(item.id);
            const isTrackItem = item.id === 'reciteTrack';
            return (
              <button
                key={item.id}
                type="button"
                data-dock-action={item.id}
                onClick={(e) => {
                  e.stopPropagation();
                  triggerLivingGlassActionBloom(isTrackItem ? 1.0 : 0.95);
                  onSelectAction(item.id);
                }}
                aria-pressed={active}
                style={{
                  color: active ? LIQUID_GLASS.textPrimary : LIQUID_GLASS.textSecondary,
                }}
                className={`liquid-glass-interactive relative overflow-hidden min-h-[44px] min-w-[48px] sm:min-w-[64px] px-2 sm:px-3 py-1 rounded-full flex flex-col items-center justify-center gap-[3px] whitespace-nowrap shrink-0 ${
                  active
                    ? 'liquid-glass-pill-active lg-rim-edge lg-rim-edge-active border'
                    : 'border border-transparent hover:opacity-100 opacity-90'
                }`}
              >
                <div className="relative z-10 flex items-center justify-center">
                  <Icon
                    className={`w-[17px] h-[17px] shrink-0 transition-transform duration-150 ${
                      isTrackItem && reciteTrackLoading ? 'animate-pulse' : ''
                    }`}
                    style={
                      isTrackItem && active && reciteTrackAudioLevel > 0.03
                        ? {transform: `scale(${(1 + reciteTrackAudioLevel * 0.14).toFixed(3)})`}
                        : undefined
                    }
                    strokeWidth={active ? 2.0 : 1.65}
                  />
                  {item.id === 'bookmarks' && bookmarkCount > 0 && (
                    <span
                      aria-label={`${bookmarkCount}`}
                      style={{color: active ? LIQUID_GLASS.textPrimary : LIQUID_GLASS.textMuted}}
                      className="absolute -top-1 -left-3 text-[9.5px] font-bold leading-none tabular-nums"
                    >
                      {strings.dir === 'rtl' ? toArabicIndic(bookmarkCount) : bookmarkCount}
                    </span>
                  )}
                  {isTrackItem && reciteTrackLoading && typeof reciteTrackProgress === 'number' && (
                    <span
                      aria-label={`${reciteTrackProgress}%`}
                      style={{color: LIQUID_GLASS.textPrimary}}
                      className="absolute -top-1 -left-4 text-[9px] font-bold leading-none tabular-nums"
                    >
                      {strings.dir === 'rtl'
                        ? `${toArabicIndic(reciteTrackProgress)}٪`
                        : `${reciteTrackProgress}%`}
                    </span>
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
                    color: active ? LIQUID_GLASS.textPrimary : LIQUID_GLASS.textMuted,
                  }}
                >
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </GenieMotionBox>
    </div>
  );
});
