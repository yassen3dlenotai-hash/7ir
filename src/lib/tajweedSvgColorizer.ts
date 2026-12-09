export type TajweedColorCategory =
  | 'madd_long'
  | 'madd_medium'
  | 'madd_normal'
  | 'ghunnah'
  | 'idgham_ghunnah'
  | 'ikhfa'
  | 'iqlab'
  | 'qalqalah'
  | 'idgham_no_ghunnah';

export interface TajweedAnnotationsDataset {
  ruleIds: string[];
  spans: Record<string, Array<[number, number, number]>>;
}

export interface PageWordIndexEntry {
  ayah_key: string;
  word_key: string;
  rasm_uthmani: string;
}

const CATEGORY_PRIORITY: Record<TajweedColorCategory, number> = {
  madd_long: 9,
  madd_medium: 8,
  iqlab: 7,
  ghunnah: 6,
  idgham_ghunnah: 5,
  ikhfa: 4,
  qalqalah: 3,
  idgham_no_ghunnah: 2,
  madd_normal: 1,
};

const MADD_BASES = new Set(['ا', 'ٰ', 'ى', 'و', 'ي', 'ۥ', 'ۦ']);
const VOWEL_OR_SHADDAH = new Set(['\u064E', '\u064F', '\u0650', '\u0651', '\u0652', '\u06E1']);
const TANWEEN_MARKS = new Set(['\u064B', '\u064C', '\u064D', '\u08F0', '\u08F1', '\u08F2']);
const IQLAB_MEEM = new Set(['\u06E2', '\u06ED']);
const SUKUN_MARKS = new Set(['\u0652', '\u06E1']);
const MADDAH = '\u0653';

/**
 * Resolves a per-code-point Tajweed color category array for a single full Uthmani Hafs Ayah string
 * using `@quran.ws/tajwid-annotations` spans and rule IDs.
 */
