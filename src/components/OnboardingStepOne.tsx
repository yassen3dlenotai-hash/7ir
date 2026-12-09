import {Check, CheckCircle2, Languages, X} from 'lucide-react';
import {motion} from 'motion/react';
import {useState} from 'react';
import {
  APP_LOCALES,
  getAppStrings,
  isSupportedAppLanguage,
  type AppLanguage,
} from '../lib/i18n';
import {IOS_SCRIM_TRANSITION, IOS_TAB_PILL_SPRING} from '../lib/iosMotion';
import {LIQUID_GLASS} from '../lib/liquidGlass';
import type {PerformanceProfile} from '../lib/performanceProfile';
import {GenieMotionBox} from './GenieMotion';
import {LiquidGlassSurface} from './LiquidGlassSurface';

interface Props {
  initialLanguage: string;
  performanceProfile: PerformanceProfile;
  onConfirm: (lang: string, countryCode?: string) => void;
  onDismiss?: () => void;
}

const LANGUAGE_CODES = Object.keys(APP_LOCALES) as AppLanguage[];

export function OnboardingStepOne({
  initialLanguage,
  performanceProfile,
  onConfirm,
  onDismiss,
}: Props) {
  const [selectedLang, setSelectedLang] = useState<AppLanguage>(() =>
    isSupportedAppLanguage(initialLanguage) ? initialLanguage : 'ar'
  );

  const strings = getAppStrings(selectedLang);

  return (
    <motion.div
      key="onboarding-language-menu-scrim"
      dir={strings.dir}
      initial={{opacity: 0}}
      animate={{opacity: 1}}
      exit={{opacity: 0}}
      transition={IOS_SCRIM_TRANSITION}
      style={{backgroundColor: LIQUID_GLASS.scrimBg}}
      className="fixed inset-0 z-90 flex items-center justify-center p-3 sm:p-6 backdrop-blur-md"
      onClick={() => onDismiss?.()}
    >
      <GenieMotionBox
        anchorEdge="bottom"
        anchorX={0.5}
        travelPx={52}
        performanceProfile={performanceProfile}
        onClick={(e) => e.stopPropagation()}
        style={{color: LIQUID_GLASS.textPrimary}}
        className="liquid-glass-frosted lg-rim-edge relative w-full max-w-lg max-h-[82dvh] rounded-[30px] border flex flex-col overflow-hidden shadow-2xl"
      >
        <LiquidGlassSurface
          performanceProfile={performanceProfile}
          tier="frosted"
          cornerRadius={30}
        />

        {/* Header */}
        <div
          className="relative z-10 flex items-center justify-between gap-3 px-5 pt-4 pb-3.5 border-b"
          style={{borderColor: LIQUID_GLASS.divider}}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="liquid-glass-nested w-10 h-10 rounded-full border flex items-center justify-center shrink-0"
              style={{
                borderColor: LIQUID_GLASS.borderHairline,
                color: LIQUID_GLASS.textPrimary,
              }}
            >
              <Languages className="w-4 h-4" strokeWidth={1.85} />
            </div>
            <div className="min-w-0">
              <h2
                className="text-sm sm:text-base font-bold truncate"
                style={{color: LIQUID_GLASS.textPrimary}}
              >
                {strings.onboarding.languageMenuTitle}
              </h2>
              <p
                className="text-[11px] sm:text-xs truncate mt-0.5"
                style={{color: LIQUID_GLASS.textMuted}}
              >
                {strings.onboarding.languageMenuSubtitle}
              </p>
            </div>
          </div>

          {onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              aria-label={strings.settings.closeAria}
              style={{color: LIQUID_GLASS.textMuted}}
              className="liquid-glass-interactive w-11 h-11 rounded-full flex items-center justify-center shrink-0"
            >
              <X className="w-4 h-4" strokeWidth={1.85} />
            </button>
          )}
        </div>

        {/* Scrollable Language List */}
        <div className="relative z-10 flex-1 min-h-0 overflow-y-auto liquid-glass-scroll px-4 sm:px-5 py-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {LANGUAGE_CODES.map((code) => {
              const locale = APP_LOCALES[code];
              const isSelected = selectedLang === code;

              return (
                <button
                  key={code}
                  type="button"
                  onClick={() => setSelectedLang(code)}
                  aria-pressed={isSelected}
                  style={{
                    color: isSelected
                      ? LIQUID_GLASS.textPrimary
                      : LIQUID_GLASS.textSecondary,
                    borderColor: isSelected
                      ? LIQUID_GLASS.accent
                      : LIQUID_GLASS.borderHairline,
                  }}
                  className={`liquid-glass-interactive relative overflow-hidden min-h-[54px] px-4 py-2.5 rounded-[18px] border text-start flex items-center justify-between gap-3 ${
                    isSelected ? '' : 'liquid-glass-nested lg-hover-surface'
                  }`}
                >
                  {isSelected && (
                    <motion.span
                      layoutId={
                        performanceProfile === 'performance'
                          ? 'onboarding-lang-pill'
                          : undefined
                      }
                      transition={IOS_TAB_PILL_SPRING}
                      className="liquid-glass-pill-active absolute inset-0 rounded-[18px]"
                    />
                  )}

                  <div className="relative z-10 min-w-0">
                    <div
                      dir={locale.dir}
                      className="text-sm font-bold truncate"
                      style={{
                        color: isSelected
                          ? LIQUID_GLASS.textPrimary
                          : LIQUID_GLASS.textPrimary,
                      }}
                    >
                      {locale.nativeName}
                    </div>
                    {locale.englishName !== locale.nativeName && (
                      <div
                        className="text-[11px] truncate mt-0.5"
                        style={{color: LIQUID_GLASS.textMuted}}
                      >
                        {locale.englishName}
                      </div>
                    )}
                  </div>

                  {isSelected && (
                    <CheckCircle2
                      className="relative z-10 w-4 h-4 shrink-0"
                      style={{color: LIQUID_GLASS.textPrimary}}
                      strokeWidth={2}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Confirm Action Bar */}
        <div
          className="relative z-10 px-4 sm:px-5 pt-3 pb-4 border-t"
          style={{borderColor: LIQUID_GLASS.divider}}
        >
          <button
            type="button"
            onClick={() => onConfirm(selectedLang)}
            style={{color: LIQUID_GLASS.textPrimary}}
            className="liquid-glass-lens lg-rim-edge-active liquid-glass-interactive relative overflow-hidden w-full min-h-[48px] px-5 py-3 rounded-full border text-sm font-bold flex items-center justify-center gap-2"
          >
            <LiquidGlassSurface
              performanceProfile={performanceProfile}
              tier="lens"
              cornerRadius="pill"
            />
            <span className="relative z-10 truncate">
              {strings.onboarding.confirmLanguageBtn}
            </span>
            <Check className="relative z-10 w-4 h-4 shrink-0" strokeWidth={2.2} />
          </button>
        </div>
      </GenieMotionBox>
    </motion.div>
  );
}
