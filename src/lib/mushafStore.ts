import {
  type MushafEditionId,
  type MushafPagePayload,
  type PageTranslationPayload,
  type ProgressBookmark,
  type RawAyahEntry,
  type ReadingSettings,
  type TafsirPagePayload,
} from '../types/mushaf';

const DB_NAME = 'mushaf-madinah-offline-v2';
const DB_VERSION = 3;
const STORE_PAGES = 'pages';
const STORE_TAFSIR = 'tafsir';
const STORE_META = 'meta';
const STORE_BOOKMARKS = 'bookmarks';

const QURAN_SVG_HAFS_UPSTREAM =
  'https://raw.githubusercontent.com/quran-ws/quran-svg/main/mushafs/hafs/kfqc';
const ALQURAN_UPSTREAM = 'https://api.alquran.cloud/v1';

const DEFAULT_SETTINGS: ReadingSettings = {
  themeId: 'classic-dark',
  mushafEdition: 'madinah-clean',
  zoom: 1,
  showMarginalIndicators: true,
  fitMode: 'contain',
  displayMode: 'single',
  tasmeeMode: false,
  keepScreenAwake: false,
  focusedNightMode: false,
  nightDimLevel: 0.45,
  tafsirLanguageMode: 'arabic',
  foreignTranslationEdition: 'en.sahih',
};

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB not supported'));
  }
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE_PAGES)) {
            db.createObjectStore(STORE_PAGES, {keyPath: 'page'});
          }
          if (!db.objectStoreNames.contains(STORE_TAFSIR)) {
            db.createObjectStore(STORE_TAFSIR, {keyPath: 'page'});
          }
          if (!db.objectStoreNames.contains(STORE_META)) {
            db.createObjectStore(STORE_META, {keyPath: 'key'});
          }
          if (!db.objectStoreNames.contains(STORE_BOOKMARKS)) {
            db.createObjectStore(STORE_BOOKMARKS, {keyPath: 'id'});
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => {
          dbPromise = null;
          reject(req.error);
        };
        req.onblocked = () => {
          console.warn('IndexedDB database upgrade blocked');
        };
      } catch (err) {
        dbPromise = null;
        reject(err);
      }
    });
  }
  return dbPromise;
}

async function computeSha256Hex(text: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoded = new TextEncoder().encode(text);
    const digest = await crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return '';
}

export async function getAllBookmarks(): Promise<ProgressBookmark[]> {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_BOOKMARKS, 'readonly');
      const req = tx.objectStore(STORE_BOOKMARKS).getAll();
      req.onsuccess = () => resolve((req.result as ProgressBookmark[]) ?? []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function saveBookmark(bookmark: ProgressBookmark): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_BOOKMARKS, 'readwrite');
    tx.objectStore(STORE_BOOKMARKS).put(bookmark);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function deleteBookmarkById(id: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_BOOKMARKS, 'readwrite');
    tx.objectStore(STORE_BOOKMARKS).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

const MAKNOON_PAGE_KEY_PREFIX = 'maknoon-page:';
const TAJWEED_PAGE_KEY_PREFIX = 'tajweed-page:';

