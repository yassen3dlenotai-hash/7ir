/**
 * Apple-Inspired Motion Engine Tokens & Presets for Boslah Mushaf.
 * Calibrated for snappy, springy (bouncy) UI: underdamped springs with a
 * controlled single-bounce overshoot on menus, sheets, tabs & buttons.
 * Fast and responsive — never sluggish. Strict Z-axis hierarchy is preserved.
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
  /** Direct touch / gesture release settling (springy release with light bounce) */
  interactiveSpring: {
    stiffness: 620,
    damping: 26,
    mass: 0.78,
    restDelta: 0.001,
    restSpeed: 0.005,
    clampOvershoot: false,
  },
  /** Shared-element panels, sheets & overlays opening/closing (fast pop with a single soft bounce) */
  panelSpring: {
    stiffness: 520,
    damping: 28,
    mass: 0.85,
    restDelta: 0.001,
    restSpeed: 0.005,
    clampOvershoot: false,
  },
  /** Liquid Glass shape, pill & contextual popover morphing (~140-190ms snappy bounce) */
  morphSpring: {
    stiffness: 580,
    damping: 28,
    mass: 0.8,
    restDelta: 0.001,
    restSpeed: 0.005,
    clampOvershoot: false,
  },
  /** Calm top banners, toasts, Tafsir & non-intrusive Quran overlays (tiny bounce, mostly calm) */
  gentleSettle: {
    stiffness: 460,
    damping: 34,
    mass: 0.86,
    restDelta: 0.001,
    restSpeed: 0.005,
    clampOvershoot: false,
  },
  /** Subtle micro button / icon tactile response (~90-135ms, crisp springy tap) */
  tactileTap: {
    stiffness: 760,
    damping: 32,
    mass: 0.65,
    restDelta: 0.001,
    restSpeed: 0.006,
    clampOvershoot: false,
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
  /** Signature bouncy spring curve (pop with a slight overshoot bounce) */
  springBounce: [0.175, 0.885, 0.32, 1.275] as const,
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
