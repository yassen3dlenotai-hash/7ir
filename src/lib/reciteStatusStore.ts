export interface ReciteTrackProgressInfo {
  progress: number;
  loadedBytes?: number;
  totalBytes?: number;
}

type AudioLevelListener = (level01: number) => void;
type ProgressListener = (progress: ReciteTrackProgressInfo | null) => void;
type LastTextListener = (text: string) => void;

let currentAudioLevel = 0;
let currentProgress: ReciteTrackProgressInfo | null = null;
let currentLastText = '';

const audioLevelListeners = new Set<AudioLevelListener>();
const progressListeners = new Set<ProgressListener>();
const lastTextListeners = new Set<LastTextListener>();

export function getReciteAudioLevel(): number {
  return currentAudioLevel;
}

export function setReciteAudioLevel(level01: number): void {
  const clamped = Number.isFinite(level01) ? Math.max(0, Math.min(1, level01)) : 0;
  if (Math.abs(clamped - currentAudioLevel) < 0.015 && clamped !== 0) return;
  if (clamped === 0 && currentAudioLevel === 0) return;
  currentAudioLevel = clamped;
  for (const fn of audioLevelListeners) {
    fn(clamped);
  }
}

export function subscribeReciteAudioLevel(listener: AudioLevelListener): () => void {
  audioLevelListeners.add(listener);
  return () => {
    audioLevelListeners.delete(listener);
  };
}

export function getReciteProgress(): ReciteTrackProgressInfo | null {
  return currentProgress;
}

export function setReciteProgress(info: ReciteTrackProgressInfo | null): void {
  if (info === null && currentProgress === null) return;
  if (
    info &&
    currentProgress &&
    info.progress === currentProgress.progress &&
    info.loadedBytes === currentProgress.loadedBytes &&
    info.totalBytes === currentProgress.totalBytes
  ) {
    return;
  }
  currentProgress = info;
  for (const fn of progressListeners) {
    fn(info);
  }
}

export function subscribeReciteProgress(listener: ProgressListener): () => void {
  progressListeners.add(listener);
  return () => {
    progressListeners.delete(listener);
  };
}

export function getReciteLastText(): string {
  return currentLastText;
}

export function setReciteLastText(text: string): void {
  if (text === currentLastText) return;
  currentLastText = text;
  for (const fn of lastTextListeners) {
    fn(text);
  }
}

export function subscribeReciteLastText(listener: LastTextListener): () => void {
  lastTextListeners.add(listener);
  return () => {
    lastTextListeners.delete(listener);
  };
}

export function resetReciteStatusStore(): void {
  setReciteAudioLevel(0);
  setReciteProgress(null);
  setReciteLastText('');
}
