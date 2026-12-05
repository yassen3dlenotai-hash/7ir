import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {buildEstimatedPageWordLayout, type MushafWordBox} from '../src/lib/mushafWordLayout';
import {
  advanceWordTracker,
  createInitialWordTrackerState,
  scoreSpokenVsExpectedWord,
} from '../src/lib/wordTrackingEngine';
import {normalizeQuranicWord, normalizeQuranicWordExpanded} from '../src/lib/quranComparisonEngine';
import {
  conditionSpeechWindow,
  evaluateAudioBufferVad,
  StreamingQuranAsrSession,
  transcribeQuranAudioWindow,
} from '../server/quranTrackerAsr';
import type {MushafPagePayload, TafsirAyahItem} from '../src/types/mushaf';

function loadCachedPage(pageNum: number, texts: Array<{surah: number; ayah: number; text: string}>): {
  payload: MushafPagePayload;
  tafsir: TafsirAyahItem[];
} {
  const code = String(pageNum).padStart(3, '0');
  const svg = fs.readFileSync(
    path.resolve(process.cwd(), `.mushaf-cache/hafs-kfqc/svg/${code}.svg`),
    'utf8'
  );
  const ayahs = JSON.parse(
    fs.readFileSync(
      path.resolve(process.cwd(), `.mushaf-cache/hafs-kfqc/json/${code}.json`),
      'utf8'
    )
  ) as MushafPagePayload['ayahs'];

  const tafsir: TafsirAyahItem[] = texts.map((t, i) => ({
    globalNumber: i + 1,
    surahNumber: t.surah,
    surahName: '',
    ayahNumber: t.ayah,
    text: t.text,
    tafsirMuyassar: '',
  }));

  return {
    payload: {page: pageNum, svg, ayahs, sha256Svg: '', sha256Json: ''},
    tafsir,
  };
}

function makeSyntheticWords(ayahs: Array<{surah: number; ayah: number; text: string}>): MushafWordBox[] {
  const out: MushafWordBox[] = [];
  for (const a of ayahs) {
    const tokens = a.text.trim().split(/\s+/);
    tokens.forEach((tok, idx) => {
      out.push({
        id: `${a.surah}:${a.ayah}:${idx}`,
        ayahKey: `${a.surah}:${a.ayah}`,
        page: 1,
        surahNumber: a.surah,
        ayahNumber: a.ayah,
        wordIndexInAyah: idx,
        globalWordIndex: out.length,
        lineIndexInAyah: 0,
        text: tok,
        norm: normalizeQuranicWord(tok),
        expanded: normalizeQuranicWordExpanded(tok),
        rect: {x: 200 - idx * 28, y: 40 + a.ayah * 24, width: 24, height: 18, rx: 4},
      });
    });
  }
  return out;
}

const FATIHAH_SAMPLE = [
  {surah: 1, ayah: 1, text: 'بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ'},
  {surah: 1, ayah: 2, text: 'ٱلْحَمْدُ لِلَّهِ رَبِّ ٱلْعَٰلَمِينَ'},
  {surah: 1, ayah: 3, text: 'ٱلرَّحْمَٰنِ ٱلرَّحِيمِ'},
  {surah: 1, ayah: 4, text: 'مَٰلِكِ يَوْمِ ٱلدِّينِ'},
  {surah: 1, ayah: 5, text: 'إِيَّاكَ نَعْبُدُ وَإِيَّاكَ نَسْتَعِينُ'},
  {surah: 1, ayah: 6, text: 'ٱهْدِنَا ٱلصِّرَٰطَ ٱلْمُسْتَقِيمَ'},
  {surah: 1, ayah: 7, text: 'صِرَٰطَ ٱلَّذِينَ أَنْعَمْتَ عَلَيْهِمْ غَيْرِ ٱلْمَغْضُوبِ عَلَيْهِمْ وَلَا ٱلضَّآلِّينَ'},
];

