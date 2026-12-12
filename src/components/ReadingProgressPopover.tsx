import {BookmarkPlus, BookOpen, CheckCircle2, ArrowRight, ArrowLeft, X} from 'lucide-react';
import {memo, useEffect, useState} from 'react';
import type {AppStrings} from '../lib/i18n';
import {computeKhatmahStatus, formatKhatmahPagesPhrase, type KhatmahPlan} from '../lib/khatmah';
import {LIQUID_GLASS} from '../lib/liquidGlass';
import type {PerformanceProfile} from '../lib/performanceProfile';
import {getPageMeta, getSurah, toArabicIndic} from '../types/mushaf';
import {AdaptivePopover} from './AdaptivePopover';

interface Props {
  open: boolean;
  currentPage: number;
  khatmahPlan: KhatmahPlan | null;
  performanceProfile: PerformanceProfile;
  strings: AppStrings;
  onJumpToPage: (page: number) => void;
  onSaveCurrentPosition: () => void;
  onCompleteTodayKhatmah: () => void;
  onOpenBookmarksSheet: () => void;
  onClose: () => void;
}

export const ReadingProgressPopover = memo(function ReadingProgressPopover({
  open,
  currentPage,
  khatmahPlan,
  performanceProfile,
  strings,
  onJumpToPage,
  onSaveCurrentPosition,
  onCompleteTodayKhatmah,
  onOpenBookmarksSheet,
  onClose,
}: Props) {
  const [pageInput, setPageInput] = useState(String(currentPage));

  useEffect(() => {
    if (open) {
      setPageInput(String(currentPage));
    }
  }, [open, currentPage]);

  const isRtl = strings.dir === 'rtl';
  const fmtNum = (n: number) => (isRtl ? toArabicIndic(n) : String(n));
  const meta = getPageMeta(currentPage);
  const surah = getSurah(meta.startSurah);
  const completionPct = Math.max(1, Math.min(100, Math.round((currentPage / 604) * 100)));
  const khatmahStatus = khatmahPlan ? computeKhatmahStatus(khatmahPlan) : null;
  const GoArrow = isRtl ? ArrowLeft : ArrowRight;

  const handleJump = (e: React.FormEvent) => {
    e.preventDefault();
    const p = Number.parseInt(pageInput, 10);
    if (!Number.isFinite(p) || p < 1 || p > 604) return;
    onJumpToPage(p);
    onClose();
  };

  return (
    <AdaptivePopover
      open={open}
      surfaceId="reading-progress-popover"
      originId="top-reading-pill"
      preferredSide="bottom"
      popoverWidth={318}
      estimatedHeight={268}
      dir={strings.dir}
      performanceProfile={performanceProfile}
      onClose={onClose}
    >
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-bold truncate" style={{color: LIQUID_GLASS.textPrimary}}>
              {isRtl
                ? `سورة ${surah?.nameArabic ?? meta.startSurah}`
                : surah?.nameEnglish ?? `Surah ${meta.startSurah}`}
            </div>
            <div
              className="text-[11px] tabular-nums flex items-center gap-1.5 mt-0.5"
              style={{color: LIQUID_GLASS.textMuted}}
            >
              <span>
                {strings.readingProgress.juzLabel} {fmtNum(meta.juz)}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {strings.readingProgress.hizbLabel} {fmtNum(meta.hizb)}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {strings.bookmarks.pageShort} {fmtNum(currentPage)} / {fmtNum(604)}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={strings.bookmarks.closeAria}
            style={{color: LIQUID_GLASS.textMuted}}
            className="liquid-glass-interactive w-8 h-8 rounded-full flex items-center justify-center shrink-0"
          >
            <X className="w-3.5 h-3.5" strokeWidth={1.9} />
          </button>
        </div>

        {/* Mushaf Completion Bar */}
        <div className="liquid-glass-nested px-3 py-2.5 rounded-[16px] border space-y-1.5">
          <div className="flex items-center justify-between text-[11px]">
            <span style={{color: LIQUID_GLASS.textSecondary}}>
              {strings.readingProgress.pageProgress}
            </span>
            <span className="font-bold tabular-nums" style={{color: LIQUID_GLASS.textPrimary}}>
              {fmtNum(completionPct)}
              {isRtl ? '٪' : '%'}
            </span>
          </div>
          <div
            className="w-full h-1.5 rounded-full overflow-hidden"
            style={{backgroundColor: LIQUID_GLASS.trackBg}}
          >
            <div
              className="h-full rounded-full transition-transform duration-150"
              style={{
                width: '100%',
                transformOrigin: isRtl ? '100% 50%' : '0% 50%',
                transform: `scaleX(${completionPct / 100})`,
                backgroundColor: LIQUID_GLASS.accent,
              }}
            />
          </div>
        </div>

        {/* Khatmah Daily Goal Summary if active */}
        {khatmahStatus && !khatmahStatus.isFinished && (
          <div className="liquid-glass-nested px-3 py-2 rounded-[16px] border flex items-center justify-between gap-2 text-[11px]">
            <div className="min-w-0">
              <div className="font-semibold truncate" style={{color: LIQUID_GLASS.textPrimary}}>
                {khatmahStatus.todayDone
                  ? strings.readingProgress.khatmahDoneLabel
                  : `${strings.readingProgress.khatmahTodayLabel}: ${formatKhatmahPagesPhrase(
                      khatmahStatus.todayPagesCount,
                      'object'
                    )}`}
              </div>
              {!khatmahStatus.todayDone && (
                <div className="tabular-nums mt-0.5" style={{color: LIQUID_GLASS.textMuted}}>
                  {isRtl
                    ? `حتى ص ${toArabicIndic(khatmahStatus.todayStopPage)}`
                    : `Until p. ${khatmahStatus.todayStopPage}`}
                </div>
              )}
            </div>
            {!khatmahStatus.todayDone ? (
              <button
                type="button"
                onClick={() => {
                  onCompleteTodayKhatmah();
                  onClose();
                }}
                style={{color: LIQUID_GLASS.textPrimary}}
                className="liquid-glass-pill-active liquid-glass-interactive px-2.5 py-1.5 rounded-full border text-[11px] font-semibold flex items-center gap-1 shrink-0"
              >
                <CheckCircle2 className="w-3 h-3" strokeWidth={2} />
                <span>{strings.readingProgress.completeTodayBtn}</span>
              </button>
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" strokeWidth={2} />
            )}
          </div>
        )}

        {/* Quick Page Jump */}
        <form onSubmit={handleJump} className="flex items-center gap-1.5">
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={604}
            value={pageInput}
            onChange={(e) => setPageInput(e.target.value)}
            aria-label={strings.readingProgress.quickJumpPlaceholder}
            placeholder={strings.readingProgress.quickJumpPlaceholder}
            className="lg-input flex-1 min-w-0 px-3 py-2 rounded-2xl border text-xs font-mono tabular-nums text-center"
          />
          <button
            type="submit"
            style={{color: LIQUID_GLASS.textPrimary}}
            className="liquid-glass-pill-active liquid-glass-interactive px-3 py-2 rounded-2xl border text-xs font-semibold flex items-center gap-1 shrink-0"
          >
            <span>{strings.readingProgress.jumpBtn}</span>
            <GoArrow className="w-3.5 h-3.5" strokeWidth={1.9} />
          </button>
        </form>

        {/* Quick Contextual Footer Actions */}
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => {
              onSaveCurrentPosition();
              onClose();
            }}
            style={{color: LIQUID_GLASS.textPrimary}}
            className="liquid-glass-nested liquid-glass-interactive py-2 px-2.5 rounded-2xl border text-[11px] font-semibold flex items-center justify-center gap-1.5"
          >
            <BookmarkPlus className="w-3.5 h-3.5" strokeWidth={1.85} />
            <span className="truncate">{strings.readingProgress.saveSpotBtn}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenBookmarksSheet();
            }}
            style={{color: LIQUID_GLASS.textSecondary}}
            className="liquid-glass-nested liquid-glass-interactive py-2 px-2.5 rounded-2xl border text-[11px] font-semibold flex items-center justify-center gap-1.5"
          >
            <BookOpen className="w-3.5 h-3.5" strokeWidth={1.8} />
            <span className="truncate">{strings.readingProgress.setupKhatmahBtn}</span>
          </button>
        </div>
      </div>
    </AdaptivePopover>
  );
});
