import {
  BookCheck,
  Bookmark,
  BookmarkPlus,
  CalendarDays,
  CheckCircle2,
  Mic,
  RotateCcw,
  Star,
  Trash2,
} from 'lucide-react';
import {AnimatePresence, motion} from 'motion/react';
import {memo, useEffect, useMemo, useRef, useState} from 'react';
import {
  findFurthestBookmarkId,
  normalizeTasmeeAyahRange,
  sortBookmarksByNewestFirst,
} from '../lib/bookmarks';
import {getAppStrings, type AppStrings} from '../lib/i18n';
import {IOS_TAB_PILL_SPRING} from '../lib/iosMotion';
import {
  computeKhatmahStatus,
  createKhatmahPlan,
  formatKhatmahPagesPhrase,
  previewDailyPagesForTarget,
  type KhatmahPlan,
} from '../lib/khatmah';
import {evaluateHorizontalSwipeAction} from '../lib/adaptiveOverlay';
import {LIQUID_GLASS} from '../lib/liquidGlass';
import {
  PointerVelocityTracker,
  publishScrollProgress,
  type SheetDetentState,
} from '../lib/motionEngine';
import type {PerformanceProfile} from '../lib/performanceProfile';
import type {ReadingPosition} from '../lib/readingPosition';
import {getSurah, mushafIndex, toArabicIndic, type ProgressBookmark} from '../types/mushaf';
import {LiquidGlassSurface} from './LiquidGlassSurface';
import {MotionStaggerGroup, MotionStaggerItem, MotionViewSwitch} from './MotionStagger';
import {MotionSurface} from './MotionSurface';

interface Props {
  open: boolean;
  bookmarks: ProgressBookmark[];
  currentPosition: ReadingPosition;
  performanceProfile: PerformanceProfile;
  khatmahPlan: KhatmahPlan | null;
  tasmeeActive?: boolean;
  strings?: AppStrings;
  onSaveCurrentPosition: () => void;
  onJumpToBookmark: (bookmark: ProgressBookmark) => void;
  onDeleteBookmark: (id: string) => void;
  onJumpToPage: (page: number) => void;
  onStartKhatmahPlan: (plan: KhatmahPlan) => void;
  onCompleteTodayKhatmah: (reachedPage?: number) => void;
  onResetKhatmahPlan: () => void;
  onStartTasmee: (params: {
    surahNumber: number;
    startAyah: number;
    endAyah: number;
    startPage: number;
  }) => void;
  onStopTasmee?: () => void;
  onClose: () => void;
}

function formatBookmarkTimestamp(ts: number): string {
  try {
    return new Intl.DateTimeFormat('ar-EG', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ts));
  } catch {
    return '';
  }
}

const PRESET_DAYS = [7, 15, 30, 60, 121];
const TAB_ORDER: Record<'bookmarks' | 'khatmah' | 'tasmee', number> = {
  bookmarks: 0,
  khatmah: 1,
  tasmee: 2,
};

