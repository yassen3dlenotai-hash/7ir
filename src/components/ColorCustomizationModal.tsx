import {Check, Palette, RotateCcw, Sparkles, X} from 'lucide-react';
import {AnimatePresence} from 'motion/react';
import {memo, useMemo, useRef} from 'react';
import {getAppStrings, type AppStrings} from '../lib/i18n';
import {LIQUID_GLASS} from '../lib/liquidGlass';
import {publishScrollProgress} from '../lib/motionEngine';
import type {PerformanceProfile} from '../lib/performanceProfile';
import {
  computeContrastRatio,
  computeRelativeLuminance,
  hexToRgb,
  MUSHAF_THEMES,
  normalizeHexColor,
  resolveEffectiveMushafTheme,
  type CustomMushafColors,
  type ReadingSettings,
} from '../types/mushaf';
import {LiquidGlassSurface} from './LiquidGlassSurface';
import {MotionSurface} from './MotionSurface';

interface Props {
  open: boolean;
  settings: ReadingSettings;
  performanceProfile: PerformanceProfile;
  strings?: AppStrings;
  onUpdateSettings: (patch: Partial<ReadingSettings>) => void;
  onClose: () => void;
}

interface ColorPreset {
  hex: string;
  labelAr: string;
  labelEn: string;
}

const PAPER_PRESETS: ColorPreset[] = [
  {hex: '#FAF4E6', labelAr: 'ورق المدينة', labelEn: 'Madinah'},
  {hex: '#F2E5C7', labelAr: 'رق عتيق', labelEn: 'Parchment'},
  {hex: '#DBF0DD', labelAr: 'نعناعي', labelEn: 'Mint'},
  {hex: '#C2E8FF', labelAr: 'سماوي', labelEn: 'Sky'},
  {hex: '#141412', labelAr: 'فحمي ليلي', labelEn: 'Charcoal'},
  {hex: '#0B1714', labelAr: 'زمرد ليلي', labelEn: 'Night Jade'},
];

const INK_PRESETS: ColorPreset[] = [
  {hex: '#1A1611', labelAr: 'حبر كلاسيكي', labelEn: 'Classic'},
  {hex: '#362115', labelAr: 'بني مخطوط', labelEn: 'Umber'},
  {hex: '#0F2417', labelAr: 'زمردي غامق', labelEn: 'Forest'},
  {hex: '#E5DEC9', labelAr: 'عاجي مضيء', labelEn: 'Ivory'},
  {hex: '#F8FAFC', labelAr: 'أبيض صافي', labelEn: 'Crisp White'},
  {hex: '#D6B86C', labelAr: 'ذهب معتق', labelEn: 'Gilded'},
];

const HIGHLIGHT_PRESETS: ColorPreset[] = [
  {hex: '#B88C34', labelAr: 'ذهبي', labelEn: 'Gold'},
  {hex: '#10B981', labelAr: 'زمردي', labelEn: 'Emerald'},
  {hex: '#0EA5E9', labelAr: 'فيروزي', labelEn: 'Azure'},
  {hex: '#8B5CF6', labelAr: 'بنفسجي', labelEn: 'Violet'},
  {hex: '#F43F5E', labelAr: 'ياقوتي', labelEn: 'Rose'},
  {hex: '#F59E0B', labelAr: 'عنبر', labelEn: 'Amber'},
];

