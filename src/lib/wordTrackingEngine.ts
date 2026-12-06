import type {MushafWordBox} from './mushafWordLayout';
import {
  normalizeQuranicWord,
  normalizeQuranicWordExpanded,
  isWeakGlottalOrMaddVariant,
} from './quranComparisonEngine';

export interface WordTrackerState {
  anchored: boolean;
  cursorIndex: number; // Current matched word index in the visible ordered word list (-1 if none yet)
  currentWord: MushafWordBox | null;
  lastWindowTokens: string[];
  lastMatchedAtMs: number;
}

export interface WordTrackerOptions {
  /** Pages currently visible to the user on screen; unanchored & local-recovery jumps stay strictly inside these pages. */
  visiblePages?: number[];
}

export interface WordTrackerUpdate {
  state: WordTrackerState;
  advancedWords: MushafWordBox[]; // Exact sequence of newly recognized words to glide through
  matched: boolean;
}

interface SpokenTok {
  raw: string;
  norm: string;
  expanded: string;
}

export function createInitialWordTrackerState(): WordTrackerState {
  return {
    anchored: false,
    cursorIndex: -1,
    currentWord: null,
    lastWindowTokens: [],
    lastMatchedAtMs: 0,
  };
}

function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  const la = a.length;
  const lb = b.length;
  if (la === 0) return lb;
  if (lb === 0) return la;

  const dp = new Int32Array((la + 1) * (lb + 1));
  const stride = lb + 1;
  for (let i = 0; i <= la; i++) dp[i * stride] = i;
  for (let j = 0; j <= lb; j++) dp[j] = j;

  for (let i = 1; i <= la; i++) {
    for (let j = 1; j <= lb; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const del = dp[(i - 1) * stride + j] + 1;
      const ins = dp[i * stride + (j - 1)] + 1;
      const sub = dp[(i - 1) * stride + (j - 1)] + cost;
      dp[i * stride + j] = del < ins ? (del < sub ? del : sub) : (ins < sub ? ins : sub);
    }
  }
  return dp[la * stride + lb];
}

/**
 * Computes word-recognition match score (0..1), intentionally forgiving 1-2 character
 * phonetic/tashkeel differences without evaluating Tajweed or Makharij.
 */
export function scoreSpokenVsExpectedWord(
  spoken: Pick<SpokenTok, 'norm' | 'expanded'>,
  expected: Pick<MushafWordBox, 'norm' | 'expanded'>
): number {
  if (!spoken.norm || !expected.norm) return 0;

  if (
    spoken.norm === expected.norm ||
    spoken.expanded === expected.expanded ||
    spoken.norm === expected.expanded ||
    spoken.expanded === expected.norm
  ) {
    return 1.0;
  }

  if (
    isWeakGlottalOrMaddVariant(expected.norm, spoken.norm) ||
    isWeakGlottalOrMaddVariant(expected.expanded, spoken.expanded)
  ) {
    return 0.90;
  }

  // Rapid non-Tajweed speech often clips or blends leading "ال" article (e.g. "عالمين" vs "العالمين")
  const expNoAl = expected.expanded.startsWith('ال') ? expected.expanded.slice(2) : '';
  const spNoAl = spoken.expanded.startsWith('ال') ? spoken.expanded.slice(2) : '';
  if (
    (expNoAl.length >= 4 && (expNoAl === spoken.expanded || expNoAl === spoken.norm)) ||
    (spNoAl.length >= 4 && (spNoAl === expected.expanded || spNoAl === expected.norm))
  ) {
    return 0.86;
  }

  const pairs: Array<[string, string]> = [
    [expected.norm, spoken.norm],
    [expected.expanded, spoken.norm],
    [expected.norm, spoken.expanded],
    [expected.expanded, spoken.expanded],
  ];

  let best = 0;
  for (const [eStr, sStr] of pairs) {
    const maxLen = Math.max(eStr.length, sStr.length);
    if (maxLen === 0) continue;
    const dist = editDistance(eStr, sStr);

    if (maxLen >= 5) {
      if (dist <= 1) best = Math.max(best, 0.90);
      else if (dist <= 2) best = Math.max(best, 0.78);
    } else if (maxLen === 4) {
      if (dist <= 1) best = Math.max(best, 0.86);
      else if (dist <= 2) best = Math.max(best, 0.72);
    } else if (maxLen === 3) {
      if (dist <= 1) best = Math.max(best, 0.81);
    } else if (maxLen === 2) {
      if (dist === 1 && eStr[0] === sStr[0]) best = Math.max(best, 0.65);
    }
  }

  return best;
}

