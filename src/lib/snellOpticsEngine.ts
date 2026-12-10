/**
 * Physical Snell's Law Optics Engine & Mathematical Surface Functions for Liquid Glass.
 *
 * Implements:
 * 1. Snell's Law: n1 * sin(θ1) = n2 * sin(θ2) where n1 = 1.0 (air), n2 = 1.5 (glass/acrylic).
 * 2. Mathematical Surface Functions:
 *    - Convex Squircle: y(x) = (1 - (1 - x)^4)^(1/4) (Apple squircle cross-section, dy/dx -> 0 at plateau)
 *    - Lip Profile: y(x) = (1 - (1 - x)^4)^(1/4) - 0.35 * x * (1 - x)^2 (tactile switch convex rim + concave recess)
 *    - Spherical Dome: y(x) = sqrt(1 - (1 - x)^2)
 *    - Chamfer Bevel: y(x) = x (linear facet)
 * 3. 127-Ray Symmetry Field: Computes 127 radial light rays and rotates them into a 2D vector field.
 *    - Red channel: Horizontal displacement (Dx)
 *    - Green channel: Vertical displacement (Dy)
 * 4. Specular Highlight: Surface normal calculation against fixed light source L = (-0.4, -0.7, 0.6)
 *    combined via <feBlend mode="screen"> in an SVG filter.
 * 5. Browser Compatibility: Seamless SVG backdrop-filter for Chromium / Chrome, with
 *    high-fidelity WebGL clone compositor fallback for Safari, Firefox, and WebViews.
 */

export type MathematicalSurfaceType = 'squircle' | 'lip' | 'pill' | 'lens' | 'chamfer';

export interface RaySample {
  /** Normalized radial position along bezel: 0 at outer boundary, 1 at flat plateau */
  x: number;
  /** Surface height y in [0, 1] */
  y: number;
  /** Derivative dy/dx */
  slope: number;
  /** Incident angle with surface normal (radians) */
  theta1: number;
  /** Refracted angle inside glass (radians) via Snell's Law */
  theta2: number;
  /** Net ray deviation angle delta = theta1 - theta2 */
  delta: number;
  /** Lateral displacement magnitude in pixels */
  displacementPx: number;
}

export interface SnellFilterConfig {
  id: string;
  width: number;
  height: number;
  cornerRadius: number;
  bezelWidth: number;
  thickness: number;
  surfaceType: MathematicalSurfaceType;
  specularOpacity: number;
  specularSaturation: number;
}

export interface GeneratedSnellFilter {
  filterId: string;
  dispMapUrl: string;
  specularUrl: string;
  maxDisplacementPx: number;
}

/** Refractive indices */
export const N_AIR = 1.0;
export const N_GLASS = 1.5;

/** Number of radial rays sampled along cross section */
export const RAY_COUNT = 127;

/**
 * 1. Mathematical Surface Function y(x)
 * x in [0, 1] where x = 0 is outer boundary and x = 1 is start of flat central plateau.
 */
export function evaluateSurfaceHeight(x: number, surfaceType: MathematicalSurfaceType): number {
  const cx = Math.max(0, Math.min(1, x));
  const u = 1 - cx;

  switch (surfaceType) {
    case 'squircle':
    case 'pill': {
      // Apple Convex Squircle: y = (1 - (1 - x)^4)^(1/4)
      const u4 = u * u * u * u;
      return Math.pow(Math.max(0, 1 - u4), 0.25);
    }
    case 'lip': {
      // Lip Profile: convex edge with concave dip in center (used for tactile switches)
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
      // Chamfer Bevel: linear slope
      return cx;
    }
  }
}

/**
 * Analytical Derivative dy/dx for exact surface normal angle.
 */
