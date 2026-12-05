import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeQuranicWord,
  normalizeQuranicWordExpanded,
  verifyQuranicRecitation,
  type AsrWordToken,
  type ExpectedAyahInput,
} from '../src/lib/quranComparisonEngine';

test('normalizeQuranicWord aligns Uthmani Rasm with standard Arabic ASR output', () => {
  assert.equal(normalizeQuranicWord('بِسْمِ ٱللَّهِ'), 'بسم الله');
  assert.equal(normalizeQuranicWord('الرَّحْمَٰنِ'), 'الرحمن');
  assert.equal(normalizeQuranicWord('ٱلصَّلَوٰةَ'), normalizeQuranicWord('الصَّلَاةَ'));
  assert.equal(normalizeQuranicWord('الزَّكَوٰةَ'), normalizeQuranicWord('الزَّكَاةَ'));
  assert.equal(normalizeQuranicWordExpanded('إِبْرَٰهِۦمَ'), normalizeQuranicWord('إِبْرَاهِيمَ'));
  assert.equal(normalizeQuranicWordExpanded('مَٰلِكِ'), normalizeQuranicWord('مَالِكِ'));
  assert.equal(normalizeQuranicWord('إِيَّاكَ'), 'اياك');
  assert.equal(normalizeQuranicWord('يَشَاءُ ۖ'), 'يشاء');
});

test('verifyQuranicRecitation matches verbatim and compound Uthmani spellings', () => {
  const ayahs = [
    {surahNumber: 1, ayahNumber: 1, text: 'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ'},
    {surahNumber: 2, ayahNumber: 21, text: 'يَٰٓأَيُّهَا النَّاسُ اعْبُدُوا رَبَّكُمُ'},
  ];

  const report = verifyQuranicRecitation({
    transcript: 'بسم الله الرحمن الرحيم يا أيها الناس اعبدوا ربكم',
    expectedAyahs: ayahs,
    speechConfidence: 0.98,
  });

  assert.equal(report.errorCount, 0);
  assert.equal(report.uncertainCount, 0);
  assert.equal(report.wordErrorRate, 0);
  assert.equal(report.errorAyahKeys.size, 0);
  assert.equal(report.capabilities.wordSequence, true);
  assert.equal(report.capabilities.tajweedRules, false);
  assert.equal(report.capabilities.harakat, false);
  assert.equal(report.capabilities.makharij, false);
});

test('verifyQuranicRecitation identifies substituted words accurately', () => {
  const ayahs = [
    {surahNumber: 1, ayahNumber: 2, text: 'الْحَمْدُ لِلَّهِ رَبِّ الْعَالَمِينَ'},
  ];

  const report = verifyQuranicRecitation({
    transcript: 'الشكر لله رب العالمين',
    expectedAyahs: ayahs,
    speechConfidence: 0.97,
  });

  assert.equal(report.errorCount, 1);
  assert.equal(report.errorAyahKeys.has('1:2'), true);
  const diff = report.differences.find((d) => d.status === 'substituted');
  assert.ok(diff);
  assert.equal(diff?.expectedWord, 'الْحَمْدُ');
  assert.equal(diff?.heardWord, 'الشكر');
});

test('verifyQuranicRecitation identifies omitted/missing words', () => {
  const ayahs = [
    {surahNumber: 1, ayahNumber: 1, text: 'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ'},
  ];

  const report = verifyQuranicRecitation({
    transcript: 'بسم الله الرحيم',
    expectedAyahs: ayahs,
    speechConfidence: 0.98,
  });

  assert.equal(report.errorCount, 1);
  assert.equal(report.errorAyahKeys.has('1:1'), true);
  const diff = report.differences.find((d) => d.status === 'missing');
  assert.ok(diff);
  assert.equal(diff?.expectedWord, 'الرَّحْمَٰنِ');
});

test('verifyQuranicRecitation identifies repeated words', () => {
  const ayahs = [
    {surahNumber: 1, ayahNumber: 2, text: 'الْحَمْدُ لِلَّهِ رَبِّ الْعَالَمِينَ'},
  ];

  const report = verifyQuranicRecitation({
    transcript: 'الحمد لله لله رب العالمين',
    expectedAyahs: ayahs,
    speechConfidence: 0.98,
  });

  assert.equal(report.errorCount, 1);
  assert.equal(report.errorAyahKeys.has('1:2'), true);
  const diff = report.differences.find((d) => d.status === 'repeated');
  assert.ok(diff);
  assert.equal(diff?.heardWord, 'لله');
});

