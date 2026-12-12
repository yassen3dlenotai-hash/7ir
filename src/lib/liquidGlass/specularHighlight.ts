/**
 * Independent Directional Specular Highlight Generator & Unified SVG Filter Composer.
 *
 * Design rules implemented:
 * - Thin, localized specular highlights strictly along curved bezel portions facing the light source.
 * - Varying intensity around the perimeter (brighter on top-left & counter-crescent, fading smoothly
 *   to zero along flat or shadowed segments — NEVER a uniform glowing white outline).
 * - Zero excessive glow; neutral crystal tone harmonized with light/dark theme.
 * - Transparent center plateau strictly `(0, 0, 0, 0)` so `<feBlend mode="screen">` never brightens
 *   or washes out underlying text/calligraphy.
 * - Combines refraction (`<feDisplacementMap>`) + specular rim (`<feBlend mode="screen">`) inside
 *   a single cached SVG `<filter>` ready for Chromium `backdrop-filter: url(#filterId)`.
 */

import type {LiquidGlassSurfaceType} from './liquidGlassConfig';
import type {GeneratedDisplacementMap} from './displacementMapGenerator';
import {compute127RayTable, sample127RayTable, sdRoundedBox2D} from './refractionEngine';

export interface SpecularHighlightInput {
  width: number;
  height: number;
  cornerRadius: number;
  bezelWidth: number;
  specularOpacity: number;
  specularSaturation: number;
  surfaceType: LiquidGlassSurfaceType;
  isDark: boolean;
}

export interface GeneratedSpecularHighlight {
  key: string;
  specularUrl: string;
  isDecoded: boolean;
  waitDecoded: () => Promise<void>;
}

const MAX_SPEC_CACHE = 40;
const specCache = new Map<string, GeneratedSpecularHighlight>();

// Primary light from upper-left (-0.42, -0.78, 0.46)
const L1_X = -0.42;
const L1_Y = -0.78;
const L1_Z = 0.46;
const H1_LEN = Math.sqrt(L1_X * L1_X + L1_Y * L1_Y + (L1_Z + 1) * (L1_Z + 1));
const H1_X = L1_X / H1_LEN;
const H1_Y = L1_Y / H1_LEN;
const H1_Z = (L1_Z + 1) / H1_LEN;

// Subtle secondary counter-reflection from lower-right (0.40, 0.80, 0.44)
const L2_X = 0.4;
const L2_Y = 0.8;
const L2_Z = 0.44;
const H2_LEN = Math.sqrt(L2_X * L2_X + L2_Y * L2_Y + (L2_Z + 1) * (L2_Z + 1));
const H2_X = L2_X / H2_LEN;
const H2_Y = L2_Y / H2_LEN;
const H2_Z = (L2_Z + 1) / H2_LEN;

function quantize(v: number, step = 4): number {
  return Math.max(step, Math.round(v / step) * step);
}

