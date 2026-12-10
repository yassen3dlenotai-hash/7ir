/**
 * Physical Snell's Law Refraction Engine & Mathematical Surface Profiles.
 *
 * Based on https://kube.io/blog/liquid-glass-css-svg/:
 * 1. Snell's Law: n1 * sin(theta1) = n2 * sin(theta2)
 *    with n1 = 1.0 (air) and n2 = 1.5 (crown glass / acrylic).
 * 2. Convex Squircle Cross-Section:
 *    y(x) = (1 - (1 - x)^4)^(1/4)
 *    Chosen for its continuous C1/C2 transition into the flat plateau (dy/dx -> 0 as x -> 1),
 *    eliminating hard internal seams even on wide rectangular panels or capsules.
 * 3. Lip Cross-Section:
 *    y(x) = (1 - (1 - x)^4)^(1/4) - 0.35 * x * (1 - x)^2
 *    Combines a convex rim with a gentle concave inner dip for tactile switches.
 * 4. 127-Ray Symmetry Vector Field:
 *    Precomputes 127 rays along a single cross-section radius (x in [0, 1]),
 *    then samples & rotates the scalar radial displacement around any rounded shape's perimeter.
 */

import type {LiquidGlassSurfaceType} from './liquidGlassConfig';

export const N_AIR = 1.0;
export const N_GLASS = 1.5;
export const RAY_SAMPLE_COUNT = 127;

export interface SnellRaySample {
  /** Normalized radial position along bezel: 0 at outer boundary, 1 at flat plateau */
  x: number;
  /** Surface height y in [0, 1] */
  y: number;
  /** Analytical slope dy/dx */
  slope: number;
  /** Incident angle with surface normal (radians) */
  theta1: number;
  /** Refracted angle inside glass via Snell's Law (radians) */
  theta2: number;
  /** Angular deviation delta = theta1 - theta2 */
  delta: number;
  /** Physical lateral pixel displacement */
  displacementPx: number;
}

/**
 * Evaluates mathematical surface height y(x) for x in [0, 1].
 */
export function evaluateSurfaceHeight(
  x: number,
  surfaceType: LiquidGlassSurfaceType
): number {
  const cx = Math.max(0, Math.min(1, x));
  const u = 1 - cx;

  switch (surfaceType) {
    case 'squircle':
    case 'pill': {
      // Apple Convex Squircle: y = fourth_root(1 - (1 - x)^4)
      const u4 = u * u * u * u;
      return Math.pow(Math.max(0, 1 - u4), 0.25);
    }
    case 'lip': {
      // Switch Lip profile: convex outer rim + smooth concave inner dip
      const u4 = u * u * u * u;
      const base = Math.pow(Math.max(0, 1 - u4), 0.25);
      const dip = 0.35 * cx * u * u;
      return Math.max(0, base - dip);
    }
    case 'lens': {
      // Spherical Dome: y = sqrt(1 - (1 - x)^2)
      return Math.sqrt(Math.max(0, 1 - u * u));
    }
    case 'chamfer': {
      // Linear facet cut
      return cx;
    }
  }
}

/**
 * Evaluates analytical derivative dy/dx for exact surface normal & Snell angle calculation.
 */
export function evaluateSurfaceSlope(
  x: number,
  surfaceType: LiquidGlassSurfaceType
): number {
  const cx = Math.max(0.0005, Math.min(0.9995, x));
  const u = 1 - cx;

  switch (surfaceType) {
    case 'squircle':
    case 'pill': {
      // d/dx [(1 - (1 - x)^4)^(1/4)] = (1 - x)^3 / (1 - (1 - x)^4)^(3/4)
      // Approaches 0 smoothly at x -> 1 (plateau)
      const u3 = u * u * u;
      const denom = Math.pow(Math.max(0.0001, 1 - u * u * u * u), 0.75);
      return Math.min(12.0, u3 / denom);
    }
    case 'lip': {
      const u3 = u * u * u;
      const denom = Math.pow(Math.max(0.0001, 1 - u * u * u * u), 0.75);
      const baseSlope = u3 / denom;
      const dipSlope = 0.35 * u * (1 - 3 * cx);
      return Math.min(12.0, Math.max(-2.5, baseSlope - dipSlope));
    }
    case 'lens': {
      const denom = Math.sqrt(Math.max(0.0001, 1 - u * u));
      return Math.min(12.0, u / denom);
    }
    case 'chamfer': {
      return 1.0;
    }
  }
}