test('verifyQuranicRecitation marks low-confidence mismatches as uncertain without accusing the reader', () => {
  const ayahs = [
    {surahNumber: 1, ayahNumber: 2, text: 'الْحَمْدُ لِلَّهِ رَبِّ الْعَالَمِينَ'},
  ];

  const report = verifyQuranicRecitation({
    transcript: 'والمؤمنين رب العالمين',
    expectedAyahs: ayahs,
    speechConfidence: 0.62,
  });

  assert.equal(report.errorCount, 0);
  assert.equal(report.errorAyahKeys.size, 0);
  assert.ok(report.uncertainCount > 0);
  assert.equal(report.uncertainAyahKeys.has('1:2'), true);
  assert.ok(report.differences.some((d) => d.status === 'uncertain' && d.message.includes('غير واضح')));
});

test('verifyQuranicRecitation anchors dynamically to reader position when starting mid-page', () => {
  const pageAyahs = [
    {surahNumber: 2, ayahNumber: 41, text: 'وَآمِنُوا بِمَا أَنزَلْتُ مُصَدِّقًا لِّمَا مَعَكُمْ'},
    {surahNumber: 2, ayahNumber: 42, text: 'وَلَا تَلْبِسُوا الْحَقَّ بِالْبَاطِلِ وَتَكْتُمُوا الْحَقَّ'},
    {surahNumber: 2, ayahNumber: 43, text: 'وَأَقِيمُوا الصَّلَوٰةَ وَآتُوا الزَّكَوٰةَ وَارْكَعُوا مَعَ الرَّاكِعِينَ'},
  ];

  const report = verifyQuranicRecitation({
    transcript: 'وأقيموا الصلاة وآتوا الزكاة واركعوا مع الراكعين',
    expectedAyahs: pageAyahs,
    speechConfidence: 0.98,
  });

  assert.equal(report.errorCount, 0);
  assert.equal(report.correctCount, 7);
  assert.equal(report.errorAyahKeys.has('2:41'), false);
  assert.equal(report.errorAyahKeys.has('2:42'), false);
});

test('verifyQuranicRecitation flags Arabic phonetic consonant swaps instead of passing them via high Levenshtein similarity', () => {
  const ayahs = [
    {surahNumber: 1, ayahNumber: 6, text: 'اهْدِنَا الصِّرَاطَ الْمُسْتَقِيمَ'},
  ];

  // Under crisp clear audio: "السراط" (ص->س) and "المستكيم" (ق->ك) must be flagged as substitutions
  const crispReport = verifyQuranicRecitation({
    transcript: 'اهدنا السراط المستكيم',
    expectedAyahs: ayahs,
    speechConfidence: 0.97,
    audioQuality: 'clean',
  });
  assert.equal(crispReport.errorCount, 2);
  assert.equal(crispReport.correctCount, 1);
  assert.ok(crispReport.differences.some((d) => d.status === 'substituted' && d.message.includes('ص↔س')));
  assert.ok(crispReport.differences.some((d) => d.status === 'substituted' && d.message.includes('ق↔ك')));

  // Under noisy or borderline audio: mark as «غير واضح» rather than accusing the reciter
  const noisyReport = verifyQuranicRecitation({
    transcript: 'اهدنا السراط المستكيم',
    expectedAyahs: ayahs,
    speechConfidence: 0.87,
    audioQuality: 'noisy',
  });
  assert.equal(noisyReport.errorCount, 0);
  assert.equal(noisyReport.uncertainCount, 2);
  assert.ok(noisyReport.differences.every((d) => d.status === 'uncertain' && d.message.includes('غير واضح')));
});