export function resolveTajweedColorMapForAyah(
  ayahText: string,
  spans: Array<[number, number, number]> | undefined,
  ruleIds: string[]
): Array<TajweedColorCategory | null> {
  const chars = Array.from(ayahText);
  const out: Array<TajweedColorCategory | null> = new Array(chars.length).fill(null);
  if (!spans || spans.length === 0 || chars.length === 0) return out;

  const setCat = (idx: number, cat: TajweedColorCategory) => {
    if (idx < 0 || idx >= chars.length) return;
    const prev = out[idx];
    if (!prev || CATEGORY_PRIORITY[cat] > CATEGORY_PRIORITY[prev]) {
      out[idx] = cat;
    }
  };

  for (const [s, e, ruleIdx] of spans) {
    const rawId = ruleIds[ruleIdx];
    if (!rawId) continue;
    const dotIdx = rawId.indexOf('.');
    const prefix = dotIdx === -1 ? rawId : rawId.slice(0, dotIdx);

    if (prefix === 'madd-lazim-harfi') {
      for (let i = s; i < e; i++) setCat(i, 'madd_long');
    } else if (
      prefix.startsWith('madd-lazim-kalimi') ||
      prefix === 'madd-muttasil' ||
      prefix === 'madd-munfasil'
    ) {
      const cat: TajweedColorCategory = prefix === 'madd-munfasil' ? 'madd_medium' : 'madd_long';
      for (let i = e - 1; i >= s; i--) {
        if (chars[i] === MADDAH) {
          setCat(i, cat);
          if (i - 1 >= s && MADD_BASES.has(chars[i - 1])) {
            setCat(i - 1, cat);
          }
          break;
        }
      }
    } else if (
      prefix === 'madd-tabee-kalimi' ||
      prefix === 'madd-badal' ||
      prefix === 'madd-iwad' ||
      prefix === 'madd-silah-sughra' ||
      prefix.startsWith('seven-alefs')
    ) {
      const hasMaddah = chars[e - 1] === MADDAH || chars[e] === MADDAH;
      const cat: TajweedColorCategory = hasMaddah ? 'madd_medium' : 'madd_normal';
      for (let i = e - 1; i >= s; i--) {
        if (MADD_BASES.has(chars[i]) && !VOWEL_OR_SHADDAH.has(chars[i + 1])) {
          setCat(i, cat);
          if (chars[i + 1] === 'ٰ') setCat(i + 1, cat);
          if (chars[i + 1] === MADDAH) setCat(i + 1, cat);
          break;
        }
      }
    } else if (prefix === 'noon-mushaddadah' || prefix === 'meem-mushaddadah') {
      for (let i = s; i < e; i++) setCat(i, 'ghunnah');
    } else if (prefix.startsWith('iqlab-')) {
      for (let i = s; i < e; i++) {
        if (IQLAB_MEEM.has(chars[i]) || TANWEEN_MARKS.has(chars[i]) || chars[i] === 'ن') {
          setCat(i, 'iqlab');
        }
      }
    } else if (prefix.startsWith('ikhfa-haqiqi-noon') || prefix.startsWith('ikhfa-ghunnah')) {
      for (let i = s; i < e; i++) {
        if (chars[i] === 'ن') {
          setCat(i, 'ikhfa');
          if (SUKUN_MARKS.has(chars[i + 1])) setCat(i + 1, 'ikhfa');
          break;
        }
      }
    } else if (prefix === 'ikhfa-haqiqi-tanween') {
      for (let i = s; i < e; i++) {
        if (TANWEEN_MARKS.has(chars[i])) setCat(i, 'ikhfa');
      }
    } else if (prefix === 'ikhfa-shafawi-meem' || prefix === 'mutajanisain-ikhfa-shafawi') {
      for (let i = e - 1; i >= s; i--) {
        if (chars[i] === 'م') {
          setCat(i, 'ikhfa');
          if (SUKUN_MARKS.has(chars[i + 1])) setCat(i + 1, 'ikhfa');
          break;
        }
      }
    } else if (
      prefix.startsWith('idgham-bi-ghunnah-noon') ||
      prefix.startsWith('idgham-naqis-noon') ||
      prefix === 'idgham-shafawi-meem' ||
      prefix === 'mutajanisain-idgham-naqis' ||
      (prefix === 'mutamathilain-idgham-kamil' && chars.slice(s, e).includes(' '))
    ) {
      for (let i = s; i < e; i++) {
        if (chars[i] !== ' ') {
          setCat(i, 'idgham_ghunnah');
          if (SUKUN_MARKS.has(chars[i + 1])) setCat(i + 1, 'idgham_ghunnah');
          break;
        }
      }
    } else if (
      prefix.startsWith('idgham-bi-ghunnah-tanween') ||
      prefix.startsWith('idgham-naqis-tanween')
    ) {
      for (let i = s; i < e; i++) {
        if (TANWEEN_MARKS.has(chars[i])) setCat(i, 'idgham_ghunnah');
      }
    } else if (prefix.startsWith('idgham-bila-ghunnah-noon')) {
      for (let i = s; i < e; i++) {
        if (chars[i] === 'ن') {
          setCat(i, 'idgham_no_ghunnah');
          if (SUKUN_MARKS.has(chars[i + 1])) setCat(i + 1, 'idgham_no_ghunnah');
          break;
        }
      }
    } else if (prefix.startsWith('idgham-bila-ghunnah-tanween')) {
      for (let i = s; i < e; i++) {
        if (TANWEEN_MARKS.has(chars[i])) setCat(i, 'idgham_no_ghunnah');
      }
    } else if (prefix.startsWith('qalqalah-')) {
      for (let i = s; i < e; i++) {
        if (chars[i] !== ' ') {
          setCat(i, 'qalqalah');
          if (SUKUN_MARKS.has(chars[i + 1])) setCat(i + 1, 'qalqalah');
          break;
        }
      }
    }
  }

  return out;
}

export interface ExtractedSvgWord {
  wordKey: string;
  ayahKey: string;
  wordNum: number;
  rasmUthmani: string;
}