export function evaluateSurfaceSlope(x: number, surfaceType: MathematicalSurfaceType): number {
  const cx = Math.max(0.0005, Math.min(0.9995, x));
  const u = 1 - cx;

  switch (surfaceType) {
    case 'squircle':
    case 'pill': {
      // dy/dx = (1 - x)^3 / (1 - (1 - x)^4)^(3/4)
      // As x -> 1 (plateau), (1 - x)^3 -> 0 smoothly with continuous curvature!
      const u3 = u * u * u;
      const denom = Math.pow(Math.max(0.0001, 1 - u * u * u * u), 0.75);
      return Math.min(12.0, u3 / denom);
    }
    case 'lip': {
      const u3 = u * u * u;
      const denom = Math.pow(Math.max(0.0001, 1 - u * u * u * u), 0.75);
      const baseSlope = u3 / denom;
      // Derivative of dip (0.35 * x * (1 - x)^2): 0.35 * (1 - x) * (1 - 3x)
      const dipSlope = 0.35 * u * (1 - 3 * cx);
      return Math.min(12.0, Math.max(-2.5, baseSlope - dipSlope));
    }
    case 'lens': {
      // dy/dx = (1 - x) / sqrt(1 - (1 - x)^2)
      const denom = Math.sqrt(Math.max(0.0001, 1 - u * u));
      return Math.min(12.0, u / denom);
    }
    case 'chamfer': {
      return 1.0;
    }
  }
}

/**
 * 2. Snell's Law Calculator for a single point.
 * n1 * sin(θ1) = n2 * sin(θ2)
 */