export async function getOfflinePage(
  page: number,
  edition: MushafEditionId = 'madinah-clean'
): Promise<MushafPagePayload | null> {
  try {
    const db = await openDb();
    if (edition === 'maknoon-hafs') {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_META, 'readonly');
        const req = tx.objectStore(STORE_META).get(`${MAKNOON_PAGE_KEY_PREFIX}${page}`);
        req.onsuccess = () => {
          const rec = req.result as {key: string; value: MushafPagePayload} | undefined;
          resolve(rec?.value ?? null);
        };
        req.onerror = () => reject(req.error);
      });
    }
    if (edition === 'madinah-tajweed') {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_META, 'readonly');
        const req = tx.objectStore(STORE_META).get(`${TAJWEED_PAGE_KEY_PREFIX}${page}`);
        req.onsuccess = () => {
          const rec = req.result as {key: string; value: MushafPagePayload} | undefined;
          resolve(rec?.value ?? null);
        };
        req.onerror = () => reject(req.error);
      });
    }
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_PAGES, 'readonly');
      const req = tx.objectStore(STORE_PAGES).get(page);
      req.onsuccess = () => resolve((req.result as MushafPagePayload) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function saveOfflinePage(
  payload: MushafPagePayload,
  edition: MushafEditionId = payload.edition ?? 'madinah-clean'
): Promise<void> {
  const db = await openDb();
  const tagged: MushafPagePayload = {...payload, edition};
  if (edition === 'maknoon-hafs') {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_META, 'readwrite');
      tx.objectStore(STORE_META).put({
        key: `${MAKNOON_PAGE_KEY_PREFIX}${payload.page}`,
        value: tagged,
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    return;
  }
  if (edition === 'madinah-tajweed') {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_META, 'readwrite');
      tx.objectStore(STORE_META).put({
        key: `${TAJWEED_PAGE_KEY_PREFIX}${payload.page}`,
        value: tagged,
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    return;
  }
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_PAGES, 'readwrite');
    tx.objectStore(STORE_PAGES).put(tagged);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getOfflineTafsir(page: number): Promise<TafsirPagePayload | null> {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_TAFSIR, 'readonly');
      const req = tx.objectStore(STORE_TAFSIR).get(page);
      req.onsuccess = () => resolve((req.result as TafsirPagePayload) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function saveOfflineTafsir(payload: TafsirPagePayload): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_TAFSIR, 'readwrite');
    tx.objectStore(STORE_TAFSIR).put(payload);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getOfflineInventory(
  edition: MushafEditionId = 'madinah-clean'
): Promise<{pages: number[]; tafsirPages: number[]}> {
  try {
    const db = await openDb();
    let pagesPromise: Promise<number[]>;
    if (edition === 'maknoon-hafs') {
      pagesPromise = new Promise<number[]>((resolve, reject) => {
        const tx = db.transaction(STORE_META, 'readonly');
        const req = tx.objectStore(STORE_META).getAllKeys();
        req.onsuccess = () => {
          const keys = (req.result as string[]) ?? [];
          const nums = keys
            .filter((k) => typeof k === 'string' && k.startsWith(MAKNOON_PAGE_KEY_PREFIX))
            .map((k) => Number.parseInt(k.slice(MAKNOON_PAGE_KEY_PREFIX.length), 10))
            .filter((n) => Number.isFinite(n))
            .sort((a, b) => a - b);
          resolve(nums);
        };
        req.onerror = () => reject(req.error);
      });
    } else if (edition === 'madinah-tajweed') {
      pagesPromise = new Promise<number[]>((resolve, reject) => {
        const tx = db.transaction(STORE_META, 'readonly');
        const req = tx.objectStore(STORE_META).getAllKeys();
        req.onsuccess = () => {
          const keys = (req.result as string[]) ?? [];
          const nums = keys
            .filter((k) => typeof k === 'string' && k.startsWith(TAJWEED_PAGE_KEY_PREFIX))
            .map((k) => Number.parseInt(k.slice(TAJWEED_PAGE_KEY_PREFIX.length), 10))
            .filter((n) => Number.isFinite(n))
            .sort((a, b) => a - b);
          resolve(nums);
        };
        req.onerror = () => reject(req.error);
      });
    } else {
      pagesPromise = new Promise<number[]>((resolve, reject) => {
        const tx = db.transaction(STORE_PAGES, 'readonly');
        const req = tx.objectStore(STORE_PAGES).getAllKeys();
        req.onsuccess = () => resolve((req.result as number[]).sort((a, b) => a - b));
        req.onerror = () => reject(req.error);
      });
    }

    const [pages, tafsirPages] = await Promise.all([
      pagesPromise,
      new Promise<number[]>((resolve, reject) => {
        const tx = db.transaction(STORE_TAFSIR, 'readonly');
        const req = tx.objectStore(STORE_TAFSIR).getAllKeys();
        req.onsuccess = () => resolve((req.result as number[]).sort((a, b) => a - b));
        req.onerror = () => reject(req.error);
      }),
    ]);
    return {pages, tafsirPages};
  } catch {
    return {pages: [], tafsirPages: []};
  }
}

export async function clearAllOfflineMushafData(
  edition?: MushafEditionId
): Promise<void> {
  const db = await openDb();
  if (edition === 'maknoon-hafs') {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_META, 'readwrite');
      const store = tx.objectStore(STORE_META);
      const req = store.getAllKeys();
      req.onsuccess = () => {
        const keys = (req.result as string[]) ?? [];
        for (const k of keys) {
          if (typeof k === 'string' && k.startsWith(MAKNOON_PAGE_KEY_PREFIX)) {
            store.delete(k);
          }
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    return;
  }
  if (edition === 'madinah-tajweed') {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_META, 'readwrite');
      const store = tx.objectStore(STORE_META);
      const req = store.getAllKeys();
      req.onsuccess = () => {
        const keys = (req.result as string[]) ?? [];
        for (const k of keys) {
          if (typeof k === 'string' && k.startsWith(TAJWEED_PAGE_KEY_PREFIX)) {
            store.delete(k);
          }
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    return;
  }

  await Promise.all([
    new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_PAGES, 'readwrite');
      tx.objectStore(STORE_PAGES).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    }),
    new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_TAFSIR, 'readwrite');
      tx.objectStore(STORE_TAFSIR).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    }),
  ]);
}

