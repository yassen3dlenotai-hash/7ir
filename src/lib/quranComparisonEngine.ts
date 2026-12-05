/**
 * Quran Recitation Verification Engine
 *
 * Strict Separation of Concerns:
 * - Accepts pure ASR recognition output (words, calibrated per-word confidences, and
 *   acoustic timing windows `[startMs, endMs]` + voiced envelope regions) WITHOUT
 *   forcing expected Quran text onto the speech recognizer.
 * - Compares recognized tokens against verified Uthmani Quranic text using:
 *   1. Dynamic Ayah Anchor Alignment
 *   2. Arabic Articulatory & Weak-Glottal/Madd Confusion Analysis
 *   3. Acoustic Time-Aligned Omission Guard (refuses to mark a word missing if an
 *      unaccounted voiced burst exists or audio clarity is insufficient)
 *   4. Calibrated Word-Level Confidence (never returns inflated % on uncertain items)
 */

export interface AsrWordToken {
  text: string;
  confidence: number;
  minTokenProb?: number;
  avgTokenProb?: number;
  startMs: number;
  endMs: number;
  localSnrDb?: number;
  isBoundaryClipped?: boolean;
}

export interface AsrVoicedRegion {
  startMs: number;
  endMs: number;
  peakRms: number;
  avgRms: number;
  syllablePeaks?: number;
}

export interface AsrAcousticSummary {
  totalDurationMs: number;
  activeSpeechMs: number;
  speechStartMs: number;
  speechEndMs: number;
  startsMidSpeech: boolean;
  endsMidSpeech: boolean;
  syllablePeakCount?: number;
  voicedRegions: AsrVoicedRegion[];
}

export interface RecitationVerificationCapabilities {
  wordSequence: boolean;
  omissions: boolean;
  substitutions: boolean;
  repetitions: boolean;
  harakat: boolean;
  makharij: boolean;
  ghunnah: boolean;
  tajweedRules: boolean;
}

export const CURRENT_VERIFICATION_CAPABILITIES: RecitationVerificationCapabilities = {
  wordSequence: true,
  omissions: true,
  substitutions: true,
  repetitions: true,
  harakat: false,
  makharij: false,
  ghunnah: false,
  tajweedRules: false,
};

export interface TasmeeWordDifference {
  surahNumber: number;
  ayahNumber: number;
  wordIndex: number;
  status: 'correct' | 'missing' | 'substituted' | 'repeated' | 'uncertain';
  expectedWord: string;
  heardWord?: string;
  confidence: number; // Calibrated 0..1
  timeWindowMs?: [number, number];
  message: string;
}

export interface TasmeeMatchResult {
  status: 'correct' | 'missing' | 'substituted' | 'repeated' | 'uncertain';
  expectedWord?: string;
  heardWord?: string;
  confidence: number; // Calibrated 0..1
  timeWindowMs?: [number, number];
  message?: string;
}

export interface TasmeeVerificationReport {
  pageNumber?: number;
  totalCompared: number;
  correctCount: number;
  errorCount: number;
  uncertainCount: number;
  wordErrorRate: number; // WER (0..1)
  latencyMs: number;
  activeAyahKey?: string;
  differences: TasmeeWordDifference[];
  resultsByAyah: Record<string, TasmeeMatchResult[]>;
  errorAyahKeys: Set<string>;
  uncertainAyahKeys: Set<string>;
  recitedAyahKeys: Set<string>;
  rawTranscript: string;
  asrWords?: AsrWordToken[];
  acousticSummary?: AsrAcousticSummary;
  capabilities: RecitationVerificationCapabilities;
}