export const ColorCustomizationModal = memo(function ColorCustomizationModal({
  open,
  settings,
  performanceProfile,
  strings = getAppStrings('ar'),
  onUpdateSettings,
  onClose,
}: Props) {
  const scrimRef = useRef<HTMLDivElement | null>(null);
  const isRtl = strings.dir === 'rtl';
  const baseTheme = MUSHAF_THEMES[settings.themeId] ?? MUSHAF_THEMES['classic-dark'];

  const activeColors: CustomMushafColors = useMemo(() => {
    const custom = settings.customTheme;
    if (custom?.enabled) {
      return {
        enabled: true,
        paperBg: normalizeHexColor(custom.paperBg, baseTheme.bg),
        inkColor: normalizeHexColor(custom.inkColor, baseTheme.ink),
        highlightColor: normalizeHexColor(custom.highlightColor, baseTheme.highlight),
      };
    }
    return {
      enabled: false,
      paperBg: baseTheme.bg,
      inkColor: baseTheme.ink,
      highlightColor: baseTheme.highlight,
    };
  }, [settings.customTheme, baseTheme]);

  const previewTheme = useMemo(
    () =>
      resolveEffectiveMushafTheme(baseTheme, {
        focusedNightMode: false,
        customTheme: {...activeColors, enabled: true},
      }),
    [baseTheme, activeColors]
  );

  const contrastRatio = useMemo(
    () => computeContrastRatio(activeColors.paperBg, activeColors.inkColor),
    [activeColors.paperBg, activeColors.inkColor]
  );
  const isLowContrast = contrastRatio < 4.5;
  const highlightRgb = useMemo(
    () => hexToRgb(activeColors.highlightColor),
    [activeColors.highlightColor]
  );

  const applyCustomPatch = (patch: Partial<CustomMushafColors>) => {
    const next: CustomMushafColors = {
      enabled: true,
      paperBg: normalizeHexColor(patch.paperBg ?? activeColors.paperBg, baseTheme.bg),
      inkColor: normalizeHexColor(patch.inkColor ?? activeColors.inkColor, baseTheme.ink),
      highlightColor: normalizeHexColor(
        patch.highlightColor ?? activeColors.highlightColor,
        baseTheme.highlight
      ),
    };
    onUpdateSettings({
      focusedNightMode: false,
      customTheme: next,
    });
  };

  const handlePaperPick = (hex: string) => {
    const nextPaper = normalizeHexColor(hex, activeColors.paperBg);
    const nextContrast = computeContrastRatio(nextPaper, activeColors.inkColor);
    if (nextContrast < 3.4) {
      const autoInk = computeRelativeLuminance(nextPaper) < 0.35 ? '#E5DEC9' : '#1A1611';
      applyCustomPatch({paperBg: nextPaper, inkColor: autoInk});
      return;
    }
    applyCustomPatch({paperBg: nextPaper});
  };

  const handleAutoFixContrast = () => {
    const isPaperDark = computeRelativeLuminance(activeColors.paperBg) < 0.35;
    applyCustomPatch({inkColor: isPaperDark ? '#E5DEC9' : '#1A1611'});
  };

  const handleResetToDefault = () => {
    onUpdateSettings({
      customTheme: null,
      focusedNightMode: false,
    });
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          key="color-customizer-backdrop"
          dir={strings.dir}
          className={`fixed inset-x-0 top-0 bottom-[74px] z-40 flex items-end justify-center px-3 sm:px-4 pb-2 ${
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
            surfaceId="color-customizer"
            originId="settings"
            anchorEdge="bottom"
            travelPx={52}
            preset="panelSpring"
            cornerRadiusPx={28}
            enableDragDismiss={true}
            showDragHandle={true}
            onRequestDismiss={onClose}
            scrimRef={scrimRef}
            scrimMaxOpacity={0.75}
            dir={strings.dir}
            performanceProfile={performanceProfile}
            onClick={(e) => e.stopPropagation()}
            style={{color: LIQUID_GLASS.textPrimary}}
            className="liquid-glass-frosted relative z-10 w-full max-w-lg max-h-[76dvh] rounded-[28px] border flex flex-col overflow-hidden"
          >
            <LiquidGlassSurface
              performanceProfile={performanceProfile}
              tier="frosted"
              cornerRadius={28}
              active={open}
            />

            {/* Header */}
            <div
              data-motion-drag-zone="true"
              className="relative z-10 flex items-center justify-between px-5 pt-2 pb-3 border-b touch-none cursor-grab active:cursor-grabbing"
              style={{borderColor: LIQUID_GLASS.divider}}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className="liquid-glass-nested w-9 h-9 rounded-full border flex items-center justify-center shrink-0"
                  style={{borderColor: LIQUID_GLASS.borderHairline}}
                >
                  <Palette className="w-4 h-4" strokeWidth={1.9} />
                </span>
                <div className="min-w-0">
                  <div className="text-sm font-bold truncate" style={{color: LIQUID_GLASS.textPrimary}}>
                    {strings.colorModal.title}
                  </div>
                  <div className="text-[11px] truncate" style={{color: LIQUID_GLASS.textMuted}}>
                    {strings.colorModal.subtitle}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label={strings.colorModal.closeAria}
                style={{color: LIQUID_GLASS.textMuted}}
                className="liquid-glass-interactive w-11 h-11 rounded-full flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" strokeWidth={1.9} />
              </button>
            </div>

            {/* Scrollable Body */}
            <div
              onScroll={(e) => {
                const el = e.currentTarget;
                publishScrollProgress(
                  'color-customizer-scroll',
                  el.scrollTop,
                  Math.max(1, el.scrollHeight - el.clientHeight)
                );
              }}
              className="relative z-10 flex-1 overflow-y-auto liquid-glass-scroll px-5 py-4 space-y-5 min-h-0"
            >
              {/* Live Miniature Mushaf Preview */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span style={{color: LIQUID_GLASS.textSecondary}}>
                    {strings.colorModal.previewLabel}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                        isLowContrast
                          ? 'border-amber-500/40 text-amber-400 bg-amber-500/10'
                          : 'border-emerald-500/35 text-emerald-400 bg-emerald-500/10'
                      }`}
                    >
                      {contrastRatio.toFixed(1)}:1 ·{' '}
                      {isLowContrast
                        ? strings.colorModal.contrastLow
                        : strings.colorModal.contrastGood}
                    </span>
                  </div>
                </div>

                <div
                  style={{
                    backgroundColor: previewTheme.bg,
                    backgroundImage: previewTheme.bgGradient,
                    borderColor: previewTheme.border,
                    color: previewTheme.ink,
                  }}
                  className="rounded-[20px] border px-4 py-3.5 shadow-inner space-y-2.5 transition-colors duration-150"
                >
                  <div
                    className="flex items-center justify-between text-[11px] font-medium"
                    style={{color: previewTheme.ornament}}
                  >
                    <span>{strings.colorModal.previewSurahMeta}</span>
                    <span
                      className="w-2.5 h-2.5 rounded-full"
                      style={{backgroundColor: activeColors.highlightColor}}
                    />
                  </div>
                  <div
                    dir="rtl"
                    className="text-center text-base sm:text-lg leading-loose font-serif px-2.5 py-1.5 rounded-xl transition-colors duration-150"
                    style={{
                      color: previewTheme.ink,
                      backgroundColor: `rgba(${highlightRgb.r}, ${highlightRgb.g}, ${highlightRgb.b}, ${
                        previewTheme.isDark ? 0.18 : 0.16
                      })`,
                      boxShadow: `inset 0 0 0 1px rgba(${highlightRgb.r}, ${highlightRgb.g}, ${highlightRgb.b}, 0.45)`,
                    }}
                  >
                    {strings.colorModal.previewSampleVerse}
                  </div>
                  {isLowContrast && (
                    <div className="flex justify-center pt-0.5">
                      <button
                        type="button"
                        onClick={handleAutoFixContrast}
                        className="min-h-[36px] px-3 py-1 rounded-full text-[11px] font-semibold bg-amber-500/20 text-amber-300 border border-amber-500/40 flex items-center gap-1.5"
                      >
                        <Sparkles className="w-3.5 h-3.5" strokeWidth={1.9} />
                        <span>{strings.colorModal.autoFixContrastBtn}</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* 1. Paper Parchment */}
              <section className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold" style={{color: LIQUID_GLASS.textSecondary}}>
                    {strings.colorModal.paperSection}
                  </span>
                  <span
                    className="font-mono text-[11px] px-2 py-0.5 rounded-md border"
                    style={{
                      color: LIQUID_GLASS.textMuted,
                      borderColor: LIQUID_GLASS.borderHairline,
                    }}
                  >
                    {activeColors.paperBg}
                  </span>
                </div>
                <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
                  {PAPER_PRESETS.map((preset) => {
                    const selected =
                      activeColors.paperBg.toUpperCase() === preset.hex.toUpperCase();
                    const isDarkPreset = computeRelativeLuminance(preset.hex) < 0.35;
                    return (
                      <button
                        key={preset.hex}
                        type="button"
                        onClick={() => handlePaperPick(preset.hex)}
                        title={isRtl ? preset.labelAr : preset.labelEn}
                        aria-label={isRtl ? preset.labelAr : preset.labelEn}
                        aria-pressed={selected}
                        style={{
                          backgroundColor: preset.hex,
                          borderColor: selected
                            ? LIQUID_GLASS.accent
                            : LIQUID_GLASS.borderHairline,
                          boxShadow: selected
                            ? `0 0 0 2px ${LIQUID_GLASS.accent}`
                            : undefined,
                        }}
                        className="liquid-glass-interactive min-h-[46px] rounded-2xl border flex flex-col items-center justify-center gap-0.5 px-1 py-1.5"
                      >
                        {selected && (
                          <Check
                            className={`w-3.5 h-3.5 ${
                              isDarkPreset ? 'text-white' : 'text-stone-900'
                            }`}
                            strokeWidth={2.5}
                          />
                        )}
                        <span
                          className={`text-[10px] font-semibold truncate max-w-full ${
                            isDarkPreset ? 'text-stone-100' : 'text-stone-900'
                          }`}
                        >
                          {isRtl ? preset.labelAr : preset.labelEn}
                        </span>
                      </button>
                    );
                  })}
                  <label
                    className="liquid-glass-nested liquid-glass-interactive min-h-[46px] rounded-2xl border flex flex-col items-center justify-center gap-0.5 px-1 py-1.5 cursor-pointer relative overflow-hidden"
                    style={{borderColor: LIQUID_GLASS.borderHairline}}
                  >
                    <input
                      type="color"
                      value={activeColors.paperBg}
                      onChange={(e) => handlePaperPick(e.target.value)}
                      aria-label={strings.colorModal.paperSection}
                      className="sr-only"
                    />
                    <span
                      className="w-4 h-4 rounded-full border border-white/40"
                      style={{
                        background:
                          'conic-gradient(#f43f5e, #f59e0b, #10b981, #0ea5e9, #8b5cf6, #f43f5e)',
                      }}
                    />
                    <span className="text-[10px] font-semibold" style={{color: LIQUID_GLASS.textSecondary}}>
                      {strings.colorModal.customColorLabel}
                    </span>
                  </label>
                </div>
              </section>

              {/* 2. Calligraphy Ink Theme */}
              <section className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold" style={{color: LIQUID_GLASS.textSecondary}}>
                    {strings.colorModal.inkSection}
                  </span>
                  <span
                    className="font-mono text-[11px] px-2 py-0.5 rounded-md border"
                    style={{
                      color: LIQUID_GLASS.textMuted,
                      borderColor: LIQUID_GLASS.borderHairline,
                    }}
                  >
                    {activeColors.inkColor}
                  </span>
                </div>
                <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
                  {INK_PRESETS.map((preset) => {
                    const selected =
                      activeColors.inkColor.toUpperCase() === preset.hex.toUpperCase();
                    const isDarkInk = computeRelativeLuminance(preset.hex) < 0.35;
                    return (
                      <button
                        key={preset.hex}
                        type="button"
                        onClick={() => applyCustomPatch({inkColor: preset.hex})}
                        title={isRtl ? preset.labelAr : preset.labelEn}
                        aria-label={isRtl ? preset.labelAr : preset.labelEn}
                        aria-pressed={selected}
                        style={{
                          backgroundColor: preset.hex,
                          borderColor: selected
                            ? LIQUID_GLASS.accent
                            : LIQUID_GLASS.borderHairline,
                          boxShadow: selected
                            ? `0 0 0 2px ${LIQUID_GLASS.accent}`
                            : undefined,
                        }}
                        className="liquid-glass-interactive min-h-[46px] rounded-2xl border flex flex-col items-center justify-center gap-0.5 px-1 py-1.5"
                      >
                        {selected && (
                          <Check
                            className={`w-3.5 h-3.5 ${
                              isDarkInk ? 'text-white' : 'text-stone-900'
                            }`}
                            strokeWidth={2.5}
                          />
                        )}
                        <span
                          className={`text-[10px] font-semibold truncate max-w-full ${
                            isDarkInk ? 'text-stone-100' : 'text-stone-900'
                          }`}
                        >
                          {isRtl ? preset.labelAr : preset.labelEn}
                        </span>
                      </button>
                    );
                  })}
                  <label
                    className="liquid-glass-nested liquid-glass-interactive min-h-[46px] rounded-2xl border flex flex-col items-center justify-center gap-0.5 px-1 py-1.5 cursor-pointer relative overflow-hidden"
                    style={{borderColor: LIQUID_GLASS.borderHairline}}
                  >
                    <input
                      type="color"
                      value={activeColors.inkColor}
                      onChange={(e) => applyCustomPatch({inkColor: e.target.value})}
                      aria-label={strings.colorModal.inkSection}
                      className="sr-only"
                    />
                    <span
                      className="w-4 h-4 rounded-full border border-white/40"
                      style={{
                        background:
                          'conic-gradient(#1A1611, #362115, #0F2417, #D6B86C, #E5DEC9, #1A1611)',
                      }}
                    />
                    <span className="text-[10px] font-semibold" style={{color: LIQUID_GLASS.textSecondary}}>
                      {strings.colorModal.customColorLabel}
                    </span>
                  </label>
                </div>
              </section>

              {/* 3. Highlight Color */}
              <section className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold" style={{color: LIQUID_GLASS.textSecondary}}>
                    {strings.colorModal.highlightSection}
                  </span>
                  <span
                    className="font-mono text-[11px] px-2 py-0.5 rounded-md border"
                    style={{
                      color: LIQUID_GLASS.textMuted,
                      borderColor: LIQUID_GLASS.borderHairline,
                    }}
                  >
                    {activeColors.highlightColor}
                  </span>
                </div>
                <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
                  {HIGHLIGHT_PRESETS.map((preset) => {
                    const selected =
                      activeColors.highlightColor.toUpperCase() === preset.hex.toUpperCase();
                    const isDarkPreset = computeRelativeLuminance(preset.hex) < 0.35;
                    return (
                      <button
                        key={preset.hex}
                        type="button"
                        onClick={() => applyCustomPatch({highlightColor: preset.hex})}
                        title={isRtl ? preset.labelAr : preset.labelEn}
                        aria-label={isRtl ? preset.labelAr : preset.labelEn}
                        aria-pressed={selected}
                        style={{
                          backgroundColor: preset.hex,
                          borderColor: selected
                            ? LIQUID_GLASS.accent
                            : LIQUID_GLASS.borderHairline,
                          boxShadow: selected
                            ? `0 0 0 2px ${LIQUID_GLASS.accent}`
                            : undefined,
                        }}
                        className="liquid-glass-interactive min-h-[46px] rounded-2xl border flex flex-col items-center justify-center gap-0.5 px-1 py-1.5"
                      >
                        {selected && (
                          <Check
                            className={`w-3.5 h-3.5 ${
                              isDarkPreset ? 'text-white' : 'text-stone-900'
                            }`}
                            strokeWidth={2.5}
                          />
                        )}
                        <span
                          className={`text-[10px] font-semibold truncate max-w-full ${
                            isDarkPreset ? 'text-stone-100' : 'text-stone-900'
                          }`}
                        >
                          {isRtl ? preset.labelAr : preset.labelEn}
                        </span>
                      </button>
                    );
                  })}
                  <label
                    className="liquid-glass-nested liquid-glass-interactive min-h-[46px] rounded-2xl border flex flex-col items-center justify-center gap-0.5 px-1 py-1.5 cursor-pointer relative overflow-hidden"
                    style={{borderColor: LIQUID_GLASS.borderHairline}}
                  >
                    <input
                      type="color"
                      value={activeColors.highlightColor}
                      onChange={(e) => applyCustomPatch({highlightColor: e.target.value})}
                      aria-label={strings.colorModal.highlightSection}
                      className="sr-only"
                    />
                    <span
                      className="w-4 h-4 rounded-full border border-white/40"
                      style={{
                        background:
                          'conic-gradient(#B88C34, #10B981, #0EA5E9, #8B5CF6, #F43F5E, #B88C34)',
                      }}
                    />
                    <span className="text-[10px] font-semibold" style={{color: LIQUID_GLASS.textSecondary}}>
                      {strings.colorModal.customColorLabel}
                    </span>
                  </label>
                </div>
              </section>
            </div>

            {/* Footer Actions */}
            <div
              className="relative z-10 px-5 py-3 border-t flex items-center justify-between gap-2.5"
              style={{borderColor: LIQUID_GLASS.divider}}
            >
              <button
                type="button"
                onClick={handleResetToDefault}
                style={{
                  color: LIQUID_GLASS.textSecondary,
                  borderColor: LIQUID_GLASS.borderHairline,
                }}
                className="liquid-glass-nested liquid-glass-interactive min-h-[44px] px-3.5 py-2 rounded-2xl border text-xs font-semibold flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.9} />
                <span>{strings.colorModal.resetDefaultBtn}</span>
              </button>

              <button
                type="button"
                onClick={onClose}
                style={{
                  color: LIQUID_GLASS.textPrimary,
                  borderColor: LIQUID_GLASS.accentBorder,
                }}
                className="liquid-glass-pill-active liquid-glass-interactive min-h-[44px] px-5 py-2 rounded-2xl border text-xs font-bold flex items-center gap-1.5"
              >
                <Check className="w-3.5 h-3.5" strokeWidth={2.2} />
                <span>{strings.colorModal.doneBtn}</span>
              </button>
            </div>
          </MotionSurface>
        </div>
      )}
    </AnimatePresence>
  );
});