test('scoreSpokenVsExpectedWord forgives 1-2 char diffs and diacritics while rejecting wrong words', () => {
  const s = (t: string) => ({
    norm: normalizeQuranicWord(t),
    expanded: normalizeQuranicWordExpanded(t),
  });

  // Exact with tashkeel differences
  assert.equal(scoreSpokenVsExpectedWord(s('العالمين'), s('ٱلْعَٰلَمِينَ')), 1.0);
  // 1-2 character phonetic drift (e.g. الرحمن vs الرحمان, نستعين vs نستعيم)
  assert.ok(scoreSpokenVsExpectedWord(s('الرحمان'), s('ٱلرَّحْمَٰنِ')) >= 0.78);
  assert.ok(scoreSpokenVsExpectedWord(s('نستعيم'), s('نَسْتَعِينُ')) >= 0.78);
  assert.ok(scoreSpokenVsExpectedWord(s('المغضوب'), s('المغدوب')) >= 0.78);
  // Unrelated words stay rejected
  assert.ok(scoreSpokenVsExpectedWord(s('والمؤمنين'), s('ٱلْحَمْدُ')) < 0.65);
  assert.ok(scoreSpokenVsExpectedWord(s('الشمس'), s('ٱلْمُسْتَقِيمَ')) < 0.65);
});

test('advanceWordTracker tracks continuous word-by-word speech smoothly without repeats or skips', () => {
  const words = makeSyntheticWords(FATIHAH_SAMPLE);
  let state = createInitialWordTrackerState();

  // Overlapping streaming windows simulating 0.8s chunks + 1.1s overlap
  const u1 = advanceWordTracker(state, 'بسم الله', words);
  state = u1.state;
  assert.equal(u1.matched, true);
  assert.deepEqual(
    u1.advancedWords.map((w) => w.id),
    ['1:1:0', '1:1:1']
  );

  // Overlapping window repeats prefix "بسم الله" and reveals "الرحمن"
  const u2 = advanceWordTracker(state, 'بسم الله الرحمان', words);
  state = u2.state;
  assert.equal(u2.matched, true);
  assert.deepEqual(
    u2.advancedWords.map((w) => w.id),
    ['1:1:2']
  );

  // Next overlapping window crosses Ayah 1 -> Ayah 2 smoothly
  const u3 = advanceWordTracker(state, 'الرحيم الحمد لله', words);
  state = u3.state;
  assert.equal(u3.matched, true);
  assert.deepEqual(
    u3.advancedWords.map((w) => w.id),
    ['1:1:3', '1:2:0', '1:2:1']
  );

  // Exact repeated buffer must NOT emit duplicate advancedWords or move backward
  const u3Repeat = advanceWordTracker(state, 'الرحيم الحمد لله', words);
  state = u3Repeat.state;
  assert.equal(u3Repeat.matched, false);
  assert.equal(u3Repeat.advancedWords.length, 0);
  assert.equal(state.currentWord?.id, '1:2:1');

  // Tolerates 1-letter Whisper variance in "العالمين" -> advances cleanly
  const u4 = advanceWordTracker(state, 'رب العالامين', words);
  state = u4.state;
  assert.equal(u4.matched, true);
  assert.deepEqual(
    u4.advancedWords.map((w) => w.id),
    ['1:2:2', '1:2:3']
  );
});

test('advanceWordTracker anti-jump guard ignores unrecognized speech and isolated random words', () => {
  const words = makeSyntheticWords(FATIHAH_SAMPLE);
  let state = createInitialWordTrackerState();

  // Cold unrecognized phrase -> must NOT guess any word
  const badCold = advanceWordTracker(state, 'السلام عليكم كيف الحال', words);
  assert.equal(badCold.matched, false);
  assert.equal(badCold.advancedWords.length, 0);
  assert.equal(badCold.state.anchored, false);
  assert.equal(badCold.state.currentWord, null);

  // Anchor on "الحمد لله"
  state = advanceWordTracker(state, 'الحمد لله', words).state;
  assert.equal(state.currentWord?.id, '1:2:1');

  // Single stray word far away on page ("المغضوب" at Ayah 7) -> must NOT jump
  const stray = advanceWordTracker(state, 'المغضوب', words);
  state = stray.state;
  assert.equal(stray.matched, false);
  assert.equal(state.currentWord?.id, '1:2:1');

  // Explicit user jump reciting >=2 consecutive words from Ayah 5 ("إياك نعبد") -> allowed
  const jump = advanceWordTracker(state, 'إياك نعبد', words);
  state = jump.state;
  assert.equal(jump.matched, true);
  assert.equal(state.currentWord?.id, '1:5:1');
});

