import {applyViewBoxToSvg, parseViewBox} from './polygonUtils';
import type {MushafPagePayload, MushafThemeConfig} from '../types/mushaf';

export interface MushafSnapshot {
  key: string;
  dataUrl: string;
  aspectRatio: number;
}

const MAX_SNAPSHOT_ENTRIES = 12;
const snapshotCache = new Map<string, MushafSnapshot>();
const pendingRenders = new Map<string, Promise<MushafSnapshot | null>>();

function getSnapshotKey(
  page: number,
  themeId: string,
  edition = 'madinah-clean'
): string {
  return `${edition}:${page}:${themeId}`;
}

function revokeSnapshotUrl(snap: MushafSnapshot | undefined): void {
  if (snap && snap.dataUrl.startsWith('blob:')) {
    try {
      URL.revokeObjectURL(snap.dataUrl);
    } catch {
      // Ignore cleanup errors
    }
  }
}

function injectThemeStylesIntoSvg(
  rawSvg: string,
  page: number,
  payload: MushafPagePayload,
  theme: MushafThemeConfig
): {svgMarkup: string; width: number; height: number; aspectRatio: number} {
  const framed = applyViewBoxToSvg(rawSvg, page, payload.ayahs);
  const vb = parseViewBox(framed, page, payload.ayahs);
  const aspectRatio = vb.width > 0 && vb.height > 0 ? vb.width / vb.height : 345 / 550;

  // 288px backdrop raster keeps refraction smooth while speeding CPU->PNG->GPU upload on mobile
  const targetW = 288;
  const targetH = Math.round(targetW / aspectRatio);

  const styleBlock = `<style><![CDATA[
    path:not(.ayahPolygon) { fill: ${theme.ink} !important; }
    .ayah_markers .ayah-mark-ornament,
    .ayah_markers .ayah-mark-ornament path,
    .ayah-mark-ornament,
    .ayah-mark-ornament path { fill: ${theme.ornament} !important; }
    svg[data-edition="maknoon-hafs"] [fill="#c0e2ca"],
    svg[data-edition="maknoon-hafs"] g[fill="#c0e2ca"] path { fill: ${theme.ornament} !important; fill-opacity: 0.34 !important; }
    svg[data-edition="madinah-tajweed"] path[data-tj="madd_long"]:not(.ayahPolygon) { fill: ${theme.isDark ? '#f87171' : '#dc2626'} !important; }
    svg[data-edition="madinah-tajweed"] path[data-tj="madd_medium"]:not(.ayahPolygon) { fill: ${theme.isDark ? '#fb923c' : '#ea580c'} !important; }
    svg[data-edition="madinah-tajweed"] path[data-tj="madd_normal"]:not(.ayahPolygon) { fill: ${theme.isDark ? '#fbbf24' : '#b45309'} !important; }
    svg[data-edition="madinah-tajweed"] path[data-tj="ghunnah"]:not(.ayahPolygon) { fill: ${theme.isDark ? '#4ade80' : '#15803d'} !important; }
    svg[data-edition="madinah-tajweed"] path[data-tj="idgham_ghunnah"]:not(.ayahPolygon) { fill: ${theme.isDark ? '#60a5fa' : '#1d4ed8'} !important; }
    svg[data-edition="madinah-tajweed"] path[data-tj="ikhfa"]:not(.ayahPolygon) { fill: ${theme.isDark ? '#f97316' : '#c2410c'} !important; }
    svg[data-edition="madinah-tajweed"] path[data-tj="iqlab"]:not(.ayahPolygon) { fill: ${theme.isDark ? '#22d3ee' : '#0e7490'} !important; }
    svg[data-edition="madinah-tajweed"] path[data-tj="qalqalah"]:not(.ayahPolygon) { fill: ${theme.isDark ? '#34d399' : '#047857'} !important; }
    svg[data-edition="madinah-tajweed"] path[data-tj="idgham_no_ghunnah"]:not(.ayahPolygon) { fill: ${theme.isDark ? '#9ca3af' : '#6b7280'} !important; }
    .ayahPolygon { fill: transparent !important; fill-opacity: 0 !important; stroke: none !important; }
  ]]></style>`;

  let svgWithSize = framed;
  if (/\bwidth="[^"]*"/.test(svgWithSize)) {
    svgWithSize = svgWithSize.replace(/\bwidth="[^"]*"/, `width="${targetW}"`);
  } else {
    svgWithSize = svgWithSize.replace(/<svg\b/, `<svg width="${targetW}"`);
  }
  if (/\bheight="[^"]*"/.test(svgWithSize)) {
    svgWithSize = svgWithSize.replace(/\bheight="[^"]*"/, `height="${targetH}"`);
  } else {
    svgWithSize = svgWithSize.replace(/<svg\b/, `<svg height="${targetH}"`);
  }

  if (!/xmlns=/.test(svgWithSize)) {
    svgWithSize = svgWithSize.replace(/<svg\b/, '<svg xmlns="http://www.w3.org/2000/svg"');
  }

  svgWithSize = svgWithSize.replace(/(<svg\b[^>]*>)/, `$1${styleBlock}`);

  return {
    svgMarkup: svgWithSize,
    width: targetW,
    height: targetH,
    aspectRatio,
  };
}

