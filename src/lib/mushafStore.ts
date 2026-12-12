import {
  applyTajweedToLetterSvg,
  extractWordsFromLetterSvg,
  type PageWordIndexEntry,
  type TajweedAnnotationsDataset,
} from './tajweedSvgColorizer';
import {
  normalizeHexColor,
  type CustomMushafColors,
  type MushafEditionId,
  type MushafPagePayload,
  type PageTranslationPayload,
  type ProgressBookmark,
  type RawAyahEntry,
  type ReadingSettings,
  type TafsirPagePayload,
  type WordMeaningEntry,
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
  customTheme: null,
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
  foreignTranslationEdition: 'en_sahih',
  glassThickness: 1.2,
  bezelWidth: 26,
  specularOpacity: 0.85,
  specularSaturation: 0.35,
  surfaceType: 'squircle',
  draggableLensActive: false,
  adaptiveZoomMode: false,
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

const TAJWEED_PAGE_KEY_PREFIX = 'tajweed-page-v2:';

export async function getOfflinePage(
  page: number,
  edition: MushafEditionId = 'madinah-clean'
): Promise<MushafPagePayload | null> {
  try {
    const db = await openDb();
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
    if (edition === 'madinah-tajweed') {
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

let autoDownloadRunning = false;
let autoDownloadAbort = false;

export function startAutoBackgroundQuranDownload(
  edition: MushafEditionId = 'madinah-clean'
): () => void {
  if (autoDownloadRunning) {
    return () => {};
  }
  autoDownloadRunning = true;
  autoDownloadAbort = false;

  void (async () => {
    try {
      const inv = await getOfflineInventory(edition);
      const pageSet = new Set(inv.pages);
      const tafsirSet = new Set(inv.tafsirPages);

      for (let p = 1; p <= 604; p++) {
        if (autoDownloadAbort) break;
        const needPage = !pageSet.has(p);
        const needTafsir = !tafsirSet.has(p);
        if (!needPage && !needTafsir) continue;

        await new Promise((r) => setTimeout(r, 160));
        if (autoDownloadAbort) break;

        if (needPage) {
          try {
            await loadPageResilient(p, edition);
            pageSet.add(p);
          } catch {
            // Ignore background fetch failure, will retry next idle pass
          }
        }
        if (needTafsir) {
          try {
            await loadTafsirResilient(p);
            tafsirSet.add(p);
          } catch {
            // Ignore background fetch failure
          }
        }
      }
    } finally {
      autoDownloadRunning = false;
    }
  })();

  return () => {
    autoDownloadAbort = true;
  };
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

const TAJWEED_LETTER_SVG_BASE = 'https://cdn.quran.ws/svg/elements/v2.0.0/letters/pages';
const TAJWEED_WORD_INDEX_BASE = 'https://cdn.quran.ws/svg/elements/v2.0.0/words/index/by-page';
const TAJWEED_ANNOTATIONS_ENDPOINTS = [
  'https://cdn.jsdelivr.net/npm/@quran.ws/tajwid-annotations@0.1.0/uthmani-hafs.json',
  'https://unpkg.com/@quran.ws/tajwid-annotations@0.1.0/uthmani-hafs.json',
];
const TAJWEED_ANNOTATIONS_META_KEY = 'tajweed-annotations-v0.1.0';

let backendApiUnavailable = false;
let tajweedAnnotationsPromise: Promise<TajweedAnnotationsDataset> | null = null;
const clientWordIndexCache = new Map<number, PageWordIndexEntry[]>();

function shouldTryBackendApi(): boolean {
  if (backendApiUnavailable) return false;
  if (typeof window !== 'undefined' && /\.github\.io$/i.test(window.location.hostname)) {
    return false;
  }
  return true;
}

async function tryFetchSvgFromBackendApi(apiPath: string): Promise<string | null> {
  if (!shouldTryBackendApi()) return null;
  try {
    const res = await fetch(apiPath);
    if (!res.ok) {
      if (res.status === 404 || res.status === 405) {
        backendApiUnavailable = true;
      }
      return null;
    }
    const text = await res.text();
    if (!text.includes('<svg')) {
      backendApiUnavailable = true;
      return null;
    }
    return text;
  } catch {
    return null;
  }
}

async function fetchSvgFromAnyEndpoint(urls: string[], timeoutMs = 8000): Promise<string> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const attempts = urls.map(async (url) => {
      const res = await fetch(url, {signal: controller.signal});
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      if (!text.includes('<svg')) {
        throw new Error('Invalid SVG response');
      }
      return text;
    });
    return await Promise.any(attempts);
  } finally {
    clearTimeout(timeoutId);
  }
}

async function loadTajweedAnnotationsClient(): Promise<TajweedAnnotationsDataset> {
  if (tajweedAnnotationsPromise) return tajweedAnnotationsPromise;

  tajweedAnnotationsPromise = (async (): Promise<TajweedAnnotationsDataset> => {
    try {
      const db = await openDb();
      const cached = await new Promise<{key: string; value: TajweedAnnotationsDataset} | null>(
        (resolve, reject) => {
          const tx = db.transaction(STORE_META, 'readonly');
          const req = tx.objectStore(STORE_META).get(TAJWEED_ANNOTATIONS_META_KEY);
          req.onsuccess = () =>
            resolve(
              (req.result as {key: string; value: TajweedAnnotationsDataset}) ?? null
            );
          req.onerror = () => reject(req.error);
        }
      );
      if (
        cached?.value &&
        Array.isArray(cached.value.ruleIds) &&
        cached.value.spans &&
        typeof cached.value.spans === 'object'
      ) {
        return cached.value;
      }
    } catch {
      // Proceed to network fetch
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 14000);
    let dataset: TajweedAnnotationsDataset;
    try {
      dataset = await Promise.any(
        TAJWEED_ANNOTATIONS_ENDPOINTS.map(async (url) => {
          const res = await fetch(url, {signal: controller.signal});
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const json = (await res.json()) as TajweedAnnotationsDataset;
          if (!json || !Array.isArray(json.ruleIds) || !json.spans) {
            throw new Error('Invalid Tajweed dataset');
          }
          return json;
        })
      );
    } finally {
      clearTimeout(timeoutId);
    }

    void (async () => {
      try {
        const db = await openDb();
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(STORE_META, 'readwrite');
          tx.objectStore(STORE_META).put({
            key: TAJWEED_ANNOTATIONS_META_KEY,
            value: dataset,
          });
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        });
      } catch {
        // Ignore IndexedDB cache errors
      }
    })();

    return dataset;
  })().catch((err) => {
    tajweedAnnotationsPromise = null;
    throw err;
  });

  return tajweedAnnotationsPromise;
}

async function fetchWordIndexClient(pageNum: number): Promise<PageWordIndexEntry[]> {
  const cached = clientWordIndexCache.get(pageNum);
  if (cached) return cached;

  const code = String(pageNum).padStart(3, '0');
  const res = await fetch(`${TAJWEED_WORD_INDEX_BASE}/${code}.json`);
  if (!res.ok) return [];
  const parsed = (await res.json()) as {words?: PageWordIndexEntry[]};
  const words = Array.isArray(parsed.words) ? parsed.words : [];
  clientWordIndexCache.set(pageNum, words);
  if (clientWordIndexCache.size > 60) {
    const oldest = clientWordIndexCache.keys().next().value;
    if (oldest !== undefined) clientWordIndexCache.delete(oldest);
  }
  return words;
}

export async function fetchRawLettersSvg(page: number): Promise<string> {
  const safePage = Math.max(1, Math.min(604, Math.floor(page)));
  const code = String(safePage).padStart(3, '0');
  return fetchSvgFromAnyEndpoint([`${TAJWEED_LETTER_SVG_BASE}/${code}.svg`], 10000);
}

async function buildTajweedSvgClientSide(page: number): Promise<string> {
  const code = String(page).padStart(3, '0');
  const [rawSvg, annotations] = await Promise.all([
    fetchSvgFromAnyEndpoint([`${TAJWEED_LETTER_SVG_BASE}/${code}.svg`], 10000),
    loadTajweedAnnotationsClient(),
  ]);

  const pageWords = extractWordsFromLetterSvg(rawSvg);
  const contextPromises: Array<Promise<PageWordIndexEntry[]>> = [];

  if (pageWords.length > 0) {
    const firstWord = pageWords[0];
    if (firstWord.wordNum > 1 && page > 1) {
      contextPromises.push(
        fetchWordIndexClient(page - 1)
          .then((list) => list.filter((w) => w.ayah_key === firstWord.ayahKey))
          .catch(() => [])
      );
    }
    const lastWord = pageWords[pageWords.length - 1];
    if (page < 604 && !rawSvg.includes(`data-ayah-key="${lastWord.ayahKey}"`)) {
      contextPromises.push(
        fetchWordIndexClient(page + 1)
          .then((list) => list.filter((w) => w.ayah_key === lastWord.ayahKey))
          .catch(() => [])
      );
    }
  }

  const extraChunks = contextPromises.length > 0 ? await Promise.all(contextPromises) : [];
  return applyTajweedToLetterSvg(rawSvg, annotations, extraChunks.flat());
}

export const TAJWEED_FATIHAT_OFFSET_X = 53.3109;
export const TAJWEED_FATIHAT_OFFSET_Y = 198.4777;

function shiftPolygonCoordinates(polygon: string, dx: number, dy: number): string {
  const trimmed = polygon.trim();
  if (!trimmed) return polygon;
  if (/^[Mm]/i.test(trimmed)) {
    const segments = trimmed.split(/(?=\b[Mm]\b)/).map((s) => s.trim()).filter(Boolean);
    const paths: string[] = [];
    for (const seg of segments) {
      const nums = seg.match(/-?\d+(?:\.\d+)?/g);
      if (!nums || nums.length < 6) continue;
      const cmds: string[] = [];
      for (let i = 0; i + 1 < nums.length; i += 2) {
        const px = Number(nums[i]) + dx;
        const py = Number(nums[i + 1]) + dy;
        cmds.push(`${i === 0 ? 'M' : 'L'} ${px.toFixed(2)} ${py.toFixed(2)}`);
      }
      cmds.push('Z');
      paths.push(cmds.join(' '));
    }
    return paths.join(' ');
  }

  const nums = trimmed.match(/-?\d+(?:\.\d+)?/g);
  if (!nums || nums.length < 6) return polygon;
  const pairs: string[] = [];
  for (let i = 0; i + 1 < nums.length; i += 2) {
    const px = Number(nums[i]) + dx;
    const py = Number(nums[i + 1]) + dy;
    pairs.push(`${px.toFixed(2)},${py.toFixed(2)}`);
  }
  return pairs.join(' ');
}

/**
 * Aligns kfqc/json Ayah coordinates into letters/pages SVG coordinates on pages 1-2
 * where quran-ws/svg/elements uses viewBox="0 0 345 550" shifted by (+53.3109, +198.4777).
 */
export function alignAyahsForTajweedPage(
  page: number,
  ayahs: RawAyahEntry[]
): RawAyahEntry[] {
  if (page > 2 || ayahs.length === 0) return ayahs;
  return ayahs.map((a) => ({
    ...a,
    x: Number((a.x + TAJWEED_FATIHAT_OFFSET_X).toFixed(2)),
    y: Number((a.y + TAJWEED_FATIHAT_OFFSET_Y).toFixed(2)),
    polygon: shiftPolygonCoordinates(
      a.polygon,
      TAJWEED_FATIHAT_OFFSET_X,
      TAJWEED_FATIHAT_OFFSET_Y
    ),
  }));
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
 * Fetches an authentic Mushaf SVG page (King Fahd Clean SVG or Madinah Tajweed SVG)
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
      if (edition === 'madinah-tajweed') {
        const [apiSvg, jsonRes] = await Promise.all([
          tryFetchSvgFromBackendApi(`/api/mushaf/madinah-tajweed/${page}`),
          fetchFromCdnWithFallback(`json/${code}.json`).catch(() => null),
        ]);
        const rawSvg = apiSvg ?? (await buildTajweedSvgClientSide(page));
        let parsedAyahs: RawAyahEntry[] = [];
        if (jsonRes) {
          const jsonRaw = await jsonRes.text();
          parsedAyahs = await safeParseJsonText<RawAyahEntry[]>(
            jsonRaw,
            `تعذر قراءة بيانات إحداثيات الصفحة ${page}`
          ).catch(() => []);
        }

        const alignedAyahs = alignAyahsForTajweedPage(page, parsedAyahs);
        const svgWithPolygons = injectAyahPolygonsIfMissing(rawSvg, alignedAyahs);
        const payload: MushafPagePayload = {
          page,
          edition: 'madinah-tajweed',
          svg: svgWithPolygons,
          ayahs: alignedAyahs,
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

const GHARIB_CDN_BASE =
  'https://cdn.jsdelivr.net/gh/spa5k/tafsir_api@main/tafsir/al-muyassar-fi-al-gharib';
const wordMeaningSurahMemCache = new Map<number, Map<number, WordMeaningEntry[]>>();
const inFlightWordMeaningSurahs = new Map<number, Promise<Map<number, WordMeaningEntry[]> | null>>();

/**
 * Parses Arabic word-meaning lines such as "﴿ٱلۡقَيُّومُ﴾: القائمُ على كلِّ شيءٍ."
 * into structured {word, meaning} entries for clean RTL presentation.
 */
export function parseArabicWordMeanings(rawText: string): WordMeaningEntry[] {
  const cleaned = rawText.replace(/\r/g, '').trim();
  if (!cleaned) return [];

  const blocks = cleaned
    .split(/\n{2,}|\n(?=[﴿{])/)
    .map((b) => b.trim())
    .filter(Boolean);

  const entries: WordMeaningEntry[] = [];
  for (const block of blocks) {
    const normalized = block.replace(/\s+/g, ' ').trim();
    const match = normalized.match(/^[﴿{]([^﴾}]+)[﴾}]\s*[:：]?\s*(.+)$/);
    if (match) {
      const word = match[1].trim();
      const meaning = match[2].trim();
      if (word && meaning) {
        entries.push({word, meaning});
      }
    } else if (normalized) {
      entries.push({word: '', meaning: normalized});
    }
  }
  return entries;
}

function normalizeSurahWordMeaningsPayload(raw: unknown): Array<[number, WordMeaningEntry[]]> {
  const list = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object' && Array.isArray((raw as {ayahs?: unknown[]}).ayahs)
      ? (raw as {ayahs: unknown[]}).ayahs
      : [];

  const out: Array<[number, WordMeaningEntry[]]> = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as {ayah?: unknown; text?: unknown};
    const ayahNum = Number(rec.ayah);
    const text = typeof rec.text === 'string' ? rec.text : '';
    if (!Number.isFinite(ayahNum) || ayahNum < 1 || !text.trim()) continue;
    const parsed = parseArabicWordMeanings(text);
    if (parsed.length > 0) {
      out.push([ayahNum, parsed]);
    }
  }
  return out;
}

/**
 * Loads concise Arabic word meanings ("معاني الكلمات" — Al-Muyassar fi Gharib Al-Quran)
 * for a given Surah/Ayah if available, cached per Surah in IndexedDB & memory.
 * Returns null silently when unavailable (so Tafsir Al-Muyassar still renders unaffected).
 */
export async function loadAyahWordMeaningsResilient(
  surahNumber: number,
  ayahNumber: number
): Promise<WordMeaningEntry[] | null> {
  if (!Number.isFinite(surahNumber) || !Number.isFinite(ayahNumber) || surahNumber < 1 || ayahNumber < 1) {
    return null;
  }

  const memMap = wordMeaningSurahMemCache.get(surahNumber);
  if (memMap) {
    return memMap.get(ayahNumber) ?? null;
  }

  const cacheKey = `word-meanings:v1:${surahNumber}`;
  try {
    const db = await openDb();
    const cached = await new Promise<{
      key: string;
      value?: Array<[number, WordMeaningEntry[]]>;
    } | null>((resolve, reject) => {
      const tx = db.transaction(STORE_META, 'readonly');
      const req = tx.objectStore(STORE_META).get(cacheKey);
      req.onsuccess = () =>
        resolve(
          (req.result as {key: string; value?: Array<[number, WordMeaningEntry[]]>}) ?? null
        );
      req.onerror = () => reject(req.error);
    });
    if (cached?.value && Array.isArray(cached.value)) {
      const restored = new Map<number, WordMeaningEntry[]>(cached.value);
      wordMeaningSurahMemCache.set(surahNumber, restored);
      return restored.get(ayahNumber) ?? null;
    }
  } catch {
    // Ignore cache read error and attempt network fetch
  }

  let task = inFlightWordMeaningSurahs.get(surahNumber);
  if (!task) {
    task = (async () => {
      try {
        const res = await fetch(`${GHARIB_CDN_BASE}/${surahNumber}.json`);
        if (!res.ok) return null;
        const json = await safeReadFetchJson<unknown>(res, '');
        const pairs = normalizeSurahWordMeaningsPayload(json);
        if (pairs.length === 0) return null;

        const map = new Map<number, WordMeaningEntry[]>(pairs);
        wordMeaningSurahMemCache.set(surahNumber, map);

        try {
          const db = await openDb();
          await new Promise<void>((resolve, reject) => {
            const tx = db.transaction(STORE_META, 'readwrite');
            tx.objectStore(STORE_META).put({key: cacheKey, value: pairs});
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
          });
        } catch {
          // Ignore cache write errors
        }
        return map;
      } catch {
        return null;
      }
    })();
    inFlightWordMeaningSurahs.set(surahNumber, task);
  }

  try {
    const surahMap = await task;
    if (surahMap) {
      return surahMap.get(ayahNumber) ?? null;
    }
  } finally {
    inFlightWordMeaningSurahs.delete(surahNumber);
  }

  // Lightweight per-ayah fallback in case whole-surah file was unavailable
  try {
    const res = await fetch(`${GHARIB_CDN_BASE}/${surahNumber}/${ayahNumber}.json`);
    if (!res.ok) return null;
    const item = await safeReadFetchJson<{text?: string}>(res, '');
    if (!item?.text) return null;
    const parsed = parseArabicWordMeanings(item.text);
    return parsed.length > 0 ? parsed : null;
  } catch {
    return null;
  }
}

let cachedReadingSettings: ReadingSettings | null = null;

export function loadReadingSettings(): ReadingSettings {
  if (cachedReadingSettings) return cachedReadingSettings;
  try {
    const raw = localStorage.getItem('mushaf-settings-v2');
    if (!raw) {
      cachedReadingSettings = DEFAULT_SETTINGS;
      return DEFAULT_SETTINGS;
    }
    const parsed = JSON.parse(raw) as Partial<ReadingSettings>;
    const themeId =
      parsed.themeId === 'classic-dark' || parsed.themeId === 'classic-light'
        ? parsed.themeId
        : parsed.themeId === 'soft-mint' ||
          parsed.themeId === 'soft-sky' ||
          parsed.themeId === ('aged-parchment' as unknown) ||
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
      editionCandidate === 'madinah-tajweed' ? 'madinah-tajweed' : 'madinah-clean';

    const rawCustom = parsed.customTheme as Partial<CustomMushafColors> | null | undefined;
    const customTheme: CustomMushafColors | null =
      rawCustom && typeof rawCustom === 'object'
        ? {
            enabled: Boolean(rawCustom.enabled),
            paperBg: normalizeHexColor(rawCustom.paperBg, '#FAF4E6'),
            inkColor: normalizeHexColor(rawCustom.inkColor, '#1A1611'),
            highlightColor: normalizeHexColor(rawCustom.highlightColor, '#B88C34'),
          }
        : null;

    const resolved: ReadingSettings = {
      themeId,
      customTheme,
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
      glassThickness:
        typeof parsed.glassThickness === 'number' && Number.isFinite(parsed.glassThickness)
          ? Math.max(0.4, Math.min(2.5, parsed.glassThickness))
          : DEFAULT_SETTINGS.glassThickness,
      bezelWidth:
        typeof parsed.bezelWidth === 'number' && Number.isFinite(parsed.bezelWidth)
          ? Math.max(8, Math.min(48, parsed.bezelWidth))
          : DEFAULT_SETTINGS.bezelWidth,
      specularOpacity:
        typeof parsed.specularOpacity === 'number' && Number.isFinite(parsed.specularOpacity)
          ? Math.max(0.1, Math.min(1.5, parsed.specularOpacity))
          : DEFAULT_SETTINGS.specularOpacity,
      specularSaturation:
        typeof parsed.specularSaturation === 'number' && Number.isFinite(parsed.specularSaturation)
          ? Math.max(0.0, Math.min(1.0, parsed.specularSaturation))
          : DEFAULT_SETTINGS.specularSaturation,
      surfaceType:
        parsed.surfaceType === 'pill' ||
        parsed.surfaceType === 'lens' ||
        parsed.surfaceType === 'chamfer' ||
        parsed.surfaceType === 'lip'
          ? parsed.surfaceType
          : 'squircle',
      draggableLensActive: false,
      adaptiveZoomMode: Boolean(parsed.adaptiveZoomMode),
    };
    cachedReadingSettings = resolved;
    return resolved;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveReadingSettings(settings: ReadingSettings): void {
  cachedReadingSettings = settings;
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