export function getOrGenerateSpecularHighlight(
  input: SpecularHighlightInput
): GeneratedSpecularHighlight {
  const qW = quantize(Math.max(16, input.width), 4);
  const qH = quantize(Math.max(16, input.height), 4);
  const qR = Math.min(Math.min(qW, qH) * 0.5, quantize(Math.max(2, input.cornerRadius), 2));
  const qBezel = Math.max(4, Math.min(Math.min(qW, qH) * 0.5, Math.round(input.bezelWidth)));
  const qOp = Math.round(input.specularOpacity * 20) / 20;
  const qSat = Math.round(input.specularSaturation * 20) / 20;

  const key = `${input.surfaceType}|${qW}x${qH}|r${qR}|b${qBezel}|o${qOp}|c${qSat}|${input.isDark ? 'd' : 'l'}`;
  const hit = specCache.get(key);
  if (hit) {
    specCache.delete(key);
    specCache.set(key, hit);
    return hit;
  }

  if (typeof document === 'undefined') {
    return {
      key,
      specularUrl: '',
      isDecoded: false,
      waitDecoded: async () => {},
    };
  }

  const rayTable = compute127RayTable(input.surfaceType, 18);

  const maxDim = 144;
  const aspect = qW / Math.max(1, qH);
  let cw = maxDim;
  let ch = maxDim;
  if (aspect >= 1) {
    ch = Math.max(28, Math.round(maxDim / aspect));
  } else {
    cw = Math.max(28, Math.round(maxDim * aspect));
  }

  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return {key, specularUrl: '', isDecoded: false, waitDecoded: async () => {}};
  }

  const img = ctx.createImageData(cw, ch);
  const data = img.data;
  const halfW = qW * 0.5;
  const halfH = qH * 0.5;

  // Neutral crystal white vs gentle warm parchment reflection tint
  const tintR = 255;
  const tintG = Math.round(255 - 16 * qSat);
  const tintB = Math.round(255 - 38 * qSat);

  for (let py = 0; py < ch; py++) {
    const worldY = ((py + 0.5) / ch) * qH - halfH;
    for (let px = 0; px < cw; px++) {
      const worldX = ((px + 0.5) / cw) * qW - halfW;
      const {dist, gradX, gradY} = sdRoundedBox2D(worldX, worldY, halfW, halfH, qR);
      const idx = (py * cw + px) * 4;

      if (dist > 0.5) {
        data[idx] = 0;
        data[idx + 1] = 0;
        data[idx + 2] = 0;
        data[idx + 3] = 0;
        continue;
      }

      const inwardDist = Math.max(0, -dist);
      const x = Math.min(1.0, inwardDist / qBezel);

      // Specular rim strictly hugs the steep outer bevel; disappears smoothly inward
      if (x >= 0.72) {
        data[idx] = 0;
        data[idx + 1] = 0;
        data[idx + 2] = 0;
        data[idx + 3] = 0;
        continue;
      }

      const ray = sample127RayTable(rayTable, x);
      const slopeNorm = Math.sqrt(1 + ray.slope * ray.slope);
      const nx = (-ray.slope * gradX) / slopeNorm;
      const ny = (-ray.slope * gradY) / slopeNorm;
      const nz = 1.0 / slopeNorm;

      // Primary upper-left directional Blinn-Phong specular highlight
      const dot1 = Math.max(0, nx * H1_X + ny * H1_Y + nz * H1_Z);
      const spec1 = Math.pow(dot1, 28);

      // Softer lower-right counter-reflection
      const dot2 = Math.max(0, nx * H2_X + ny * H2_Y + nz * H2_Z);
      const spec2 = Math.pow(dot2, 24) * 0.42;

      // Subtle grazing Fresnel modulated non-uniformly around perimeter
      const angularMod =
        0.55 + 0.45 * Math.max(0, -gradX * 0.62 - gradY * 0.78);
      const fresnel = Math.pow(1 - nz, 3.6) * 0.28 * angularMod;

      // Thin razor bezel mask: fades smoothly inward so no hard inner line appears
      const outerMask = Math.pow(1 - x / 0.72, 2.8);
      const alphaMatte = Math.min(1, Math.max(0, 0.5 - dist));
      const baseScale = input.isDark ? 0.68 : 0.76;

      const intensity = Math.min(
        0.92,
        (spec1 * 0.95 + spec2 + fresnel) * outerMask * qOp * baseScale
      );
      const finalAlpha = intensity * alphaMatte;

      // Premultiply-safe RGB (0 where intensity is 0 -> zero center whitening in feBlend screen)
      data[idx] = Math.round(tintR * finalAlpha);
      data[idx + 1] = Math.round(tintG * finalAlpha);
      data[idx + 2] = Math.round(tintB * finalAlpha);
      data[idx + 3] = Math.round(finalAlpha * 255);
    }
  }

  ctx.putImageData(img, 0, 0);
  const specularUrl = canvas.toDataURL('image/png');

  const entry: GeneratedSpecularHighlight = {
    key,
    specularUrl,
    isDecoded: false,
    waitDecoded: async () => {},
  };

  const preload = new Image();
  const decodePromise = new Promise<void>((resolve) => {
    preload.onload = () => {
      entry.isDecoded = true;
      resolve();
    };
    preload.onerror = () => resolve();
    preload.src = specularUrl;
    if (typeof preload.decode === 'function') {
      preload.decode().then(() => {
        entry.isDecoded = true;
        resolve();
      }).catch(() => {});
    }
  });
  entry.waitDecoded = () => decodePromise;

  specCache.set(key, entry);
  if (specCache.size > MAX_SPEC_CACHE) {
    const oldest = specCache.keys().next().value;
    if (oldest) specCache.delete(oldest);
  }

  return entry;
}

/**
 * Ensures the hidden non-display:none SVG `<defs>` container exists and injects/updates
 * a unified SVG `<filter>` combining:
 *   1. Optional light `<feGaussianBlur>`
 *   2. `<feImage>` Displacement Map -> `<feDisplacementMap>` (Snell Refraction)
 *   3. `<feImage>` Specular Rim -> `<feBlend mode="screen">` (Specular Highlight)
 */
const injectedFilterSignatures = new Map<string, string>();