export function getCachedMushafSnapshot(
  page: number,
  themeId: string,
  edition = 'madinah-clean'
): MushafSnapshot | null {
  const key = getSnapshotKey(page, themeId, edition);
  const hit = snapshotCache.get(key) ?? null;
  if (hit) {
    snapshotCache.delete(key);
    snapshotCache.set(key, hit);
  }
  return hit;
}

export function renderMushafSnapshot(
  payload: MushafPagePayload,
  theme: MushafThemeConfig
): Promise<MushafSnapshot | null> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return Promise.resolve(null);
  }

  const edition = payload.edition ?? 'madinah-clean';
  const key = getSnapshotKey(payload.page, theme.id, edition);
  const cached = getCachedMushafSnapshot(payload.page, theme.id, edition);
  if (cached) return Promise.resolve(cached);

  const existingPromise = pendingRenders.get(key);
  if (existingPromise) return existingPromise;

  const task = new Promise<MushafSnapshot | null>((resolve) => {
    try {
      const {svgMarkup, width, height, aspectRatio} = injectThemeStylesIntoSvg(
        payload.svg,
        payload.page,
        payload,
        theme
      );

      const svgBlob = new Blob([svgMarkup], {type: 'image/svg+xml;charset=utf-8'});
      const svgUrl = URL.createObjectURL(svgBlob);
      const img = new Image();
      img.decoding = 'async';

      const storeAndResolve = (url: string) => {
        const snap: MushafSnapshot = {key, dataUrl: url, aspectRatio};
        snapshotCache.set(key, snap);
        if (snapshotCache.size > MAX_SNAPSHOT_ENTRIES) {
          const oldestKey = snapshotCache.keys().next().value;
          if (oldestKey) {
            const oldestSnap = snapshotCache.get(oldestKey);
            snapshotCache.delete(oldestKey);
            revokeSnapshotUrl(oldestSnap);
          }
        }
        resolve(snap);
      };

      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            URL.revokeObjectURL(svgUrl);
            resolve(null);
            return;
          }
          ctx.clearRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);
          URL.revokeObjectURL(svgUrl);

          if (typeof canvas.toBlob === 'function') {
            canvas.toBlob((pngBlob) => {
              if (pngBlob) {
                storeAndResolve(URL.createObjectURL(pngBlob));
              } else {
                try {
                  storeAndResolve(canvas.toDataURL('image/png'));
                } catch {
                  resolve(null);
                }
              }
            }, 'image/png');
          } else {
            storeAndResolve(canvas.toDataURL('image/png'));
          }
        } catch {
          URL.revokeObjectURL(svgUrl);
          resolve(null);
        }
      };

      img.onerror = () => {
        URL.revokeObjectURL(svgUrl);
        resolve(null);
      };

      img.src = svgUrl;
    } catch {
      resolve(null);
    }
  }).finally(() => {
    pendingRenders.delete(key);
  });

  pendingRenders.set(key, task);
  return task;
}