test('verifyQuranicRecitation protects consonant-drop (كفروا/كفوا) & weak-glottal (سواء/سوى) variants under low/uncertain clarity', () => {
  const ayah26 = [
    {
      surahNumber: 2,
      ayahNumber: 6,
      text: 'إِنَّ الَّذِينَ كَفَرُوا سَوَاءٌ عَلَيْهِمْ أَأَنذَرْتَهُمْ أَمْ لَمْ تُنذِرْهُمْ لَا يُؤْمِنُونَ',
    },
  ];

  const asrWordsDegraded: AsrWordToken[] = [
    {text: 'إن', confidence: 0.99, minTokenProb: 0.99, avgTokenProb: 0.99, startMs: 100, endMs: 420, localSnrDb: 22, isBoundaryClipped: false},
    {text: 'الذين', confidence: 0.99, minTokenProb: 0.99, avgTokenProb: 0.99, startMs: 440, endMs: 920, localSnrDb: 22, isBoundaryClipped: false},
    {text: 'كفوا', confidence: 0.84, minTokenProb: 0.78, avgTokenProb: 0.88, startMs: 950, endMs: 1550, localSnrDb: 15, isBoundaryClipped: false},
    {text: 'سوى', confidence: 0.60, minTokenProb: 0.55, avgTokenProb: 0.72, startMs: 1560, endMs: 2200, localSnrDb: 14, isBoundaryClipped: true},
  ];

  const guarded = verifyQuranicRecitation({
    transcript: 'إن الذين كفوا سوى',
    asrWords: asrWordsDegraded,
    expectedAyahs: ayah26,
    speechConfidence: 0.85,
    snrDb: 14.5,
    audioQuality: 'noisy',
  });

  assert.equal(guarded.errorCount, 0);
  assert.equal(guarded.uncertainCount, 2);
  assert.ok(guarded.differences.every((d) => d.status === 'uncertain' && d.confidence <= 0.64));
  assert.ok(guarded.differences.every((d) => d.message.includes('غير واضح')));

  // Under crisp clear clean audio (high confidence & SNR), real consonant drop is flagged accurately
  const asrWordsCleanError: AsrWordToken[] = [
    {text: 'إن', confidence: 0.99, minTokenProb: 0.99, avgTokenProb: 0.99, startMs: 100, endMs: 420, localSnrDb: 30, isBoundaryClipped: false},
    {text: 'الذين', confidence: 0.99, minTokenProb: 0.99, avgTokenProb: 0.99, startMs: 440, endMs: 920, localSnrDb: 30, isBoundaryClipped: false},
    {text: 'كفوا', confidence: 0.95, minTokenProb: 0.93, avgTokenProb: 0.97, startMs: 950, endMs: 1550, localSnrDb: 29, isBoundaryClipped: false},
    {text: 'سوى', confidence: 0.95, minTokenProb: 0.94, avgTokenProb: 0.96, startMs: 1570, endMs: 2200, localSnrDb: 29, isBoundaryClipped: false},
  ];

  const cleanErrReport = verifyQuranicRecitation({
    transcript: 'إن الذين كفوا سوى',
    asrWords: asrWordsCleanError,
    expectedAyahs: ayah26,
    speechConfidence: 0.96,
    snrDb: 29,
    audioQuality: 'clean',
  });
  assert.equal(cleanErrReport.errorCount, 2);
  assert.ok(cleanErrReport.differences.some((d) => d.expectedWord === 'كَفَرُوا' && d.status === 'substituted'));
  assert.ok(cleanErrReport.differences.some((d) => d.expectedWord === 'سَوَاءٌ' && d.status === 'substituted'));
});