test('buildEstimatedPageWordLayout orders cached page 001 words RTL inside valid SVG bounds', () => {
  const {payload, tafsir} = loadCachedPage(1, FATIHAH_SAMPLE);
  const layout = buildEstimatedPageWordLayout(payload, tafsir);

  assert.equal(layout.page, 1);
  assert.equal(layout.words.length, 29); // Al-Fatihah has exactly 29 words
  for (const w of layout.words) {
    assert.ok(w.rect.width > 0 && w.rect.height > 0);
    assert.ok(Number.isFinite(w.rect.x) && Number.isFinite(w.rect.y));
  }

  // Tall 3-line polygon 1:7 on page 1 must split cleanly across multiple lineIndexInAyah lines
  const ayah7Words = layout.words.filter((w) => w.ayahKey === '1:7');
  assert.equal(ayah7Words.length, 9);
  const ayah7LineSet = new Set(ayah7Words.map((w) => w.lineIndexInAyah));
  assert.ok(ayah7LineSet.size >= 3, `Expected 1:7 split across >=3 lines, got ${ayah7LineSet.size}`);
  for (const w of ayah7Words) {
    assert.ok(w.rect.height < 36, `Expected line-level height < 36, got ${w.rect.height}`);
  }

  // Within the same line of an Ayah, consecutive words progress right-to-left (x decreases)
  for (let i = 1; i < layout.words.length; i++) {
    const prev = layout.words[i - 1];
    const curr = layout.words[i];
    if (prev.ayahKey === curr.ayahKey && prev.lineIndexInAyah === curr.lineIndexInAyah) {
      assert.ok(
        prev.rect.x >= curr.rect.x,
        `Expected RTL order for ${prev.id} (${prev.rect.x}) >= ${curr.id} (${curr.rect.x})`
      );
    }
  }
});

test('advanceWordTracker prevents jumping to off-screen next page on similar Quranic phrases', () => {
  const page1Words = makeSyntheticWords(FATIHAH_SAMPLE);
  const page2Words = makeSyntheticWords([
    {surah: 2, ayah: 1, text: 'الم'},
    {surah: 2, ayah: 2, text: 'ذَٰلِكَ ٱلْكِتَٰبُ لَا رَيْبَ فِيهِ هُدًى لِّلْمُتَّقِينَ'},
    // Contains similar/repeated words to Al-Fatihah ("رب العالمين", "الرحمن الرحيم", "اهدنا")
    {surah: 2, ayah: 3, text: 'ٱلَّذِينَ يُؤْمِنُونَ بِٱلْغَيْبِ رَبِّ ٱلْعَٰلَمِينَ إِيَّاكَ نَعْبُدُ'},
  ]).map((w, idx) => ({
    ...w,
    page: 2,
    globalWordIndex: page1Words.length + idx,
  }));

  const combined = [...page1Words, ...page2Words];
  let state = createInitialWordTrackerState();

  // Cold start reciting a phrase that appears on page 2 while viewing page 1 -> must NOT jump to page 2
  const coldOffscreen = advanceWordTracker(state, 'ذلك الكتاب لا ريب فيه', combined, Date.now(), {
    visiblePages: [1],
  });
  assert.equal(coldOffscreen.matched, false);
  assert.equal(coldOffscreen.state.anchored, false);

  // Anchor on page 1 Ayah 1:2 ("الحمد لله")
  state = advanceWordTracker(state, 'الحمد لله', combined, Date.now(), {visiblePages: [1]}).state;
  assert.equal(state.currentWord?.page, 1);

  // Even if Whisper emits words matching page 2 while still mid-page on page 1, stay strictly on page 1
  const midJump = advanceWordTracker(
    state,
    'الذين يؤمنون بالغيب رب العالمين إياك نعبد',
    combined,
    Date.now(),
    {visiblePages: [1]}
  );
  state = midJump.state;
  assert.notEqual(state.currentWord?.page, 2);

  // Move sequentially onto the end of page 1 ("ولا الضالين") and cross +1 sequentially onto page 2 ("الم")
  state = advanceWordTracker(state, 'غير المغضوب عليهم ولا الضالين', combined, Date.now(), {
    visiblePages: [1],
  }).state;
  assert.equal(state.currentWord?.id, '1:7:8');

  const cross = advanceWordTracker(state, 'ولا الضالين الم', combined, Date.now(), {
    visiblePages: [1],
  });
  assert.equal(cross.matched, true);
  assert.equal(cross.state.currentWord?.id, '2:1:0');
  assert.equal(cross.state.currentWord?.page, 2);
});