function SwipeableBookmarkRow({
  bookmark,
  isFurthest,
  dateLabel,
  performanceProfile,
  strings,
  onJump,
  onDelete,
}: {
  bookmark: ProgressBookmark;
  isFurthest: boolean;
  dateLabel: string;
  performanceProfile: PerformanceProfile;
  strings: AppStrings;
  onJump: () => void;
  onDelete: () => void;
}) {
  const isLightMode = performanceProfile === 'light';
  const [offsetX, setOffsetX] = useState(0);
  const [dragging, setDragging] = useState(false);
  const trackerRef = useRef(new PointerVelocityTracker(90));
  const dragRef = useRef<{
    pointerId: number | null;
    startX: number;
    startY: number;
    baseOffsetX: number;
    engaged: boolean;
    moved: boolean;
  }>({
    pointerId: null,
    startX: 0,
    startY: 0,
    baseOffsetX: 0,
    engaged: false,
    moved: false,
  });

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isLightMode) return;
    if ((e.target as HTMLElement | null)?.closest('[data-swipe-tray="true"]')) return;
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      baseOffsetX: offsetX,
      engaged: false,
      moved: false,
    };
    trackerRef.current.reset(e.clientX, e.clientY, e.timeStamp);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isLightMode) return;
    const d = dragRef.current;
    if (d.pointerId !== e.pointerId) return;
    trackerRef.current.push(e.clientX, e.clientY, e.timeStamp);
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (!d.engaged) {
      if (Math.hypot(dx, dy) < 8) return;
      if (Math.abs(dy) >= Math.abs(dx) * 0.9) {
        d.pointerId = null;
        return;
      }
      d.engaged = true;
      d.moved = true;
      setDragging(true);
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore synthetic event errors
      }
    }
    const evaluated = evaluateHorizontalSwipeAction({
      rawDx: d.baseOffsetX + dx,
      velocityPxPerMs: trackerRef.current.getVelocity().vx,
    });
    setOffsetX(evaluated.clampedOffsetX);
  };

  const finishSwipe = (e: React.PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const d = dragRef.current;
    if (d.pointerId !== e.pointerId) return;
    d.pointerId = null;
    if (!d.engaged) return;
    d.engaged = false;
    setDragging(false);
    if (cancelled) {
      setOffsetX(0);
      return;
    }
    const {vx} = trackerRef.current.getVelocity();
    const evaluated = evaluateHorizontalSwipeAction({
      rawDx: offsetX,
      velocityPxPerMs: vx,
    });
    setOffsetX(evaluated.snapTargetX);
  };

  const revealedSide = offsetX < -2 ? 'right' : offsetX > 2 ? 'left' : 'none';
  const revealRatio = Math.min(1, Math.abs(offsetX) / 108);

  return (
    <div
      className="relative rounded-[20px] overflow-hidden"
      style={{touchAction: isLightMode ? undefined : 'pan-y'}}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={(e) => finishSwipe(e, false)}
      onPointerCancel={(e) => finishSwipe(e, true)}
    >
      {/* Live-revealed action tray behind the row when dragged horizontally */}
      {!isLightMode && revealedSide !== 'none' && (
        <div
          data-swipe-tray="true"
          style={{
            opacity: Math.max(0.25, revealRatio),
          }}
          className={`absolute inset-y-0 ${
            revealedSide === 'right' ? 'right-1.5' : 'left-1.5'
          } flex items-center gap-1.5 z-0`}
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setOffsetX(0);
              onJump();
            }}
            style={{color: LIQUID_GLASS.textPrimary}}
            className="liquid-glass-pill-active liquid-glass-interactive h-10 px-2.5 rounded-2xl border text-[11px] font-semibold"
          >
            {strings.bookmarks.swipeOpenBtn}
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDelete();
            }}
            aria-label={`حذف موضع سورة ${bookmark.surahName} الآية ${bookmark.ayahNumber}`}
            className="liquid-glass-interactive h-10 px-2.5 rounded-2xl border border-red-500/35 bg-red-500/20 text-red-300 text-[11px] font-semibold flex items-center gap-1"
          >
            <Trash2 className="w-3.5 h-3.5" strokeWidth={1.85} />
            <span>{strings.bookmarks.swipeDeleteBtn}</span>
          </button>
        </div>
      )}

      <div
        style={
          !isLightMode
            ? {
                transform: `translate3d(${offsetX.toFixed(1)}px, 0, 0)`,
                transition: dragging
                  ? undefined
                  : 'transform 190ms cubic-bezier(0.22, 1, 0.36, 1)',
              }
            : undefined
        }
        className={`relative z-10 rounded-[20px] border flex items-center justify-between gap-2 p-2.5 transition-colors ${
          isFurthest ? 'liquid-glass-pill-active' : 'liquid-glass-nested'
        }`}
      >
        <button
          type="button"
          onClick={() => {
            if (Math.abs(offsetX) > 12) {
              setOffsetX(0);
              return;
            }
            onJump();
          }}
          className="liquid-glass-interactive flex-1 min-w-0 text-right flex items-center gap-2.5 px-2 py-1.5 rounded-2xl"
        >
          <span className="shrink-0 flex items-center justify-center w-7 h-7 rounded-full">
            {isFurthest ? (
              <Star
                aria-label="أبعد موضع تقدم"
                className="w-4 h-4"
                style={{
                  color: LIQUID_GLASS.textPrimary,
                  fill: LIQUID_GLASS.textPrimary,
                }}
                strokeWidth={1.8}
              />
            ) : (
              <Bookmark
                className="w-4 h-4"
                style={{color: LIQUID_GLASS.textSecondary}}
                strokeWidth={1.7}
              />
            )}
          </span>

          <div className="min-w-0 flex-1">
            <div
              className="text-xs sm:text-[13px] font-semibold truncate"
              style={{color: LIQUID_GLASS.textPrimary}}
            >
              سورة {bookmark.surahName} — الآية {toArabicIndic(bookmark.ayahNumber)} · ص{' '}
              {toArabicIndic(bookmark.page)}
            </div>
            <div
              className="text-[11px] mt-0.5 flex items-center gap-1.5 tabular-nums"
              style={{color: LIQUID_GLASS.textMuted}}
            >
              <span>الجزء {toArabicIndic(bookmark.juz)}</span>
              {dateLabel && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{dateLabel}</span>
                </>
              )}
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onDelete();
          }}
          aria-label={`حذف موضع سورة ${bookmark.surahName} الآية ${bookmark.ayahNumber}`}
          style={{color: LIQUID_GLASS.textMuted}}
          className="liquid-glass-interactive w-10 h-10 rounded-full flex items-center justify-center shrink-0 hover:text-red-500 dark:hover:text-red-300"
        >
          <Trash2 className="w-4 h-4" strokeWidth={1.75} />
        </button>
      </div>
    </div>
  );
}