export function extractWordsFromLetterSvg(svgText: string): ExtractedSvgWord[] {
  const words: ExtractedSvgWord[] = [];
  const wordRe = /<g\b[^>]*\bclass="word"[^>]*>/g;
  let m: RegExpExecArray | null;
  while ((m = wordRe.exec(svgText)) !== null) {
    const tag = m[0];
    const wk = tag.match(/\bdata-word-key="([^"]+)"/)?.[1] ?? '';
    const rasm = tag.match(/\bdata-rasm-uthmani="([^"]+)"/)?.[1] ?? '';
    if (!wk || !rasm) continue;
    const parts = wk.split(':');
    if (parts.length < 3) continue;
    const wordNum = Number.parseInt(parts[2], 10);
    if (!Number.isFinite(wordNum)) continue;
    words.push({
      wordKey: wk,
      ayahKey: `${parts[0]}:${parts[1]}`,
      wordNum,
      rasmUthmani: rasm,
    });
  }
  return words;
}

function findMatchingGroupClose(svgText: string, openTagEndIdx: number): number {
  let depth = 1;
  let cursor = openTagEndIdx;
  while (depth > 0 && cursor < svgText.length) {
    const nextOpen = svgText.indexOf('<g', cursor);
    const nextClose = svgText.indexOf('</g>', cursor);
    if (nextClose === -1) return svgText.length;

    if (nextOpen !== -1 && nextOpen < nextClose) {
      const charAfter = svgText[nextOpen + 2];
      if (charAfter === ' ' || charAfter === '>' || charAfter === '\t' || charAfter === '\n') {
        const tagEnd = svgText.indexOf('>', nextOpen + 2);
        if (tagEnd === -1) return svgText.length;
        if (svgText[tagEnd - 1] !== '/') {
          depth++;
        }
        cursor = tagEnd + 1;
        continue;
      }
      cursor = nextOpen + 2;
    } else {
      depth--;
      cursor = nextClose + 4;
      if (depth === 0) return cursor;
    }
  }
  return cursor;
}

function colorizeSingleWordBlock(
  wordBlock: string,
  wordOffsetInAyah: number,
  colorMap: Array<TajweedColorCategory | null>
): string {
  // Scan sequential <g class="letter" ...>, </g>, and <path ...> inside this single <g class="word"> block
  let out = '';
  let cursor = 0;
  let letterDepth = 0;
  let currentLetterAt = 0;

  const tokenRe = /<g\b[^>]*>|<\/g>|<path\b[^>]*>/g;
  let match: RegExpExecArray | null;
  while ((match = tokenRe.exec(wordBlock)) !== null) {
    const token = match[0];
    if (match.index > cursor) {
      out += wordBlock.slice(cursor, match.index);
    }

    if (token.startsWith('<g')) {
      const selfClosing = token.endsWith('/>');
      if (token.includes('class="letter"')) {
        const atStr = token.match(/\bdata-at="(-?\d+)"/)?.[1];
        currentLetterAt = atStr ? Number.parseInt(atStr, 10) : 0;
        if (!selfClosing) letterDepth = 1;
      } else if (letterDepth > 0 && !selfClosing) {
        letterDepth++;
      }
      out += token;
    } else if (token === '</g>') {
      if (letterDepth > 0) letterDepth--;
      out += token;
    } else if (token.startsWith('<path')) {
      let localAt = currentLetterAt;
      const markAtMatch = token.match(/\bdata-at="(-?\d+)"/);
      if (markAtMatch) {
        localAt = Number.parseInt(markAtMatch[1], 10);
      }
      const cat = colorMap[wordOffsetInAyah + localAt] ?? null;
      if (cat && !token.includes('data-tj=')) {
        if (token.endsWith('/>')) {
          out += `${token.slice(0, -2)} data-tj="${cat}"/>`;
        } else {
          out += `${token.slice(0, -1)} data-tj="${cat}">`;
        }
      } else {
        out += token;
      }
    } else {
      out += token;
    }

    cursor = tokenRe.lastIndex;
  }

  if (cursor < wordBlock.length) {
    out += wordBlock.slice(cursor);
  }
  return out;
}