test('verifyQuranicRecitation refuses missing-word blame when voiced speech energy exists in gap', () => {
  const ayahs = [
    {surahNumber: 1, ayahNumber: 1, text: 'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ'},
  ];

  const asrWords: AsrWordToken[] = [
    {text: 'بسم', confidence: 0.98, minTokenProb: 0.97, avgTokenProb: 0.99, startMs: 80, endMs: 480, localSnrDb: 28, isBoundaryClipped: false},
    {text: 'الله', confidence: 0.98, minTokenProb: 0.97, avgTokenProb: 0.99, startMs: 500, endMs: 920, localSnrDb: 28, isBoundaryClipped: false},
    // Notice 600ms gap between "الله" (920ms) and "الرحيم" (1520ms) where voice burst occurred!
    {text: 'الرحيم', confidence: 0.97, minTokenProb: 0.96, avgTokenProb: 0.98, startMs: 1520, endMs: 2180, localSnrDb: 27, isBoundaryClipped: false},
  ];

  const acousticWithVoiceInGap = {
    totalDurationMs: 2300,
    activeSpeechMs: 1950,
    speechStartMs: 80,
    speechEndMs: 2180,
    startsMidSpeech: false,
    endsMidSpeech: false,
    syllablePeakCount: 7,
    voicedRegions: [
      {startMs: 80, endMs: 2180, peakRms: 0.12, avgRms: 0.08, syllablePeaks: 7},
    ],
  };

  const guarded = verifyQuranicRecitation({
    transcript: 'بسم الله الرحيم',
    asrWords,
    acousticSummary: acousticWithVoiceInGap,
    expectedAyahs: ayahs,
    speechConfidence: 0.97,
    snrDb: 26,
    audioQuality: 'clean',
  });

  assert.equal(guarded.errorCount, 0);
  assert.equal(guarded.uncertainCount, 1);
  assert.equal(guarded.differences[0]?.status, 'uncertain');
  assert.ok(guarded.differences[0]?.confidence <= 0.64);
  assert.ok(guarded.differences[0]?.message.includes('غير واضح'));

  // Without voiced burst in gap (actual skipped word): marked 'missing' cleanly
  const acousticNoVoiceInGap = {
    totalDurationMs: 2100,
    activeSpeechMs: 1350,
    speechStartMs: 80,
    speechEndMs: 2050,
    startsMidSpeech: false,
    endsMidSpeech: false,
    syllablePeakCount: 5,
    voicedRegions: [
      {startMs: 80, endMs: 920, peakRms: 0.12, avgRms: 0.08, syllablePeaks: 3},
      {startMs: 1520, endMs: 2050, peakRms: 0.11, avgRms: 0.07, syllablePeaks: 2},
    ],
  };

  const realMissing = verifyQuranicRecitation({
    transcript: 'بسم الله الرحيم',
    asrWords,
    acousticSummary: acousticNoVoiceInGap,
    expectedAyahs: ayahs,
    speechConfidence: 0.97,
    snrDb: 28,
    audioQuality: 'clean',
  });
  assert.equal(realMissing.errorCount, 1);
  assert.equal(realMissing.differences[0]?.status, 'missing');
});

test('verifyQuranicRecitation keeps subsequent clear words aligned after localized muffled word/gap', () => {
  const ayahs: ExpectedAyahInput[] = [
    {
      surahNumber: 2,
      ayahNumber: 6,
      text: 'إِنَّ الَّذِينَ كَفَرُوا سَوَاءٌ عَلَيْهِمْ أَأَنذَرْتَهُمْ',
    },
  ];
  const asrWords: AsrWordToken[] = [
    {text: 'إن', confidence: 1, minTokenProb: 1, avgTokenProb: 1, startMs: 100, endMs: 400, localSnrDb: 30, isBoundaryClipped: false},
    {text: 'الذين', confidence: 1, minTokenProb: 1, avgTokenProb: 1, startMs: 420, endMs: 900, localSnrDb: 30, isBoundaryClipped: false},
    {text: 'كواءوا', confidence: 0.55, minTokenProb: 0.48, avgTokenProb: 0.7, startMs: 920, endMs: 1600, localSnrDb: 22, isBoundaryClipped: false},
    {text: 'عليهم', confidence: 0.58, minTokenProb: 0.52, avgTokenProb: 0.72, startMs: 1620, endMs: 2300, localSnrDb: 22, isBoundaryClipped: false},
    {text: 'أأنذرتهم', confidence: 0.99, minTokenProb: 0.98, avgTokenProb: 0.99, startMs: 2320, endMs: 3200, localSnrDb: 30, isBoundaryClipped: false},
  ];

  const report = verifyQuranicRecitation({
    transcript: 'إن الذين كواءوا عليهم أأنذرتهم',
    asrWords,
    expectedAyahs: ayahs,
    speechConfidence: 0.70,
    snrDb: 24,
    audioQuality: 'clean',
  });

  assert.equal(report.errorCount, 0);
  assert.equal(report.correctCount, 3); // إن، الذين، أأنذرتهم
  assert.equal(report.uncertainCount, 3); // كفروا، سواء، عليهم
});