export function computeSnellRay(
  x: number,
  surfaceType: MathematicalSurfaceType,
  refractPx: number
): RaySample {
  const y = evaluateSurfaceHeight(x, surfaceType);
  const slope = evaluateSurfaceSlope(x, surfaceType);

  // Surface normal angle theta1 with optical axis (z-axis)
  const theta1 = Math.atan(Math.abs(slope));

  // Snell's Law: sin(theta2) = (n1 / n2) * sin(theta1)
  const sinTheta2 = Math.min(0.9999, (N_AIR / N_GLASS) * Math.sin(theta1));
  const theta2 = Math.asin(sinTheta2);

  // Net angular ray deviation
  const delta = Math.max(0, theta1 - theta2);

  // Physical displacement: D = refractPx * tan(delta)
  // When slope = 0 (at flat center plateau), theta1 = 0 => theta2 = 0 => delta = 0 => D = 0!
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
 * 3. Precompute 127-Ray Snell Lookup Table along a single radius.
 */
export function compute127RayTable(
  surfaceType: MathematicalSurfaceType,
  refractPx: number
): RaySample[] {
  const table: RaySample[] = new Array(RAY_COUNT);
  for (let i = 0; i < RAY_COUNT; i++) {
    const x = i / (RAY_COUNT - 1);
    table[i] = computeSnellRay(x, surfaceType, refractPx);
  }
  return table;
}

/**
 * Evaluates the 127-ray lookup table at continuous normalized distance t in [0, 1].
 */
export function sample127RayTable(table: RaySample[], t: number): RaySample {
  const clampedT = Math.max(0, Math.min(1, t));
  const exactIdx = clampedT * (RAY_COUNT - 1);
  const i0 = Math.floor(exactIdx);
  const i1 = Math.min(RAY_COUNT - 1, i0 + 1);
  const frac = exactIdx - i0;

  const r0 = table[i0];
  const r1 = table[i1];

  return {
    x: clampedT,
    y: r0.y * (1 - frac) + r1.y * frac,
    slope: r0.slope * (1 - frac) + r1.slope * frac,
    theta1: r0.theta1 * (1 - frac) + r1.theta1 * frac,
    theta2: r0.theta2 * (1 - frac) + r1.theta2 * frac,
    delta: r0.delta * (1 - frac) + r1.delta * frac,
    displacementPx: r0.displacementPx * (1 - frac) + r1.displacementPx * frac,
  };
}

/**
 * Computes 2D rounded-rectangle Signed Distance Field (SDF) and unit normal vector.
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

// Fixed directional light source for Specular Rim Highlight (from top-left)
const L_X = -0.4082;
const L_Y = -0.7071;
const L_Z = 0.5773;
// Eye vector looking straight down
const V_Z = 1.0;
// Halfway vector H = normalize(L + V)
const H_LEN = Math.sqrt(L_X * L_X + L_Y * L_Y + (L_Z + V_Z) * (L_Z + V_Z));
const H_X = L_X / H_LEN;
const H_Y = L_Y / H_LEN;
const H_Z = (L_Z + V_Z) / H_LEN;

/** Cache for generated SVG displacement maps */
const filterCache = new Map<string, GeneratedSnellFilter>();
const MAX_FILTER_CACHE = 32;

/**
 * 4. Generate 2D Displacement Map and Specular Highlight via Radial Symmetry & 127-Ray LUT.
 * Encodes:
 * - Red (R): Horizontal displacement Dx mapped to [0, 255] (128 = 0)
 * - Green (G): Vertical displacement Dy mapped to [0, 255] (128 = 0)
 * - Blue (B): Height y(x) * 255
 * - Alpha (A): Analytical anti-aliased matte
 */
export function generateSnellFilterAssets(config: SnellFilterConfig): GeneratedSnellFilter {
  const cacheKey = `${config.surfaceType}_${config.width}_${config.height}_${config.cornerRadius}_${config.bezelWidth}_${config.thickness.toFixed(2)}_${config.specularOpacity.toFixed(2)}_${config.specularSaturation.toFixed(2)}`;
  const cached = filterCache.get(cacheKey);
  if (cached) return cached;

  if (typeof document === 'undefined') {
    return {
      filterId: `snell_${config.id}`,
      dispMapUrl: '',
      specularUrl: '',
      maxDisplacementPx: 20,
    };
  }

  const baseRefractPx = 22 * config.thickness;
  const rayTable = compute127RayTable(config.surfaceType, baseRefractPx);

  // Find max displacement for SVG feDisplacementMap normalization
  let maxDisp = 1.0;
  for (let i = 0; i < RAY_COUNT; i++) {
    maxDisp = Math.max(maxDisp, Math.abs(rayTable[i].displacementPx));
  }

  // Downscaled internal canvas size for fast generation and compact data URL
  const maxDim = 128;
  const aspect = config.width / Math.max(1, config.height);
  let cw = maxDim;
  let ch = maxDim;
  if (aspect >= 1) {
    ch = Math.max(24, Math.round(maxDim / aspect));
  } else {
    cw = Math.max(24, Math.round(maxDim * aspect));
  }

  const halfW = config.width * 0.5;
  const halfH = config.height * 0.5;
  const bevel = Math.max(4, config.bezelWidth);
  const radius = Math.min(config.cornerRadius, Math.min(halfW, halfH));

  // 1. Displacement Map Canvas
  const dispCanvas = document.createElement('canvas');
  dispCanvas.width = cw;
  dispCanvas.height = ch;
  const dispCtx = dispCanvas.getContext('2d');

  // 2. Specular Rim Canvas
  const specCanvas = document.createElement('canvas');
  specCanvas.width = cw;
  specCanvas.height = ch;
  const specCtx = specCanvas.getContext('2d');

  if (!dispCtx || !specCtx) {
    return {
      filterId: `snell_${config.id}`,
      dispMapUrl: '',
      specularUrl: '',
      maxDisplacementPx: maxDisp,
    };
  }

  const dispImg = dispCtx.createImageData(cw, ch);
  const specImg = specCtx.createImageData(cw, ch);
  const dData = dispImg.data;
  const sData = specImg.data;

  // Specular color tinting based on specularSaturation
  // When saturation = 0, pure silver/white crystal rim (no color rainbow)
  const specTintR = 255;
  const specTintG = Math.round(255 - 20 * config.specularSaturation);
  const specTintB = Math.round(255 - 45 * config.specularSaturation);

  for (let py = 0; py < ch; py++) {
    const worldY = ((py + 0.5) / ch) * config.height - halfH;
    for (let px = 0; px < cw; px++) {
      const worldX = ((px + 0.5) / cw) * config.width - halfW;
      const {dist, gradX, gradY} = sdRoundedBox2D(worldX, worldY, halfW, halfH, radius);
      const idx = (py * cw + px) * 4;

      if (dist > 0.5) {
        // Outside the rounded shape
        dData[idx] = 128;
        dData[idx + 1] = 128;
        dData[idx + 2] = 0;
        dData[idx + 3] = 0;

        sData[idx] = 255;
        sData[idx + 1] = 255;
        sData[idx + 2] = 255;
        sData[idx + 3] = 0;
        continue;
      }

      // Inward distance from boundary: 0 at outer boundary, increasing towards center
      const inwardDist = Math.max(0, -dist);
      // Normalized distance along bezel: 0 at outer boundary, 1 at start of flat plateau
      const t = Math.min(1.0, inwardDist / bevel);

      // Sample 127-ray Snell table
      const ray = sample127RayTable(rayTable, t);

      // Rotate 1D ray displacement vector into 2D using boundary gradient (gradX, gradY)
      // Refraction moves inward towards positive gradient (towards center)
      const dx = -gradX * ray.displacementPx;
      const dy = -gradY * ray.displacementPx;

      // Encode into SVG feDisplacementMap standard: 128 is 0 displacement
      const r = Math.max(0, Math.min(255, Math.round(128 + 127 * (dx / maxDisp))));
      const g = Math.max(0, Math.min(255, Math.round(128 + 127 * (dy / maxDisp))));
      const b = Math.max(0, Math.min(255, Math.round(ray.y * 255)));

      // Anti-aliased edge matte
      const alphaMatte = Math.min(1, Math.max(0, 0.5 - dist));

      dData[idx] = r;
      dData[idx + 1] = g;
      dData[idx + 2] = b;
      dData[idx + 3] = Math.round(alphaMatte * 255);

      // 4. Specular Highlight (Rim Light) via Surface Normal & Fixed Light Source
      // Normal vector N = (-slope * gradX, -slope * gradY, 1) / sqrt(1 + slope^2)
      const slopeNorm = Math.sqrt(1 + ray.slope * ray.slope);
      const nx = (-ray.slope * gradX) / slopeNorm;
      const ny = (-ray.slope * gradY) / slopeNorm;
      const nz = 1.0 / slopeNorm;

      // Blinn-Phong specular term: (N . H)^alpha
      const dotH = Math.max(0, nx * H_X + ny * H_Y + nz * H_Z);
      const specPower = Math.pow(dotH, 32);

      // Fresnel rim factor: (1 - Nz)^5 (highlights curved steep edges)
      const fresnel = Math.pow(1 - nz, 4) * 0.45;

      // Outer bezel falloff: highlights exist along the curved bezel and disappear on flat plateau
      const bezelMask = Math.pow(1 - t, 1.2);
      const totalSpec = Math.min(1.0, (specPower * 1.2 + fresnel) * bezelMask * config.specularOpacity);

      sData[idx] = specTintR;
      sData[idx + 1] = specTintG;
      sData[idx + 2] = specTintB;
      sData[idx + 3] = Math.round(totalSpec * alphaMatte * 255);
    }
  }

  dispCtx.putImageData(dispImg, 0, 0);
  specCtx.putImageData(specImg, 0, 0);

  const dispMapUrl = dispCanvas.toDataURL('image/png');
  const specularUrl = specCanvas.toDataURL('image/png');

  const filterId = `snell_${config.id}_${Math.round(config.width)}x${Math.round(config.height)}`;
  const result: GeneratedSnellFilter = {
    filterId,
    dispMapUrl,
    specularUrl,
    maxDisplacementPx: maxDisp,
  };

  filterCache.set(cacheKey, result);
  if (filterCache.size > MAX_FILTER_CACHE) {
    const oldestKey = filterCache.keys().next().value;
    if (oldestKey) filterCache.delete(oldestKey);
  }

  return result;
}

/**
 * Injects or updates an SVG <filter> element with <feDisplacementMap> and <feBlend mode="screen">.
 */
export function injectSnellSvgFilter(generated: GeneratedSnellFilter): void {
  if (typeof document === 'undefined') return;

  let svgRoot = document.getElementById('boslah-snell-svg-filters') as SVGSVGElement | null;
  if (!svgRoot) {
    svgRoot = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svgRoot.id = 'boslah-snell-svg-filters';
    svgRoot.setAttribute('aria-hidden', 'true');
    svgRoot.style.position = 'fixed';
    svgRoot.style.width = '0';
    svgRoot.style.height = '0';
    svgRoot.style.pointerEvents = 'none';
    svgRoot.style.overflow = 'hidden';
    document.body.appendChild(svgRoot);
  }

  let defs = svgRoot.querySelector('defs');
  if (!defs) {
    defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
    svgRoot.appendChild(defs);
  }

  let filter = document.getElementById(generated.filterId) as SVGFilterElement | null;
  if (!filter) {
    filter = document.createElementNS('http://www.w3.org/2000/svg', 'filter');
    filter.id = generated.filterId;
    filter.setAttribute('x', '-25%');
    filter.setAttribute('y', '-25%');
    filter.setAttribute('width', '150%');
    filter.setAttribute('height', '150%');
    filter.setAttribute('color-interpolation-filters', 'sRGB');
    defs.appendChild(filter);
  }

  // Build the complete filter pipeline:
  // 1. feImage (displacement map)
  // 2. feDisplacementMap (Snell refraction on SourceGraphic)
  // 3. feImage (specular highlight rim)
  // 4. feBlend mode="screen" (merging refraction + specular highlight)
  filter.innerHTML = `
    <feImage href="${generated.dispMapUrl}" result="dispMap" preserveAspectRatio="none"/>
    <feDisplacementMap in="SourceGraphic" in2="dispMap" scale="${generated.maxDisplacementPx.toFixed(1)}" xChannelSelector="R" yChannelSelector="G" result="refracted"/>
    <feImage href="${generated.specularUrl}" result="specular" preserveAspectRatio="none"/>
    <feBlend mode="screen" in="refracted" in2="specular" result="blended"/>
  `;
}

/**
 * 5. Browser Compatibility Check.
 * Detects whether the current browser supports backdrop-filter: url(#filter).
 * (Supported natively in Chromium / Chrome / Electron; Safari and Firefox use Clone Fallback).
 */
let cachedSupportCheck: boolean | null = null;

export function isSvgBackdropFilterSupported(): boolean {
  if (cachedSupportCheck !== null) return cachedSupportCheck;
  if (typeof window === 'undefined' || typeof CSS === 'undefined' || !CSS.supports) {
    cachedSupportCheck = false;
    return false;
  }

  try {
    const supportsBackdropUrl =
      CSS.supports('backdrop-filter', 'url(#test)') ||
      CSS.supports('-webkit-backdrop-filter', 'url(#test)');

    // Additional check: Chromium engine check (Chrome, Edge, Opera, Samsung Internet)
    const isChromium =
      typeof navigator !== 'undefined' &&
      /Chrome|Chromium|Edg|OPR/i.test(navigator.userAgent) &&
      !/Safari/i.test(navigator.userAgent.replace(/Chrome\/[0-9.]+/i, ''));

    cachedSupportCheck = Boolean(supportsBackdropUrl && isChromium);
  } catch {
    cachedSupportCheck = false;
  }

  return cachedSupportCheck;
}