async function safeParseJsonText<T>(raw: string, errorLabel: string): Promise<T> {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.startsWith('<')) {
    throw new Error(errorLabel);
  }
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    throw new Error(errorLabel);
  }
}

async function safeReadFetchJson<T>(res: Response, errorLabel: string): Promise<T> {
  const raw = await res.text();
  return safeParseJsonText<T>(raw, errorLabel);
}

async function fetchWithRateRetry(url: string): Promise<Response> {
  let lastRes: Response | null = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(url);
    lastRes = res;
    if (res.status !== 429 && res.status !== 503) {
      return res;
    }
    await new Promise((resolve) => setTimeout(resolve, 650 * (attempt + 1)));
  }
  return lastRes!;
}

const inFlightWordsText = new Map<number, Promise<TafsirPagePayload>>();

const QURAN_SVG_CDN_ENDPOINTS = [
  'https://cdn.jsdelivr.net/gh/quran-ws/quran-svg@main/mushafs/hafs/kfqc',
  'https://raw.githubusercontent.com/quran-ws/quran-svg/main/mushafs/hafs/kfqc',
];

async function fetchFromCdnWithFallback(relPath: string): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 3500);
  try {
    const attempts = QURAN_SVG_CDN_ENDPOINTS.map(async (base) => {
      const res = await fetch(`${base}/${relPath}`, {signal: controller.signal});
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res;
    });
    return await Promise.any(attempts);
  } finally {
    clearTimeout(timeoutId);
  }
}

const inFlightPages = new Map<string, Promise<MushafPagePayload>>();

function projectPolygonToMaknoonBox(
  polygon: string,
  mapX: (x: number) => number,
  mapY: (y: number) => number
): {projectedPolygon: string; svgPathD: string} {
  const trimmed = polygon.trim();
  if (!trimmed) return {projectedPolygon: '', svgPathD: ''};

  const segments = /^M/i.test(trimmed)
    ? trimmed.split(/(?=\b[Mm]\b)/).map((s) => s.trim()).filter(Boolean)
    : [trimmed];

  const projectedPaths: string[] = [];
  for (const seg of segments) {
    const nums = seg.match(/-?\d+(?:\.\d+)?/g);
    if (!nums || nums.length < 6) continue;
    const cmds: string[] = [];
    for (let i = 0; i + 1 < nums.length; i += 2) {
      const px = mapX(Number(nums[i]));
      const py = mapY(Number(nums[i + 1]));
      cmds.push(`${i === 0 ? 'M' : 'L'} ${px.toFixed(2)} ${py.toFixed(2)}`);
    }
    cmds.push('Z');
    projectedPaths.push(cmds.join(' '));
  }

  const joined = projectedPaths.join(' ');
  return {projectedPolygon: joined, svgPathD: joined};
}

