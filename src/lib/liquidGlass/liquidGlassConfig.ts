/**
 * Centralized Configuration & Per-Tier Calibration for the Apple-inspired Liquid Glass System.
 * Applies exclusively in Strong Device Mode (performanceProfile === 'performance').
 * Weak Device Mode (light) never invokes this module or any refraction/blur/shadow effects.
 */

export type LiquidGlassSurfaceType = 'squircle' | 'lip' | 'pill' | 'lens' | 'chamfer';

export type LiquidGlassTier =
  | 'pill'      // Navigation capsules (Bottom Dock, Auto-Scroll Pill, Mic Player)
  | 'lens'      // Compact floating controls & draggable optical lens
  | 'frosted'   // Large floating sheets (Settings, Bookmarks, Search, Tafsir)
  | 'button'    // Small interactive buttons & switches
  | 'control'   // Slider beds, segmented controls
  | 'overlay';  // Overlays sitting directly above Quran calligraphy (max readability)

export interface LiquidGlassTierPreset {
  /** Base Snell displacement strength in px before thickness multiplier */
  refractionStrength: number;
  /** Default bezel rim width as ratio of min(width, height) clamped by min/max px */
  bezelRatio: number;
  minBezelPx: number;
  maxBezelPx: number;
  /** Optical thickness multiplier */
  glassThickness: number;
  /** Directional specular rim opacity (0..1.5) */
  specularOpacity: number;
  /** Subtle tint saturation along specular reflections (0..1, 0 = pure crystal) */
  specularSaturation: number;
  /** Translucent background wash opacity (dark / light) */
  surfaceOpacityDark: number;
  surfaceOpacityLight: number;
  /** Subtle controlled backdrop softening in px (0 = razor sharp optical crystal) */
  blurRadius: number;
  /** Central optical magnification factor (0 = flat center, >0 = subtle convex lens) */
  magnify: number;
  /** Smooth UI transition speed in ms */
  transitionDurationMs: number;
  /** Frosted mip-softening blend ratio (0..1) */
  frostedMix: number;
  /** Default mathematical surface cross-section */
  defaultSurfaceType: LiquidGlassSurfaceType;
}

export interface LiquidGlassCentralConfig {
  refractionStrength: number;
  bezelWidth: number;
  glassThickness: number;
  specularOpacity: number;
  specularSaturation: number;
  surfaceOpacity: number;
  blurRadius: number;
  transitionDurationMs: number;
}

export const LIQUID_GLASS_DEFAULTS: LiquidGlassCentralConfig = {
  refractionStrength: 20,
  bezelWidth: 26,
  glassThickness: 1.2,
  specularOpacity: 0.85,
  specularSaturation: 0.25,
  surfaceOpacity: 0.14,
  blurRadius: 1.2,
  transitionDurationMs: 240,
};

