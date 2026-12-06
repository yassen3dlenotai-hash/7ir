/**
 * Controlled A/B comparison harness:
 * Compares full-precision FP32 Tarteel Quran Whisper weights against the
 * 8-bit ONNX conversion (Mustanad/whisper-base-ar-quran-onnx) on identical
 * 16 kHz conditioned Quranic audio recordings, measuring:
 * - Exact normalized & tracker-matched Quranic words
 * - Missed & wrong/extra words
 * - Inference latency (ms) and model load time (ms)
 * - Process RSS / Peak VmHWM memory footprint (MB)
 *
 * Run with:
 *   npx tsx scripts/ab-compare-tarteel-onnx.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {env, pipeline} from '@huggingface/transformers';
import {conditionSpeechWindow, evaluateAudioBufferVad} from '../src/lib/quranAudioVad';
import {normalizeQuranicWord, normalizeQuranicWordExpanded} from '../src/lib/quranComparisonEngine';
import {scoreSpokenVsExpectedWord} from '../src/lib/wordTrackingEngine';

const SOURCE_MODEL = 'tarteel-ai/whisper-base-ar-quran';
const FP32_UNQUANTIZED_ONNX_REF = 'eventhorizon0/tarteel-ai-onnx-whisper-base-ar-quran';
const MUSTANAD_ONNX_REPO = 'Mustanad/whisper-base-ar-quran-onnx';

interface ClipSpec {
  id: string;
  url?: string;
  expected: string;
  speed?: number;
  noiseAmp?: number;
  trimSec?: number;
  silenceSec?: number;
}

const CLIPS: ClipSpec[] = [
  {id: '01_fatihah_2', url: 'https://everyayah.com/data/Alafasy_128kbps/001002.mp3', expected: 'الحمد لله رب العالمين'},
  {
    id: '02_fatihah_7',
    url: 'https://everyayah.com/data/Alafasy_128kbps/001007.mp3',
    expected: 'صراط الذين أنعمت عليهم غير المغضوب عليهم ولا الضالين',
  },
  {
    id: '03_baqarah_2',
    url: 'https://everyayah.com/data/Alafasy_128kbps/002002.mp3',
    expected: 'ذلك الكتاب لا ريب فيه هدى للمتقين',
  },
  {id: '04_ikhlas_1_husary', url: 'https://everyayah.com/data/Husary_128kbps/112001.mp3', expected: 'قل هو الله أحد'},
  {
    id: '05_nas_1_minshawy',
    url: 'https://everyayah.com/data/Minshawy_Murattal_128kbps/114001.mp3',
    expected: 'قل أعوذ برب الناس',
  },
  {
    id: '06_fatihah_7_fast135',
    url: 'https://everyayah.com/data/Alafasy_128kbps/001007.mp3',
    expected: 'صراط الذين أنعمت عليهم غير المغضوب عليهم ولا الضالين',
    speed: 1.35,
  },
  {
    id: '07_baqarah_2_noisy',
    url: 'https://everyayah.com/data/Alafasy_128kbps/002002.mp3',
    expected: 'ذلك الكتاب لا ريب فيه هدى للمتقين',
    noiseAmp: 0.018,
  },
  {
    id: '08_kursi_3200ms',
    url: 'https://everyayah.com/data/Alafasy_128kbps/002255.mp3',
    expected: 'الله لا إله إلا هو',
    trimSec: 3.2,
  },
  {
    id: '09_fatihah_7_stress165_noise14',
    url: 'https://everyayah.com/data/Alafasy_128kbps/001007.mp3',
    expected: 'صراط الذين أنعمت عليهم غير المغضوب عليهم ولا الضالين',
    speed: 1.65,
    noiseAmp: 0.045,
  },
  {id: '10_silence_2s', expected: '', silenceSec: 2},
];

function getVmPeakMB(): number {
  try {
    const s = fs.readFileSync('/proc/self/status', 'utf8');
    const m = s.match(/VmHWM:\s+(\d+)/);
    return m ? Math.round(Number(m[1]) / 1024) : Math.round(process.memoryUsage().rss / (1024 * 1024));
  } catch {
    return Math.round(process.memoryUsage().rss / (1024 * 1024));
  }
}

function alignWords(expectedStr: string, gotStr: string) {
  const exp = expectedStr.trim() ? expectedStr.trim().split(/\s+/) : [];
  const got = gotStr.trim() ? gotStr.trim().split(/\s+/) : [];
  const n = exp.length;
  const m = got.length;
  const dp = Array.from({length: n + 1}, () => new Array<number>(m + 1).fill(0));
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const eN = normalizeQuranicWord(exp[i - 1]);
      const gN = normalizeQuranicWord(got[j - 1]);
      const eE = normalizeQuranicWordExpanded(exp[i - 1]);
      const gE = normalizeQuranicWordExpanded(got[j - 1]);
      const ok =
        eN === gN ||
        scoreSpokenVsExpectedWord({norm: gN, expanded: gE}, {norm: eN, expanded: eE}) >= 0.78;
      dp[i][j] = ok ? dp[i - 1][j - 1] + 1 : Math.max(dp[i - 1][j], dp[i][j - 1]);
    }
  }
  const matched = dp[n][m];
  return {exp: n, got: m, matched, wrongOrExtra: m - matched, missed: n - matched};
}

async function prepareClip(cacheDir: string, spec: ClipSpec): Promise<Float32Array> {
  if (spec.silenceSec) {
    return new Float32Array(16000 * spec.silenceSec);
  }
  const mp3Path = path.join(cacheDir, `${spec.id}.mp3`);
  const pcmPath = path.join(cacheDir, `${spec.id}.pcm`);
  if (!fs.existsSync(mp3Path) && spec.url) {
    const resp = await fetch(spec.url);
    if (!resp.ok) throw new Error(`Download failed: ${spec.url}`);
    fs.writeFileSync(mp3Path, Buffer.from(await resp.arrayBuffer()));
  }
  const args: string[] = ['-y', '-i', mp3Path];
  if (spec.noiseAmp) {
    args.push('-f', 'lavfi', '-i', `anoisesrc=color=pink:amplitude=${spec.noiseAmp}:sample_rate=16000:duration=12`);
    const spd = spec.speed ? `atempo=${spec.speed},` : '';
    args.push('-filter_complex', `[0:a]${spd}aresample=16000[s];[s][1:a]amix=inputs=2:duration=first:normalize=0`);
  } else if (spec.speed) {
    args.push('-filter:a', `atempo=${spec.speed}`);
  }
  if (spec.trimSec) {
    args.push('-t', String(spec.trimSec));
  }
  args.push('-ac', '1', '-ar', '16000', '-f', 's16le', pcmPath);
  execFileSync('ffmpeg', args, {stdio: 'ignore'});

  const buf = fs.readFileSync(pcmPath);
  const out = new Float32Array(Math.floor(buf.byteLength / 2));
  for (let i = 0; i < out.length; i++) out[i] = buf.readInt16LE(i * 2) / 32768;
  return out;
}

async function runArm(label: string, repo: string, dtype: 'fp32' | 'q8', waveforms: Float32Array[]) {
  const rssBefore = Math.round(process.memoryUsage().rss / (1024 * 1024));
  const t0 = Date.now();
  const asr = (await pipeline('automatic-speech-recognition', repo, {dtype, device: 'cpu'})) as (
    a: Float32Array,
    o: Record<string, unknown>
  ) => Promise<{text?: string}>;
  await asr(new Float32Array(16000), {max_new_tokens: 8, num_beams: 1, do_sample: false});
  const loadMs = Date.now() - t0;
  const rssAfter = Math.round(process.memoryUsage().rss / (1024 * 1024));

  let expTotal = 0;
  let matchTotal = 0;
  let wrongTotal = 0;
  let missedTotal = 0;
  let latTotal = 0;

  for (let i = 0; i < CLIPS.length; i++) {
    const raw = waveforms[i];
    const vad = evaluateAudioBufferVad(raw);
    const tInf = Date.now();
    let text = '';
    if (vad.isSpeech) {
      const out = await asr(conditionSpeechWindow(raw, vad), {
        max_new_tokens: 128,
        num_beams: 1,
        do_sample: false,
      });
      text = (out?.text || '').trim();
    }
    const ms = Date.now() - tInf;
    const stats = alignWords(CLIPS[i].expected, text);
    expTotal += stats.exp;
    matchTotal += stats.matched;
    wrongTotal += stats.wrongOrExtra;
    missedTotal += stats.missed;
    latTotal += ms;
  }

  const summary = {
    label,
    sourceModel: SOURCE_MODEL,
    repo,
    dtype,
    loadMs,
    avgLatencyMs: Math.round(latTotal / CLIPS.length),
    rssDeltaMB: rssAfter - rssBefore,
    peakVmHwmMB: getVmPeakMB(),
    matchedWords: `${matchTotal}/${expTotal}`,
    accuracyPct: Number(((matchTotal / Math.max(1, expTotal)) * 100).toFixed(1)),
    missedWords: missedTotal,
    wrongOrExtraWords: wrongTotal,
  };
  console.log(summary);
  return summary;
}

async function main() {
  const cacheDir = path.resolve('/tmp', 'boslah-ab-cache');
  fs.mkdirSync(cacheDir, {recursive: true});
  env.cacheDir = path.join(cacheDir, 'hf');
  env.allowLocalModels = false;

  const waveforms: Float32Array[] = [];
  for (const c of CLIPS) {
    waveforms.push(await prepareClip(cacheDir, c));
  }

  const mode = process.argv[2] || 'all';
  const ref =
    mode === 'fp32' || mode === 'all'
      ? await runArm('Tarteel Unquantized FP32 (Reference)', FP32_UNQUANTIZED_ONNX_REF, 'fp32', waveforms)
      : null;
  const onnx =
    mode === 'mustanad' || mode === 'all'
      ? await runArm('Mustanad 8-bit ONNX (q8)', MUSTANAD_ONNX_REPO, 'q8', waveforms)
      : null;

  if (ref && onnx) {
    const accDrop = ref.accuracyPct - onnx.accuracyPct;
    const extraErrors = onnx.wrongOrExtraWords - ref.wrongOrExtraWords;
    if (accDrop > 2.5 || extraErrors > 2) {
      console.error(
        `[A/B QUALITY WARNING] Mustanad ONNX degraded vs FP32 reference: accuracyDelta=${(-accDrop).toFixed(1)}%, extraWrongWords=${extraErrors}. Do NOT silently replace original model.`
      );
      process.exitCode = 1;
    } else {
      console.log(
        `[A/B VERIFIED] Mustanad ONNX matches FP32 reference within threshold (accuracyDelta=${(-accDrop).toFixed(1)}%, extraWrongWords=${extraErrors}).`
      );
    }
  }
}

void main();