function buildMaknoonPageSvgAndAyahs(
  rawSvg: string,
  page: number,
  rawAyahs: RawAyahEntry[]
): {svg: string; ayahs: RawAyahEntry[]} {
  const vbMatch = rawSvg.match(/viewBox="([^"]+)"/);
  const vbNums = vbMatch?.[1]
    .trim()
    .split(/\s+/)
    .map(Number)
    .filter((n) => Number.isFinite(n));
  const vbW = vbNums && vbNums.length === 4 ? vbNums[2] : page <= 2 ? 240.74 : 293.23;
  const vbH = vbNums && vbNums.length === 4 ? vbNums[3] : page <= 2 ? 323.95 : 484.99;

  let minX = 0;
  let maxX = 342.5;
  let minY = 0;
  let maxY = 550;

  if (page <= 2 && rawAyahs.length > 0) {
    minX = Infinity;
    minY = Infinity;
    maxX = -Infinity;
    maxY = -Infinity;
    for (const a of rawAyahs) {
      const nums = a.polygon.match(/-?\d+(?:\.\d+)?/g);
      if (!nums) continue;
      for (let i = 0; i + 1 < nums.length; i += 2) {
        const px = Number(nums[i]);
        const py = Number(nums[i + 1]);
        if (px < minX) minX = px;
        if (px > maxX) maxX = px;
        if (py < minY) minY = py;
        if (py > maxY) maxY = py;
      }
    }
    if (!Number.isFinite(minX)) {
      minX = 0;
      maxX = 240;
      minY = 0;
      maxY = 260;
    }
  }

  const targetLeft = page <= 2 ? 34 : 22.16;
  const targetWidth = page <= 2 ? Math.max(80, vbW - 68) : 248.91;
  const targetTop = page <= 2 ? 78 : vbH * (38 / 484.99);
  const targetHeight = page <= 2 ? Math.max(80, vbH - 162) : vbH * (411.43 / 484.99);

  const srcW = Math.max(1, maxX - minX);
  const srcH = Math.max(1, maxY - minY);
  const mapX = (sx: number) => targetLeft + ((sx - minX) / srcW) * targetWidth;
  const mapY = (sy: number) => targetTop + ((sy - minY) / srcH) * targetHeight;

  const projectedAyahs: RawAyahEntry[] = [];
  const polygonElements: string[] = [];

  for (const ayah of rawAyahs) {
    const {projectedPolygon, svgPathD} = projectPolygonToMaknoonBox(ayah.polygon, mapX, mapY);
    projectedAyahs.push({
      surahNumber: ayah.surahNumber,
      ayahNumber: ayah.ayahNumber,
      x: Number(mapX(ayah.x).toFixed(2)),
      y: Number(mapY(ayah.y).toFixed(2)),
      polygon: projectedPolygon,
    });
    if (svgPathD) {
      polygonElements.push(
        `<path class="ayahPolygon" data-surah="${ayah.surahNumber}" data-ayah="${ayah.ayahNumber}" d="${svgPathD}" />`
      );
    }
  }

  let taggedSvg = rawSvg;
  if (!/data-edition=/.test(taggedSvg)) {
    taggedSvg = taggedSvg.replace(/<svg\b/, '<svg data-edition="maknoon-hafs"');
  }
  if (polygonElements.length > 0) {
    const overlayGroup = `<g class="maknoon-ayah-polygons">${polygonElements.join('')}</g>`;
    taggedSvg = taggedSvg.replace(/<\/svg>\s*$/i, `${overlayGroup}</svg>`);
  }

  return {svg: taggedSvg, ayahs: projectedAyahs};
}

export function injectAyahPolygonsIfMissing(
  rawSvg: string,
  ayahs: RawAyahEntry[]
): string {
  if (rawSvg.includes('class="ayahPolygon"')) return rawSvg;
  const polyElements: string[] = [];
  for (const a of ayahs) {
    const trimmed = (a.polygon || '').trim();
    if (!trimmed) continue;
    let d = '';
    if (/^[Mm]/i.test(trimmed)) {
      d = trimmed;
    } else {
      const nums = trimmed.match(/-?\d+(?:\.\d+)?/g);
      if (nums && nums.length >= 6) {
        const cmds: string[] = [];
        for (let i = 0; i + 1 < nums.length; i += 2) {
          cmds.push(`${i === 0 ? 'M' : 'L'} ${nums[i]} ${nums[i + 1]}`);
        }
        d = `${cmds.join(' ')} Z`;
      }
    }
    if (d) {
      polyElements.push(
        `<path class="ayahPolygon" data-surah="${a.surahNumber}" data-ayah="${a.ayahNumber}" surah="${a.surahNumber}" ayah="${a.ayahNumber}" d="${d}" fill-opacity="0" />`
      );
    }
  }
  if (polyElements.length === 0) return rawSvg;
  const group = `<g class="tajweed-ayah-polygons">${polyElements.join('')}</g>`;
  return rawSvg.replace(/<\/svg>\s*$/i, `${group}</svg>`);
}

/**
 * Fetches an authentic Mushaf SVG page (King Fahd Clean SVG or Maknoon Hafs SVG)
 * with resilient caching and automatic fallback.
 */
