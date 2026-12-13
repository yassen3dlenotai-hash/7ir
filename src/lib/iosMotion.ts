import type {Transition} from 'motion/react';

/**
 * Apple iOS 26 / 27 Liquid Glass Fluid Spring Presets.
 * Executed on the GPU compositor via transform & opacity; automatically bypassed
 * when <MotionConfig reducedMotion="always" /> is active in Light Mode.
 */

export const IOS_SHEET_SPRING: Transition = {
  type: 'spring',
  stiffness: 420,
  damping: 34,
  mass: 0.9,
};

export const IOS_PILL_SPRING: Transition = {
  type: 'spring',
  stiffness: 480,
  damping: 32,
  mass: 0.8,
};

export const IOS_RADIAL_SPRING: Transition = {
  type: 'spring',
  stiffness: 520,
  damping: 30,
  mass: 0.76,
};

export const IOS_DETENT_SPRING: Transition = {
  type: 'spring',
  stiffness: 620,
  damping: 28,
  mass: 0.7,
};

export const IOS_TAB_PILL_SPRING: Transition = {
  type: 'spring',
  stiffness: 500,
  damping: 36,
};

export const IOS_SCRIM_TRANSITION: Transition = {
  duration: 0.22,
  ease: [0.22, 1, 0.36, 1],
};
