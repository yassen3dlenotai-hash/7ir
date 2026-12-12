import {Pause, Play, X} from 'lucide-react';
import {AnimatePresence, motion} from 'motion/react';
import {useEffect, useRef} from 'react';
import {useMotionEngine} from '../contexts/MotionEngineContext';
import {IOS_DETENT_SPRING, IOS_TAB_PILL_SPRING} from '../lib/iosMotion';
import {getAppStrings, type AppStrings} from '../lib/i18n';
import {LIQUID_GLASS} from '../lib/liquidGlass';
import {triggerLivingGlassActionBloom} from '../lib/livingGlassEngine';
import type {PerformanceProfile} from '../lib/performanceProfile';
import {LiquidGlassSurface} from './LiquidGlassSurface';
import {MotionSurface} from './MotionSurface';

export type AutoScrollSpeed = 0.5 | 1 | 2 | 3;

export const AUTO_SCROLL_SPEED_OPTIONS: Array<{
  level: AutoScrollSpeed;
  label: string;
  pxPerSec: number;
  ariaLabel: string;
}> = [
  {level: 0.5, label: '0.5×', pxPerSec: 7.5, ariaLabel: 'سرعة التمرير البطيئة 0.5'},
  {level: 1, label: '1×', pxPerSec: 14, ariaLabel: 'سرعة التمرير 1'},
  {level: 2, label: '2×', pxPerSec: 26, ariaLabel: 'سرعة التمرير 2'},
  {level: 3, label: '3×', pxPerSec: 42, ariaLabel: 'سرعة التمرير 3'},
];

export function getAutoScrollPxPerSec(speed: AutoScrollSpeed): number {
  return (
    AUTO_SCROLL_SPEED_OPTIONS.find((opt) => opt.level === speed)?.pxPerSec ?? 14
  );
}

interface Props {
  active: boolean;
  running: boolean;
  speedLevel: AutoScrollSpeed;
  canScrollVertically: boolean;
  bottomOffsetClass?: string;
  performanceProfile: PerformanceProfile;
  strings?: AppStrings;
  onStepVerticalScroll: (deltaPx: number) => boolean; // returns false when reached bottom
  onToggleRunning: () => void;
  onChangeSpeed: (level: AutoScrollSpeed) => void;
  onClose: () => void;
}