test('advanceWordTracker tracks fast everyday non-Tajweed reading without getting stuck or lagging behind', () => {
  const words = makeSyntheticWords(FATIHAH_SAMPLE);
  let state = createInitialWordTrackerState();

  // Anchor at "الحمد لله"
  state = advanceWordTracker(state, 'الحمد لله', words, 1000).state;
  assert.equal(state.currentWord?.id, '1:2:1');

  // Fast reader skips ahead 6 words + clips "ال" ("صراط الذين") -> Case 2 catches up cleanly on same page
  const fastJump = advanceWordTracker(state, 'مالك يوم الدين إياك', words, 2500);
  assert.equal(fastJump.matched, true);
  assert.equal(fastJump.state.currentWord?.id, '1:5:0');
  state = fastJump.state;

  // Clipped "ال" ("صراط مستقيم") + merged token ("والضالين" -> ولا + الضالين)
  const clipped = advanceWordTracker(state, 'اهدنا صراط مستقيم', words, 3800);
  assert.equal(clipped.matched, true);
  assert.equal(clipped.state.currentWord?.id, '1:6:2');
  state = clipped.state;

  const merged = advanceWordTracker(state, 'عليهم والضالين', words, 5000);
  assert.equal(merged.matched, true);
  assert.equal(merged.state.currentWord?.id, '1:7:8');
  state = merged.state;

  // Stall recovery (>4.5s stalled): confirmed 3-word phrase on same page unfreezes cursor safely
  const unfrozen = advanceWordTracker(state, 'مالك يوم الدين', words, 10000);
  assert.equal(unfrozen.matched, true);
  assert.equal(unfrozen.state.currentWord?.id, '1:4:2');
});

test('conditionSpeechWindow removes DC bias and levels speech cleanly without clipping', () => {
  const sr = 16000;
  const len = sr; // 1s
  const raw = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    // Low-amplitude speech-like tone + strong +0.18 DC offset + 30Hz sub-bass rumble
    raw[i] = 0.18 + 0.025 * Math.sin((2 * Math.PI * 30 * i) / sr) + 0.02 * Math.sin((2 * Math.PI * 340 * i) / sr);
  }
  const vad = evaluateAudioBufferVad(raw);
  const out = conditionSpeechWindow(raw, vad);

  let mean = 0;
  let maxAbs = 0;
  for (let i = 0; i < out.length; i++) {
    mean += out[i];
    const a = Math.abs(out[i]);
    if (a > maxAbs) maxAbs = a;
  }
  mean /= out.length;

  assert.ok(Math.abs(mean) < 0.02, `Expected near-zero DC mean after conditioning, got ${mean}`);
  assert.ok(maxAbs > 0.08 && maxAbs < 0.99, `Expected leveled non-clipping peak, got ${maxAbs}`);
});