function tokenizeTranscript(transcript: string): SpokenTok[] {
  return transcript
    .trim()
    .split(/\s+/)
    .map((raw) => ({
      raw,
      norm: normalizeQuranicWord(raw),
      expanded: normalizeQuranicWordExpanded(raw),
    }))
    .filter((t) => t.norm.length > 0);
}

/**
 * Matches spoken token stream starting at spokenIdx against an expected word at expIdx,
 * supporting both 1:1 tokens and 2:1 compound tokens (e.g., "يا أيها" -> "يٰٓأيها").
 */
function matchTokenAt(
  tokens: SpokenTok[],
  tokIdx: number,
  expectedWords: MushafWordBox[],
  expIdx: number
): {score: number; consumedTokens: number} {
  if (tokIdx >= tokens.length || expIdx < 0 || expIdx >= expectedWords.length) {
    return {score: 0, consumedTokens: 0};
  }
  const exp = expectedWords[expIdx];
  const singleScore = scoreSpokenVsExpectedWord(tokens[tokIdx], exp);

  if (tokIdx + 1 < tokens.length) {
    const merged: SpokenTok = {
      raw: `${tokens[tokIdx].raw} ${tokens[tokIdx + 1].raw}`,
      norm: `${tokens[tokIdx].norm}${tokens[tokIdx + 1].norm}`,
      expanded: `${tokens[tokIdx].expanded}${tokens[tokIdx + 1].expanded}`,
    };
    const mergedScore = scoreSpokenVsExpectedWord(merged, exp);
    if (mergedScore > singleScore + 0.08 && mergedScore >= 0.82) {
      return {score: mergedScore, consumedTokens: 2};
    }
  }

  return {score: singleScore, consumedTokens: 1};
}

/**
 * Finds the best starting anchor strictly inside allowedPages (never jumping across unseen pages).
 */
function findConfirmedAnchorPath(
  tokens: SpokenTok[],
  expectedWords: MushafWordBox[],
  minExpIndex: number,
  maxExpIndex: number,
  allowedPages: Set<number> | null,
  requireMultiWord: boolean,
  minCharsInMultiPath = 6
): number[] | null {
  if (tokens.length === 0 || expectedWords.length === 0) return null;
  const upperBound = Math.min(expectedWords.length - 1, maxExpIndex);
  if (minExpIndex > upperBound) return null;

  let bestScore = 0;
  let bestPath: number[] | null = null;

  for (let tStart = 0; tStart < tokens.length; tStart++) {
    for (let eStart = minExpIndex; eStart <= upperBound; eStart++) {
      if (allowedPages && !allowedPages.has(expectedWords[eStart].page)) continue;

      const m0 = matchTokenAt(tokens, tStart, expectedWords, eStart);
      if (m0.score < 0.78) continue;

      const path = [eStart];
      let totalScore = m0.score;
      let tCur = tStart + m0.consumedTokens;
      let eCur = eStart;

      while (tCur < tokens.length && eCur + 1 <= upperBound) {
        let stepped = false;
        for (const step of [1, 2]) {
          if (eCur + step > upperBound) break;
          if (allowedPages && !allowedPages.has(expectedWords[eCur + step].page)) break;
          const mNext = matchTokenAt(tokens, tCur, expectedWords, eCur + step);
          const threshold = step === 1 ? 0.72 : 0.85;
          if (mNext.score >= threshold) {
            eCur += step;
            path.push(eCur);
            totalScore += mNext.score - (step === 2 ? 0.16 : 0);
            tCur += mNext.consumedTokens;
            stepped = true;
            break;
          }
        }
        if (!advanced(stepped)) break;
      }

      const avg = totalScore / path.length;
      const totalChars = path.reduce((sum, idx) => sum + expectedWords[idx].norm.length, 0);

      if (path.length >= 2 && avg >= 0.78 && totalChars >= minCharsInMultiPath) {
        const rank =
          path.length * 2.2 +
          avg +
          (expectedWords[eStart].wordIndexInAyah === 0 ? 0.3 : 0) +
          (eStart === minExpIndex ? 0.15 : 0);
        if (rank > bestScore) {
          bestScore = rank;
          bestPath = path;
        }
      } else if (!requireMultiWord && tokens.length === 1 && path.length === 1) {
        // Immediate single-word cold lock if page start, long Ayah start, or distinctive 6+ char word
        const w = expectedWords[eStart];
        const isPageFirstWord = eStart === 0 && w.norm.length >= 3 && m0.score >= 0.90;
        const isLongAyahStart = w.wordIndexInAyah === 0 && w.norm.length >= 5 && m0.score >= 0.92;
        const isDistinctiveWord = w.norm.length >= 6 && m0.score >= 0.90;
        if (isPageFirstWord || isLongAyahStart || isDistinctiveWord) {
          const rank =
            1 +
            m0.score +
            (isPageFirstWord ? 0.4 : isLongAyahStart ? 0.25 : 0.12);
          if (rank > bestScore) {
            bestScore = rank;
            bestPath = path;
          }
        }
      }
    }
  }

  return bestPath;
}