export async function loadPageResilient(
  page: number,
  edition: MushafEditionId = 'madinah-clean'
): Promise<MushafPagePayload> {
  const flightKey = `${edition}:${page}`;
  const existing = inFlightPages.get(flightKey);
  if (existing) return existing;

  const task = (async (): Promise<MushafPagePayload> => {
    try {
      const local = await Promise.race([
        getOfflinePage(page, edition),
        new Promise<null>((r) => setTimeout(() => r(null), 150)),
      ]);
      if (
        local &&
        typeof local.svg === 'string' &&
        local.svg.includes('<svg') &&
        Array.isArray(local.ayahs)
      ) {
        return {...local, edition};
      }
    } catch {
      // Ignore cache read errors and proceed to network
    }

    try {
      const code = String(page).padStart(3, '0');
      if (edition === 'maknoon-hafs') {
        const [svgRes, jsonRes] = await Promise.all([
          fetch(`/api/mushaf/maknoon/${page}`),
          fetchFromCdnWithFallback(`json/${code}.json`).catch(() => null),
        ]);
        if (!svgRes.ok) {
          throw new Error(`HTTP ${svgRes.status}`);
        }
        const rawSvg = await svgRes.text();
        let rawAyahs: RawAyahEntry[] = [];
        if (jsonRes) {
          const jsonRaw = await jsonRes.text();
          rawAyahs = await safeParseJsonText<RawAyahEntry[]>(
            jsonRaw,
            `تعذر قراءة بيانات إحداثيات الصفحة ${page}`
          ).catch(() => []);
        }

        const {svg, ayahs} = buildMaknoonPageSvgAndAyahs(rawSvg, page, rawAyahs);
        const payload: MushafPagePayload = {
          page,
          edition: 'maknoon-hafs',
          svg,
          ayahs,
          sha256Svg: '',
          sha256Json: '',
          cached: false,
        };

        void (async () => {
          try {
            const shaSvg = await computeSha256Hex(svg);
            await saveOfflinePage({...payload, sha256Svg: shaSvg}, 'maknoon-hafs');
          } catch {
            // Ignore background save error
          }
        })();

        return payload;
      }

      if (edition === 'madinah-tajweed') {
        const [svgRes, jsonRes] = await Promise.all([
          fetch(`/api/mushaf/madinah-tajweed/${page}`),
          fetchFromCdnWithFallback(`json/${code}.json`).catch(() => null),
        ]);
        if (!svgRes.ok) {
          throw new Error(`HTTP ${svgRes.status}`);
        }
        const rawSvg = await svgRes.text();
        let parsedAyahs: RawAyahEntry[] = [];
        if (jsonRes) {
          const jsonRaw = await jsonRes.text();
          parsedAyahs = await safeParseJsonText<RawAyahEntry[]>(
            jsonRaw,
            `تعذر قراءة بيانات إحداثيات الصفحة ${page}`
          ).catch(() => []);
        }

        const svgWithPolygons = injectAyahPolygonsIfMissing(rawSvg, parsedAyahs);
        const payload: MushafPagePayload = {
          page,
          edition: 'madinah-tajweed',
          svg: svgWithPolygons,
          ayahs: parsedAyahs,
          sha256Svg: '',
          sha256Json: '',
          cached: false,
        };

        void (async () => {
          try {
            const shaSvg = await computeSha256Hex(svgWithPolygons);
            await saveOfflinePage({...payload, sha256Svg: shaSvg}, 'madinah-tajweed');
          } catch {
            // Ignore background save error
          }
        })();

        return payload;
      }

      const [svgRes, jsonRes] = await Promise.all([
        fetchFromCdnWithFallback(`svg/${code}.svg`),
        fetchFromCdnWithFallback(`json/${code}.json`),
      ]);

      const svg = await svgRes.text();
      const jsonRaw = await jsonRes.text();
      const parsedAyahs = await safeParseJsonText<MushafPagePayload['ayahs']>(
        jsonRaw,
        `تعذر قراءة بيانات إحداثيات الصفحة ${page}`
      );

      const payload: MushafPagePayload = {
        page,
        edition: 'madinah-clean',
        svg,
        ayahs: parsedAyahs,
        sha256Svg: '',
        sha256Json: '',
        cached: false,
      };

      void (async () => {
        try {
          const [shaSvg, shaJson] = await Promise.all([
            computeSha256Hex(svg),
            computeSha256Hex(jsonRaw),
          ]);
          await saveOfflinePage(
            {
              ...payload,
              sha256Svg: shaSvg,
              sha256Json: shaJson,
            },
            'madinah-clean'
          );
        } catch {
          // Ignore background offline save errors
        }
      })();

      return payload;
    } catch {
      return {
        page,
        edition,
        svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 550 850" width="100%" height="100%" style="background:#141412;color:#E5DEC9;"><rect width="550" height="850" fill="#141412"/><text x="275" y="400" text-anchor="middle" font-family="Amiri Quran, serif" font-size="28" fill="#E5DEC9">صفحة ${page}</text><text x="275" y="450" text-anchor="middle" font-family="Cairo, sans-serif" font-size="16" fill="#A89F8D">جاري تحميل المصحف...</text></svg>`,
        ayahs: [
          {
            surahNumber: 1,
            ayahNumber: 1,
            x: 0,
            y: 0,
            polygon: '',
          },
        ],
        sha256Svg: '',
        sha256Json: '',
        cached: true,
      };
    }
  })();

  inFlightPages.set(flightKey, task);
  try {
    return await task;
  } finally {
    inFlightPages.delete(flightKey);
  }
}