export const BookmarksFloatingPanel = memo(function BookmarksFloatingPanel({
  open,
  bookmarks,
  currentPosition,
  performanceProfile,
  khatmahPlan,
  tasmeeActive = false,
  strings = getAppStrings('ar'),
  onSaveCurrentPosition,
  onJumpToBookmark,
  onDeleteBookmark,
  onJumpToPage,
  onStartKhatmahPlan,
  onCompleteTodayKhatmah,
  onResetKhatmahPlan,
  onStartTasmee,
  onStopTasmee,
  onClose,
}: Props) {
  const scrimRef = useRef<HTMLDivElement | null>(null);
  const [activeTab, setActiveTab] = useState<'bookmarks' | 'khatmah' | 'tasmee'>('bookmarks');
  const [sheetDetent, setSheetDetent] = useState<SheetDetentState>('compact');
  const prevTabRef = useRef(activeTab);
  const tabDir: 1 | -1 = TAB_ORDER[activeTab] >= TAB_ORDER[prevTabRef.current] ? 1 : -1;
  prevTabRef.current = activeTab;

  const [daysInput, setDaysInput] = useState<string>(
    String(khatmahPlan?.targetDays ?? 30)
  );
  const [startFromCurrent, setStartFromCurrent] = useState<boolean>(false);
  const [editingPlan, setEditingPlan] = useState<boolean>(false);

  const [tasmeeSurah, setTasmeeSurah] = useState<number>(currentPosition.surahNumber || 1);
  const [tasmeeStartInput, setTasmeeStartInput] = useState<string>('');
  const [tasmeeEndInput, setTasmeeEndInput] = useState<string>('');

  useEffect(() => {
    if (!open) {
      setSheetDetent('compact');
      return;
    }
    if (currentPosition.surahNumber >= 1) {
      setTasmeeSurah(currentPosition.surahNumber);
    }
  }, [open, currentPosition.surahNumber]);

  const tasmeeSurahInfo = getSurah(tasmeeSurah) ?? mushafIndex.surahs[0];
  const tasmeeRange = useMemo(
    () =>
      normalizeTasmeeAyahRange({
        surahNumber: tasmeeSurah,
        startInput: tasmeeStartInput,
        endInput: tasmeeEndInput,
      }),
    [tasmeeSurah, tasmeeStartInput, tasmeeEndInput]
  );

  const khatmahStatus = useMemo(
    () => (khatmahPlan ? computeKhatmahStatus(khatmahPlan) : null),
    [khatmahPlan]
  );

  const parsedDays = Number.parseInt(daysInput, 10);
  const effectiveDays = Number.isFinite(parsedDays) && parsedDays >= 1 ? parsedDays : 30;
  const startPageChoice = startFromCurrent ? currentPosition.page : 1;
  const preview = useMemo(
    () => previewDailyPagesForTarget(effectiveDays, startPageChoice),
    [effectiveDays, startPageChoice]
  );

  const furthestId = useMemo(() => findFurthestBookmarkId(bookmarks), [bookmarks]);
  const ordered = useMemo(() => sortBookmarksByNewestFirst(bookmarks), [bookmarks]);
  const currentSurah = getSurah(currentPosition.surahNumber);
  const showSetupForm = !khatmahPlan || editingPlan;

  const isRtl = strings.dir === 'rtl';
  const fmtNum = (n: number) => (isRtl ? toArabicIndic(n) : String(n));

  return (
    <AnimatePresence>
      {open && (
        <div
          key="bookmarks-sheet-backdrop"
          dir={strings.dir}
          className={`fixed inset-x-0 top-0 bottom-[70px] z-35 flex items-end justify-center px-3 sm:px-4 pb-2 ${
            open ? 'pointer-events-auto' : 'pointer-events-none'
          }`}
          onClick={open ? onClose : undefined}
        >
          <div
            ref={scrimRef}
            aria-hidden="true"
            style={{backgroundColor: LIQUID_GLASS.scrimBg, opacity: 0}}
            className="fixed inset-0 pointer-events-none"
          />
          <MotionSurface
            surfaceId="bookmarks-sheet"
            originId="bookmarks"
            anchorEdge="bottom"
            travelPx={44}
            preset="panelSpring"
            cornerRadiusPx={28}
            enableDragDismiss={true}
            enableMultiDetent={true}
            detent={sheetDetent}
            onDetentChange={setSheetDetent}
            showDragHandle={true}
            onRequestDismiss={onClose}
            scrimRef={scrimRef}
            scrimMaxOpacity={0.75}
            dir={strings.dir}
            performanceProfile={performanceProfile}
            onClick={(e) => e.stopPropagation()}
            style={{
              color: LIQUID_GLASS.textPrimary,
              height: sheetDetent === 'expanded' ? '84dvh' : undefined,
              maxHeight: sheetDetent === 'expanded' ? '88dvh' : '68dvh',
            }}
            className="liquid-glass-frosted relative z-10 w-full max-w-lg rounded-[28px] border flex flex-col overflow-hidden"
          >
            <LiquidGlassSurface
              performanceProfile={performanceProfile}
              tier="frosted"
              cornerRadius={28}
              active={open}
            />

            {open && activeTab === 'tasmee' && (
              performanceProfile === 'performance' ? (
                <div aria-hidden="true" className="tasmee-mesh-orbs-layer">
                  <span className="tasmee-mesh-orb tasmee-orb-blue" />
                  <span className="tasmee-mesh-orb tasmee-orb-violet" />
                  <span className="tasmee-mesh-orb tasmee-orb-magenta" />
                  <span className="tasmee-mesh-orb tasmee-orb-pink" />
                  <span className="tasmee-mesh-orb tasmee-orb-cyan" />
                  <span className="tasmee-mesh-orb tasmee-orb-lavender" />
                </div>
              ) : (
                <div aria-hidden="true" className="tasmee-mesh-orbs-layer--light">
                  <span className="tasmee-mesh-orb-light tasmee-mesh-orb-light-1" />
                  <span className="tasmee-mesh-orb-light tasmee-mesh-orb-light-2" />
                  <span className="tasmee-mesh-orb-light tasmee-mesh-orb-light-3" />
                </div>
              )
            )}

        <div className="relative z-10 px-5 pb-5 pt-1 flex flex-col gap-3.5 min-h-0 flex-1">
          <div
            data-motion-drag-zone="true"
            className="flex items-center justify-between gap-3 touch-none cursor-grab active:cursor-grabbing"
          >
            <div>
              <h2 className="text-sm font-bold" style={{color: LIQUID_GLASS.textPrimary}}>
                {activeTab === 'bookmarks'
                  ? strings.bookmarks.titleBookmarks
                  : activeTab === 'khatmah'
                  ? strings.bookmarks.titleKhatmah
                  : strings.bookmarks.titleTasmee}
              </h2>
              <p className="text-[11px] mt-0.5" style={{color: LIQUID_GLASS.textMuted}}>
                {activeTab === 'bookmarks'
                  ? bookmarks.length > 0
                    ? `${fmtNum(bookmarks.length)} ${strings.bookmarks.subtitleBookmarksCount}`
                    : strings.bookmarks.subtitleBookmarksEmpty
                  : activeTab === 'khatmah'
                  ? strings.bookmarks.subtitleKhatmah
                  : strings.bookmarks.subtitleTasmee}
              </p>
            </div>
          </div>

          {/* 3-Tab Switcher: Bookmarks | Khatmah | Tasmee */}
          <div className="liquid-glass-nested p-1 rounded-[20px] border grid grid-cols-3 gap-1">
            <button
              type="button"
              onClick={() => setActiveTab('bookmarks')}
              style={{
                color:
                  activeTab === 'bookmarks'
                    ? LIQUID_GLASS.textPrimary
                    : LIQUID_GLASS.textMuted,
              }}
              className="liquid-glass-interactive relative py-2 px-2 rounded-2xl text-xs font-semibold flex items-center justify-center gap-1.5"
            >
              {activeTab === 'bookmarks' && (
                <motion.span
                  layoutId={
                    performanceProfile === 'performance' ? 'bookmarks-main-tab' : undefined
                  }
                  transition={IOS_TAB_PILL_SPRING}
                  className="liquid-glass-pill-active absolute inset-0 rounded-2xl border"
                />
              )}
              <Bookmark className="w-3.5 h-3.5 relative z-10 shrink-0" strokeWidth={1.8} />
              <span className="relative z-10 truncate">{strings.bookmarks.tabBookmarks}</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('khatmah')}
              style={{
                color:
                  activeTab === 'khatmah'
                    ? LIQUID_GLASS.textPrimary
                    : LIQUID_GLASS.textMuted,
              }}
              className="liquid-glass-interactive relative py-2 px-2 rounded-2xl text-xs font-semibold flex items-center justify-center gap-1.5"
            >
              {activeTab === 'khatmah' && (
                <motion.span
                  layoutId={
                    performanceProfile === 'performance' ? 'bookmarks-main-tab' : undefined
                  }
                  transition={IOS_TAB_PILL_SPRING}
                  className="liquid-glass-pill-active absolute inset-0 rounded-2xl border"
                />
              )}
              <BookCheck className="w-3.5 h-3.5 relative z-10 shrink-0" strokeWidth={1.8} />
              <span className="relative z-10 truncate">{strings.bookmarks.tabKhatmah}</span>
              {khatmahStatus && !khatmahStatus.todayDone && !khatmahStatus.isFinished && (
                <span
                  aria-hidden="true"
                  className="relative z-10 w-2 h-2 rounded-full bg-emerald-500 shrink-0"
                />
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('tasmee')}
              style={{
                color:
                  activeTab === 'tasmee'
                    ? LIQUID_GLASS.textPrimary
                    : LIQUID_GLASS.textMuted,
              }}
              className="liquid-glass-interactive relative py-2 px-2 rounded-2xl text-xs font-semibold flex items-center justify-center gap-1.5"
            >
              {activeTab === 'tasmee' && (
                <motion.span
                  layoutId={
                    performanceProfile === 'performance' ? 'bookmarks-main-tab' : undefined
                  }
                  transition={IOS_TAB_PILL_SPRING}
                  className="liquid-glass-pill-active absolute inset-0 rounded-2xl border"
                />
              )}
              <Mic className="w-3.5 h-3.5 relative z-10 shrink-0" strokeWidth={1.8} />
              <span className="relative z-10 truncate">{strings.bookmarks.tabTasmee}</span>
              {tasmeeActive && (
                <span
                  aria-hidden="true"
                  className="relative z-10 w-2 h-2 rounded-full bg-amber-400 shrink-0"
                />
              )}
            </button>
          </div>

          <MotionViewSwitch
            viewKey={activeTab}
            direction={tabDir}
            dir={strings.dir}
            className="flex-1 flex flex-col gap-3 min-h-0"
          >
          {activeTab === 'bookmarks' ? (
            <>
              {/* Synced active reading position bar */}
              <div className="liquid-glass-nested px-3.5 py-2.5 rounded-[20px] border flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[10.5px] font-semibold" style={{color: LIQUID_GLASS.textMuted}}>
                    {strings.bookmarks.currentPositionLabel}
                  </div>
                  <div className="text-xs font-semibold truncate" style={{color: LIQUID_GLASS.textPrimary}}>
                    {isRtl
                      ? currentSurah?.nameArabic ?? currentPosition.surahNumber
                      : currentSurah?.nameEnglish ?? currentPosition.surahNumber}{' '}
                    · {strings.bookmarks.ayahLabel} {fmtNum(currentPosition.ayahNumber)} ·{' '}
                    {strings.bookmarks.pageShort} {fmtNum(currentPosition.page)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onSaveCurrentPosition}
                  style={{color: LIQUID_GLASS.textPrimary}}
                  className="liquid-glass-pill-active liquid-glass-interactive px-3 py-2 rounded-full border text-[11px] font-semibold flex items-center gap-1.5 shrink-0"
                >
                  <BookmarkPlus className="w-3.5 h-3.5" strokeWidth={1.85} />
                  {strings.bookmarks.savePositionBtn}
                </button>
              </div>

              <div
                onScroll={(e) =>
                  publishScrollProgress(
                    'bookmarks-scroll',
                    e.currentTarget.scrollTop,
                    Math.max(1, e.currentTarget.scrollHeight - e.currentTarget.clientHeight)
                  )
                }
                className="flex-1 overflow-y-auto liquid-glass-scroll space-y-2 pr-0.5 min-h-0"
              >
                {ordered.length === 0 ? (
                  <div className="liquid-glass-nested p-6 rounded-[20px] border text-center space-y-2">
                    <Bookmark
                      className="w-6 h-6 mx-auto"
                      style={{color: LIQUID_GLASS.textPrimary}}
                      strokeWidth={1.6}
                    />
                    <div className="text-xs font-semibold" style={{color: LIQUID_GLASS.textPrimary}}>
                      {strings.bookmarks.emptyTitle}
                    </div>
                    <p className="text-[11px] leading-relaxed" style={{color: LIQUID_GLASS.textMuted}}>
                      {strings.bookmarks.emptyDesc}
                    </p>
                  </div>
                ) : (
                  <MotionStaggerGroup className="space-y-2">
                  {ordered.map((bm, idx) => {
                    const isFurthest = bm.id === furthestId;
                    const dateLabel = formatBookmarkTimestamp(bm.createdAt);
                    const row = (
                      <SwipeableBookmarkRow
                        key={bm.id}
                        bookmark={bm}
                        isFurthest={isFurthest}
                        dateLabel={dateLabel}
                        performanceProfile={performanceProfile}
                        strings={strings}
                        onJump={() => {
                          onJumpToBookmark(bm);
                          onClose();
                        }}
                        onDelete={() => onDeleteBookmark(bm.id)}
                      />
                    );
                    return idx < 8 ? (
                      <MotionStaggerItem key={bm.id}>{row}</MotionStaggerItem>
                    ) : (
                      row
                    );
                  })}
                  </MotionStaggerGroup>
                )}
              </div>
            </>
          ) : activeTab === 'khatmah' ? (
            <div className="flex-1 overflow-y-auto liquid-glass-scroll space-y-3 pr-0.5 min-h-0">
              {showSetupForm ? (
                <MotionStaggerGroup className="space-y-3">
                  <MotionStaggerItem>
                  <div className="liquid-glass-nested p-3.5 rounded-[20px] border space-y-3">
                    <div className="flex items-center gap-2 text-xs font-semibold">
                      <CalendarDays className="w-4 h-4" strokeWidth={1.8} />
                      <span>في كم يوم تريد أن تختم القرآن؟</span>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {PRESET_DAYS.map((d) => {
                        const active = effectiveDays === d;
                        return (
                          <button
                            key={d}
                            type="button"
                            onClick={() => setDaysInput(String(d))}
                            style={{
                              color: active ? LIQUID_GLASS.textPrimary : LIQUID_GLASS.textMuted,
                            }}
                            className={`liquid-glass-interactive px-3 py-1.5 rounded-full border text-xs font-semibold tabular-nums ${
                              active ? 'liquid-glass-pill-active' : 'liquid-glass-nested'
                            }`}
                          >
                            {toArabicIndic(d)} {d <= 10 ? 'أيام' : 'يوماً'}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center gap-2">
                      <label className="text-[11px] shrink-0" style={{color: LIQUID_GLASS.textMuted}}>
                        أو أدخل عدد الأيام:
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={604}
                        value={daysInput}
                        onChange={(e) => setDaysInput(e.target.value)}
                        className="lg-input flex-1 px-3 py-2 rounded-xl border text-xs font-mono tabular-nums"
                      />
                    </div>

                    <div className="liquid-glass-nested p-1 rounded-[16px] border grid grid-cols-2 gap-1">
                      <button
                        type="button"
                        onClick={() => setStartFromCurrent(false)}
                        style={{
                          color: !startFromCurrent
                            ? LIQUID_GLASS.textPrimary
                            : LIQUID_GLASS.textMuted,
                        }}
                        className={`liquid-glass-interactive py-1.5 px-2 rounded-xl border text-[11px] font-semibold ${
                          !startFromCurrent ? 'liquid-glass-pill-active' : 'border-transparent'
                        }`}
                      >
                        البدء من الصفحة ١
                      </button>
                      <button
                        type="button"
                        onClick={() => setStartFromCurrent(true)}
                        style={{
                          color: startFromCurrent
                            ? LIQUID_GLASS.textPrimary
                            : LIQUID_GLASS.textMuted,
                        }}
                        className={`liquid-glass-interactive py-1.5 px-2 rounded-xl border text-[11px] font-semibold tabular-nums ${
                          startFromCurrent ? 'liquid-glass-pill-active' : 'border-transparent'
                        }`}
                      >
                        من الصفحة الحالية (ص {toArabicIndic(currentPosition.page)})
                      </button>
                    </div>
                  </div>
                  </MotionStaggerItem>

                  {/* Live Mathematical Preview */}
                  <MotionStaggerItem>
                  <div className="liquid-glass-pill-active p-4 rounded-[20px] border space-y-1.5 text-right">
                    <div className="text-[11px] font-semibold" style={{color: LIQUID_GLASS.textMuted}}>
                      الحسبة الرياضية لختمتك ({toArabicIndic(preview.totalPagesToRead)} صفحة ÷{' '}
                      {toArabicIndic(preview.clampedDays)} يوماً)
                    </div>
                    <div className="text-sm font-bold tabular-nums">
                      اقترح عليك قراءة {formatKhatmahPagesPhrase(preview.dailyPages, 'object')} يومياً
                    </div>
                    <div className="text-xs tabular-nums" style={{color: LIQUID_GLASS.textSecondary}}>
                      في اليوم الأول: اقرأ من ص {toArabicIndic(preview.clampedStartPage)} وقف عند الصفحة رقم{' '}
                      <span className="font-bold">{toArabicIndic(preview.firstDayStopPage)}</span>
                    </div>
                  </div>
                  </MotionStaggerItem>

                  <MotionStaggerItem>
                  <div className="flex items-center gap-2">
                    {editingPlan && khatmahPlan && (
                      <button
                        type="button"
                        onClick={() => setEditingPlan(false)}
                        style={{color: LIQUID_GLASS.textMuted}}
                        className="liquid-glass-nested liquid-glass-interactive px-4 py-2.5 rounded-full border text-xs font-semibold"
                      >
                        إلغاء
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        const plan = createKhatmahPlan({
                          targetDays: preview.clampedDays,
                          startPage: preview.clampedStartPage,
                        });
                        onStartKhatmahPlan(plan);
                        setEditingPlan(false);
                      }}
                      style={{color: LIQUID_GLASS.textPrimary}}
                      className="liquid-glass-pill-active liquid-glass-interactive flex-1 py-2.5 px-4 rounded-full border text-xs font-bold"
                    >
                      اعتماد خطة التختيم
                    </button>
                  </div>
                  </MotionStaggerItem>
                </MotionStaggerGroup>
              ) : (
                khatmahPlan &&
                khatmahStatus && (
                  <MotionStaggerGroup className="space-y-3">
                    {/* Overall Progress Summary */}
                    <MotionStaggerItem>
                    <div className="liquid-glass-nested p-3.5 rounded-[20px] border space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold">
                          خطة {toArabicIndic(khatmahPlan.targetDays)} يوماً · اليوم{' '}
                          {toArabicIndic(khatmahStatus.currentDayNumber)}
                        </span>
                        <span className="font-bold tabular-nums" style={{color: LIQUID_GLASS.textPrimary}}>
                          {toArabicIndic(khatmahStatus.progressPct)}%
                        </span>
                      </div>
                      <div
                        className="w-full h-1.5 rounded-full overflow-hidden"
                        style={{backgroundColor: LIQUID_GLASS.trackBg}}
                      >
                        <div
                          className="h-full rounded-full transition-all duration-200"
                          style={{
                            width: `${khatmahStatus.progressPct}%`,
                            backgroundColor: LIQUID_GLASS.accent,
                          }}
                        />
                      </div>
                      <div
                        className="flex items-center justify-between text-[11px] tabular-nums"
                        style={{color: LIQUID_GLASS.textMuted}}
                      >
                        <span>تم إنجازه: حتى ص {toArabicIndic(khatmahPlan.completedUntilPage)}</span>
                        <span>المتبقي: {toArabicIndic(khatmahStatus.remainingPages)} صفحة</span>
                      </div>
                    </div>
                    </MotionStaggerItem>

                    <MotionStaggerItem>
                    {khatmahStatus.isFinished ? (
                      <div className="liquid-glass-pill-active p-5 rounded-[20px] border text-center space-y-2.5">
                        <CheckCircle2 className="w-7 h-7 mx-auto text-emerald-500" strokeWidth={1.8} />
                        <div className="text-sm font-bold">
                          تقبّل الله! أتممت ختم القرآن الكريم كاملاً
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingPlan(true);
                          }}
                          className="liquid-glass-pill-active liquid-glass-interactive px-4 py-2 rounded-full border text-xs font-semibold"
                        >
                          بدء ختمة جديدة
                        </button>
                      </div>
                    ) : khatmahStatus.todayDone ? (
                      <div className="liquid-glass-pill-active p-4 rounded-[20px] border space-y-2.5">
                        <div className="flex items-start gap-2 text-xs font-bold leading-relaxed">
                          <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" strokeWidth={2} />
                          <span>
                            تم قراءة{' '}
                            {khatmahPlan.lastCompletedPagesCount
                              ? formatKhatmahPagesPhrase(khatmahPlan.lastCompletedPagesCount, 'object')
                              : 'ورد اليوم'}{' '}
                            (وصلت إلى الصفحة رقم {toArabicIndic(khatmahPlan.completedUntilPage)})
                          </span>
                        </div>
                        <div
                          className="liquid-glass-nested p-3 rounded-2xl border text-xs space-y-1 tabular-nums"
                          style={{color: LIQUID_GLASS.textSecondary}}
                        >
                          <div className="font-semibold" style={{color: LIQUID_GLASS.textPrimary}}>
                            في اليوم التالي بإذن الله:
                          </div>
                          <div>
                            مطلوب قراءة {formatKhatmahPagesPhrase(khatmahStatus.nextPagesCount, 'object')}{' '}
                            أخرى حتى تصل إلى الصفحة رقم{' '}
                            <span className="font-bold">{toArabicIndic(khatmahStatus.nextStopPage)}</span>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            onJumpToPage(khatmahStatus.nextStartPage);
                            onClose();
                          }}
                          className="liquid-glass-nested liquid-glass-interactive w-full py-2 px-3 rounded-full border text-xs font-semibold"
                        >
                          متابعة القراءة (ص {toArabicIndic(khatmahStatus.nextStartPage)})
                        </button>
                      </div>
                    ) : (
                      <div className="liquid-glass-pill-active p-4 rounded-[20px] border space-y-3">
                        <div className="space-y-1">
                          <div className="text-[11px] font-semibold" style={{color: LIQUID_GLASS.textMuted}}>
                            تذكير ورد اليوم ({toArabicIndic(khatmahStatus.currentDayNumber)} من{' '}
                            {toArabicIndic(khatmahPlan.targetDays)})
                          </div>
                          <div className="text-sm font-bold tabular-nums">
                            اقرأ اليوم {formatKhatmahPagesPhrase(khatmahStatus.todayPagesCount, 'object')}
                          </div>
                          <div className="text-xs tabular-nums" style={{color: LIQUID_GLASS.textSecondary}}>
                            ابدأ من الصفحة{' '}
                            <span className="font-bold">{toArabicIndic(khatmahStatus.todayStartPage)}</span>{' '}
                            وقف عند الصفحة رقم{' '}
                            <span className="font-bold">{toArabicIndic(khatmahStatus.todayStopPage)}</span>
                          </div>
                          <div className="text-[10.5px] leading-relaxed" style={{color: LIQUID_GLASS.textMuted}}>
                            يُحتسب الإنجاز تلقائياً عند حفظ موضع التقدم أو إتمام ورد اليوم حتى ص{' '}
                            {toArabicIndic(khatmahStatus.todayStopPage)}.
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              onJumpToPage(khatmahStatus.todayStartPage);
                              onClose();
                            }}
                            className="liquid-glass-nested liquid-glass-interactive py-2.5 px-3 rounded-full border text-xs font-semibold"
                          >
                            الذهاب لص {toArabicIndic(khatmahStatus.todayStartPage)}
                          </button>
                          <button
                            type="button"
                            onClick={() => onCompleteTodayKhatmah()}
                            className="liquid-glass-pill-active liquid-glass-interactive py-2.5 px-3 rounded-full border text-xs font-bold flex items-center justify-center gap-1.5"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={2} />
                            <span>أتممت ورد اليوم</span>
                          </button>
                        </div>

                        {currentPosition.page > khatmahStatus.todayStopPage && (
                          <button
                            type="button"
                            onClick={() => onCompleteTodayKhatmah(currentPosition.page)}
                            style={{color: LIQUID_GLASS.textSecondary}}
                            className="liquid-glass-nested liquid-glass-interactive w-full py-2 px-3 rounded-full border text-[11px] font-semibold tabular-nums"
                          >
                            تحديث التقدم للصفحة الحالية (ص {toArabicIndic(currentPosition.page)})
                          </button>
                        )}
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setDaysInput(String(khatmahPlan.targetDays));
                          setEditingPlan(true);
                        }}
                        style={{color: LIQUID_GLASS.textMuted}}
                        className="liquid-glass-interactive px-3 py-1.5 rounded-full text-[11px] font-semibold flex items-center gap-1"
                      >
                        <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.8} />
                        تعديل الخطة
                      </button>
                      <button
                        type="button"
                        onClick={onResetKhatmahPlan}
                        style={{color: LIQUID_GLASS.textMuted}}
                        className="liquid-glass-interactive px-3 py-1.5 rounded-full text-[11px] font-semibold hover:text-red-500 dark:hover:text-red-300"
                      >
                        حذف الخطة
                      </button>
                    </div>
                    </MotionStaggerItem>
                  </MotionStaggerGroup>
                )
              )}
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onStartTasmee({
                  surahNumber: tasmeeRange.surahNumber,
                  startAyah: tasmeeRange.startAyah,
                  endAyah: tasmeeRange.endAyah,
                  startPage: tasmeeRange.startPage,
                });
                onClose();
              }}
              className="flex-1 overflow-y-auto liquid-glass-scroll space-y-3.5 pr-0.5 min-h-0"
            >
              <MotionStaggerGroup className="space-y-3.5">
              <MotionStaggerItem>
              <div className="liquid-glass-nested p-3.5 rounded-[20px] border space-y-3">
                <div className="space-y-1.5">
                  <label
                    htmlFor="tasmee-surah-select"
                    className="block text-[11px] font-semibold"
                    style={{color: LIQUID_GLASS.textMuted}}
                  >
                    {strings.bookmarks.tasmeeSurahLabel}
                  </label>
                  <select
                    id="tasmee-surah-select"
                    value={tasmeeSurah}
                    onChange={(e) => {
                      const num = Number(e.target.value);
                      setTasmeeSurah(num);
                      setTasmeeStartInput('');
                      setTasmeeEndInput('');
                    }}
                    className="lg-input w-full px-3 py-2.5 rounded-2xl border text-xs"
                  >
                    {mushafIndex.surahs.map((s) => (
                      <option key={s.number} value={s.number}>
                        {isRtl
                          ? `${toArabicIndic(s.number)}. سورة ${s.nameArabic} (${toArabicIndic(s.ayahCount)} آية)`
                          : `${s.number}. ${s.nameEnglish} (${s.ayahCount})`}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label
                      htmlFor="tasmee-start-ayah"
                      className="block text-[11px] font-medium"
                      style={{color: LIQUID_GLASS.textMuted}}
                    >
                      {strings.bookmarks.tasmeeFromAyahPlaceholder}
                    </label>
                    <input
                      id="tasmee-start-ayah"
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={tasmeeSurahInfo.ayahCount}
                      value={tasmeeStartInput}
                      onChange={(e) => setTasmeeStartInput(e.target.value)}
                      placeholder={fmtNum(1)}
                      className="lg-input w-full px-3 py-2.5 rounded-2xl border text-xs font-mono tabular-nums text-center"
                    />
                  </div>
                  <div className="space-y-1">
                    <label
                      htmlFor="tasmee-end-ayah"
                      className="block text-[11px] font-medium"
                      style={{color: LIQUID_GLASS.textMuted}}
                    >
                      {strings.bookmarks.tasmeeToAyahPlaceholder}
                    </label>
                    <input
                      id="tasmee-end-ayah"
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={tasmeeSurahInfo.ayahCount}
                      value={tasmeeEndInput}
                      onChange={(e) => setTasmeeEndInput(e.target.value)}
                      placeholder={fmtNum(tasmeeSurahInfo.ayahCount)}
                      className="lg-input w-full px-3 py-2.5 rounded-2xl border text-xs font-mono tabular-nums text-center"
                    />
                  </div>
                </div>

                <p className="text-[11px] leading-relaxed" style={{color: LIQUID_GLASS.textMuted}}>
                  {strings.bookmarks.tasmeeOptionalNote}
                </p>
              </div>
              </MotionStaggerItem>

              <MotionStaggerItem>
              <div className="liquid-glass-pill-active p-3.5 rounded-[20px] border space-y-1">
                <div className="text-xs font-bold tabular-nums" style={{color: LIQUID_GLASS.textPrimary}}>
                  {isRtl
                    ? `سورة ${tasmeeSurahInfo.nameArabic}`
                    : tasmeeSurahInfo.nameEnglish}
                  {' · '}
                  {tasmeeRange.isWholeSurah
                    ? strings.bookmarks.tasmeeAllSurahLabel
                    : `${strings.bookmarks.ayahLabel} ${fmtNum(tasmeeRange.startAyah)} – ${fmtNum(tasmeeRange.endAyah)}`}
                </div>
                <div className="text-[11px] tabular-nums" style={{color: LIQUID_GLASS.textSecondary}}>
                  {isRtl
                    ? `عدد الآيات: ${toArabicIndic(tasmeeRange.totalAyahs)} · يبدأ من ص ${toArabicIndic(tasmeeRange.startPage)}`
                    : `${tasmeeRange.totalAyahs} ${strings.search.ayahUnit} · ${strings.bookmarks.pageShort} ${tasmeeRange.startPage}`}
                </div>
              </div>
              </MotionStaggerItem>

              <MotionStaggerItem>
              <button
                type="submit"
                style={{color: LIQUID_GLASS.textPrimary}}
                className="liquid-glass-pill-active liquid-glass-interactive w-full py-3 px-4 rounded-full border text-xs font-bold flex items-center justify-center gap-2"
              >
                <Mic className="w-4 h-4" strokeWidth={1.9} />
                <span>{strings.bookmarks.tasmeeStartBtn}</span>
              </button>

              {tasmeeActive && onStopTasmee && (
                <button
                  type="button"
                  onClick={() => {
                    onStopTasmee();
                    onClose();
                  }}
                  style={{color: LIQUID_GLASS.textMuted}}
                  className="liquid-glass-nested liquid-glass-interactive w-full py-2.5 px-4 rounded-full border text-xs font-semibold"
                >
                  {strings.bookmarks.tasmeeStopBtn}
                </button>
              )}
              </MotionStaggerItem>
              </MotionStaggerGroup>
            </form>
          )}
          </MotionViewSwitch>
        </div>
      </MotionSurface>
    </div>
      )}
    </AnimatePresence>
  );
});