export function AutoScrollPill({
  active,
  running,
  speedLevel,
  canScrollVertically,
  bottomOffsetClass = 'bottom-[70px]',
  performanceProfile,
  strings = getAppStrings('ar'),
  onStepVerticalScroll,
  onToggleRunning,
  onChangeSpeed,
  onClose,
}: Props) {
  const rafRef = useRef<number | null>(null);
  const lastTsRef = useRef<number | null>(null);
  const fracCarryRef = useRef<number>(0);
  const {isMotionEnabled} = useMotionEngine();

  // Store mutable refs so changing speed never restarts rAF or resets position
  const speedRef = useRef<AutoScrollSpeed>(speedLevel);
  const stepCallbackRef = useRef(onStepVerticalScroll);
  speedRef.current = speedLevel;
  stepCallbackRef.current = onStepVerticalScroll;

  useEffect(() => {
    if (!active || !running) {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
      lastTsRef.current = null;
      return;
    }

    const step = (ts: number) => {
      if (lastTsRef.current !== null) {
        const dt = Math.min(0.1, (ts - lastTsRef.current) / 1000);
        const pxPerSec = getAutoScrollPxPerSec(speedRef.current);
        const delta = pxPerSec * dt + fracCarryRef.current;
        const whole = Math.trunc(delta * 100) / 100;
        fracCarryRef.current = delta - whole;
        if (whole > 0) {
          stepCallbackRef.current(whole);
        }
      }
      lastTsRef.current = ts;
      rafRef.current = requestAnimationFrame(step);
    };

    rafRef.current = requestAnimationFrame(step);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
      lastTsRef.current = null;
    };
  }, [active, running]);

  return (
    <AnimatePresence>
      {active && (
        <div
          key="autoscroll-pill-backdrop"
          className={`fixed inset-x-0 ${bottomOffsetClass} z-40 px-2.5 flex justify-center pointer-events-none`}
        >
          <MotionSurface
            surfaceId="autoscroll-pill"
            originId="autoscroll"
            anchorEdge="bottom"
            travelPx={36}
            preset="interactiveSpring"
            cornerRadiusPx={999}
            enableDragDismiss={true}
            onRequestDismiss={onClose}
            dir={strings.dir}
            performanceProfile={performanceProfile}
            style={{color: LIQUID_GLASS.textPrimary}}
            className="liquid-glass-pill pointer-events-auto relative max-w-full rounded-full border overflow-hidden"
          >
            <LiquidGlassSurface
              performanceProfile={performanceProfile}
              tier="pill"
              cornerRadius="pill"
            />

            <div className="relative z-10 px-1.5 sm:px-2 py-1 sm:py-1.5 flex items-center gap-1 sm:gap-2 min-w-0 max-w-full">
            <motion.button
              whileTap={isMotionEnabled ? {scale: 0.9} : undefined}
              transition={IOS_DETENT_SPRING}
              type="button"
              onClick={() => {
                triggerLivingGlassActionBloom(0.95);
                onToggleRunning();
              }}
              aria-label={running ? strings.autoscroll.pauseAria : strings.autoscroll.resumeAria}
              style={{
                color: LIQUID_GLASS.textPrimary,
              }}
              className={`liquid-glass-interactive w-8 h-8 sm:w-9 sm:h-9 rounded-full border flex items-center justify-center shrink-0 ${
                running ? 'liquid-glass-pill-active' : 'liquid-glass-nested'
              }`}
            >
              {running ? (
                <Pause className="w-3.5 h-3.5" strokeWidth={2} />
              ) : (
                <Play className="w-3.5 h-3.5" strokeWidth={2} />
              )}
            </motion.button>

            <div
              dir="ltr"
              className="liquid-glass-nested flex items-center gap-0.5 p-0.5 rounded-full border min-w-0 shrink overflow-x-auto no-scrollbar"
              title={!canScrollVertically ? 'Full page visible' : undefined}
            >
              {AUTO_SCROLL_SPEED_OPTIONS.map((opt) => {
                const isSelected = speedLevel === opt.level;
                return (
                  <button
                    key={opt.level}
                    type="button"
                    onClick={() => {
                      triggerLivingGlassActionBloom(0.9);
                      onChangeSpeed(opt.level);
                    }}
                    aria-label={opt.label}
                    aria-pressed={isSelected}
                    style={{
                      color: isSelected ? LIQUID_GLASS.textPrimary : LIQUID_GLASS.textMuted,
                    }}
                    className="liquid-glass-interactive relative shrink-0 min-w-[30px] sm:min-w-[36px] h-7 px-1.5 sm:px-2 rounded-full text-[11px] font-semibold tabular-nums"
                  >
                    {isSelected && (
                      <motion.span
                        layoutId={isMotionEnabled ? 'autoscroll-speed-pill' : undefined}
                        transition={IOS_TAB_PILL_SPRING}
                        className="liquid-glass-pill-active absolute inset-0 rounded-full border"
                      />
                    )}
                    <span className="relative z-10">{opt.label}</span>
                  </button>
                );
              })}
            </div>

            <motion.button
              whileTap={isMotionEnabled ? {scale: 0.9} : undefined}
              transition={IOS_DETENT_SPRING}
              type="button"
              onClick={() => {
                triggerLivingGlassActionBloom(0.8);
                onClose();
              }}
              aria-label={strings.autoscroll.closeAria}
              style={{color: LIQUID_GLASS.textMuted}}
              className="liquid-glass-interactive w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center shrink-0"
            >
              <X className="w-3.5 h-3.5" strokeWidth={1.85} />
            </motion.button>
            </div>
          </MotionSurface>
        </div>
      )}
    </AnimatePresence>
  );
}
