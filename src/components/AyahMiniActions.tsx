import {
  BookmarkPlus,
  BookOpenText,
  Copy,
} from 'lucide-react';
import {motion} from 'motion/react';
import {useMotionEngine} from '../contexts/MotionEngineContext';
import {getAppStrings, loadAppLanguage, type AppStrings} from '../lib/i18n';
import {IOS_DETENT_SPRING} from '../lib/iosMotion';
import {LIQUID_GLASS} from '../lib/liquidGlass';
import type {PerformanceProfile} from '../lib/performanceProfile';
import {LiquidGlassSurface} from './LiquidGlassSurface';
import {MotionSurface} from './MotionSurface';

interface Props {
  xPx: number;
  yPx: number;
  placement: 'above' | 'below';
  performanceProfile: PerformanceProfile;
  strings?: AppStrings;
  onSaveBookmark: () => void;
  onOpenTafsir: () => void;
  onCopyAyah?: () => void;
}

/**
 * Compact floating Liquid Glass Ayah context menu anchored near the selected Ayah.
 * Preserves full visibility of the highlighted Ayah while exposing instant actions:
 * Copy Ayah, Save Bookmark, and Open Tafsir/Word Meanings.
 */
export function AyahMiniActions({
  xPx,
  yPx,
  placement,
  performanceProfile,
  strings,
  onSaveBookmark,
  onOpenTafsir,
  onCopyAyah,
}: Props) {
  const activeStrings = strings ?? getAppStrings(loadAppLanguage());
  const flipBelow = placement === 'below';
  const {isMotionEnabled} = useMotionEngine();

  const actions = [
    onCopyAyah
      ? {
          id: 'copy',
          label: activeStrings.ayahActions.copyAyah,
          icon: Copy,
          onPress: onCopyAyah,
        }
      : null,
    {
      id: 'bookmark',
      label: activeStrings.ayahActions.saveBookmark,
      icon: BookmarkPlus,
      onPress: onSaveBookmark,
    },
    {
      id: 'tafsir',
      label: activeStrings.ayahActions.tafsirLabel,
      icon: BookOpenText,
      onPress: onOpenTafsir,
    },
  ].filter((a): a is NonNullable<typeof a> => Boolean(a));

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
      <MotionSurface
        surfaceId="ayah-mini-actions"
        dir={activeStrings.dir}
        anchorEdge={flipBelow ? 'top' : 'bottom'}
        anchorX={0.5}
        travelPx={12}
        preset="tactileTap"
        cornerRadiusPx={999}
        performanceProfile={performanceProfile}
        style={{color: LIQUID_GLASS.textPrimary}}
        className="liquid-glass-lens relative rounded-full border p-[3px] inline-flex items-center gap-[2px] overflow-hidden shadow-lg"
      >
        <LiquidGlassSurface
          performanceProfile={performanceProfile}
          tier="button"
          cornerRadius="pill"
        />

        {actions.map((action, idx) => {
          const Icon = action.icon;
          return (
            <div key={action.id} className="relative z-10 inline-flex items-center">
              {idx > 0 && (
                <span
                  aria-hidden="true"
                  className="w-px h-4 shrink-0 mx-[1px]"
                  style={{backgroundColor: LIQUID_GLASS.divider}}
                />
              )}
              <motion.button
                whileTap={isMotionEnabled ? {scale: 0.88} : undefined}
                transition={IOS_DETENT_SPRING}
                type="button"
                title={action.label}
                aria-label={action.label}
                onClick={(e) => {
                  e.stopPropagation();
                  action.onPress();
                }}
                style={{color: LIQUID_GLASS.textPrimary}}
                className="liquid-glass-interactive w-[38px] h-[38px] rounded-full flex items-center justify-center"
              >
                <Icon className="w-[15px] h-[15px]" strokeWidth={1.85} />
              </motion.button>
            </div>
          );
        })}
      </MotionSurface>
    </div>
  );
}
