/**
 * Apple-Inspired Motion Engine Tokens & Presets for Boslah Mushaf.
 * Calibrated for calm, dignified Quran reading: natural spring acceleration,
 * controlled settling, zero flashy entertainment bounce, and strict Z-axis hierarchy.
 */

export interface SpringPhysicsConfig {
  stiffness: number;
  damping: number;
  mass: number;
  /** Position precision threshold to consider spring settled */
  restDelta?: number;
  /** Velocity precision threshold to consider spring settled */
  restSpeed?: number;
  /** Optional ceiling to avoid exaggerated bounce on calm UI */
  clampOvershoot?: boolean;
}

export type MotionPresetName =
  | 'interactiveSpring'
  | 'panelSpring'
  | 'morphSpring'
  | 'gentleSettle'
  | 'tactileTap'
  | 'decelerationSpring';

export const MOTION_SPRINGS: Record<MotionPresetName, SpringPhysicsConfig> = {
  /** Direct touch / gesture release settling */
  interactiveSpring: {
    stiffness: 620,
    damping: 42,
    mass: 0.78,
    restDelta: 0.001,
    restSpeed: 0.005,
    clampOvershoot: true,
  },
  /** Shared-element panels, sheets & overlays opening/closing (~180-230ms crisp settle) */
  panelSpring: {
    stiffness: 520,
    damping: 40,
    mass: 0.85,
    restDelta: 0.001,
    restSpeed: 0.005,
    clampOvershoot: true,
  },
  /** Liquid Glass shape, pill & contextual popover morphing (~140-190ms) */
  morphSpring: {
    stiffness: 580,
    damping: 40,
    mass: 0.8,
    restDelta: 0.001,
    restSpeed: 0.005,
    clampOvershoot: true,
  },
  /** Calm top banners, toasts, Tafsir & non-intrusive Quran overlays */
  gentleSettle: {
    stiffness: 460,
    damping: 38,
    mass: 0.86,
    restDelta: 0.001,
    restSpeed: 0.005,
    clampOvershoot: true,
  },
  /** Subtle micro button / icon tactile response (~90-135ms) */
  tactileTap: {
    stiffness: 760,
    damping: 44,
    mass: 0.65,
    restDelta: 0.001,
    restSpeed: 0.006,
    clampOvershoot: true,
  },
  /** Drag dismissal / momentum deceleration tail */
  decelerationSpring: {
    stiffness: 420,
    damping: 38,
    mass: 0.88,
    restDelta: 0.001,
    restSpeed: 0.005,
    clampOvershoot: true,
  },
};

export const MOTION_TIMING = {
  microMs: 110,
  feedbackMs: 130,
  smallPanelMs: 170,
  menuMs: 190,
  modalMs: 225,
  largeViewMs: 260,
  staggerStepMs: 16,
  staggerMaxCapMs: 80,
} as const;

export const MOTION_EASINGS = {
  smoothEaseOut: [0.16, 1, 0.3, 1] as const,
  smoothEaseIn: [0.32, 0, 0.67, 1] as const,
  easeInOut: [0.42, 0, 0.2, 1] as const,
  deceleration: [0.0, 0.0, 0.2, 1] as const,
};

/**
 * Spatial Z-Axis Hierarchy:
 * Background -> Mushaf -> Floating Controls -> Glass Panels -> Modal -> Active Interaction
 */
export const MOTION_LAYERS = {
  background: 0,
  mushaf: 10,
  floatingControls: 35,
  glassPanels: 45,
  modal: 60,
  activeInteraction: 80,
} as const;

/** Framing/MotionReact compatible transition adapters derived from central tokens */
export function toFramerSpring(preset: MotionPresetName) {
  const cfg = MOTION_SPRINGS[preset];
  return {
    type: 'spring' as const,
    stiffness: cfg.stiffness,
    damping: cfg.damping,
    mass: cfg.mass,
  };
}

export function toFramerScrimTransition() {
  return {
    duration: MOTION_TIMING.smallPanelMs / 1000,
    ease: MOTION_EASINGS.smoothEaseOut,
  };
}
