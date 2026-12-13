import {Sparkles, X} from 'lucide-react';
import {AnimatePresence, motion} from 'motion/react';
import {getAppStrings, type AppStrings} from '../lib/i18n';
import {IOS_DETENT_SPRING} from '../lib/iosMotion';
import {LIQUID_GLASS} from '../lib/liquidGlass';
import type {PerformanceProfile} from '../lib/performanceProfile';
import type {ReadingMotivationSummary} from '../lib/readingMotivation';
import {GenieMotionBox} from './GenieMotion';
import {LiquidGlassSurface} from './LiquidGlassSurface';

interface Props {
  open: boolean;
  motivation: ReadingMotivationSummary;
  performanceProfile: PerformanceProfile;
  strings?: AppStrings;
  onDismiss: () => void;
}

export function MotivationalBanner({
  open,
  motivation,
  performanceProfile,
  strings = getAppStrings('ar'),
  onDismiss,
}: Props) {
  return (
    <AnimatePresence>
      {open && (
        <div
          key="motivational-dynamic-backdrop"
          dir={strings.dir}
          className="fixed inset-x-0 top-9 z-40 px-3 flex justify-center pointer-events-none"
        >
          <GenieMotionBox
            role="status"
            anchorEdge="top"
            anchorX={0.5}
            travelPx={32}
            performanceProfile={performanceProfile}
            style={{color: LIQUID_GLASS.textPrimary}}
            className="liquid-glass-frosted relative w-full max-w-[440px] rounded-[22px] border overflow-hidden pointer-events-auto"
          >
            <LiquidGlassSurface
              performanceProfile={performanceProfile}
              tier="frosted"
              cornerRadius={22}
            />
            <div className="relative z-10 px-3.5 py-2.5 flex items-start gap-2.5">
              <div
                className="liquid-glass-pill-active w-8 h-8 rounded-full border flex items-center justify-center shrink-0 mt-0.5"
                style={{color: LIQUID_GLASS.textPrimary}}
              >
                <Sparkles className="w-4 h-4" strokeWidth={1.85} />
              </div>
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="text-xs font-bold leading-snug" style={{color: LIQUID_GLASS.textPrimary}}>
                  {motivation.title}
                </div>
                <p className="text-[11px] leading-relaxed" style={{color: LIQUID_GLASS.textSecondary}}>
                  {motivation.body}
                </p>
              </div>
              <motion.button
                whileTap={{scale: 0.9}}
                transition={IOS_DETENT_SPRING}
                type="button"
                onClick={onDismiss}
                aria-label={strings.banner.dismissAria}
                style={{color: LIQUID_GLASS.textMuted}}
                className="liquid-glass-interactive w-7 h-7 rounded-full flex items-center justify-center shrink-0"
              >
                <X className="w-3.5 h-3.5" strokeWidth={1.85} />
              </motion.button>
            </div>
          </GenieMotionBox>
        </div>
      )}
    </AnimatePresence>
  );
}