/**
 * Fetches Tafsir Al-Muyassar + Uthmani Quran text (text-only, zero reciter audio).
 */
export async function loadTafsirResilient(page: number): Promise<TafsirPagePayload> {
  const local = await getOfflineTafsir(page);
  if (local && Array.isArray(local.ayahs) && local.ayahs.length > 0) {
    return local;
  }

  const [muyassarRes, uthmaniRes] = await Promise.all([
    fetch(`${ALQURAN_UPSTREAM}/page/${page}/ar.muyassar`),
    fetch(`${ALQURAN_UPSTREAM}/page/${page}/quran-uthmani`),
  ]);

  if (!muyassarRes.ok || !uthmaniRes.ok) {
    throw new Error(`تعذر تحميل التفسير الميسر للصفحة ${page}`);
  }

  const [muyassarJson, uthmaniJson] = await Promise.all([
    safeReadFetchJson<{data?: {ayahs?: Array<{surah: {number: number}; numberInSurah: number; text: string}>}}>(
      muyassarRes,
      `تعذر قراءة بيانات التفسير للصفحة ${page} — الخادم أرجع استجابة غير صالحة.`
    ),
    safeReadFetchJson<{
      data?: {
        ayahs?: Array<{
          number: number;
          numberInSurah: number;
          text: string;
          surah: {number: number; name: string};
        }>;
      };
    }>(
      uthmaniRes,
      `تعذر قراءة نص آيات الصفحة ${page} — يرجى التحقق من الاتصال والمحاولة مجدداً.`
    ),
  ]);

  const tAyahs = muyassarJson?.data?.ayahs ?? [];
  const uAyahs = uthmaniJson?.data?.ayahs ?? [];

  const ayahs = uAyahs.map(
    (
      item: {
        number: number;
        numberInSurah: number;
        text: string;
        surah: {number: number; name: string};
      },
      idx: number
    ) => {
      const tMatch =
        tAyahs.find(
          (t: {surah: {number: number}; numberInSurah: number}) =>
            t.surah.number === item.surah.number && t.numberInSurah === item.numberInSurah
        ) ?? tAyahs[idx];
      return {
        globalNumber: item.number,
        surahNumber: item.surah.number,
        surahName: item.surah.name,
        ayahNumber: item.numberInSurah,
        text: item.text,
        tafsirMuyassar: tMatch?.text ?? '',
      };
    }
  );

  const payload: TafsirPagePayload = {
    page,
    edition: 'ar.muyassar',
    ayahs,
    sha256: await computeSha256Hex(JSON.stringify(ayahs)),
  };
  await saveOfflineTafsir(payload);
  return payload;
}

/**
 * Fast page-text loader for live recitation tracking:
 * 1. Returns offline Tafsir/Uthmani payload immediately if cached.
 * 2. Checks lightweight uthmani-only IndexedDB cache in STORE_META.
 * 3. Fetches ONLY quran-uthmani (single request, no ar.muyassar wait) and caches in STORE_META.
 */
