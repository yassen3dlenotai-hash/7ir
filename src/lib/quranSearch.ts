import {resolveTargetPageForSurahAyah} from './bookmarks';
import {getSurah} from '../types/mushaf';

export interface RawRefAyah {
  s: number;
  a: number;
  w: string[];
}

export interface IndexedQuranAyah {
  surahNumber: number;
  surahNameArabic: string;
  surahNameEnglish: string;
  ayahNumber: number;
  page: number;
  text: string;
  normCompact: string;
  normExpanded: string;
}

export interface QuranAyahSearchHit {
  surahNumber: number;
  surahNameArabic: string;
  surahNameEnglish: string;
  ayahNumber: number;
  page: number;
  text: string;
}

export interface QuranSearchResponse {
  query: string;
  total: number;
  results: QuranAyahSearchHit[];
}

function normalizeArabicBase(raw: string, daggerReplacement: '' | 'ا'): string {
  if (!raw) return '';
  const mapWaw = daggerReplacement === 'ا' ? 'وا' : 'ا';
  const mapYaa = daggerReplacement === 'ا' ? 'يا' : 'ي';

  return raw
    .trim()
    .replace(/و[\u064B-\u065F\u0670]*\u0670/g, mapWaw)
    .replace(/[يى][\u064B-\u065F\u0670]*\u0670/g, mapYaa)
    .replace(/\u06E6/g, 'ي')
    .replace(/\u06E5/g, 'و')
    .replace(/\u0670/g, daggerReplacement)
    .replace(/[\u0610-\u061A\u064B-\u065F\u06D6-\u06EF\u0600-\u0605\u0640\uFD3E\uFD3F]/g, '')
    .replace(/[إأآٱ]/g, 'ا')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ءا/g, 'ا')
    .replace(/([^\s])ء/g, '$1')
    .replace(/[^\u0621-\u064A0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeArabicQueryForms(raw: string): {
  compact: string;
  expanded: string;
  tokens: string[];
} {
  const compact = normalizeArabicBase(raw, '');
  const expanded = normalizeArabicBase(raw, 'ا');
  const tokens = compact.split(' ').filter((t) => t.length > 0);
  return {compact, expanded, tokens};
}

export function buildQuranSearchIndex(rawAyahs: RawRefAyah[]): IndexedQuranAyah[] {
  const indexed: IndexedQuranAyah[] = new Array(rawAyahs.length);
  for (let i = 0; i < rawAyahs.length; i++) {
    const entry = rawAyahs[i];
    const text = Array.isArray(entry.w) ? entry.w.join(' ') : '';
    const surah = getSurah(entry.s);
    indexed[i] = {
      surahNumber: entry.s,
      surahNameArabic: surah?.nameArabic ?? `سورة ${entry.s}`,
      surahNameEnglish: surah?.nameEnglish ?? `Surah ${entry.s}`,
      ayahNumber: entry.a,
      page: resolveTargetPageForSurahAyah(entry.s, entry.a),
      text,
      normCompact: normalizeArabicBase(text, ''),
      normExpanded: normalizeArabicBase(text, 'ا'),
    };
  }
  return indexed;
}

export function searchQuranAyahs(
  index: IndexedQuranAyah[],
  rawQuery: string,
  limit = 40
): QuranSearchResponse {
  const trimmed = rawQuery.trim();
  const {compact, expanded, tokens} = normalizeArabicQueryForms(trimmed);
  if (compact.length < 2) {
    return {query: trimmed, total: 0, results: []};
  }

  const expandedTokens = expanded.split(' ').filter((t) => t.length > 0);
  const scored: Array<{score: number; item: IndexedQuranAyah}> = [];

  for (let i = 0; i < index.length; i++) {
    const item = index[i];
    const cHit = item.normCompact.includes(compact);
    const eHit = !cHit && expanded.length >= 2 && item.normExpanded.includes(expanded);

    if (cHit || eHit) {
      const targetStr = cHit ? item.normCompact : item.normExpanded;
      const needle = cHit ? compact : expanded;
      const exactWhole = targetStr === needle ? 100 : 0;
      const startsWithBonus = targetStr.startsWith(needle) ? 30 : 0;
      const wordBoundaryBonus =
        targetStr.includes(` ${needle} `) ||
        targetStr.startsWith(`${needle} `) ||
        targetStr.endsWith(` ${needle}`)
          ? 20
          : 0;
      scored.push({
        score: 200 + exactWhole + startsWithBonus + wordBoundaryBonus,
        item,
      });
      continue;
    }

    if (tokens.length >= 2) {
      let allMatched = true;
      for (let t = 0; t < tokens.length; t++) {
        const tokC = tokens[t];
        const tokE = expandedTokens[t] ?? tokC;
        if (
          !item.normCompact.includes(tokC) &&
          !item.normExpanded.includes(tokC) &&
          !item.normExpanded.includes(tokE)
        ) {
          allMatched = false;
          break;
        }
      }
      if (allMatched) {
        scored.push({score: 50, item});
      }
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.item.surahNumber !== b.item.surahNumber) {
      return a.item.surahNumber - b.item.surahNumber;
    }
    return a.item.ayahNumber - b.item.ayahNumber;
  });

  const safeLimit = Math.max(1, Math.min(80, limit));
  return {
    query: trimmed,
    total: scored.length,
    results: scored.slice(0, safeLimit).map(({item}) => ({
      surahNumber: item.surahNumber,
      surahNameArabic: item.surahNameArabic,
      surahNameEnglish: item.surahNameEnglish,
      ayahNumber: item.ayahNumber,
      page: item.page,
      text: item.text,
    })),
  };
}