export interface ExpectedAyahInput {
  surahNumber: number;
  ayahNumber: number;
  text: string;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function round2(v: number): number {
  return Math.round(clamp01(v) * 100) / 100;
}

function applyBaseArabicNormalization(
  raw: string,
  daggerAlefReplacement: '' | 'ا'
): string {
  if (!raw) return '';
  return raw
    .trim()
    .replace(/و[\u064B-\u065F]*\u0670/g, 'ا')
    .replace(/[يى][\u064B-\u065F]*\u0670/g, 'ي')
    .replace(/\u06E6/g, 'ي')
    .replace(/\u06E5/g, 'و')
    .replace(/\u0670/g, daggerAlefReplacement)
    .replace(/[\u06D6-\u06ED\u0610-\u061A\u0600-\u0605\uFD3E\uFD3F]/g, '')
    .replace(/[\u064B-\u065F\u0640]/g, '')
    .replace(/[إأآٱ]/g, 'ا')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/([^\s])ء([^\s])/g, '$1$2')
    .replace(/[^\u0621-\u064A\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeQuranicWord(raw: string): string {
  return applyBaseArabicNormalization(raw, '');
}

export function normalizeQuranicWordExpanded(raw: string): string {
  return applyBaseArabicNormalization(raw, 'ا');
}

export function computeLevenshteinSimilarity(a: string, b: string): number {
  if (a === b) return 1.0;
  const la = a.length;
  const lb = b.length;
  if (la === 0 || lb === 0) return 0.0;

  const dp: number[][] = Array.from({length: la + 1}, () => Array(lb + 1).fill(0));
  for (let i = 0; i <= la; i++) dp[i][0] = i;
  for (let j = 0; j <= lb; j++) dp[0][j] = j;

  for (let i = 1; i <= la; i++) {
    for (let j = 1; j <= lb; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }

  const dist = dp[la][lb];
  const maxLen = Math.max(la, lb);
  return Math.max(0, 1 - dist / maxLen);
}

interface ParsedToken {
  raw: string;
  norm: string;
  expanded: string;
  asrMeta?: AsrWordToken;
}

const ARABIC_PHONETIC_CONFUSION_GROUPS: string[] = [
  'صسث', // Sibilants / emphatics (ص <-> س <-> ث)
  'ضدظ', // Emphatic/dental stops & interdentals (ض <-> د <-> ظ)
  'ظذز', // Interdental/alveolar voiced (ظ <-> ذ <-> ز)
  'طت',  // Emphatic vs plain voiceless dental stop (ط <-> ت)
  'قك',  // Uvular vs velar voiceless stop (ق <-> ك)
  'حه',  // Pharyngeal vs glottal fricative (ح <-> هـ)
  'عا',  // Pharyngeal vs glottal vowel onset (ع <-> ا)
  'غخ',  // Voiced vs voiceless uvular fricative (غ <-> خ)
  'شس',  // Postalveolar vs alveolar fricative (ش <-> س)
  'ثف',  // Interdental vs labiodental voiceless fricative (ث <-> ف)
  'نل',  // Nasal vs lateral alveolar (ن <-> ل)
  'لر',  // Alveolar liquid pair (ل <-> ر)
];

const ARABIC_WEAK_VOWELS = new Set(['ا', 'و', 'ي', 'ء']);

function arePhoneticallyCloseLetters(a: string, b: string): boolean {
  if (a === b) return true;
  for (const group of ARABIC_PHONETIC_CONFUSION_GROUPS) {
    if (group.includes(a) && group.includes(b)) {
      return true;
    }
  }
  return false;
}

function stripTrailingWeakGlottalAndVowel(s: string): string {
  return s.replace(/(?:اء|ئ|ء|ا|ي)+$/, '');
}

/**
 * Detects weak glottal/madd ending variants such as "سَوَاءٌ" (سواء) vs "سَوَى" (سوي)
 * or "السماء" vs "السما", where core consonant skeleton matches cleanly.
 */
export function isWeakGlottalOrMaddVariant(expNorm: string, spokenNorm: string): boolean {
  if (!expNorm || !spokenNorm || expNorm === spokenNorm) return false;
  const hasTrailingGlottalOrMadd =
    /(?:اء|ء)$/.test(expNorm) || /(?:اء|ء)$/.test(spokenNorm);
  if (!hasTrailingGlottalOrMadd) return false;

  const expStem = stripTrailingWeakGlottalAndVowel(expNorm);
  const spStem = stripTrailingWeakGlottalAndVowel(spokenNorm);
  return expStem.length >= 2 && expStem === spStem;
}

export interface PhoneticMismatchAnalysis {
  hasSubstitution: boolean;
  hasPhoneticLetterConfusion: boolean;
  hasConsonantMutation: boolean;
  isWeakGlottalVariant: boolean;
  confusedPairs: Array<{expectedChar: string; heardChar: string}>;
  droppedLetters: string[];
}

export function analyzePhoneticTokenDifference(
  expStr: string,
  spokenStr: string
): PhoneticMismatchAnalysis {
  const la = expStr.length;
  const lb = spokenStr.length;
  const dp: number[][] = Array.from({length: la + 1}, () => Array(lb + 1).fill(0));
  for (let i = 0; i <= la; i++) dp[i][0] = i;
  for (let j = 0; j <= lb; j++) dp[0][j] = j;

  for (let i = 1; i <= la; i++) {
    for (let j = 1; j <= lb; j++) {
      const cost = expStr[i - 1] === spokenStr[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }

  let i = la;
  let j = lb;
  const confusedPairs: Array<{expectedChar: string; heardChar: string}> = [];
  const droppedLetters: string[] = [];
  let hasSubstitution = false;
  let hasConsonantMutation = false;

  while (i > 0 || j > 0) {
    if (
      i > 0 &&
      j > 0 &&
      dp[i][j] === dp[i - 1][j - 1] + (expStr[i - 1] === spokenStr[j - 1] ? 0 : 1)
    ) {
      const ca = expStr[i - 1];
      const cb = spokenStr[j - 1];
      if (ca !== cb) {
        hasSubstitution = true;
        if (!ARABIC_WEAK_VOWELS.has(ca) || !ARABIC_WEAK_VOWELS.has(cb)) {
          hasConsonantMutation = true;
        }
        if (arePhoneticallyCloseLetters(ca, cb)) {
          confusedPairs.push({expectedChar: ca, heardChar: cb});
        }
      }
      i--;
      j--;
    } else if (i > 0 && dp[i][j] === dp[i - 1][j] + 1) {
      if (!ARABIC_WEAK_VOWELS.has(expStr[i - 1])) {
        hasConsonantMutation = true;
        droppedLetters.push(expStr[i - 1]);
      }
      i--;
    } else {
      if (j > 0 && !ARABIC_WEAK_VOWELS.has(spokenStr[j - 1])) {
        hasConsonantMutation = true;
      }
      j--;
    }
  }

  return {
    hasSubstitution,
    hasPhoneticLetterConfusion: confusedPairs.length > 0,
    hasConsonantMutation,
    isWeakGlottalVariant: isWeakGlottalOrMaddVariant(expStr, spokenStr),
    confusedPairs: confusedPairs.reverse(),
    droppedLetters: droppedLetters.reverse(),
  };
}

export function evaluateQuranicTokenMatch(
  exp: Pick<ParsedToken, 'norm' | 'expanded'>,
  spoken: Pick<ParsedToken, 'norm' | 'expanded'>
): {similarity: number; analysis: PhoneticMismatchAnalysis} {
  const candidates: Array<[string, string, number]> = [
    [exp.norm, spoken.norm, computeLevenshteinSimilarity(exp.norm, spoken.norm)],
    [exp.expanded, spoken.norm, computeLevenshteinSimilarity(exp.expanded, spoken.norm)],
    [exp.norm, spoken.expanded, computeLevenshteinSimilarity(exp.norm, spoken.expanded)],
    [exp.expanded, spoken.expanded, computeLevenshteinSimilarity(exp.expanded, spoken.expanded)],
  ];

  let best = candidates[0];
  for (let k = 1; k < candidates.length; k++) {
    if (candidates[k][2] > best[2]) {
      best = candidates[k];
    }
  }

  if (best[2] === 1) {
    return {
      similarity: 1,
      analysis: {
        hasSubstitution: false,
        hasPhoneticLetterConfusion: false,
        hasConsonantMutation: false,
        isWeakGlottalVariant: false,
        confusedPairs: [],
        droppedLetters: [],
      },
    };
  }

  return {
    similarity: best[2],
    analysis: analyzePhoneticTokenDifference(best[0], best[1]),
  };
}

export function computeQuranicTokenSimilarity(
  exp: Pick<ParsedToken, 'norm' | 'expanded'>,
  spoken: Pick<ParsedToken, 'norm' | 'expanded'>
): number {
  return evaluateQuranicTokenMatch(exp, spoken).similarity;
}

/**
 * Checks acoustic timeline evidence between flanking matched words to verify whether
 * an apparent omission is truly missing vs an ASR drop over real spoken voice energy.
 */
function hasAcousticEvidenceAgainstOmission({
  prevSpoken,
  nextSpoken,
  acousticSummary,
  snrDb,
  audioQuality,
  flankingConfidence,
}: {
  prevSpoken: ParsedToken | null;
  nextSpoken: ParsedToken | null;
  acousticSummary?: AsrAcousticSummary;
  snrDb?: number;
  audioQuality?: 'clean' | 'quiet' | 'loud' | 'noisy' | 'unintelligible' | 'silence';
  flankingConfidence: number;
}): {allowMissingVerdict: boolean; reason?: string} {
  if (audioQuality === 'noisy' || audioQuality === 'quiet' || audioQuality === 'unintelligible') {
    return {allowMissingVerdict: false, reason: 'انخفضت جودة الصوت المحيطة'};
  }
  if (snrDb !== undefined && snrDb < 14) {
    return {allowMissingVerdict: false, reason: 'نسبة الإشارة إلى الضوضاء منخفضة'};
  }
  if (flankingConfidence < 0.85) {
    return {allowMissingVerdict: false, reason: 'ثقة التعرف على الكلمات المجاورة غير كافية'};
  }
  if (!acousticSummary || !nextSpoken?.asrMeta) {
    // Fallback to confidence/SNR gate when no envelope timeline is provided (e.g. text-only tests)
    return {allowMissingVerdict: true};
  }
  if (acousticSummary.activeSpeechMs < 450) {
    return {allowMissingVerdict: false, reason: 'مدة المقطع الصوتي الفعّالة غير كافية للحكم بالحذف'};
  }

  // If next word itself was boundary-clipped or started before/at gap, do not claim omission
  if (nextSpoken.asrMeta.isBoundaryClipped || prevSpoken?.asrMeta?.isBoundaryClipped) {
    return {allowMissingVerdict: false, reason: 'وقع الفاصل عند حد تقطيع صوتي'};
  }

  // Inspect interval between prevSpoken.endMs and nextSpoken.startMs for unexplained voiced energy
  const gapStart = prevSpoken?.asrMeta ? prevSpoken.asrMeta.endMs : acousticSummary.speechStartMs;
  const gapEnd = nextSpoken.asrMeta.startMs;

  if (gapEnd > gapStart) {
    let voicedInsideGapMs = 0;
    for (const region of acousticSummary.voicedRegions) {
      const overlapStart = Math.max(gapStart, region.startMs);
      const overlapEnd = Math.min(gapEnd, region.endMs);
      if (overlapEnd > overlapStart) {
        voicedInsideGapMs += overlapEnd - overlapStart;
      }
    }
    // >= 200ms of continuous voiced speech between flanking words means the reader DID speak there
    if (voicedInsideGapMs >= 200) {
      return {
        allowMissingVerdict: false,
        reason: 'وُجد نشاط صوتي في موضع الكلمة لم يلتقطه التعرّف الآلي',
      };
    }
  }

  return {allowMissingVerdict: true};
}

export function findBestStartingAyahIndex(
  spokenWords: ParsedToken[],
  ayahTokens: Array<{surahNumber: number; ayahNumber: number; tokens: ParsedToken[]}>
): number {
  if (spokenWords.length === 0 || ayahTokens.length === 0) return 0;

  const sampleSize = Math.min(4, spokenWords.length);
  const sampleWords = spokenWords.slice(0, sampleSize);

  let bestIndex = 0;
  let bestScore = -1;

  for (let i = 0; i < ayahTokens.length; i++) {
    const ayah = ayahTokens[i];
    if (ayah.tokens.length === 0) continue;

    let score = 0;
    const compareLimit = Math.min(sampleSize, ayah.tokens.length);
    for (let k = 0; k < compareLimit; k++) {
      const sim = computeQuranicTokenSimilarity(ayah.tokens[k], sampleWords[k]);
      if (sim >= 0.75) {
        score += 2;
      } else if (sim >= 0.5) {
        score += 1;
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestIndex = i;
    }
  }

  return bestScore >= 2 ? bestIndex : 0;
}

/**
 * Compares recognized speech words against page Ayahs with acoustic alignment & calibrated confidences.
 */
export function verifyQuranicRecitation({
  transcript,
  asrWords,
  acousticSummary,
  expectedAyahs,
  pageNumber,
  speechConfidence = 0.85,
  snrDb,
  audioQuality,
  latencyMs = 150,
}: {
  transcript: string;
  asrWords?: AsrWordToken[];
  acousticSummary?: AsrAcousticSummary;
  expectedAyahs: ExpectedAyahInput[];
  pageNumber?: number;
  speechConfidence?: number;
  snrDb?: number;
  audioQuality?: 'clean' | 'quiet' | 'loud' | 'noisy' | 'unintelligible' | 'silence';
  latencyMs?: number;
}): TasmeeVerificationReport {
  const cleanedTranscript = transcript.trim();

  const spokenWords: ParsedToken[] =
    asrWords && asrWords.length > 0
      ? asrWords
          .map((meta) => ({
            raw: meta.text,
            norm: normalizeQuranicWord(meta.text),
            expanded: normalizeQuranicWordExpanded(meta.text),
            asrMeta: meta,
          }))
          .filter((w) => w.norm.length > 0)
      : cleanedTranscript
          .split(/\s+/)
          .filter(Boolean)
          .map((w) => ({
            raw: w,
            norm: normalizeQuranicWord(w),
            expanded: normalizeQuranicWordExpanded(w),
          }))
          .filter((w) => w.norm.length > 0);

  const parsedAyahs = expectedAyahs.map((ayah) => ({
    surahNumber: ayah.surahNumber,
    ayahNumber: ayah.ayahNumber,
    tokens: ayah.text
      .split(/\s+/)
      .map((w) => ({
        raw: w,
        norm: normalizeQuranicWord(w),
        expanded: normalizeQuranicWordExpanded(w),
      }))
      .filter((w) => w.norm.length > 0),
  }));

  const resultsByAyah: Record<string, TasmeeMatchResult[]> = {};
  const differences: TasmeeWordDifference[] = [];
  const errorAyahKeys = new Set<string>();
  const uncertainAyahKeys = new Set<string>();

  if (spokenWords.length === 0 || parsedAyahs.length === 0) {
    return {
      pageNumber,
      totalCompared: 0,
      correctCount: 0,
      errorCount: 0,
      uncertainCount: 0,
      wordErrorRate: 0,
      latencyMs,
      differences: [],
      resultsByAyah: {},
      errorAyahKeys,
      uncertainAyahKeys,
      recitedAyahKeys: new Set(),
      rawTranscript: cleanedTranscript,
      asrWords,
      acousticSummary,
      capabilities: CURRENT_VERIFICATION_CAPABILITIES,
    };
  }

  const startAyahIndex = findBestStartingAyahIndex(spokenWords, parsedAyahs);
  const activeAyahs = parsedAyahs.slice(startAyahIndex);
  const hasPerWordConfs = spokenWords.some((w) => w.asrMeta !== undefined);
  const globalLowAudio =
    audioQuality === 'unintelligible' ||
    (snrDb !== undefined && snrDb < 7) ||
    (!hasPerWordConfs && speechConfidence < 0.72);

  let spokenIdx = 0;
  let totalCompared = 0;
  let correctCount = 0;
  let errorCount = 0;
  let uncertainCount = 0;
  let activeAyahKey = `${activeAyahs[0]?.surahNumber}:${activeAyahs[0]?.ayahNumber}`;

  for (const ayah of activeAyahs) {
    if (spokenIdx >= spokenWords.length) {
      break;
    }

    const ayahKey = `${ayah.surahNumber}:${ayah.ayahNumber}`;
    activeAyahKey = ayahKey;
    const ayahResults: TasmeeMatchResult[] = [];

    let wordIdx = 0;
    while (wordIdx < ayah.tokens.length) {
      if (spokenIdx >= spokenWords.length) {
        break;
      }

      const exp = ayah.tokens[wordIdx];
      const spokenTok = spokenWords[spokenIdx];
      const spokenRaw = spokenTok.raw;
      const wordConf = spokenTok.asrMeta?.confidence ?? speechConfidence;
      const wordLocalSnr = spokenTok.asrMeta?.localSnrDb ?? snrDb;
      const isBoundaryClipped = Boolean(spokenTok.asrMeta?.isBoundaryClipped);
      const timeWindowMs: [number, number] | undefined = spokenTok.asrMeta
        ? [spokenTok.asrMeta.startMs, spokenTok.asrMeta.endMs]
        : undefined;

      const {similarity, analysis} = evaluateQuranicTokenMatch(exp, spokenTok);
      const isCleanDirectMatch =
        similarity === 1 ||
        (similarity >= 0.78 &&
          !analysis.hasPhoneticLetterConfusion &&
          !analysis.hasConsonantMutation &&
          !analysis.isWeakGlottalVariant);

      // Direct exact/orthographic match
      if (isCleanDirectMatch) {
        totalCompared++;
        const calibratedOkConf = round2(Math.min(wordConf, 0.5 + 0.5 * similarity));
        ayahResults.push({
          status: 'correct',
          expectedWord: exp.raw,
          heardWord: spokenRaw,
          confidence: calibratedOkConf,
          timeWindowMs,
        });
        correctCount++;
        wordIdx++;
        spokenIdx++;
        continue;
      }

      // Compound-word check: e.g., Uthmani "يَٰٓأَيُّهَا" vs ASR "يَا أَيُّهَا"
      if (spokenIdx + 1 < spokenWords.length) {
        const nextTok = spokenWords[spokenIdx + 1];
        const mergedTok: ParsedToken = {
          raw: `${spokenRaw} ${nextTok.raw}`,
          norm: `${spokenTok.norm}${nextTok.norm}`,
          expanded: `${spokenTok.expanded}${nextTok.expanded}`,
        };
        const mergedEval = evaluateQuranicTokenMatch(exp, mergedTok);
        if (
          mergedEval.similarity === 1 ||
          (mergedEval.similarity >= 0.8 &&
            !mergedEval.analysis.hasPhoneticLetterConfusion &&
            !mergedEval.analysis.hasConsonantMutation &&
            !mergedEval.analysis.isWeakGlottalVariant)
        ) {
          const nextConf = nextTok.asrMeta?.confidence ?? speechConfidence;
          const mergedWindow: [number, number] | undefined =
            spokenTok.asrMeta && nextTok.asrMeta
              ? [spokenTok.asrMeta.startMs, nextTok.asrMeta.endMs]
              : timeWindowMs;
          totalCompared++;
          ayahResults.push({
            status: 'correct',
            expectedWord: exp.raw,
            heardWord: mergedTok.raw,
            confidence: round2(Math.min(wordConf, nextConf, mergedEval.similarity)),
            timeWindowMs: mergedWindow,
          });
          correctCount++;
          wordIdx++;
          spokenIdx += 2;
          continue;
        }
      }

      const wordDegraded =
        globalLowAudio ||
        isBoundaryClipped ||
        wordConf < 0.72 ||
        (wordLocalSnr !== undefined && wordLocalSnr < 8);

      // Stay aligned when current tokens are a clear single-letter phonetic/glottal variant
      // (e.g. "كفروا"<->"كفوا" 0.80, "الصراط"<->"السراط" 0.833, "سواء"<->"سوى")
      const isAlignedNearVariant =
        analysis.isWeakGlottalVariant ||
        ((analysis.hasPhoneticLetterConfusion || analysis.hasConsonantMutation) &&
          similarity >= 0.74);

      // Look-ahead omission check runs before degraded fallback so skipping a blurred/omitted
      // word re-anchors the next matching word instead of cascading off-by-1 errors.
      let skippedLookahead = -1;
      if (!isAlignedNearVariant) {
        for (let look = 1; look <= 2 && wordIdx + look < ayah.tokens.length; look++) {
          const evalSkip = evaluateQuranicTokenMatch(ayah.tokens[wordIdx + look], spokenTok);
          if (
            (evalSkip.similarity === 1 ||
              (evalSkip.similarity >= 0.78 &&
                !evalSkip.analysis.hasPhoneticLetterConfusion &&
                !evalSkip.analysis.hasConsonantMutation &&
                !evalSkip.analysis.isWeakGlottalVariant)) &&
            evalSkip.similarity >= similarity + 0.12
          ) {
            skippedLookahead = look;
            break;
          }
        }
      }

      if (skippedLookahead > 0) {
        const prevSpoken = spokenIdx > 0 ? spokenWords[spokenIdx - 1] : null;
        const prevConf = prevSpoken?.asrMeta?.confidence ?? speechConfidence;
        const flankingConf = Math.min(prevConf, wordConf);
        const omissionCheck = hasAcousticEvidenceAgainstOmission({
          prevSpoken,
          nextSpoken: spokenTok,
          acousticSummary,
          snrDb,
          audioQuality,
          flankingConfidence: flankingConf,
        });

        for (let m = 0; m < skippedLookahead; m++) {
          const missed = ayah.tokens[wordIdx + m];
          totalCompared++;
          if (omissionCheck.allowMissingVerdict) {
            const calibratedMissConf = round2(flankingConf);
            const missingMsg = `كلمة محذوفة أو فائتة: "${missed.raw}"`;
            ayahResults.push({
              status: 'missing',
              expectedWord: missed.raw,
              confidence: calibratedMissConf,
              message: missingMsg,
            });
            errorCount++;
            errorAyahKeys.add(ayahKey);
            differences.push({
              surahNumber: ayah.surahNumber,
              ayahNumber: ayah.ayahNumber,
              wordIndex: wordIdx + m,
              status: 'missing',
              expectedWord: missed.raw,
              confidence: calibratedMissConf,
              message: missingMsg,
            });
          } else {
            const uncMissConf = round2(Math.min(0.60, flankingConf * 0.72));
            const uncMsg = `غير واضح — ${omissionCheck.reason ?? 'تعذر الجزم بحذف الكلمة'} عند "${missed.raw}"، أعد القراءة بوضوح`;
            ayahResults.push({
              status: 'uncertain',
              expectedWord: missed.raw,
              confidence: uncMissConf,
              message: uncMsg,
            });
            uncertainCount++;
            uncertainAyahKeys.add(ayahKey);
            differences.push({
              surahNumber: ayah.surahNumber,
              ayahNumber: ayah.ayahNumber,
              wordIndex: wordIdx + m,
              status: 'uncertain',
              expectedWord: missed.raw,
              confidence: uncMissConf,
              message: uncMsg,
            });
          }
        }
        wordIdx += skippedLookahead;
        const alignedExp = ayah.tokens[wordIdx];
        totalCompared++;
        if (wordDegraded) {
          const uncAlignedConf = round2(Math.min(0.62, wordConf));
          const uncAlignedMsg = `غير واضح — انخفض وضوح الصوت عند "${alignedExp.raw}"، أعد القراءة بوضوح`;
          ayahResults.push({
            status: 'uncertain',
            expectedWord: alignedExp.raw,
            heardWord: spokenRaw,
            confidence: uncAlignedConf,
            timeWindowMs,
            message: uncAlignedMsg,
          });
          uncertainCount++;
          uncertainAyahKeys.add(ayahKey);
          differences.push({
            surahNumber: ayah.surahNumber,
            ayahNumber: ayah.ayahNumber,
            wordIndex: wordIdx,
            status: 'uncertain',
            expectedWord: alignedExp.raw,
            heardWord: spokenRaw,
            confidence: uncAlignedConf,
            timeWindowMs,
            message: uncAlignedMsg,
          });
        } else {
          ayahResults.push({
            status: 'correct',
            expectedWord: alignedExp.raw,
            heardWord: spokenRaw,
            confidence: round2(wordConf),
            timeWindowMs,
          });
          correctCount++;
        }
        wordIdx++;
        spokenIdx++;
        continue;
      }

      // Boundary-clipped or acoustically degraded token -> never falsely accuse reader
      if (wordDegraded) {
        totalCompared++;
        const calibratedUncConf = round2(Math.min(0.62, wordConf * Math.max(0.4, similarity)));
        const reasonText = isBoundaryClipped
          ? `غير واضح — انقطع المقطع الصوتي عند "${exp.raw}"، أعد القراءة بوضوح`
          : `غير واضح — انخفض وضوح الصوت عند "${exp.raw}"، أعد تلاوة الكلمة بوضوح`;
        const item: TasmeeMatchResult = {
          status: 'uncertain',
          expectedWord: exp.raw,
          heardWord: spokenRaw,
          confidence: calibratedUncConf,
          timeWindowMs,
          message: reasonText,
        };
        ayahResults.push(item);
        uncertainAyahKeys.add(ayahKey);
        uncertainCount++;
        differences.push({
          surahNumber: ayah.surahNumber,
          ayahNumber: ayah.ayahNumber,
          wordIndex: wordIdx,
          status: 'uncertain',
          expectedWord: exp.raw,
          heardWord: spokenRaw,
          confidence: calibratedUncConf,
          timeWindowMs,
          message: reasonText,
        });
        wordIdx++;
        spokenIdx++;
        continue;
      }

      // Look-ahead repetition / insertion check
      let insertedLookahead = -1;
      if (!isAlignedNearVariant) {
        for (let look = 1; look <= 2 && spokenIdx + look < spokenWords.length; look++) {
          const evalIns = evaluateQuranicTokenMatch(exp, spokenWords[spokenIdx + look]);
          if (
            evalIns.similarity === 1 ||
            (evalIns.similarity >= 0.78 &&
              !evalIns.analysis.hasPhoneticLetterConfusion &&
              !evalIns.analysis.hasConsonantMutation &&
              !evalIns.analysis.isWeakGlottalVariant)
          ) {
            insertedLookahead = look;
            break;
          }
        }
      }

      if (insertedLookahead > 0) {
        const prevExpected = wordIdx > 0 ? ayah.tokens[wordIdx - 1] : null;
        for (let s = 0; s < insertedLookahead; s++) {
          const extraTok = spokenWords[spokenIdx + s];
          const extraConf = extraTok.asrMeta?.confidence ?? speechConfidence;
          const extraWindow: [number, number] | undefined = extraTok.asrMeta
            ? [extraTok.asrMeta.startMs, extraTok.asrMeta.endMs]
            : undefined;
          const isTrueRepeat =
            prevExpected !== null &&
            computeQuranicTokenSimilarity(prevExpected, extraTok) >= 0.75;
          const repeatMsg = isTrueRepeat
            ? `تكرار كلمة: "${extraTok.raw}"`
            : `زيادة كلمة عن النص: "${extraTok.raw}"`;
          totalCompared++;
          const calRepConf = round2(extraConf * 0.92);
          ayahResults.push({
            status: 'repeated',
            expectedWord: exp.raw,
            heardWord: extraTok.raw,
            confidence: calRepConf,
            timeWindowMs: extraWindow,
            message: repeatMsg,
          });
          errorAyahKeys.add(ayahKey);
          differences.push({
            surahNumber: ayah.surahNumber,
            ayahNumber: ayah.ayahNumber,
            wordIndex: wordIdx,
            status: 'repeated',
            expectedWord: exp.raw,
            heardWord: extraTok.raw,
            confidence: calRepConf,
            timeWindowMs: extraWindow,
            message: repeatMsg,
          });
          errorCount++;
        }
        spokenIdx += insertedLookahead;
        const matchedTok = spokenWords[spokenIdx];
        const matchedConf = matchedTok?.asrMeta?.confidence ?? speechConfidence;
        totalCompared++;
        ayahResults.push({
          status: 'correct',
          expectedWord: exp.raw,
          heardWord: matchedTok?.raw,
          confidence: round2(matchedConf),
          timeWindowMs: matchedTok?.asrMeta
            ? [matchedTok.asrMeta.startMs, matchedTok.asrMeta.endMs]
            : undefined,
        });
        correctCount++;
        wordIdx++;
        spokenIdx++;
        continue;
      }

      // Near-phonetic / consonant-drop / weak-glottal classification
      totalCompared++;
      const phoneticGate =
        wordConf < 0.91 ||
        audioQuality === 'noisy' ||
        audioQuality === 'quiet' ||
        (wordLocalSnr !== undefined && wordLocalSnr < 17) ||
        (snrDb !== undefined && snrDb < 17);

      if (analysis.isWeakGlottalVariant) {
        if (phoneticGate) {
          const uncConf = round2(Math.min(0.58, wordConf * 0.65));
          const msg = `غير واضح — خفوت الهمزة أو المد في نهاية "${exp.raw}" (المسموع "${spokenRaw}")، أعد القراءة بوضوح`;
          ayahResults.push({
            status: 'uncertain',
            expectedWord: exp.raw,
            heardWord: spokenRaw,
            confidence: uncConf,
            timeWindowMs,
            message: msg,
          });
          uncertainAyahKeys.add(ayahKey);
          uncertainCount++;
          differences.push({
            surahNumber: ayah.surahNumber,
            ayahNumber: ayah.ayahNumber,
            wordIndex: wordIdx,
            status: 'uncertain',
            expectedWord: exp.raw,
            heardWord: spokenRaw,
            confidence: uncConf,
            timeWindowMs,
            message: msg,
          });
        } else {
          const subConf = round2(wordConf * 0.90);
          const msg = `نقص همزة أو مد: المتوقع "${exp.raw}" والمسموع "${spokenRaw}"`;
          ayahResults.push({
            status: 'substituted',
            expectedWord: exp.raw,
            heardWord: spokenRaw,
            confidence: subConf,
            timeWindowMs,
            message: msg,
          });
          errorAyahKeys.add(ayahKey);
          errorCount++;
          differences.push({
            surahNumber: ayah.surahNumber,
            ayahNumber: ayah.ayahNumber,
            wordIndex: wordIdx,
            status: 'substituted',
            expectedWord: exp.raw,
            heardWord: spokenRaw,
            confidence: subConf,
            timeWindowMs,
            message: msg,
          });
        }
      } else if (analysis.hasPhoneticLetterConfusion) {
        const pairSummary = analysis.confusedPairs
          .map((p) => `${p.expectedChar}↔${p.heardChar}`)
          .join('، ');
        if (phoneticGate) {
          const uncConf = round2(Math.min(0.62, wordConf * Math.max(0.5, similarity)));
          const msg = `غير واضح — اشتباه تداخل حرف متقارب (${pairSummary})، أعد قراءة "${exp.raw}" بوضوح`;
          ayahResults.push({
            status: 'uncertain',
            expectedWord: exp.raw,
            heardWord: spokenRaw,
            confidence: uncConf,
            timeWindowMs,
            message: msg,
          });
          uncertainAyahKeys.add(ayahKey);
          uncertainCount++;
          differences.push({
            surahNumber: ayah.surahNumber,
            ayahNumber: ayah.ayahNumber,
            wordIndex: wordIdx,
            status: 'uncertain',
            expectedWord: exp.raw,
            heardWord: spokenRaw,
            confidence: uncConf,
            timeWindowMs,
            message: msg,
          });
        } else {
          const subConf = round2(wordConf * 0.92);
          const msg = `تداخل أو إبدال حرف متقارب صوتياً (${pairSummary}): المتوقع "${exp.raw}" والمسموع "${spokenRaw}"`;
          ayahResults.push({
            status: 'substituted',
            expectedWord: exp.raw,
            heardWord: spokenRaw,
            confidence: subConf,
            timeWindowMs,
            message: msg,
          });
          errorAyahKeys.add(ayahKey);
          errorCount++;
          differences.push({
            surahNumber: ayah.surahNumber,
            ayahNumber: ayah.ayahNumber,
            wordIndex: wordIdx,
            status: 'substituted',
            expectedWord: exp.raw,
            heardWord: spokenRaw,
            confidence: subConf,
            timeWindowMs,
            message: msg,
          });
        }
      } else if (analysis.hasConsonantMutation && similarity >= 0.65) {
        const droppedNote =
          analysis.droppedLetters.length > 0
            ? ` (نقص: ${analysis.droppedLetters.join('، ')})`
            : '';
        if (phoneticGate) {
          const uncConf = round2(Math.min(0.60, wordConf * 0.68));
          const msg = `غير واضح — اشتباه سقوط حرف${droppedNote} في "${exp.raw}" (المسموع "${spokenRaw}")، أعد القراءة بوضوح`;
          ayahResults.push({
            status: 'uncertain',
            expectedWord: exp.raw,
            heardWord: spokenRaw,
            confidence: uncConf,
            timeWindowMs,
            message: msg,
          });
          uncertainAyahKeys.add(ayahKey);
          uncertainCount++;
          differences.push({
            surahNumber: ayah.surahNumber,
            ayahNumber: ayah.ayahNumber,
            wordIndex: wordIdx,
            status: 'uncertain',
            expectedWord: exp.raw,
            heardWord: spokenRaw,
            confidence: uncConf,
            timeWindowMs,
            message: msg,
          });
        } else {
          const subConf = round2(wordConf * 0.90);
          const msg = `نقص أو تغيّر حرف${droppedNote}: المتوقع "${exp.raw}" والمسموع "${spokenRaw}"`;
          ayahResults.push({
            status: 'substituted',
            expectedWord: exp.raw,
            heardWord: spokenRaw,
            confidence: subConf,
            timeWindowMs,
            message: msg,
          });
          errorAyahKeys.add(ayahKey);
          errorCount++;
          differences.push({
            surahNumber: ayah.surahNumber,
            ayahNumber: ayah.ayahNumber,
            wordIndex: wordIdx,
            status: 'substituted',
            expectedWord: exp.raw,
            heardWord: spokenRaw,
            confidence: subConf,
            timeWindowMs,
            message: msg,
          });
        }
      } else if (similarity >= 0.55) {
        const uncConf = round2(Math.min(0.62, wordConf * similarity));
        const msg = `غير واضح: تشابه جزئي بين المسموع "${spokenRaw}" والمتوقع "${exp.raw}"، أعد القراءة بوضوح`;
        ayahResults.push({
          status: 'uncertain',
          expectedWord: exp.raw,
          heardWord: spokenRaw,
          confidence: uncConf,
          timeWindowMs,
          message: msg,
        });
        uncertainAyahKeys.add(ayahKey);
        uncertainCount++;
        differences.push({
          surahNumber: ayah.surahNumber,
          ayahNumber: ayah.ayahNumber,
          wordIndex: wordIdx,
          status: 'uncertain',
          expectedWord: exp.raw,
          heardWord: spokenRaw,
          confidence: uncConf,
          timeWindowMs,
          message: msg,
        });
      } else {
        const subConf = round2(wordConf * 0.92);
        const msg = `استبدال كلمة: المتوقع "${exp.raw}" والمسموع "${spokenRaw}"`;
        ayahResults.push({
          status: 'substituted',
          expectedWord: exp.raw,
          heardWord: spokenRaw,
          confidence: subConf,
          timeWindowMs,
          message: msg,
        });
        errorAyahKeys.add(ayahKey);
        errorCount++;
        differences.push({
          surahNumber: ayah.surahNumber,
          ayahNumber: ayah.ayahNumber,
          wordIndex: wordIdx,
          status: 'substituted',
          expectedWord: exp.raw,
          heardWord: spokenRaw,
          confidence: subConf,
          timeWindowMs,
          message: msg,
        });
      }

      wordIdx++;
      spokenIdx++;
    }

    resultsByAyah[ayahKey] = ayahResults;
  }

  const recitedAyahKeys = new Set<string>();
  for (const [key, results] of Object.entries(resultsByAyah)) {
    if (results.some((r) => r.status === 'correct' || r.status === 'substituted' || r.status === 'uncertain')) {
      recitedAyahKeys.add(key);
    }
  }
  if (activeAyahKey && totalCompared > 0) {
    recitedAyahKeys.add(activeAyahKey);
  }

  const wordErrorRate = totalCompared > 0 ? Math.min(1.0, errorCount / totalCompared) : 0;

  return {
    pageNumber,
    totalCompared,
    correctCount,
    errorCount,
    uncertainCount,
    wordErrorRate: Math.round(wordErrorRate * 100) / 100,
    latencyMs,
    activeAyahKey,
    differences,
    resultsByAyah,
    errorAyahKeys,
    uncertainAyahKeys,
    recitedAyahKeys,
    rawTranscript: cleanedTranscript,
    asrWords,
    acousticSummary,
    capabilities: CURRENT_VERIFICATION_CAPABILITIES,
  };
}