export async function loadPageWordsTextResilient(page: number): Promise<TafsirPagePayload> {
  const localTafsir = await getOfflineTafsir(page);
  if (localTafsir && Array.isArray(localTafsir.ayahs) && localTafsir.ayahs.length > 0) {
    return localTafsir;
  }

  const cacheKey = `uthmani:${page}`;
  try {
    const db = await openDb();
    const cached = await new Promise<{key: string; value: TafsirPagePayload} | null>(
      (resolve, reject) => {
        const tx = db.transaction(STORE_META, 'readonly');
        const req = tx.objectStore(STORE_META).get(cacheKey);
        req.onsuccess = () =>
          resolve((req.result as {key: string; value: TafsirPagePayload}) ?? null);
        req.onerror = () => reject(req.error);
      }
    );
    if (cached?.value && Array.isArray(cached.value.ayahs) && cached.value.ayahs.length > 0) {
      return cached.value;
    }
  } catch {
    // Ignore cache read error and fetch from network
  }

  const existing = inFlightWordsText.get(page);
  if (existing) return existing;

  const task = (async (): Promise<TafsirPagePayload> => {
    const uthmaniRes = await fetchWithRateRetry(`${ALQURAN_UPSTREAM}/page/${page}/quran-uthmani`);
    if (!uthmaniRes.ok) {
      throw new Error(`تعذر تحميل نص آيات الصفحة ${page}`);
    }

    const uthmaniJson = await safeReadFetchJson<{
      data?: {
        ayahs?: Array<{
          number: number;
          numberInSurah: number;
          text: string;
          surah: {number: number; name: string};
        }>;
      };
    }>(uthmaniRes, `تعذر قراءة نص آيات الصفحة ${page}`);

    const uAyahs = uthmaniJson?.data?.ayahs ?? [];
    const ayahs = uAyahs.map((item) => ({
      globalNumber: item.number,
      surahNumber: item.surah.number,
      surahName: item.surah.name,
      ayahNumber: item.numberInSurah,
      text: item.text,
      tafsirMuyassar: '',
    }));

    const payload: TafsirPagePayload = {
      page,
      edition: 'quran-uthmani',
      ayahs,
      sha256: await computeSha256Hex(JSON.stringify(ayahs)),
    };

    try {
      const db = await openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_META, 'readwrite');
        tx.objectStore(STORE_META).put({key: cacheKey, value: payload});
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      // Ignore cache write error
    }

    return payload;
  })();

  inFlightWordsText.set(page, task);
  try {
    return await task;
  } finally {
    inFlightWordsText.delete(page);
  }
}

/**
 * Fetches and caches a trusted Quran translation edition for a page in IndexedDB.
 */
export async function loadPageTranslationResilient(
  page: number,
  editionId: string
): Promise<PageTranslationPayload> {
  const safeEdition = editionId.trim() || 'en.sahih';
  const cacheKey = `tr:${safeEdition}:${page}`;

  try {
    const db = await openDb();
    const cached = await new Promise<{key: string; value: PageTranslationPayload} | null>(
      (resolve, reject) => {
        const tx = db.transaction(STORE_META, 'readonly');
        const req = tx.objectStore(STORE_META).get(cacheKey);
        req.onsuccess = () =>
          resolve((req.result as {key: string; value: PageTranslationPayload}) ?? null);
        req.onerror = () => reject(req.error);
      }
    );
    if (cached?.value && Array.isArray(cached.value.ayahs) && cached.value.ayahs.length > 0) {
      return cached.value;
    }
  } catch {
    // Ignore cache read error and proceed to network fetch
  }

  const res = await fetch(`${ALQURAN_UPSTREAM}/page/${page}/${encodeURIComponent(safeEdition)}`);
  if (!res.ok) {
    throw new Error(`تعذر تحميل الترجمة المعتمدة للصفحة ${page}`);
  }

  const json = await safeReadFetchJson<{
    data?: {ayahs?: Array<{numberInSurah: number; text: string; surah: {number: number}}>};
  }>(res, `تعذر قراءة بيانات الترجمة للصفحة ${page}`);
  const rawAyahs = json?.data?.ayahs ?? [];
  const ayahs = rawAyahs.map(
    (item: {numberInSurah: number; text: string; surah: {number: number}}) => ({
      surahNumber: item.surah.number,
      ayahNumber: item.numberInSurah,
      text: item.text ?? '',
    })
  );

  const payload: PageTranslationPayload = {
    page,
    edition: safeEdition,
    ayahs,
  };

  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_META, 'readwrite');
      tx.objectStore(STORE_META).put({key: cacheKey, value: payload});
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore cache write error
  }

  return payload;
}

