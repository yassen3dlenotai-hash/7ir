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
  /** Direct touch / gesture release settling (snappy iOS/macOS elastic settle) */
  interactiveSpring: {
    stiffness: 490,
    damping: 29,
    mass: 0.85,
    restDelta: 0.001,
    restSpeed: 0.005,
    clampOvershoot: false,
  },
  /** Shared-element panels, sheets & overlays opening/closing (fast, springy iOS/macOS physics) */
  panelSpring: {
    stiffness: 430,
    damping: 27,
    mass: 0.88,
    restDelta: 0.001,
    restSpeed: 0.005,
    clampOvershoot: false,
  },
  /** Liquid Glass shape, pill & contextual popover morphing */
  morphSpring: {
    stiffness: 470,
    damping: 28,
    mass: 0.85,
    restDelta: 0.001,
    restSpeed: 0.005,
    clampOvershoot: false,
  },
  /** Top banners, toasts, Tafsir & non-intrusive Quran overlays */
  gentleSettle: {
    stiffness: 390,
    damping: 28,
    mass: 0.90,
    restDelta: 0.001,
    restSpeed: 0.005,
    clampOvershoot: false,
  },
  /** Micro button / icon tactile response */
  tactileTap: {
    stiffness: 580,
    damping: 28,
    mass: 0.72,
    restDelta: 0.001,
    restSpeed: 0.006,
    clampOvershoot: false,
  },
  /** Drag dismissal / momentum deceleration tail */
  decelerationSpring: {
    stiffness: 380,
    damping: 32,
    mass: 0.92,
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
  /** Signature fast elastic iOS/macOS spring curve */
  springBounce: [0.175, 0.885, 0.32, 1.18] as const,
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
