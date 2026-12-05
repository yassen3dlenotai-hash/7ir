import {computeKhatmahStatus, type KhatmahPlan} from './khatmah';
import {toArabicIndic, type ProgressBookmark} from '../types/mushaf';

const READING_ACTIVITY_KEY = 'boslah-reading-activity-v1';
const NOTIFICATION_COOLDOWN_MS = 6 * 60 * 60 * 1000;

export interface ReadingActivityState {
  hasStarted: boolean;
  highestPage: number;
  lastReadAt: string | null;
  lastReadDayKey: string | null;
  notificationsEnabled: boolean;
  permissionsPrompted: boolean;
  lastNotificationAt: number;
}

export type MotivationStatus =
  | 'not_started'
  | 'in_progress_paused'
  | 'active_today'
  | 'completed';

export interface ReadingMotivationSummary {
  status: MotivationStatus;
  completedPct: number;
  remainingPct: number;
  title: string;
  body: string;
  hadith: string;
}

export const CONSISTENCY_HADITH = '«أحبُّ الأعمال إلى الله أدومُها وإن قلّ»';

export function getTodayLocalKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getDefaultActivity(): ReadingActivityState {
  return {
    hasStarted: false,
    highestPage: 0,
    lastReadAt: null,
    lastReadDayKey: null,
    notificationsEnabled: false,
    permissionsPrompted: false,
    lastNotificationAt: 0,
  };
}

export function loadReadingActivity(): ReadingActivityState {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return getDefaultActivity();
    }
    const raw = window.localStorage.getItem(READING_ACTIVITY_KEY);
    if (!raw) return getDefaultActivity();
    const parsed = JSON.parse(raw) as Partial<ReadingActivityState>;
    return {
      hasStarted: Boolean(parsed.hasStarted),
      highestPage:
        typeof parsed.highestPage === 'number' && Number.isFinite(parsed.highestPage)
          ? Math.max(0, Math.min(604, Math.round(parsed.highestPage)))
          : 0,
      lastReadAt: typeof parsed.lastReadAt === 'string' ? parsed.lastReadAt : null,
      lastReadDayKey: typeof parsed.lastReadDayKey === 'string' ? parsed.lastReadDayKey : null,
      notificationsEnabled: Boolean(parsed.notificationsEnabled),
      permissionsPrompted: Boolean(parsed.permissionsPrompted),
      lastNotificationAt:
        typeof parsed.lastNotificationAt === 'number' && Number.isFinite(parsed.lastNotificationAt)
          ? parsed.lastNotificationAt
          : 0,
    };
  } catch {
    return getDefaultActivity();
  }
}

export function saveReadingActivity(next: ReadingActivityState): ReadingActivityState {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(READING_ACTIVITY_KEY, JSON.stringify(next));
    }
  } catch {
    // Ignore storage quota / privacy errors
  }
  return next;
}

export function patchReadingActivity(
  patch: Partial<ReadingActivityState>
): ReadingActivityState {
  const current = loadReadingActivity();
  return saveReadingActivity({...current, ...patch});
}

export function recordReadingProgress(page: number): ReadingActivityState {
  const safePage = Math.max(1, Math.min(604, Math.round(page)));
  const current = loadReadingActivity();
  const now = new Date();
  return saveReadingActivity({
    ...current,
    hasStarted: true,
    highestPage: Math.max(current.highestPage, safePage),
    lastReadAt: now.toISOString(),
    lastReadDayKey: getTodayLocalKey(now),
  });
}

