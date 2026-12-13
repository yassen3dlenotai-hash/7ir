import {memo} from 'react';
import {AnimatePresence, motion} from 'motion/react';
import type {PerformanceProfile} from '../lib/performanceProfile';

interface Props {
  active: boolean;
  performanceProfile: PerformanceProfile;
}

/**
 * Premium animated Aurora / Mesh gradient rendered ONLY while Follow Recitation
 * (متابعة التلاوة) is active. Sits above the mushaf artwork and below all UI
 * chrome, so every Liquid Glass surface refracts the aurora through its
 * backdrop-filter. Deep violet, electric blue, cyan and soft pink blobs drift
 * on pure GPU `transform` animations (no filter: blur — gradients are
 * pre-softened radially). On light-tier devices the blobs render statically
 * with zero animation frames.
 */
export const RecitationAuroraBackdrop = memo(function RecitationAuroraBackdrop({
  active,
  performanceProfile,
}: Props) {
  const lite = performanceProfile === 'light';

  return (
    <AnimatePresence>
      {active && (
        <motion.div
          key="recitation-aurora"
          aria-hidden="true"
          initial={{opacity: 0}}
          animate={{opacity: 1}}
          exit={{opacity: 0}}
          transition={{duration: lite ? 0.25 : 0.6, ease: 'easeOut'}}
          className={`recite-aurora pointer-events-none fixed inset-0 z-[12] overflow-hidden${
            lite ? ' recite-aurora--lite' : ''
          }`}
        >
          <div className="aurora-blob aurora-blob--violet" />
          <div className="aurora-blob aurora-blob--blue" />
          <div className="aurora-blob aurora-blob--cyan" />
          <div className="aurora-blob aurora-blob--pink" />
          <div className="aurora-veil" />
        </motion.div>
      )}
    </AnimatePresence>
  );
});
