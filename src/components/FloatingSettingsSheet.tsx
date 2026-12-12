import {
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Globe,
  Languages,
  MonitorDown,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react';
import {AnimatePresence} from 'motion/react';
import {memo, useEffect, useRef, useState} from 'react';
import {usePWAInstall} from '../hooks/usePWAInstall';
import {
  APP_LOCALES,
  getAppStrings,
  resolveTafsirPatchForLanguage,
  type AppLanguage,
  type AppStrings,
} from '../lib/i18n';
import {LIQUID_GLASS} from '../lib/liquidGlass';
import type {PerformanceProfile} from '../lib/performanceProfile';
import {publishScrollProgress, type SheetDetentState} from '../lib/motionEngine';
import {
  MUSHAF_EDITIONS,
  TRUSTED_QURAN_TRANSLATIONS,
  getTrustedTranslationById,
  toArabicIndic,
  type ReadingSettings,
} from '../types/mushaf';
import {LiquidGlassSurface} from './LiquidGlassSurface';
import {
  MotionAccordion,
  MotionStaggerGroup,
  MotionStaggerItem,
  MotionViewSwitch,
} from './MotionStagger';
import {MotionSurface} from './MotionSurface';

interface Props {
  open: boolean;
  currentPage: number;
  settings: ReadingSettings;
  performanceProfile: PerformanceProfile;
  appLanguage?: AppLanguage;
  strings?: AppStrings;
  onChangeAppLanguage?: (lang: AppLanguage) => void;
  onUpdateSettings: (patch: Partial<ReadingSettings>) => void;
  onUpdatePerformanceProfile?: (profile: PerformanceProfile) => void;
  onSetZoomLevel?: (zoom: number) => void;
  onSelectPage?: (page: number) => void;
  onRestartIntro?: () => void;
  onOpenColorCustomizer?: () => void;
  onClose: () => void;
}

type SettingsView = 'main' | 'advanced';
type AdvancedExpandedRow = 'none' | 'tafsirLang' | 'appLang';

const TAJWEED_LEGEND_RULES = [
  {id: 'madd_long', color: '#dc2626', labelAr: 'مد واجب ومتصل (٦/٥)', labelEn: 'Long Madd (6/5)'},
  {id: 'madd_medium', color: '#ea580c', labelAr: 'مد منفصل وعارض (٤/٢)', labelEn: 'Medium Madd (4/2)'},
  {id: 'madd_normal', color: '#b45309', labelAr: 'مد طبيعي وصلة (٢)', labelEn: 'Normal Madd (2)'},
  {id: 'ghunnah', color: '#15803d', labelAr: 'غنة مشددة', labelEn: 'Ghunnah'},
  {id: 'idgham_ghunnah', color: '#1d4ed8', labelAr: 'إدغام بغنة', labelEn: 'Idgham w/ Ghunnah'},
  {id: 'ikhfa', color: '#c2410c', labelAr: 'إخفاء', labelEn: 'Ikhfa'},
  {id: 'iqlab', color: '#0e7490', labelAr: 'إقلاب', labelEn: 'Iqlab'},
  {id: 'qalqalah', color: '#047857', labelAr: 'قلقلة', labelEn: 'Qalqalah'},
  {id: 'idgham_no_ghunnah', color: '#6b7280', labelAr: 'إدغام بلا غنة', labelEn: 'Idgham no Ghunnah'},
] as const;

export const FloatingSettingsSheet = memo(function FloatingSettingsSheet({
  open,
  settings,
  performanceProfile,
  appLanguage = 'ar',
  strings = getAppStrings('ar'),
  onChangeAppLanguage,
  onUpdateSettings,
  onUpdatePerformanceProfile,
  onRestartIntro,
  onClose,
}: Props) {
  const {isInstallable, isInstalled, isIOS, install} = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  const [view, setView] = useState<SettingsView>('main');
  const [advExpanded, setAdvExpanded] = useState<AdvancedExpandedRow>('none');
  const [sheetDetent, setSheetDetent] = useState<SheetDetentState>('compact');
  const scrimRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) {
      setView('main');
      setAdvExpanded('none');
      setShowIOSGuide(false);
      setSheetDetent('compact');
    }
  }, [open]);

  const isRtl = strings.dir === 'rtl';
  const fmtNum = (n: number) => (isRtl ? toArabicIndic(n) : String(n));
  const ForwardChevron = isRtl ? ChevronLeft : ChevronRight;
  const BackChevron = isRtl ? ChevronRight : ChevronLeft;

  const activeForeignTranslation = getTrustedTranslationById(settings.foreignTranslationEdition);
  const activeTafsirSummary =
    settings.tafsirLanguageMode === 'arabic'
      ? isRtl
        ? 'العربية'
        : 'Arabic'
      : activeForeignTranslation.languageNameAr;

  const showPwaInstall = !isInstalled && (isInstallable || isIOS);
  const hasSystemRows = showPwaInstall || Boolean(onRestartIntro);

  return (
    <AnimatePresence>
      {open && (
        <div
          key="settings-sheet-backdrop"
          dir={strings.dir}
          className={`fixed inset-x-0 top-0 bottom-[74px] z-35 flex items-end justify-center px-3 sm:px-4 pb-2 ${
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
            surfaceId="settings-sheet"
            originId="settings"
            anchorEdge="bottom"
            travelPx={44}
            preset="panelSpring"
            cornerRadiusPx={28}
            enableDragDismiss={true}
            enableMultiDetent={true}
            detent={sheetDetent}
            onDetentChange={setSheetDetent}
            showDragHandle={true}
            onRequestDismiss={onClose}
            scrimRef={scrimRef}
            scrimMaxOpacity={0.75}
            dir={strings.dir}
            performanceProfile={performanceProfile}
            onClick={(e) => e.stopPropagation()}
            style={{
              color: LIQUID_GLASS.textPrimary,
              height: sheetDetent === 'expanded' ? '84dvh' : undefined,
              maxHeight: sheetDetent === 'expanded' ? '88dvh' : '68dvh',
            }}
            className="liquid-glass-frosted relative z-10 w-full max-w-lg rounded-[28px] border flex flex-col overflow-hidden"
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
                {view === 'advanced' && (
                  <button
                    type="button"
                    onClick={() => {
                      setView('main');
                      setAdvExpanded('none');
                    }}
                    aria-label={strings.settings.backAria}
                    style={{
                      color: LIQUID_GLASS.textPrimary,
                      borderColor: LIQUID_GLASS.borderHairline,
                    }}
                    className="liquid-glass-nested liquid-glass-interactive w-9 h-9 rounded-full border flex items-center justify-center shrink-0"
                  >
                    <BackChevron className="w-4 h-4" strokeWidth={2} />
                  </button>
                )}
                <div className="text-sm font-bold truncate" style={{color: LIQUID_GLASS.textPrimary}}>
                  {view === 'advanced' ? strings.settings.advancedTitle : strings.settings.title}
                </div>
              </div>
            </div>

            {/* Body */}
            <div
              onScroll={(e) => {
                const el = e.currentTarget;
                publishScrollProgress(
                  'settings-scroll',
                  el.scrollTop,
                  Math.max(1, el.scrollHeight - el.clientHeight)
                );
              }}
              className="relative z-10 flex-1 overflow-y-auto liquid-glass-scroll px-5 py-4 text-xs sm:text-sm min-h-0"
            >
              <MotionViewSwitch
                viewKey={view}
                direction={view === 'advanced' ? 1 : -1}
                dir={strings.dir}
              >
              {view === 'main' ? (
                <MotionStaggerGroup className="space-y-6">
                  {/* 1. Mushaf Edition (Madinah Clean & Madinah Tajweed) */}
                  <MotionStaggerItem>
                  <section className="space-y-2.5">
                    <div className="font-bold text-xs" style={{color: LIQUID_GLASS.textSecondary}}>
                      {strings.settings.sectionMushaf}
                    </div>
                    <div className="space-y-2">
                      {MUSHAF_EDITIONS.map((edition) => {
                        const selected = settings.mushafEdition === edition.id;
                        const title =
                          edition.id === 'madinah-tajweed'
                            ? strings.settings.tajweedMushafTitle
                            : strings.settings.cleanMushafTitle;
                        const desc =
                          edition.id === 'madinah-tajweed'
                            ? strings.settings.tajweedMushafDesc
                            : strings.settings.cleanMushafDesc;

                        return (
                          <button
                            key={edition.id}
                            type="button"
                            onClick={() => onUpdateSettings({mushafEdition: edition.id})}
                            aria-pressed={selected}
                            style={{
                              borderColor: selected
                                ? LIQUID_GLASS.accent
                                : LIQUID_GLASS.borderHairline,
                              boxShadow: selected ? `0 0 0 1px ${LIQUID_GLASS.accent}` : 'none',
                            }}
                            className={`liquid-glass-nested liquid-glass-interactive w-full p-3.5 rounded-[20px] border text-start flex items-center justify-between gap-3 ${
                              selected ? 'liquid-glass-pill-active' : ''
                            }`}
                          >
                            <div className="min-w-0">
                              <div
                                className="text-xs font-bold"
                                style={{color: LIQUID_GLASS.textPrimary}}
                              >
                                {title}
                              </div>
                              <div
                                className="text-[11px] mt-0.5 leading-relaxed"
                                style={{color: LIQUID_GLASS.textMuted}}
                              >
                                {desc}
                              </div>
                            </div>
                            {selected ? (
                              <CheckCircle2
                                className="w-4 h-4 shrink-0"
                                style={{color: LIQUID_GLASS.accent}}
                                strokeWidth={2}
                              />
                            ) : (
                              <span
                                className="w-4 h-4 rounded-full border shrink-0"
                                style={{borderColor: LIQUID_GLASS.borderHairline}}
                              />
                            )}
                          </button>
                        );
                      })}

                      <MotionAccordion open={settings.mushafEdition === 'madinah-tajweed'}>
                        <div className="liquid-glass-nested p-3.5 rounded-[20px] border space-y-2.5 mt-2">
                          <div
                            className="text-[11px] font-bold flex items-center justify-between"
                            style={{color: LIQUID_GLASS.textSecondary}}
                          >
                            <span>{strings.settings.tajweedLegendTitle}</span>
                            <span className="text-[10px] font-normal opacity-70">
                              {isRtl ? 'رواية حفص عن عاصم' : 'Hafs an Asim'}
                            </span>
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 pt-0.5">
                            {TAJWEED_LEGEND_RULES.map((rule) => (
                              <div
                                key={rule.id}
                                className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl border"
                                style={{
                                  borderColor: LIQUID_GLASS.borderHairline,
                                  backgroundColor: 'rgba(255, 255, 255, 0.03)',
                                }}
                              >
                                <span
                                  className="w-2.5 h-2.5 rounded-full shrink-0 shadow-sm"
                                  style={{backgroundColor: rule.color}}
                                />
                                <span
                                  className="text-[10px] font-medium leading-tight truncate"
                                  style={{color: LIQUID_GLASS.textPrimary}}
                                >
                                  {isRtl ? rule.labelAr : rule.labelEn}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      </MotionAccordion>
                    </div>
                  </section>
                  </MotionStaggerItem>

                  {/* 3. Device Performance Mode: Strong vs Weak Device */}
                  <MotionStaggerItem>
                  <section className="space-y-2.5">
                    <div
                      className="font-bold text-xs flex items-center gap-1.5"
                      style={{color: LIQUID_GLASS.textSecondary}}
                    >
                      <Cpu className="w-3.5 h-3.5" strokeWidth={1.85} />
                      <span>{strings.settings.sectionDevice}</span>
                    </div>
                    <div className="liquid-glass-nested p-1 rounded-[20px] border grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => onUpdatePerformanceProfile?.('performance')}
                        style={{
                          color:
                            performanceProfile === 'performance'
                              ? LIQUID_GLASS.textPrimary
                              : LIQUID_GLASS.textMuted,
                        }}
                        className={`liquid-glass-interactive relative py-2.5 px-3 rounded-2xl border text-xs font-semibold text-center ${
                          performanceProfile === 'performance'
                            ? 'liquid-glass-pill-active'
                            : 'border-transparent'
                        }`}
                      >
                        <div className="font-bold">{strings.settings.deviceStrong}</div>
                        <div className="text-[10px] opacity-75 mt-0.5">
                          {strings.settings.deviceStrongDesc}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdatePerformanceProfile?.('light')}
                        style={{
                          color:
                            performanceProfile === 'light'
                              ? LIQUID_GLASS.textPrimary
                              : LIQUID_GLASS.textMuted,
                        }}
                        className={`liquid-glass-interactive relative py-2.5 px-3 rounded-2xl border text-xs font-semibold text-center ${
                          performanceProfile === 'light'
                            ? 'liquid-glass-pill-active'
                            : 'border-transparent'
                        }`}
                      >
                        <div className="font-bold">{strings.settings.deviceWeak}</div>
                        <div className="text-[10px] opacity-75 mt-0.5">
                          {strings.settings.deviceWeakDesc}
                        </div>
                      </button>
                    </div>
                  </section>
                  </MotionStaggerItem>



                  {/* Advanced Settings Entry */}
                  <MotionStaggerItem>
                  <section className="pt-1 pb-2 space-y-2.5">
                    <button
                      type="button"
                      onClick={() => setView('advanced')}
                      style={{
                        color: LIQUID_GLASS.textPrimary,
                        borderColor: LIQUID_GLASS.borderHairline,
                      }}
                      className="liquid-glass-nested liquid-glass-interactive w-full min-h-[52px] px-4 py-3 rounded-[20px] border flex items-center justify-between gap-3"
                    >
                      <span className="flex items-center gap-2.5 text-xs font-bold">
                        <SlidersHorizontal className="w-4 h-4 shrink-0" strokeWidth={1.85} />
                        <span>{strings.settings.advancedBtn}</span>
                      </span>
                      <ForwardChevron
                        className="w-4 h-4 shrink-0"
                        style={{color: LIQUID_GLASS.textMuted}}
                        strokeWidth={2}
                      />
                    </button>
                  </section>
                  </MotionStaggerItem>
                </MotionStaggerGroup>
              ) : (
                /* Advanced View ("المتقدم") — grouped hairline-divided layout in Liquid Glass styling */
                <MotionStaggerGroup className="space-y-5 pb-2">
                  {/* Group 1: Quran & Tafsir */}
                  <MotionStaggerItem>
                  <section className="space-y-2">
                    <div
                      className="px-1.5 text-[11px] font-semibold"
                      style={{color: LIQUID_GLASS.textMuted}}
                    >
                      {strings.settings.advGroupQuran}
                    </div>
                    <div
                      className="liquid-glass-nested rounded-[22px] border overflow-hidden divide-y"
                      style={{borderColor: LIQUID_GLASS.borderHairline}}
                    >


                      {/* Row: Tafsir & Translation Language */}
                      <div style={{borderColor: LIQUID_GLASS.divider}}>
                        <button
                          type="button"
                          onClick={() =>
                            setAdvExpanded((cur) => (cur === 'tafsirLang' ? 'none' : 'tafsirLang'))
                          }
                          aria-expanded={advExpanded === 'tafsirLang'}
                          className="lg-hover-surface w-full min-h-[52px] px-4 py-3 flex items-center justify-between gap-3"
                        >
                          <span className="flex items-center gap-3 min-w-0">
                            <Languages
                              className="w-4 h-4 shrink-0"
                              style={{color: LIQUID_GLASS.textSecondary}}
                              strokeWidth={1.85}
                            />
                            <span
                              className="text-xs font-semibold truncate"
                              style={{color: LIQUID_GLASS.textPrimary}}
                            >
                              {strings.settings.advTafsirLangRow}
                            </span>
                          </span>
                          <span className="flex items-center gap-2 shrink-0 max-w-[46%]">
                            <span
                              className="text-xs truncate"
                              style={{color: LIQUID_GLASS.textMuted}}
                            >
                              {activeTafsirSummary}
                            </span>
                            {advExpanded === 'tafsirLang' ? (
                              <ChevronDown
                                className="w-4 h-4 shrink-0"
                                style={{color: LIQUID_GLASS.textMuted}}
                                strokeWidth={1.9}
                              />
                            ) : (
                              <ForwardChevron
                                className="w-4 h-4 shrink-0"
                                style={{color: LIQUID_GLASS.textMuted}}
                                strokeWidth={1.9}
                              />
                            )}
                          </span>
                        </button>

                        <MotionAccordion open={advExpanded === 'tafsirLang'}>
                          <div
                            className="px-3.5 pb-3.5 pt-2.5 space-y-2.5 border-t"
                            style={{borderColor: LIQUID_GLASS.divider}}
                          >
                            <div className="liquid-glass-nested p-1 rounded-[18px] border grid grid-cols-2 gap-1.5">
                              <button
                                type="button"
                                onClick={() => onUpdateSettings({tafsirLanguageMode: 'arabic'})}
                                style={{
                                  color:
                                    settings.tafsirLanguageMode === 'arabic'
                                      ? LIQUID_GLASS.textPrimary
                                      : LIQUID_GLASS.textMuted,
                                }}
                                className={`liquid-glass-interactive py-2 px-3 rounded-2xl border text-xs font-semibold text-center ${
                                  settings.tafsirLanguageMode === 'arabic'
                                    ? 'liquid-glass-pill-active'
                                    : 'border-transparent'
                                }`}
                              >
                                {strings.settings.tafsirArabicBtn}
                              </button>
                              <button
                                type="button"
                                onClick={() => onUpdateSettings({tafsirLanguageMode: 'foreign'})}
                                style={{
                                  color:
                                    settings.tafsirLanguageMode === 'foreign'
                                      ? LIQUID_GLASS.textPrimary
                                      : LIQUID_GLASS.textMuted,
                                }}
                                className={`liquid-glass-interactive py-2 px-3 rounded-2xl border text-xs font-semibold text-center ${
                                  settings.tafsirLanguageMode === 'foreign'
                                    ? 'liquid-glass-pill-active'
                                    : 'border-transparent'
                                }`}
                              >
                                {strings.settings.tafsirForeignBtn}
                              </button>
                            </div>

                            <MotionAccordion open={settings.tafsirLanguageMode === 'foreign'}>
                              <div className="space-y-1.5">
                                <div
                                  className="text-[11px] px-1"
                                  style={{color: LIQUID_GLASS.textMuted}}
                                >
                                  {strings.settings.tafsirForeignHint}
                                </div>
                                <div className="max-h-48 overflow-y-auto liquid-glass-scroll space-y-1 pr-0.5">
                                  {TRUSTED_QURAN_TRANSLATIONS.map((tr) => {
                                    const selected =
                                      settings.foreignTranslationEdition === tr.identifier;
                                    return (
                                      <button
                                        key={tr.identifier}
                                        type="button"
                                        onClick={() =>
                                          onUpdateSettings({
                                            tafsirLanguageMode: 'foreign',
                                            foreignTranslationEdition: tr.identifier,
                                          })
                                        }
                                        style={{
                                          color: selected
                                            ? LIQUID_GLASS.textPrimary
                                            : LIQUID_GLASS.textSecondary,
                                          borderColor: selected
                                            ? LIQUID_GLASS.accent
                                            : 'transparent',
                                        }}
                                        className={`liquid-glass-interactive w-full px-3 py-2 rounded-xl border text-start flex items-center justify-between gap-2 ${
                                          selected ? 'liquid-glass-pill-active' : 'lg-hover-surface'
                                        }`}
                                      >
                                        <div className="min-w-0">
                                          <div className="text-xs font-semibold truncate">
                                            {tr.languageNameAr}
                                          </div>
                                          <div
                                            className="text-[10.5px] truncate"
                                            style={{color: LIQUID_GLASS.textMuted}}
                                          >
                                            {tr.translatorAr}
                                          </div>
                                        </div>
                                        {selected && (
                                          <CheckCircle2
                                            className="w-4 h-4 shrink-0"
                                            style={{color: LIQUID_GLASS.textPrimary}}
                                            strokeWidth={2}
                                          />
                                        )}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            </MotionAccordion>
                          </div>
                        </MotionAccordion>
                      </div>
                    </div>
                  </section>
                  </MotionStaggerItem>

                  {/* Group 2: App Appearance */}
                  <MotionStaggerItem>
                  <section className="space-y-2">
                    <div
                      className="px-1.5 text-[11px] font-semibold"
                      style={{color: LIQUID_GLASS.textMuted}}
                    >
                      {strings.settings.advGroupApp}
                    </div>
                    <div
                      className="liquid-glass-nested rounded-[22px] border overflow-hidden divide-y"
                      style={{borderColor: LIQUID_GLASS.borderHairline}}
                    >
                      {/* Row: App Language */}
                      <div style={{borderColor: LIQUID_GLASS.divider}}>
                        <button
                          type="button"
                          onClick={() =>
                            setAdvExpanded((cur) => (cur === 'appLang' ? 'none' : 'appLang'))
                          }
                          aria-expanded={advExpanded === 'appLang'}
                          className="lg-hover-surface w-full min-h-[52px] px-4 py-3 flex items-center justify-between gap-3"
                        >
                          <span className="flex items-center gap-3 min-w-0">
                            <Globe
                              className="w-4 h-4 shrink-0"
                              style={{color: LIQUID_GLASS.textSecondary}}
                              strokeWidth={1.85}
                            />
                            <span
                              className="text-xs font-semibold truncate"
                              style={{color: LIQUID_GLASS.textPrimary}}
                            >
                              {strings.settings.advAppLangRow}
                            </span>
                          </span>
                          <span className="flex items-center gap-2 shrink-0">
                            <span className="text-xs" style={{color: LIQUID_GLASS.textMuted}}>
                              {strings.nativeName}
                            </span>
                            {advExpanded === 'appLang' ? (
                              <ChevronDown
                                className="w-4 h-4"
                                style={{color: LIQUID_GLASS.textMuted}}
                                strokeWidth={1.9}
                              />
                            ) : (
                              <ForwardChevron
                                className="w-4 h-4"
                                style={{color: LIQUID_GLASS.textMuted}}
                                strokeWidth={1.9}
                              />
                            )}
                          </span>
                        </button>

                        <MotionAccordion open={advExpanded === 'appLang'}>
                          <div
                            className="p-2.5 grid grid-cols-2 sm:grid-cols-3 gap-1.5 border-t"
                            style={{borderColor: LIQUID_GLASS.divider}}
                          >
                            {(Object.keys(APP_LOCALES) as AppLanguage[]).map((code) => {
                              const loc = APP_LOCALES[code];
                              const selected = appLanguage === code;
                              return (
                                <button
                                  key={code}
                                  type="button"
                                  onClick={() => {
                                    onChangeAppLanguage?.(code);
                                    onUpdateSettings(resolveTafsirPatchForLanguage(code));
                                  }}
                                  style={{
                                    color: selected
                                      ? LIQUID_GLASS.textPrimary
                                      : LIQUID_GLASS.textMuted,
                                    borderColor: selected ? LIQUID_GLASS.accent : 'transparent',
                                  }}
                                  className={`liquid-glass-interactive px-2.5 py-2 rounded-xl border text-xs font-semibold truncate ${
                                    selected ? 'liquid-glass-pill-active' : 'lg-hover-surface'
                                  }`}
                                >
                                  {loc.nativeName}
                                </button>
                              );
                            })}
                          </div>
                        </MotionAccordion>
                      </div>
                    </div>
                  </section>
                  </MotionStaggerItem>

                  {/* Group 3: App & System */}
                  {hasSystemRows && (
                    <MotionStaggerItem>
                    <section className="space-y-2">
                      <div
                        className="px-1.5 text-[11px] font-semibold"
                        style={{color: LIQUID_GLASS.textMuted}}
                      >
                        {strings.settings.advGroupSystem}
                      </div>
                      <div
                        className="liquid-glass-nested rounded-[22px] border overflow-hidden divide-y"
                        style={{borderColor: LIQUID_GLASS.borderHairline}}
                      >
                        {showPwaInstall && (
                          <div style={{borderColor: LIQUID_GLASS.divider}}>
                            <button
                              type="button"
                              onClick={() => {
                                if (isInstallable) void install();
                                else setShowIOSGuide((v) => !v);
                              }}
                              className="lg-hover-surface w-full min-h-[52px] px-4 py-3 flex items-center justify-between gap-3"
                            >
                              <span className="flex items-center gap-3 min-w-0">
                                <MonitorDown
                                  className="w-4 h-4 shrink-0"
                                  style={{color: LIQUID_GLASS.textSecondary}}
                                  strokeWidth={1.85}
                                />
                                <span
                                  className="text-xs font-semibold truncate"
                                  style={{color: LIQUID_GLASS.textPrimary}}
                                >
                                  {strings.settings.installPwaBtn}
                                </span>
                              </span>
                              <ForwardChevron
                                className="w-4 h-4 shrink-0"
                                style={{color: LIQUID_GLASS.textMuted}}
                                strokeWidth={1.9}
                              />
                            </button>
                            <MotionAccordion open={showIOSGuide}>
                              <p
                                className="text-[11px] leading-relaxed px-4 py-2.5 border-t"
                                style={{
                                  color: LIQUID_GLASS.textMuted,
                                  borderColor: LIQUID_GLASS.divider,
                                }}
                              >
                                في متصفح Safari على iPhone/iPad: اضغط زر المشاركة ثم اختر «إضافة إلى الشاشة الرئيسية».
                              </p>
                            </MotionAccordion>
                          </div>
                        )}

                        {onRestartIntro && (
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onRestartIntro();
                            }}
                            style={{borderColor: LIQUID_GLASS.divider}}
                            className="lg-hover-surface w-full min-h-[52px] px-4 py-3 flex items-center justify-between gap-3"
                          >
                            <span className="flex items-center gap-3 min-w-0">
                              <RotateCcw
                                className="w-4 h-4 shrink-0"
                                style={{color: LIQUID_GLASS.textSecondary}}
                                strokeWidth={1.85}
                              />
                              <span
                                className="text-xs font-semibold truncate"
                                style={{color: LIQUID_GLASS.textPrimary}}
                              >
                                {strings.settings.restartIntroBtn}
                              </span>
                            </span>
                            <ForwardChevron
                              className="w-4 h-4 shrink-0"
                              style={{color: LIQUID_GLASS.textMuted}}
                              strokeWidth={1.9}
                            />
                          </button>
                        )}
                      </div>
                    </section>
                    </MotionStaggerItem>
                  )}
                </MotionStaggerGroup>
              )}
              </MotionViewSwitch>
            </div>
          </MotionSurface>
        </div>
      )}
    </AnimatePresence>
  );
});