export function computeReadingMotivation(input: {
  khatmahPlan: KhatmahPlan | null;
  currentPage: number;
  bookmarks: ProgressBookmark[];
  activity: ReadingActivityState;
  todayKey?: string;
}): ReadingMotivationSummary {
  const todayKey = input.todayKey ?? getTodayLocalKey();
  const furthestBookmarkPage =
    input.bookmarks.length > 0
      ? Math.max(...input.bookmarks.map((b) => Math.max(1, Math.min(604, b.page))))
      : 0;

  const khatmahStatus = input.khatmahPlan
    ? computeKhatmahStatus(input.khatmahPlan, todayKey)
    : null;
  const khatmahReachedPage = input.khatmahPlan ? input.khatmahPlan.completedUntilPage : 0;

  const hasAnyProgress =
    Boolean(input.activity.hasStarted && Math.max(input.activity.highestPage, input.currentPage) >= 1) ||
    furthestBookmarkPage > 0 ||
    khatmahReachedPage > 0 ||
    input.currentPage > 1;

  if (!hasAnyProgress) {
    return {
      status: 'not_started',
      completedPct: 0,
      remainingPct: 100,
      title: 'ابدأ تلاوتك اليوم ولو بصفحة واحدة',
      body: `يسّر على نفسك وافتح صفحة واحدة الآن؛ ${CONSISTENCY_HADITH}.`,
      hadith: CONSISTENCY_HADITH,
    };
  }

  let completedPct = 0;
  if (khatmahStatus && input.khatmahPlan) {
    completedPct = khatmahStatus.progressPct;
    if (completedPct === 0 && (furthestBookmarkPage > 0 || input.currentPage > 1)) {
      const fallbackPage = Math.max(furthestBookmarkPage, input.currentPage, input.activity.highestPage);
      completedPct = Math.max(1, Math.min(99, Math.round((fallbackPage / 604) * 100)));
    }
  } else {
    const bestPage = Math.max(
      furthestBookmarkPage,
      input.activity.highestPage,
      input.currentPage
    );
    completedPct =
      bestPage >= 604 ? 100 : Math.max(1, Math.min(99, Math.round((bestPage / 604) * 100)));
  }

  if (completedPct >= 100 || (khatmahStatus && khatmahStatus.isFinished)) {
    return {
      status: 'completed',
      completedPct: 100,
      remainingPct: 0,
      title: 'أتممت ختمتك بنجاح',
      body: `داوم على ورد جديد ولو صفحة؛ ${CONSISTENCY_HADITH}.`,
      hadith: CONSISTENCY_HADITH,
    };
  }

  const remainingPct = Math.max(1, Math.min(99, 100 - completedPct));
  const pausedAfterPreviousSession =
    input.activity.lastReadDayKey === null || input.activity.lastReadDayKey !== todayKey;

  return {
    status: pausedAfterPreviousSession ? 'in_progress_paused' : 'active_today',
    completedPct,
    remainingPct,
    title: `فاضلك ${toArabicIndic(remainingPct)}٪ لتُكمل مسيرتك`,
    body: `تقدّمت ${toArabicIndic(completedPct)}٪ — أكمل ولو صفحة واحدة؛ ${CONSISTENCY_HADITH}.`,
    hadith: CONSISTENCY_HADITH,
  };
}

export function getBrowserNotificationPermission():
  | NotificationPermission
  | 'unsupported' {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function registerBoslahServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }
  try {
    return await navigator.serviceWorker.register('./sw.js', {scope: './'});
  } catch {
    return null;
  }
}

export async function requestBoslahNotificationPermission(): Promise<
  NotificationPermission | 'unsupported'
> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    patchReadingActivity({notificationsEnabled: false});
    return 'unsupported';
  }

  let permission = Notification.permission;
  if (permission === 'default') {
    permission = await Notification.requestPermission();
  }

  const granted = permission === 'granted';
  patchReadingActivity({notificationsEnabled: granted});
  if (granted) {
    void registerBoslahServiceWorker();
  }
  return permission;
}

export async function sendMotivationalNotificationIfEligible(
  motivation: ReadingMotivationSummary,
  options?: {force?: boolean; cooldownMs?: number}
): Promise<boolean> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return false;
  }
  if (Notification.permission !== 'granted') return false;

  const activity = loadReadingActivity();
  if (!activity.notificationsEnabled && !options?.force) return false;

  const now = Date.now();
  const cooldown = options?.cooldownMs ?? NOTIFICATION_COOLDOWN_MS;
  if (!options?.force && now - activity.lastNotificationAt < cooldown) {
    return false;
  }

  const notificationOptions: NotificationOptions = {
    body: motivation.body,
    icon: './pwa-192x192.png',
    badge: './pwa-192x192.png',
    dir: 'rtl',
    lang: 'ar',
    tag: 'boslah-quran-motivation',
  };

  try {
    const reg = await registerBoslahServiceWorker();
    if (reg && 'showNotification' in reg) {
      await reg.showNotification(`بوصلة · ${motivation.title}`, notificationOptions);
    } else {
      new Notification(`بوصلة · ${motivation.title}`, notificationOptions);
    }
    patchReadingActivity({
      notificationsEnabled: true,
      lastNotificationAt: now,
    });
    return true;
  } catch {
    try {
      new Notification(`بوصلة · ${motivation.title}`, notificationOptions);
      patchReadingActivity({
        notificationsEnabled: true,
        lastNotificationAt: now,
      });
      return true;
    } catch {
      return false;
    }
  }
}
