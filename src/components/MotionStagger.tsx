import {AnimatePresence, motion} from 'motion/react';
import type {ReactNode} from 'react';
import {useMotionEngine} from '../contexts/MotionEngineContext';
import {
  MOTION_EASINGS,
  MOTION_TIMING,
  toFramerSpring,
} from '../lib/motionEngine';

/**
 * Calm staggered container & item choreography (Strong Mode only).
 * Automatically bypassed in Weak Mode ('light') and prefers-reduced-motion.
 */
export function MotionStaggerGroup({
  children,
  className,
  staggerMs = MOTION_TIMING.staggerStepMs,
}: {
  children: ReactNode;
  className?: string;
  staggerMs?: number;
}) {
  const {isMotionEnabled} = useMotionEngine();

  if (!isMotionEnabled) {
    return <div className={className}>{children}</div>;
  }

  const staggerSec = Math.min(0.028, Math.max(0.012, staggerMs / 1000));

  return (
    <motion.div
      className={className}
      initial="hidden"
      animate="visible"
      exit="exit"
      variants={{
        hidden: {},
        visible: {
          transition: {
            staggerChildren: staggerSec,
            delayChildren: 0.01,
          },
        },
        exit: {
          transition: {
            staggerChildren: staggerSec * 0.35,
            staggerDirection: -1,
          },
        },
      }}
    >
      {children}
    </motion.div>
  );
}

export function MotionStaggerItem({
  children,
  className,
  offsetY = 8,
}: {
  children: ReactNode;
  className?: string;
  offsetY?: number;
}) {
  const {isMotionEnabled} = useMotionEngine();

  if (!isMotionEnabled) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      className={className}
      style={{contain: 'layout style'}}
      variants={{
        hidden: {opacity: 0, y: offsetY, scale: 0.985},
        visible: {
          opacity: 1,
          y: 0,
          scale: 1,
          transition: toFramerSpring('interactiveSpring'),
        },
        exit: {
          opacity: 0,
          y: offsetY * 0.35,
          transition: {
            duration: MOTION_TIMING.microMs / 1000,
            ease: MOTION_EASINGS.smoothEaseIn,
          },
        },
      }}
    >
      {children}
    </motion.div>
  );
}

/**
 * Smooth spring-driven accordion expand/collapse for settings disclosures & hints.
 * Eliminates abrupt pop-in/out while leaving Weak Mode instant.
 */
export function MotionAccordion({
  open,
  children,
  className,
}: {
  open: boolean;
  children: ReactNode;
  className?: string;
}) {
  const {motionMode} = useMotionEngine();

  if (motionMode === 'light') {
    return open ? <div className={className}>{children}</div> : null;
  }

  if (motionMode === 'reduced') {
    return open ? (
      <motion.div
        initial={{opacity: 0}}
        animate={{opacity: 1}}
        exit={{opacity: 0}}
        transition={{duration: 0.14}}
        className={className}
      >
        {children}
      </motion.div>
    ) : null;
  }

  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.div
          initial={{height: 0, opacity: 0}}
          animate={{height: 'auto', opacity: 1}}
          exit={{height: 0, opacity: 0}}
          transition={toFramerSpring('panelSpring')}
          style={{overflow: 'hidden'}}
          className={className}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/**
 * RTL-aware sub-view / tab switcher transition so view swaps glide naturally
 * rather than cutting abruptly.
 */
export function MotionViewSwitch({
  viewKey,
  direction = 1,
  dir = 'rtl',
  children,
  className,
}: {
  viewKey: string;
  direction?: 1 | -1;
  dir?: 'rtl' | 'ltr';
  children: ReactNode;
  className?: string;
}) {
  const {motionMode} = useMotionEngine();

  if (motionMode === 'light') {
    return <div className={className}>{children}</div>;
  }

  if (motionMode === 'reduced') {
    return (
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={viewKey}
          initial={{opacity: 0}}
          animate={{opacity: 1}}
          exit={{opacity: 0}}
          transition={{duration: 0.14}}
          className={className}
        >
          {children}
        </motion.div>
      </AnimatePresence>
    );
  }

  const rtlFactor = dir === 'rtl' ? -1 : 1;
  const enterX = 14 * direction * rtlFactor;

  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={viewKey}
        initial={{opacity: 0, x: enterX, scale: 0.985}}
        animate={{
          opacity: 1,
          x: 0,
          scale: 1,
          transition: toFramerSpring('morphSpring'),
        }}
        exit={{
          opacity: 0,
          x: -enterX * 0.65,
          scale: 0.985,
          transition: {
            duration: MOTION_TIMING.microMs / 1000,
            ease: MOTION_EASINGS.smoothEaseIn,
          },
        }}
        className={className}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}