export function loadReadingSettings(): ReadingSettings {
  try {
    const raw = localStorage.getItem('mushaf-settings-v2');
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<ReadingSettings>;
    const themeId =
      parsed.themeId === 'classic-dark' || parsed.themeId === 'classic-light'
        ? parsed.themeId
        : parsed.themeId === ('aged-parchment' as unknown) ||
          parsed.themeId === ('madinah-reference' as unknown)
        ? 'classic-light'
        : DEFAULT_SETTINGS.themeId;

    const displayMode =
      parsed.displayMode === 'single' ||
      parsed.displayMode === 'spread' ||
      parsed.displayMode === 'vertical'
        ? parsed.displayMode
        : DEFAULT_SETTINGS.displayMode;

    const rawDim =
      typeof parsed.nightDimLevel === 'number' && Number.isFinite(parsed.nightDimLevel)
        ? parsed.nightDimLevel
        : DEFAULT_SETTINGS.nightDimLevel;
    const nightDimLevel = Math.max(0.15, Math.min(0.85, rawDim));

    const tafsirLanguageMode =
      parsed.tafsirLanguageMode === 'foreign' ? 'foreign' : 'arabic';

    const editionCandidate = parsed.mushafEdition;
    const mushafEdition: MushafEditionId =
      editionCandidate === 'maknoon-hafs'
        ? 'maknoon-hafs'
        : editionCandidate === 'madinah-tajweed'
        ? 'madinah-tajweed'
        : 'madinah-clean';

    return {
      themeId,
      mushafEdition,
      zoom: parsed.zoom ?? DEFAULT_SETTINGS.zoom,
      showMarginalIndicators:
        parsed.showMarginalIndicators ?? DEFAULT_SETTINGS.showMarginalIndicators,
      fitMode: parsed.fitMode ?? DEFAULT_SETTINGS.fitMode,
      displayMode,
      tasmeeMode: false,
      keepScreenAwake: parsed.keepScreenAwake ?? DEFAULT_SETTINGS.keepScreenAwake,
      focusedNightMode: Boolean(parsed.focusedNightMode),
      nightDimLevel,
      tafsirLanguageMode,
      foreignTranslationEdition:
        typeof parsed.foreignTranslationEdition === 'string' &&
        parsed.foreignTranslationEdition.trim().length > 0
          ? parsed.foreignTranslationEdition
          : DEFAULT_SETTINGS.foreignTranslationEdition,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveReadingSettings(settings: ReadingSettings): void {
  try {
    localStorage.setItem('mushaf-settings-v2', JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Bounded 5-page LRU memory cache so all 604 SVG pages are never loaded into RAM at once.
 */
export class MushafLruCache {
  private map = new Map<number, MushafPagePayload>();
  private readonly maxEntries: number;

  constructor(maxEntries = 5) {
    this.maxEntries = maxEntries;
  }

  get(page: number): MushafPagePayload | undefined {
    const hit = this.map.get(page);
    if (!hit) return undefined;
    this.map.delete(page);
    this.map.set(page, hit);
    return hit;
  }

  set(page: number, payload: MushafPagePayload): void {
    if (this.map.has(page)) {
      this.map.delete(page);
    } else if (this.map.size >= this.maxEntries) {
      const oldestKey = this.map.keys().next().value;
      if (oldestKey !== undefined) {
        this.map.delete(oldestKey);
      }
    }
    this.map.set(page, payload);
  }
}

// Pre-warm initial Quran page immediately as soon as module loads in the browser
if (typeof window !== 'undefined') {
  void (async () => {
    try {
      const rawPos = localStorage.getItem('boslah-reading-position-v1');
      let targetPage = 1;
      if (rawPos) {
        const parsed = JSON.parse(rawPos) as {page?: number};
        if (typeof parsed.page === 'number' && parsed.page >= 1 && parsed.page <= 604) {
          targetPage = parsed.page;
        }
      }
      const bootSettings = loadReadingSettings();
      await loadPageResilient(targetPage, bootSettings.mushafEdition);
    } catch {
      // Ignore background pre-warm errors
    }
  })();
}
