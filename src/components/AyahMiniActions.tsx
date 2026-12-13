import {BookmarkPlus, BookOpenText} from 'lucide-react';
import {motion} from 'motion/react';
import {getAppStrings, loadAppLanguage, type AppStrings} from '../lib/i18n';
import {IOS_DETENT_SPRING} from '../lib/iosMotion';
import {LIQUID_GLASS} from '../lib/liquidGlass';
import type {PerformanceProfile} from '../lib/performanceProfile';
import {GenieMotionBox} from './GenieMotion';
import {LiquidGlassSurface} from './LiquidGlassSurface';

interface Props {
  xPx: number;
  yPx: number;
  placement: 'above' | 'below';
  performanceProfile: PerformanceProfile;
  strings?: AppStrings;
  onSaveBookmark: () => void;
  onOpenTafsir: () => void;
}

/**
 * Ultra-compact floating micro-icons beside a long-pressed Ayah.
 * Uses a static outer positioning box so Framer/Motion animations never overwrite CSS translate(-50%, -100%).
 */
export function AyahMiniActions({
  xPx,
  yPx,
  placement,
  performanceProfile,
  strings,
  onSaveBookmark,
  onOpenTafsir,
}: Props) {
  const activeStrings = strings ?? getAppStrings(loadAppLanguage());
  const flipBelow = placement === 'below';

  return (
    <div
      data-ayah-menu="true"
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      style={{
        left: `${Math.round(xPx)}px`,
        top: `${Math.round(yPx)}px`,
        transform: flipBelow ? 'translate(-50%, 0)' : 'translate(-50%, -100%)',
      }}
      className="pointer-events-auto absolute z-30"
    >
      <GenieMotionBox
        dir="rtl"
        anchorEdge={flipBelow ? 'top' : 'bottom'}
        anchorX={0.5}
        travelPx={16}
        spoutHalfWidth={0.1}
        performanceProfile={performanceProfile}
        style={{color: LIQUID_GLASS.textPrimary}}
        className="liquid-glass-lens lg-rim-edge relative rounded-full border p-[3px] inline-flex items-center gap-[3px] overflow-hidden"
      >
        <LiquidGlassSurface
          performanceProfile={performanceProfile}
          tier="button"
          cornerRadius="pill"
        />

        <motion.button
          whileTap={{scale: 0.88}}
          transition={IOS_DETENT_SPRING}
          type="button"
          title={activeStrings.ayahActions.saveBookmark}
          aria-label={activeStrings.ayahActions.saveBookmark}
          onClick={(e) => {
            e.stopPropagation();
            onSaveBookmark();
          }}
          style={{color: LIQUID_GLASS.textPrimary}}
          className="liquid-glass-interactive relative z-10 w-[28px] h-[28px] rounded-full flex items-center justify-center"
        >
          <BookmarkPlus className="w-[14px] h-[14px]" strokeWidth={1.85} />
        </motion.button>

        <span
          aria-hidden="true"
          className="relative z-10 w-px h-3.5 shrink-0"
          style={{backgroundColor: LIQUID_GLASS.divider}}
        />

        <motion.button
          whileTap={{scale: 0.88}}
          transition={IOS_DETENT_SPRING}
          type="button"
          title={activeStrings.ayahActions.tafsirLabel}
          aria-label={activeStrings.ayahActions.tafsirLabel}
          onClick={(e) => {
            e.stopPropagation();
            onOpenTafsir();
          }}
          style={{color: LIQUID_GLASS.textPrimary}}
          className="liquid-glass-interactive relative z-10 w-[28px] h-[28px] rounded-full flex items-center justify-center"
        >
          <BookOpenText className="w-[14px] h-[14px]" strokeWidth={1.85} />
        </motion.button>
      </GenieMotionBox>
    </div>
  );
}