/**
 * Computes physical Snell's Law ray refraction for a single bezel coordinate x.
 */
export function computeSnellRay(
  x: number,
  surfaceType: LiquidGlassSurfaceType,
  refractPx: number
): SnellRaySample {
  const y = evaluateSurfaceHeight(x, surfaceType);
  const slope = evaluateSurfaceSlope(x, surfaceType);

  // Angle of surface normal relative to vertical optical axis
  const theta1 = Math.atan(Math.abs(slope));

  // Snell's Law: n1 * sin(theta1) = n2 * sin(theta2)
  const sinTheta2 = Math.min(0.9999, (N_AIR / N_GLASS) * Math.sin(theta1));
  const theta2 = Math.asin(sinTheta2);

  // Net angular deflection inside glass
  const delta = Math.max(0, theta1 - theta2);

  // Lateral pixel displacement proportional to tan(delta)
  const displacementPx = refractPx * Math.tan(delta) * (slope >= 0 ? 1 : -0.7);

  return {
    x,
    y,
    slope,
    theta1,
    theta2,
    delta,
    displacementPx,
  };
}

/**
 * Precomputes the 127-ray radial symmetry lookup table along a single radius x in [0, 1].
 */
export function compute127RayTable(
  surfaceType: LiquidGlassSurfaceType,
  refractPx: number
): SnellRaySample[] {
  const table: SnellRaySample[] = new Array(RAY_SAMPLE_COUNT);
  for (let i = 0; i < RAY_SAMPLE_COUNT; i++) {
    const x = i / (RAY_SAMPLE_COUNT - 1);
    table[i] = computeSnellRay(x, surfaceType, refractPx);
  }
  return table;
}

/**
 * Bilinear/linearly interpolates the 127-ray table at continuous x in [0, 1].
 */
export function sample127RayTable(table: SnellRaySample[], x: number): SnellRaySample {
  const clamped = Math.max(0, Math.min(1, x));
  const idx = clamped * (RAY_SAMPLE_COUNT - 1);
  const i0 = Math.floor(idx);
  const i1 = Math.min(RAY_SAMPLE_COUNT - 1, i0 + 1);
  const frac = idx - i0;

  const r0 = table[i0];
  const r1 = table[i1];

  return {
    x: clamped,
    y: r0.y * (1 - frac) + r1.y * frac,
    slope: r0.slope * (1 - frac) + r1.slope * frac,
    theta1: r0.theta1 * (1 - frac) + r1.theta1 * frac,
    theta2: r0.theta2 * (1 - frac) + r1.theta2 * frac,
    delta: r0.delta * (1 - frac) + r1.delta * frac,
    displacementPx: r0.displacementPx * (1 - frac) + r1.displacementPx * frac,
  };
}

/**
 * Exact 2D Rounded-Rectangle Signed Distance Field (SDF) + outward boundary unit normal (gradX, gradY).
 */
export function sdRoundedBox2D(
  px: number,
  py: number,
  halfW: number,
  halfH: number,
  radius: number
): {dist: number; gradX: number; gradY: number} {
  const qx = Math.abs(px) - (halfW - radius);
  const qy = Math.abs(py) - (halfH - radius);

  const ox = Math.max(qx, 0);
  const oy = Math.max(qy, 0);
  const outerLen = Math.sqrt(ox * ox + oy * oy);
  const dist = outerLen + Math.min(Math.max(qx, qy), 0) - radius;

  const sx = px >= 0 ? 1 : -1;
  const sy = py >= 0 ? 1 : -1;

  if (qx > 0 && qy > 0) {
    const len = Math.max(0.0001, outerLen);
    return {dist, gradX: sx * (ox / len), gradY: sy * (oy / len)};
  }
  if (qx >= qy) {
    return {dist, gradX: sx, gradY: 0};
  }
  return {dist, gradX: 0, gradY: sy};
}