function advanced(v: boolean): boolean {
  return v;
}

/**
 * Advances live word-tracking state strictly in reading order using a rolling Whisper transcript.
 *
 * Anti-jump guarantees:
 * - Never anchors onto an off-screen/next page.
 * - Never triggers page-to-page jumps when similar Quranic phrases exist on another page.
 * - Crosses to the next page ONLY sequentially (+1/+2 steps) when finishing the bottom of the current page.
 * - Never guesses or moves the cursor on unrecognized audio.
 */
export function advanceWordTracker(
  prevState: WordTrackerState,
  transcript: string,
  expectedWords: MushafWordBox[],
  nowMs = Date.now(),
  options?: WordTrackerOptions
): WordTrackerUpdate {
  const tokens = tokenizeTranscript(transcript);
  if (tokens.length === 0 || expectedWords.length === 0) {
    return {state: prevState, advancedWords: [], matched: false};
  }

  const visiblePageSet =
    options?.visiblePages && options.visiblePages.length > 0
      ? new Set(options.visiblePages)
      : new Set([expectedWords[0].page]);

  // Case 1: Not yet anchored — anchor strictly onto a currently visible page
  if (!prevState.anchored || prevState.cursorIndex < 0 || prevState.cursorIndex >= expectedWords.length) {
    const anchorPath = findConfirmedAnchorPath(
      tokens,
      expectedWords,
      0,
      expectedWords.length - 1,
      visiblePageSet,
      false,
      3
    );
    if (!anchorPath || anchorPath.length === 0) {
      return {
        state: {...prevState, lastWindowTokens: tokens.map((t) => t.norm)},
        advancedWords: [],
        matched: false,
      };
    }

    const advancedWords = anchorPath.map((idx) => expectedWords[idx]);
    const finalIdx = anchorPath[anchorPath.length - 1];
    return {
      matched: true,
      advancedWords,
      state: {
        anchored: true,
        cursorIndex: finalIdx,
        currentWord: expectedWords[finalIdx],
        lastWindowTokens: tokens.map((t) => t.norm),
        lastMatchedAtMs: nowMs,
      },
    };
  }

  // Case 2: Already anchored — align rolling window around [cursorIndex - 4 .. cursorIndex + 12]
  // to absorb 1.5-2.5s browser WASM decoding latency without dropping the reciter's cadence
  const curIdx = prevState.cursorIndex;
  const currentPage = expectedWords[curIdx].page;
  const localBackStart = Math.max(0, curIdx - 4);
  const localForwardEnd = Math.min(expectedWords.length - 1, curIdx + 12);

  let bestChain: number[] = [];
  let bestChainRank = 0;

  for (let tStart = 0; tStart < tokens.length; tStart++) {
    for (let eStart = localBackStart; eStart <= localForwardEnd; eStart++) {
      // Only allow advancing onto nextPage via tight sequential steps near the end of currentPage
      if (expectedWords[eStart].page !== currentPage && eStart - curIdx > 2) continue;

      const m0 = matchTokenAt(tokens, tStart, expectedWords, eStart);
      const min0 = eStart <= curIdx ? 0.72 : eStart === curIdx + 1 ? 0.72 : 0.85;
      if (m0.score < min0) continue;

      const chain = [eStart];
      let tCur = tStart + m0.consumedTokens;
      let eCur = eStart;
      let scoreSum = m0.score;

      while (tCur < tokens.length && eCur + 1 < expectedWords.length) {
        let stepped = false;

        // Handle 1 spoken token merging two adjacent short Mushaf words (e.g. "والضالين")
        if (eCur + 2 < expectedWords.length && expectedWords[eCur + 2].page === currentPage) {
          const mergedExp = {
            norm: `${expectedWords[eCur + 1].norm}${expectedWords[eCur + 2].norm}`,
            expanded: `${expectedWords[eCur + 1].expanded}${expectedWords[eCur + 2].expanded}`,
          };
          if (tokens[tCur].norm.length >= 4 && scoreSpokenVsExpectedWord(tokens[tCur], mergedExp) >= 0.84) {
            chain.push(eCur + 1, eCur + 2);
            eCur += 2;
            scoreSum += 1.72;
            tCur += 1;
            continue;
          }
        }

        for (const step of [1, 2, 3]) {
          if (eCur + step >= expectedWords.length) break;
          const nextExpIdx = eCur + step;
          if (expectedWords[nextExpIdx].page !== currentPage && nextExpIdx - curIdx > 2) break;

          const mNext = matchTokenAt(tokens, tCur, expectedWords, nextExpIdx);

          if (step === 1 && mNext.score >= 0.72) {
            eCur = nextExpIdx;
            chain.push(eCur);
            scoreSum += mNext.score;
            tCur += mNext.consumedTokens;
            stepped = true;
            break;
          }

          if (step === 2) {
            const skippedWord = expectedWords[eCur + 1];
            const isShortParticle = skippedWord.norm.length <= 2;
            const hasConfirmAfter =
              tCur + mNext.consumedTokens < tokens.length &&
              eCur + 3 < expectedWords.length &&
              matchTokenAt(tokens, tCur + mNext.consumedTokens, expectedWords, eCur + 3).score >= 0.76;

            if (
              mNext.score >= (isShortParticle ? 0.76 : 0.84) &&
              (isShortParticle || hasConfirmAfter || expectedWords[nextExpIdx].norm.length >= 4)
            ) {
              eCur = nextExpIdx;
              chain.push(eCur);
              scoreSum += mNext.score - 0.12;
              tCur += mNext.consumedTokens;
              stepped = true;
              break;
            }
          }

          if (step === 3) {
            const hasConfirmAfter =
              tCur + mNext.consumedTokens < tokens.length &&
              eCur + 4 < expectedWords.length &&
              matchTokenAt(tokens, tCur + mNext.consumedTokens, expectedWords, eCur + 4).score >= 0.78;
            if (mNext.score >= 0.86 && hasConfirmAfter) {
              eCur = nextExpIdx;
              chain.push(eCur);
              scoreSum += mNext.score - 0.24;
              tCur += mNext.consumedTokens;
              stepped = true;
              break;
            }
          }
        }
        if (!stepped) break;
      }

      const forwardIndices = chain.filter((idx) => idx > curIdx);
      if (forwardIndices.length === 0) continue;

      const firstForward = forwardIndices[0];
      if (forwardIndices.length === 1 && firstForward - curIdx > 2) {
        if (firstForward - curIdx > 6) continue;
        const tokIdxForFirst = chain.indexOf(firstForward);
        const matchObj = matchTokenAt(
          tokens,
          tStart + tokIdxForFirst,
          expectedWords,
          firstForward
        );
        const targetNormLen = expectedWords[firstForward]?.norm.length ?? 0;
        if (targetNormLen < 5 || matchObj.score < 0.90) continue;
      }
      if (forwardIndices.length === 1 && firstForward - curIdx === 2) {
        const skippedLen = expectedWords[curIdx + 1]?.norm.length ?? 4;
        const tokIdxForFirst = chain.indexOf(firstForward);
        const matchObj = matchTokenAt(
          tokens,
          tStart + tokIdxForFirst,
          expectedWords,
          firstForward
        );
        if (skippedLen > 2 && matchObj.score < 0.88) continue;
      }

      const rank =
        forwardIndices.length * 2.2 +
        scoreSum / chain.length -
        Math.max(0, firstForward - curIdx - 1) * 0.45;
      if (rank > bestChainRank) {
        bestChainRank = rank;
        bestChain = forwardIndices;
      }
    }
  }

  if (bestChain.length > 0) {
    const uniqueForward = Array.from(new Set(bestChain)).sort((a, b) => a - b);
    const advancedWords = uniqueForward.map((idx) => expectedWords[idx]);
    const finalIdx = uniqueForward[uniqueForward.length - 1];
    return {
      matched: true,
      advancedWords,
      state: {
        anchored: true,
        cursorIndex: finalIdx,
        currentWord: expectedWords[finalIdx],
        lastWindowTokens: tokens.map((t) => t.norm),
        lastMatchedAtMs: nowMs,
      },
    };
  }

  // Case 3: Local recovery strictly on the SAME page (e.g., fast reader moved ahead past curIdx + 4)
  // NEVER jumps to another page! Requires >= 2 consecutive words (>= 7 chars combined) within same page.
  const samePageSet = new Set([currentPage]);
  let samePageEnd = curIdx;
  while (
    samePageEnd + 1 < expectedWords.length &&
    expectedWords[samePageEnd + 1].page === currentPage
  ) {
    samePageEnd++;
  }

  const samePageRecovery = findConfirmedAnchorPath(
    tokens,
    expectedWords,
    curIdx + 2,
    samePageEnd,
    samePageSet,
    true,
    5
  );
  if (samePageRecovery && samePageRecovery.length >= 2) {
    const advancedWords = samePageRecovery.map((idx) => expectedWords[idx]);
    const finalIdx = samePageRecovery[samePageRecovery.length - 1];
    return {
      matched: true,
      advancedWords,
      state: {
        anchored: true,
        cursorIndex: finalIdx,
        currentWord: expectedWords[finalIdx],
        lastWindowTokens: tokens.map((t) => t.norm),
        lastMatchedAtMs: nowMs,
      },
    };
  }

  // Case 4: Stall unfreeze (>2.4s without any match while speaking) -> allow confirmed >=2 word phrase
  // anywhere on currently visible page(s) so a stalled cursor never stays permanently frozen.
  if (prevState.lastMatchedAtMs > 0 && nowMs - prevState.lastMatchedAtMs > 2400 && tokens.length >= 2) {
    const resyncPath = findConfirmedAnchorPath(
      tokens,
      expectedWords,
      0,
      expectedWords.length - 1,
      visiblePageSet,
      true,
      5
    );
    if (resyncPath && resyncPath.length >= 2) {
      const advancedWords = resyncPath.map((idx) => expectedWords[idx]);
      const finalIdx = resyncPath[resyncPath.length - 1];
      return {
        matched: true,
        advancedWords,
        state: {
          anchored: true,
          cursorIndex: finalIdx,
          currentWord: expectedWords[finalIdx],
          lastWindowTokens: tokens.map((t) => t.norm),
          lastMatchedAtMs: nowMs,
        },
      };
    }
  }

  // Word not reliably recognized -> keep cursor untouched (zero guessing / zero jumping)
  return {
    state: {...prevState, lastWindowTokens: tokens.map((t) => t.norm)},
    advancedWords: [],
    matched: false,
  };
}
