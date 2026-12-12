/**
 * Cached 2D Displacement Map Generator for SVG `<feDisplacementMap>`.
 *
 * - Samples the 127-ray Snell lookup table and rotates each ray's displacement vector
 *   around the rounded perimeter using exact 2D SDF boundary gradients.
 * - Encodes horizontal displacement (X) in Red channel (`128` = neutral 0).
 * - Encodes vertical displacement (Y) in Green channel (`128` = neutral 0).
 * - Quantizes dimensions & maintains a bounded LRU cache so displacement maps are
 *   NEVER recalculated per frame during animations or scrolling.
 */

import type {LiquidGlassSurfaceType} from './liquidGlassConfig';
import {
  compute127RayTable,
  RAY_SAMPLE_COUNT,
  sample127RayTable,
  sdRoundedBox2D,
} from './refractionEngine';

export interface DisplacementMapInput {
  width: number;
  height: number;
  cornerRadius: number;
  bezelWidth: number;
  glassThickness: number;
  refractionStrength: number;
  surfaceType: LiquidGlassSurfaceType;
}

export interface GeneratedDisplacementMap {
  key: string;
  width: number;
  height: number;
  dispMapUrl: string;
  maxDisplacementPx: number;
  isDecoded: boolean;
  waitDecoded: () => Promise<void>;
}

const MAX_DISP_CACHE = 40;
const dispCache = new Map<string, GeneratedDisplacementMap>();

function quantize(v: number, step = 4): number {
  return Math.max(step, Math.round(v / step) * step);
}

export function getOrGenerateDisplacementMap(
  input: DisplacementMapInput
): GeneratedDisplacementMap {
  const qW = quantize(Math.max(16, input.width), 4);
  const qH = quantize(Math.max(16, input.height), 4);
  const qR = Math.min(
    Math.min(qW, qH) * 0.5,
    quantize(Math.max(2, input.cornerRadius), 2)
  );
  const qBezel = Math.max(4, Math.min(Math.min(qW, qH) * 0.5, Math.round(input.bezelWidth)));
  const qThick = Math.round(input.glassThickness * 20) / 20;
  const qStrength = Math.round(input.refractionStrength);

  const key = `${input.surfaceType}|${qW}x${qH}|r${qR}|b${qBezel}|t${qThick}|s${qStrength}`;
  const hit = dispCache.get(key);
  if (hit) {
    // Refresh LRU order
    dispCache.delete(key);
    dispCache.set(key, hit);
    return hit;
  }

  if (typeof document === 'undefined') {
    return {
      key,
      width: qW,
      height: qH,
      dispMapUrl: '',
      maxDisplacementPx: qStrength,
      isDecoded: false,
      waitDecoded: async () => {},
    };
  }

  const refractPx = qStrength * qThick;
  const rayTable = compute127RayTable(input.surfaceType, refractPx);

  let maxDisp = 1.0;
  for (let i = 0; i < RAY_SAMPLE_COUNT; i++) {
    maxDisp = Math.max(maxDisp, Math.abs(rayTable[i].displacementPx));
  }
  // Prevent UV over-displacement outside bezel bounds
  maxDisp = Math.min(maxDisp, Math.max(6, qBezel * 0.95));

  const area = qW * qH;
  // Reduce Liquid Glass displacement resolution as surface size increases for silky-smooth performance (anti-lag)
  const maxDim = area > 250000 ? 48 : area > 120000 ? 64 : area > 45000 ? 96 : 144;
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
    return {
      key,
      width: qW,
      height: qH,
      dispMapUrl: '',
      maxDisplacementPx: maxDisp,
      isDecoded: false,
      waitDecoded: async () => {},
    };
  }

  const img = ctx.createImageData(cw, ch);
  const data = img.data;
  const halfW = qW * 0.5;
  const halfH = qH * 0.5;

  for (let py = 0; py < ch; py++) {
    const worldY = ((py + 0.5) / ch) * qH - halfH;
    for (let px = 0; px < cw; px++) {
      const worldX = ((px + 0.5) / cw) * qW - halfW;
      const {dist, gradX, gradY} = sdRoundedBox2D(worldX, worldY, halfW, halfH, qR);
      const idx = (py * cw + px) * 4;

      if (dist > 0.5) {
        // Strictly neutral outside outer boundary (128 = 0 displacement)
        data[idx] = 128;
        data[idx + 1] = 128;
        data[idx + 2] = 128;
        data[idx + 3] = 255;
        continue;
      }

      const inwardDist = Math.max(0, -dist);
      // Normalized radial position along bevel: 0 at outer rim -> 1 at flat center plateau
      const x = Math.min(1.0, inwardDist / qBezel);

      if (x >= 0.999 && input.surfaceType !== 'lens') {
        // Flat center plateau: strictly neutral 128 -> zero distortion of underlying text
        data[idx] = 128;
        data[idx + 1] = 128;
        data[idx + 2] = 255;
        data[idx + 3] = 255;
        continue;
      }

      const ray = sample127RayTable(rayTable, x);

      // Convex inward refraction: rays bend inward toward center (opposite outward gradient)
      const clampedMag = Math.max(-maxDisp, Math.min(maxDisp, ray.displacementPx));
      const dx = -gradX * clampedMag;
      const dy = -gradY * clampedMag;

      // Red = X displacement, Green = Y displacement (128 = neutral zero point)
      data[idx] = Math.max(0, Math.min(255, Math.round(128 + 127 * (dx / maxDisp))));
      data[idx + 1] = Math.max(0, Math.min(255, Math.round(128 + 127 * (dy / maxDisp))));
      data[idx + 2] = Math.max(0, Math.min(255, Math.round(ray.y * 255)));
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  const dispMapUrl = canvas.toDataURL('image/png');

  const entry: GeneratedDisplacementMap = {
    key,
    width: qW,
    height: qH,
    dispMapUrl,
    maxDisplacementPx: maxDisp,
    isDecoded: false,
    waitDecoded: async () => {},
  };

  // Pre-decode data URI so SVG <feImage> never causes a blank frame in Chrome backdrop-filter
  const preload = new Image();
  const decodePromise = new Promise<void>((resolve) => {
    preload.onload = () => {
      entry.isDecoded = true;
      resolve();
    };
    preload.onerror = () => {
      resolve();
    };
    preload.src = dispMapUrl;
    if (typeof preload.decode === 'function') {
      preload.decode().then(() => {
        entry.isDecoded = true;
        resolve();
      }).catch(() => {});
    }
  });
  entry.waitDecoded = () => decodePromise;

  dispCache.set(key, entry);
  if (dispCache.size > MAX_DISP_CACHE) {
    const oldest = dispCache.keys().next().value;
    if (oldest) dispCache.delete(oldest);
  }

  return entry;
}