export function ensureLiquidGlassSvgFilter(params: {
  filterId: string;
  dispMap: GeneratedDisplacementMap;
  specular: GeneratedSpecularHighlight;
  blurRadius: number;
  targetWidth?: number;
  targetHeight?: number;
}): boolean {
  if (typeof document === 'undefined') return false;
  const {filterId, dispMap, specular, blurRadius, targetWidth, targetHeight} = params;
  if (!dispMap.dispMapUrl || !specular.specularUrl) return false;

  const w = Math.max(16, Math.round(targetWidth ?? dispMap.width));
  const h = Math.max(16, Math.round(targetHeight ?? dispMap.height));
  const scale = dispMap.maxDisplacementPx.toFixed(2);
  const blurStd = blurRadius > 0.25 ? (blurRadius * 0.5).toFixed(2) : '0';
  const sig = `${dispMap.key}|${specular.key}|${w}x${h}|${blurStd}`;

  if (injectedFilterSignatures.get(filterId) === sig && document.getElementById(filterId)) {
    return true;
  }

  let svgRoot = document.getElementById('boslah-liquid-glass-filters') as SVGSVGElement | null;
  if (!svgRoot) {
    svgRoot = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svgRoot.id = 'boslah-liquid-glass-filters';
    svgRoot.setAttribute('aria-hidden', 'true');
    svgRoot.setAttribute('width', '1');
    svgRoot.setAttribute('height', '1');
    // IMPORTANT: Keep offscreen with non-zero box & opacity > 0 so Chrome always resolves <feImage>
    svgRoot.style.position = 'fixed';
    svgRoot.style.left = '-9999px';
    svgRoot.style.top = '-9999px';
    svgRoot.style.width = '1px';
    svgRoot.style.height = '1px';
    svgRoot.style.opacity = '0.001';
    svgRoot.style.overflow = 'visible';
    svgRoot.style.pointerEvents = 'none';
    document.body.appendChild(svgRoot);
  }

  let defs = svgRoot.querySelector('defs');
  if (!defs) {
    defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
    svgRoot.appendChild(defs);
  }

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const XLINK_NS = 'http://www.w3.org/1999/xlink';

  let filter = document.getElementById(filterId) as SVGFilterElement | null;
  if (!filter) {
    filter = document.createElementNS(SVG_NS, 'filter');
    filter.id = filterId;
    defs.appendChild(filter);
  }
  filter.setAttribute('filterUnits', 'userSpaceOnUse');
  filter.setAttribute('primitiveUnits', 'userSpaceOnUse');
  filter.setAttribute('x', '0');
  filter.setAttribute('y', '0');
  filter.setAttribute('width', String(w));
  filter.setAttribute('height', String(h));
  filter.setAttribute('color-interpolation-filters', 'sRGB');

  while (filter.firstChild) {
    filter.removeChild(filter.firstChild);
  }

  let dispSource = 'SourceGraphic';
  if (blurStd !== '0') {
    const feBlur = document.createElementNS(SVG_NS, 'feGaussianBlur');
    feBlur.setAttribute('in', 'SourceGraphic');
    feBlur.setAttribute('stdDeviation', blurStd);
    feBlur.setAttribute('result', 'softSource');
    filter.appendChild(feBlur);
    dispSource = 'softSource';
  }

  const feDispImg = document.createElementNS(SVG_NS, 'feImage');
  feDispImg.setAttribute('href', dispMap.dispMapUrl);
  feDispImg.setAttributeNS(XLINK_NS, 'xlink:href', dispMap.dispMapUrl);
  feDispImg.setAttribute('x', '0');
  feDispImg.setAttribute('y', '0');
  feDispImg.setAttribute('width', String(w));
  feDispImg.setAttribute('height', String(h));
  feDispImg.setAttribute('preserveAspectRatio', 'none');
  feDispImg.setAttribute('result', 'dispMap');
  filter.appendChild(feDispImg);

  const feDisp = document.createElementNS(SVG_NS, 'feDisplacementMap');
  feDisp.setAttribute('in', dispSource);
  feDisp.setAttribute('in2', 'dispMap');
  feDisp.setAttribute('scale', scale);
  feDisp.setAttribute('xChannelSelector', 'R');
  feDisp.setAttribute('yChannelSelector', 'G');
  filter.appendChild(feDisp);

  injectedFilterSignatures.set(filterId, sig);
  return true;
}

export function removeLiquidGlassSvgFilter(filterId: string): void {
  if (typeof document === 'undefined') return;
  injectedFilterSignatures.delete(filterId);
  const el = document.getElementById(filterId);
  if (el && el.parentNode) {
    el.parentNode.removeChild(el);
  }
}
