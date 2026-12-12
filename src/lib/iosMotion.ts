import type {Transition} from 'motion/react';
import {
  toFramerScrimTransition,
  toFramerSpring,
} from './motionEngine';

/**
 * Unified Motion React adapters backed by the centralized Motion Engine tokens.
 * Preserves existing import names across components while routing all physics
 * through src/lib/motionEngine/motionTokens.ts.
 */
export const IOS_SHEET_SPRING: Transition = toFramerSpring('panelSpring');
export const IOS_PILL_SPRING: Transition = toFramerSpring('morphSpring');
export const IOS_RADIAL_SPRING: Transition = toFramerSpring('interactiveSpring');
export const IOS_DETENT_SPRING: Transition = toFramerSpring('tactileTap');
export const IOS_TAB_PILL_SPRING: Transition = toFramerSpring('morphSpring');
export const IOS_SCRIM_TRANSITION: Transition = toFramerScrimTransition();