export const LIQUID_GLASS_TIER_PRESETS: Record<LiquidGlassTier, LiquidGlassTierPreset> = {
  pill: {
    refractionStrength: 24,
    bezelRatio: 0.44,
    minBezelPx: 14,
    maxBezelPx: 28,
    glassThickness: 1.22,
    specularOpacity: 0.92,
    specularSaturation: 0.2,
    surfaceOpacityDark: 0.12,
    surfaceOpacityLight: 0.08,
    blurRadius: 0.0,
    magnify: 0.28,
    transitionDurationMs: 220,
    frostedMix: 0.03,
    defaultSurfaceType: 'squircle',
  },
  lens: {
    refractionStrength: 26,
    bezelRatio: 0.48,
    minBezelPx: 14,
    maxBezelPx: 30,
    glassThickness: 1.28,
    specularOpacity: 0.96,
    specularSaturation: 0.22,
    surfaceOpacityDark: 0.08,
    surfaceOpacityLight: 0.06,
    blurRadius: 0.0,
    magnify: 0.38,
    transitionDurationMs: 200,
    frostedMix: 0.0,
    defaultSurfaceType: 'squircle',
  },
  frosted: {
    refractionStrength: 14,
    bezelRatio: 0.16,
    minBezelPx: 16,
    maxBezelPx: 34,
    glassThickness: 1.1,
    specularOpacity: 0.72,
    specularSaturation: 0.15,
    surfaceOpacityDark: 0.64,
    surfaceOpacityLight: 0.62,
    blurRadius: 6.5,
    magnify: 0.08,
    transitionDurationMs: 260,
    frostedMix: 0.88,
    defaultSurfaceType: 'squircle',
  },
  button: {
    refractionStrength: 14,
    bezelRatio: 0.42,
    minBezelPx: 10,
    maxBezelPx: 18,
    glassThickness: 1.05,
    specularOpacity: 0.88,
    specularSaturation: 0.15,
    surfaceOpacityDark: 0.16,
    surfaceOpacityLight: 0.14,
    blurRadius: 0.8,
    magnify: 0.2,
    transitionDurationMs: 180,
    frostedMix: 0.0,
    defaultSurfaceType: 'squircle',
  },
  control: {
    refractionStrength: 16,
    bezelRatio: 0.42,
    minBezelPx: 12,
    maxBezelPx: 22,
    glassThickness: 1.15,
    specularOpacity: 0.9,
    specularSaturation: 0.18,
    surfaceOpacityDark: 0.18,
    surfaceOpacityLight: 0.14,
    blurRadius: 0.8,
    magnify: 0.24,
    transitionDurationMs: 180,
    frostedMix: 0.02,
    defaultSurfaceType: 'lip',
  },
  overlay: {
    refractionStrength: 10,
    bezelRatio: 0.36,
    minBezelPx: 8,
    maxBezelPx: 16,
    glassThickness: 0.9,
    specularOpacity: 0.7,
    specularSaturation: 0.1,
    surfaceOpacityDark: 0.06,
    surfaceOpacityLight: 0.04,
    blurRadius: 0.0,
    magnify: 0.1,
    transitionDurationMs: 160,
    frostedMix: 0.0,
    defaultSurfaceType: 'squircle',
  },
};

export function getLiquidGlassTierPreset(tier: LiquidGlassTier): LiquidGlassTierPreset {
  return LIQUID_GLASS_TIER_PRESETS[tier] ?? LIQUID_GLASS_TIER_PRESETS.lens;
}

/**
 * Physical contact & subtle inner thickness shadow tokens (replaces harsh opaque shadows).
 */
export const GLASS_SHADOW_TOKENS = {
  light: {
    pill: '0 14px 32px -12px rgba(24, 18, 10, 0.20), 0 4px 12px -4px rgba(24, 18, 10, 0.09), inset 0 1px 0.5px rgba(255, 255, 255, 0.45)',
    frosted: '0 22px 52px -14px rgba(24, 18, 10, 0.22), 0 8px 20px -6px rgba(24, 18, 10, 0.10), inset 0 1px 0.5px rgba(255, 255, 255, 0.40)',
    lens: '0 16px 36px -10px rgba(24, 18, 10, 0.22), 0 4px 12px -4px rgba(24, 18, 10, 0.10)',
  },
  dark: {
    pill: '0 16px 36px -10px rgba(0, 0, 0, 0.68), 0 5px 14px -4px rgba(0, 0, 0, 0.42), inset 0 1px 0.5px rgba(255, 255, 255, 0.22)',
    frosted: '0 24px 56px -12px rgba(0, 0, 0, 0.74), 0 8px 22px -6px rgba(0, 0, 0, 0.46), inset 0 1px 0.5px rgba(255, 255, 255, 0.18)',
    lens: '0 18px 40px -10px rgba(0, 0, 0, 0.72), 0 6px 14px -4px rgba(0, 0, 0, 0.44)',
  },
} as const;
