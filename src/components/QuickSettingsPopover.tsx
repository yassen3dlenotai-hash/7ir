import {ChevronLeft, ChevronRight, Minus, Moon, Plus, SlidersHorizontal, X} from 'lucide-react';
import {motion} from 'motion/react';
import {memo} from 'react';
import {useMotionEngine} from '../contexts/MotionEngineContext';
import type {AppStrings} from '../lib/i18n';
import {IOS_TAB_PILL_SPRING} from '../lib/iosMotion';
import {LIQUID_GLASS} from '../lib/liquidGlass';
import type {PerformanceProfile} from '../lib/performanceProfile';
import {MUSHAF_THEMES, toArabicIndic, type MushafThemeId, type ReadingSettings} from '../types/mushaf';
import {AdaptivePopover} from './AdaptivePopover';

interface Props {
  open: boolean;
  settings: ReadingSettings;
  performanceProfile: PerformanceProfile;
  strings: AppStrings;
  onUpdateSettings: (patch: Partial<ReadingSettings>) => void;
  onSetZoomLevel: (zoom: number) => void;
  onOpenAllSettings: () => void;
  onClose: () => void;
}

const QUICK_THEME_IDS: MushafThemeId[] = ['classic-dark', 'classic-light'];

export const QuickSettingsPopover = memo(function QuickSettingsPopover({
  open,
  settings,
  performanceProfile,
  strings,
  onUpdateSettings,
  onSetZoomLevel,
  onOpenAllSettings,
  onClose,
}: Props) {
  const {isMotionEnabled} = useMotionEngine();
  const isRtl = strings.dir === 'rtl';
  const fmtNum = (n: number) => (isRtl ? toArabicIndic(n) : String(n));
  const ForwardChevron = isRtl ? ChevronLeft : ChevronRight;
  const zoomPct = Math.round(settings.zoom * 100);

  return (
    <AdaptivePopover
      open={open}
      surfaceId="quick-settings-popover"
      originId="settings"
      preferredSide="top"
      popoverWidth={316}
      estimatedHeight={280}
      dir={strings.dir}
      performanceProfile={performanceProfile}
      onClose={onClose}
    >
      <div className="space-y-3">
        <div
          data-motion-drag-zone="true"
          className="flex items-center justify-between gap-2 touch-none cursor-grab active:cursor-grabbing"
        >
          <span className="text-xs font-bold truncate" style={{color: LIQUID_GLASS.textPrimary}}>
            {strings.quickSettings.title}
          </span>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenAllSettings();
              }}
              style={{color: LIQUID_GLASS.textPrimary}}
              className="liquid-glass-pill-active liquid-glass-interactive px-2.5 py-1 rounded-full border text-[11px] font-semibold flex items-center gap-1"
            >
              <SlidersHorizontal className="w-3 h-3" strokeWidth={1.85} />
              <span>{strings.quickSettings.allSettingsBtn}</span>
              <ForwardChevron className="w-3 h-3" strokeWidth={2} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={strings.settings.closeAria}
              style={{color: LIQUID_GLASS.textMuted}}
              className="liquid-glass-interactive w-7 h-7 rounded-full flex items-center justify-center shrink-0"
            >
              <X className="w-3.5 h-3.5" strokeWidth={1.9} />
            </button>
          </div>
        </div>

        {/* Theme Swatches Row */}
        <div className="space-y-1.5">
          <div className="text-[10.5px] font-semibold" style={{color: LIQUID_GLASS.textMuted}}>
            {strings.quickSettings.themeLabel}
          </div>
          <div className="grid grid-cols-2 gap-2">
            {QUICK_THEME_IDS.map((id) => {
              const t = MUSHAF_THEMES[id];
              const active = !settings.focusedNightMode && settings.themeId === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() =>
                    onUpdateSettings({
                      themeId: id,
                      focusedNightMode: false,
                      customTheme: {
                        ...(settings.customTheme ?? {
                          enabled: false,
                          paperBg: t.bg,
                          inkColor: t.ink,
                          highlightColor: t.highlight,
                        }),
                        enabled: false,
                      },
                    })
                  }
                  aria-label={t.label}
                  aria-pressed={active}
                  className={`relative h-10 rounded-2xl border flex items-center justify-center transition-transform active:scale-95 ${
                    active ? 'ring-2 ring-amber-400/75' : ''
                  }`}
                  style={{
                    backgroundColor: t.bg,
                    borderColor: active ? '#F59E0B' : LIQUID_GLASS.borderHairline,
                  }}
                >
                  <span
                    className="w-4 h-4 rounded-full border border-white/25"
                    style={{backgroundColor: t.ink}}
                  />
                </button>
              );
            })}
          </div>
        </div>

        {/* Display Mode Segmented Pill */}
        <div className="space-y-1.5">
          <div className="text-[10.5px] font-semibold" style={{color: LIQUID_GLASS.textMuted}}>
            {strings.quickSettings.displayModeLabel}
          </div>
          <div className="liquid-glass-nested p-1 rounded-[16px] border grid grid-cols-3 gap-1">
            {(
              [
                {id: 'single', label: strings.settings.modeSingle},
                {id: 'spread', label: strings.settings.modeSpread},
                {id: 'vertical', label: strings.settings.modeVertical},
              ] as const
            ).map((mode) => {
              const active = settings.displayMode === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => onUpdateSettings({displayMode: mode.id})}
                  style={{
                    color: active ? LIQUID_GLASS.textPrimary : LIQUID_GLASS.textMuted,
                  }}
                  className="liquid-glass-interactive relative py-1.5 px-1.5 rounded-xl text-[11px] font-semibold text-center"
                >
                  {active && (
                    <motion.span
                      layoutId={isMotionEnabled ? 'quick-settings-mode-pill' : undefined}
                      transition={IOS_TAB_PILL_SPRING}
                      className="liquid-glass-pill-active absolute inset-0 rounded-xl border"
                    />
                  )}
                  <span className="relative z-10 truncate block">{mode.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Focused Night Toggle + Quick Zoom Stepper */}
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => onUpdateSettings({focusedNightMode: !settings.focusedNightMode})}
            aria-pressed={settings.focusedNightMode}
            style={{
              color: settings.focusedNightMode
                ? LIQUID_GLASS.textPrimary
                : LIQUID_GLASS.textSecondary,
            }}
            className={`liquid-glass-interactive px-2.5 py-2 rounded-2xl border text-[11px] font-semibold flex items-center justify-center gap-1.5 ${
              settings.focusedNightMode ? 'liquid-glass-pill-active' : 'liquid-glass-nested'
            }`}
          >
            <Moon className="w-3.5 h-3.5 shrink-0" strokeWidth={1.85} />
            <span className="truncate">{strings.quickSettings.nightDimLabel}</span>
          </button>

          <div className="liquid-glass-nested px-1.5 py-1 rounded-2xl border flex items-center justify-between gap-1">
            <button
              type="button"
              onClick={() => onSetZoomLevel(Math.max(1, Number((settings.zoom - 0.15).toFixed(2))))}
              aria-label="-"
              style={{color: LIQUID_GLASS.textSecondary}}
              className="liquid-glass-interactive w-7 h-7 rounded-full flex items-center justify-center"
            >
              <Minus className="w-3.5 h-3.5" strokeWidth={2} />
            </button>
            <span
              className="text-[11px] font-bold tabular-nums"
              style={{color: LIQUID_GLASS.textPrimary}}
            >
              {fmtNum(zoomPct)}
              {isRtl ? '٪' : '%'}
            </span>
            <button
              type="button"
              onClick={() => onSetZoomLevel(Math.min(6.0, Number((settings.zoom + 0.15).toFixed(2))))}
              aria-label="+"
              style={{color: LIQUID_GLASS.textSecondary}}
              className="liquid-glass-interactive w-7 h-7 rounded-full flex items-center justify-center"
            >
              <Plus className="w-3.5 h-3.5" strokeWidth={2} />
            </button>
          </div>
        </div>
      </div>
    </AdaptivePopover>
  );
});