test('VAD blocks silence hallucination completely (no fake transcript on silence)', async () => {
  const silence = new Float32Array(16000 * 2); // 2 seconds pure zero
  const vad = evaluateAudioBufferVad(silence);
  assert.equal(vad.isSpeech, false);
  assert.equal(vad.reason, 'silence');

  const res = await transcribeQuranAudioWindow(silence);
  assert.equal(res.vad.isSpeech, false);
  assert.equal(res.transcript, '');
  assert.equal(res.latencyMs, 0);
});

test('StreamingQuranAsrSession + word tracker processes real Quran recitation incrementally', async (t) => {
  const cacheDir = path.resolve(process.cwd(), '.mushaf-cache');
  const sampleMp3 = path.join(cacheDir, 'test_001002.mp3');
  const samplePcm = path.join(cacheDir, 'test_001002.pcm');

  if (!fs.existsSync(sampleMp3)) {
    try {
      const resp = await fetch('https://everyayah.com/data/Alafasy_128kbps/001002.mp3');
      if (!resp.ok) {
        t.skip('Upstream sample audio unavailable offline');
        return;
      }
      const arr = Buffer.from(await resp.arrayBuffer());
      fs.writeFileSync(sampleMp3, arr);
    } catch {
      t.skip('Upstream sample audio unreachable');
      return;
    }
  }

  execFileSync('ffmpeg', [
    '-y',
    '-i',
    sampleMp3,
    '-ac',
    '1',
    '-ar',
    '16000',
    '-f',
    's16le',
    samplePcm,
  ], {stdio: 'ignore'});

  const pcmBuf = fs.readFileSync(samplePcm);
  const words = makeSyntheticWords(FATIHAH_SAMPLE);
  let tracker = createInitialWordTrackerState();
  const observedIds: string[] = [];
  const latencies: number[] = [];

  const events: Array<{type: string; transcript?: string; latencyMs?: number}> = [];
  const session = new StreamingQuranAsrSession((ev) => {
    events.push({type: ev.type, transcript: ev.transcript, latencyMs: ev.latencyMs});
    if (ev.type === 'transcript' && ev.transcript) {
      if (typeof ev.latencyMs === 'number') latencies.push(ev.latencyMs);
      const upd = advanceWordTracker(tracker, ev.transcript, words);
      tracker = upd.state;
      for (const w of upd.advancedWords) {
        observedIds.push(w.id);
      }
    }
  });

  // Stream in 800ms chunks (16000 * 0.8 * 2 bytes = 25600 bytes) sequentially awaiting completion
  const chunkBytes = 25600;
  for (let offset = 0; offset < pcmBuf.byteLength; offset += chunkBytes) {
    const slice = pcmBuf.subarray(offset, Math.min(pcmBuf.byteLength, offset + chunkBytes));
    session.pushInt16Pcm(slice);
    await new Promise((r) => setTimeout(r, 420));
  }
  session.flushNow();

  // Wait up to 15s for final inference cycle to settle
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    if (observedIds.includes('1:2:3')) break;
    await new Promise((r) => setTimeout(r, 250));
  }
  session.close();

  assert.ok(observedIds.length >= 3, `Expected sequential matched words, got: ${JSON.stringify(observedIds)}`);
  // Verify strictly ascending indices inside Ayah 2 (no duplicates, no jumps backward)
  const wordOrders = observedIds.map((id) => words.findIndex((w) => w.id === id));
  for (let i = 1; i < wordOrders.length; i++) {
    assert.ok(
      wordOrders[i] > wordOrders[i - 1],
      `Expected strictly increasing word sequence, got ${JSON.stringify(observedIds)}`
    );
  }
  // Ensure Ayah 1:2 start and end matched
  assert.ok(observedIds.includes('1:2:0'), `Should start at الحمد, got ${JSON.stringify(observedIds)}`);
  assert.ok(observedIds.includes('1:2:3'), `Should end at العالمين, got ${JSON.stringify(observedIds)}`);
});