/**
 * Stamps `data-edition="madinah-tajweed"` and per-glyph `data-tj="<category>"`
 * onto a `quran-svg-elements` letter-decomposed SVG page.
 */
export function applyTajweedToLetterSvg(
  svgText: string,
  annotations: TajweedAnnotationsDataset,
  extraContextWords: PageWordIndexEntry[] = []
): string {
  const pageWords = extractWordsFromLetterSvg(svgText);
  if (pageWords.length === 0) {
    return ensureTajweedEditionTag(svgText);
  }

  // Group all words by ayahKey so cross-page ayahs resolve exact code-point offsets
  const ayahWordsMap = new Map<string, Map<number, string>>();
  const ensureAyahBucket = (ak: string) => {
    let bucket = ayahWordsMap.get(ak);
    if (!bucket) {
      bucket = new Map<number, string>();
      ayahWordsMap.set(ak, bucket);
    }
    return bucket;
  };

  for (const w of pageWords) {
    ensureAyahBucket(w.ayahKey).set(w.wordNum, w.rasmUthmani);
  }
  for (const ew of extraContextWords) {
    const parts = ew.word_key.split(':');
    if (parts.length < 3) continue;
    const wn = Number.parseInt(parts[2], 10);
    if (!Number.isFinite(wn)) continue;
    const bucket = ayahWordsMap.get(ew.ayah_key);
    if (bucket && !bucket.has(wn)) {
      bucket.set(wn, ew.rasm_uthmani);
    }
  }

  const wordOffsetLookup = new Map<string, number>();
  const ayahColorMapLookup = new Map<string, Array<TajweedColorCategory | null>>();

  for (const [ak, bucket] of ayahWordsMap.entries()) {
    const sorted = Array.from(bucket.entries()).sort((a, b) => a[0] - b[0]);
    let joined = '';
    let cpOffset = 0;
    for (let i = 0; i < sorted.length; i++) {
      const [wn, rasm] = sorted[i];
      if (i > 0) {
        joined += ' ';
        cpOffset += 1;
      }
      wordOffsetLookup.set(`${ak}:${wn}`, cpOffset);
      joined += rasm;
      cpOffset += Array.from(rasm).length;
    }

    const spans = annotations.spans[ak];
    ayahColorMapLookup.set(
      ak,
      resolveTajweedColorMapForAyah(joined, spans, annotations.ruleIds)
    );
  }

  // Rewrite each <g class="word" ...>...</g> block with data-tj attributes
  let result = '';
  let scanCursor = 0;
  const wordOpenRe = /<g\b[^>]*\bclass="word"[^>]*>/g;
  let wm: RegExpExecArray | null;

  while ((wm = wordOpenRe.exec(svgText)) !== null) {
    if (wm.index < scanCursor) continue;
    if (wm.index > scanCursor) {
      result += svgText.slice(scanCursor, wm.index);
    }

    const openTagEnd = wm.index + wm[0].length;
    const blockEnd = findMatchingGroupClose(svgText, openTagEnd);
    const wordBlock = svgText.slice(wm.index, blockEnd);

    const wk = wm[0].match(/\bdata-word-key="([^"]+)"/)?.[1] ?? '';
    const ak = wk.split(':').slice(0, 2).join(':');
    const offset = wordOffsetLookup.get(wk);
    const colorMap = ayahColorMapLookup.get(ak);

    if (offset !== undefined && colorMap) {
      result += colorizeSingleWordBlock(wordBlock, offset, colorMap);
    } else {
      result += wordBlock;
    }

    scanCursor = blockEnd;
    wordOpenRe.lastIndex = blockEnd;
  }

  if (scanCursor < svgText.length) {
    result += svgText.slice(scanCursor);
  }

  return ensureTajweedEditionTag(result);
}

function ensureTajweedEditionTag(svgText: string): string {
  if (/\bdata-edition="[^"]*"/.test(svgText)) {
    return svgText.replace(/\bdata-edition="[^"]*"/, 'data-edition="madinah-tajweed"');
  }
  return svgText.replace(/<svg\b/, '<svg data-edition="madinah-tajweed"');
}
