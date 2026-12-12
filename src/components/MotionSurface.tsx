import {usePresence} from 'motion/react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  type CSSProperties,
  type HTMLAttributes,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import {useMotionEngine} from '../contexts/MotionEngineContext';
import {
  applyRubberBand,
  clampFloatingSheetOffset,
  computeFlipMorphFrame,
  evaluateDragDismiss,
  evaluateSheetDetentSnap,
  isFloatingSheetWidth,
  isSpringSettled,
  measureUntransformedRect,
  MOTION_SPRINGS,
  PointerVelocityTracker,
  resolveAnchorRect,
  stepDampedSpring,
  transitionSurfacePhase,
  type AnchorOriginId,
  type MotionPresetName,
  type MotionRect,
  type SheetDetentState,
} from '../lib/motionEngine';
import type {PerformanceProfile} from '../lib/performanceProfile';

export interface MotionSurfaceProps extends Omit<HTMLAttributes<HTMLElement>, 'style'> {
  children: ReactNode;
  /** Unique identifier for Motion Engine state machine coordination */
  surfaceId?: string;
  performanceProfile?: PerformanceProfile;
  /** Controlled open toggle for always-mounted elements (e.g. dock). Defaults to true inside AnimatePresence. */
  open?: boolean;
  /** Shared-element origin ID (e.g. 'settings', 'search', 'bookmarks', 'autoscroll', 'ayah-origin') */
  originId?: AnchorOriginId;
  /** Fallback directional anchor if no explicit origin rect is resolved */
  anchorEdge?: 'bottom' | 'top' | 'center';
  /** Fallback normalized X (0..1) inside container */
  anchorX?: number;
  /** Fallback vertical travel distance in px */
  travelPx?: number;
  /** Spring preset tuning */
  preset?: MotionPresetName;
  /** Target corner radius in px (used for morph interpolation & Liquid Glass sync) */
  cornerRadiusPx?: number;
  /** Enable interactive pointer drag-to-dismiss / free-drag with rubber-banding & velocity carryover */
  enableDragDismiss?: boolean;
  /** Direction along Y that dismisses (+1 = drag down, -1 = drag up). Default: bottom/center -> +1, top -> -1 */
  dismissDirection?: 1 | -1;
  /** Callback when user drag-dismisses the surface */
  onRequestDismiss?: () => void;
  /** Optional ref to backdrop scrim element to sync opacity 1:1 with progress & drag */
  scrimRef?: React.RefObject<HTMLDivElement | null>;
  /** Maximum scrim opacity when fully open (default 1) */
  scrimMaxOpacity?: number;
  /** Render a minimal calm iOS drag grabber pill at top of sheet */
  showDragHandle?: boolean;
  /** Enable interactive multi-detent height snapping (compact <-> expanded) in Strong Mode */
  enableMultiDetent?: boolean;
  /** Controlled active detent state */
  detent?: SheetDetentState;
  /** Callback when drag or grabber tap changes detent */
  onDetentChange?: (detent: SheetDetentState) => void;
  as?: 'div' | 'nav';
  dir?: 'rtl' | 'ltr';
  style?: CSSProperties;
}

const REDUCED_FADE_DURATION_SEC = 0.14;
const INTERACTIVE_DRAG_EXCLUDE_SELECTOR =
  'input, select, textarea, button, a, [role="slider"], [data-no-sheet-drag="true"]';

export function MotionSurface({
  children,
  surfaceId,
  performanceProfile: profileProp,
  open = true,
  originId,
  anchorEdge = 'bottom',
  anchorX = 0.5,
  travelPx = 44,
  preset = 'panelSpring',
  cornerRadiusPx = 28,
  enableDragDismiss = false,
  dismissDirection,
  onRequestDismiss,
  scrimRef,
  scrimMaxOpacity = 1,
  showDragHandle = false,
  enableMultiDetent = false,
  detent = 'compact',
  onDetentChange,
  as = 'div',
  dir = 'rtl',
  className,
  style,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
  ...rest
}: MotionSurfaceProps) {
  const engine = useMotionEngine();
  const [isPresent, safeToRemove] = usePresence();
  const isPresentRef = useRef(isPresent);
  const safeToRemoveRef = useRef(safeToRemove);
  isPresentRef.current = isPresent;
  safeToRemoveRef.current = safeToRemove;

  const effectiveProfile = profileProp ?? engine.performanceProfile;
  const isLightMode = effectiveProfile === 'light';
  const isReducedMotion = !isLightMode && engine.prefersReducedMotion;
  const shouldBeOpen = isPresent && open;

  const resolvedIdRef = useRef<string>(
    surfaceId ?? `surface-${Math.random().toString(36).slice(2, 9)}`
  );
  if (surfaceId) resolvedIdRef.current = surfaceId;

  const hostRef = useRef<HTMLDivElement | null>(null);
  const velocityTrackerRef = useRef(new PointerVelocityTracker(95));
  const dismissedByGestureRef = useRef(false);

  const springRef = useRef({
    progress: isLightMode ? (shouldBeOpen ? 1 : 0) : 0,
    progressVel: 0,
    dragX: 0,
    dragXVel: 0,
    dragY: 0,
    dragYVel: 0,
    settledOffsetX: 0,
    settledOffsetY: 0,
    targetProgress: shouldBeOpen ? 1 : 0,
    targetDragX: 0,
    targetDragY: 0,
    isFloating2D: false,
    heightAnimating: false,
    heightPx: 0,
    heightVel: 0,
    targetHeightPx: 0,
    isDragging: false,
    rafId: null as number | null,
    lastTs: 0,
    targetRect: null as MotionRect | null,
    sourceRect: null as MotionRect | null,
  });

  const dragPointerRef = useRef<{
    pointerId: number | null;
    startX: number;
    startY: number;
    baseOffsetX: number;
    baseOffsetY: number;
    baseRect: MotionRect | null;
    isFloating2D: boolean;
    engaged: boolean;
    startedInScrollable: HTMLElement | null;
    startedOnHandle: boolean;
  }>({
    pointerId: null,
    startX: 0,
    startY: 0,
    baseOffsetX: 0,
    baseOffsetY: 0,
    baseRect: null,
    isFloating2D: false,
    engaged: false,
    startedInScrollable: null,
    startedOnHandle: false,
  });

  const resolvedDismissDir: 1 | -1 =
    dismissDirection ?? (anchorEdge === 'top' ? -1 : 1);

  const lastVisualMetaRef = useRef<{
    wasAtRest: boolean;
    contentWasSynced: boolean;
    dragMovedSinceDown: boolean;
  }>({wasAtRest: true, contentWasSynced: true, dragMovedSinceDown: false});

  const dragHeightRef = useRef<{
    compactPx: number;
    startPx: number;
    collapseSpanPx: number;
  }>({compactPx: 0, startPx: 0, collapseSpanPx: 64});

  const applyVisualFrame = useCallback(() => {
    const el = hostRef.current;
    if (!el) return;
    const st = springRef.current;

    const syncContentChildren = (opacityVal: number | null, offsetYPx: number) => {
      const meta = lastVisualMetaRef.current;
      if (opacityVal === null && meta.contentWasSynced) return;
      meta.contentWasSynced = opacityVal === null;
      const children = el.children;
      for (let i = 0; i < children.length; i++) {
        const child = children[i] as HTMLElement;
        if (
          child.dataset.motionShell === 'true' ||
          child.dataset.motionDragHandle === 'true'
        ) {
          continue;
        }
        if (opacityVal === null) {
          child.style.opacity = '';
          child.style.transform = '';
          child.style.willChange = '';
        } else {
          child.style.willChange = 'transform, opacity';
          child.style.opacity = opacityVal.toFixed(3);
          child.style.transform =
            offsetYPx > 0.2 ? `translate3d(0, ${offsetYPx.toFixed(2)}px, 0)` : '';
        }
      }
    };

    if (isLightMode) {
      const offX = st.isDragging ? st.dragX : st.settledOffsetX;
      const offY = st.isDragging ? st.dragY : st.settledOffsetY;
      el.style.transform =
        Math.abs(offX) > 0.2 || Math.abs(offY) > 0.2
          ? `translate3d(${offX.toFixed(1)}px, ${offY.toFixed(1)}px, 0)`
          : '';
      el.style.transformOrigin = '';
      el.style.borderRadius = '';
      el.style.opacity = shouldBeOpen ? '1' : '0';
      el.style.willChange = st.isDragging ? 'transform' : 'auto';
      el.style.removeProperty('--lg-motion-energy');
      el.style.removeProperty('--lg-motion-spec-x');
      el.style.removeProperty('--lg-motion-spec-y');
      el.style.removeProperty('--lg-motion-progress');
      syncContentChildren(null, 0);
      if (scrimRef?.current) {
        const effectiveDismissY = st.isFloating2D ? Math.max(0, offY - st.settledOffsetY) : offY;
        const dragDim = st.isFloating2D
          ? 1
          : Math.max(0, 1 - Math.max(0, effectiveDismissY * resolvedDismissDir) / 260);
        scrimRef.current.style.opacity = shouldBeOpen
          ? (dragDim * scrimMaxOpacity).toFixed(3)
          : '0';
      }
      return;
    }

    if (isReducedMotion) {
      const op = Math.max(0, Math.min(1, st.progress));
      el.style.transform =
        Math.abs(st.settledOffsetX) > 0.2 || Math.abs(st.settledOffsetY) > 0.2
          ? `translate3d(${st.settledOffsetX.toFixed(1)}px, ${st.settledOffsetY.toFixed(1)}px, 0)`
          : 'none';
      el.style.borderRadius = '';
      el.style.opacity = op.toFixed(3);
      syncContentChildren(null, 0);
      if (scrimRef?.current) {
        scrimRef.current.style.opacity = (op * scrimMaxOpacity).toFixed(3);
      }
      return;
    }

    const frame = computeFlipMorphFrame({
      progress: st.progress,
      dragOffsetX: st.dragX,
      dragOffsetY: st.dragY,
      targetRect: st.targetRect,
      sourceRect: st.sourceRect,
      anchorEdge,
      fallbackAnchorX: anchorX,
      travelPx,
      targetRadiusPx: cornerRadiusPx,
      dir,
      freeDragMode: st.isFloating2D && !dismissedByGestureRef.current,
    });

    const isAtRest = frame.transform === 'none';
    const meta = lastVisualMetaRef.current;
    if (meta.wasAtRest !== isAtRest) {
      el.style.willChange = isAtRest ? 'auto' : 'transform, opacity';
      meta.wasAtRest = isAtRest;
    }

    // Strict GPU-compositor updates only: no mid-flight borderRadius style writes (avoids layout/paint thrash)
    el.style.transform = frame.transform;
    el.style.transformOrigin = frame.transformOrigin;
    el.style.opacity = frame.opacity.toFixed(3);

    if (isAtRest) {
      el.style.removeProperty('--lg-motion-energy');
      el.style.removeProperty('--lg-motion-spec-x');
      el.style.removeProperty('--lg-motion-spec-y');
      el.style.setProperty('--lg-motion-progress', '1');
      syncContentChildren(null, 0);
    } else {
      el.style.setProperty('--lg-motion-energy', frame.bezelBoost.toFixed(3));
      el.style.setProperty('--lg-motion-spec-x', frame.specularShiftX.toFixed(3));
      el.style.setProperty('--lg-motion-spec-y', frame.specularShiftY.toFixed(3));
      el.style.setProperty('--lg-motion-progress', Math.max(0, Math.min(1, st.progress)).toFixed(3));
      if (frame.contentOpacity >= 0.995 && frame.contentOffsetY <= 0.25) {
        syncContentChildren(null, 0);
      } else {
        syncContentChildren(frame.contentOpacity, frame.contentOffsetY);
      }
    }

    if (scrimRef?.current) {
      const dragDim = st.isFloating2D && !dismissedByGestureRef.current
        ? 1
        : Math.max(0, 1 - Math.max(0, st.dragY * resolvedDismissDir) / 260);
      const scrimOpacity = Math.max(0, Math.min(1, st.progress)) * dragDim * scrimMaxOpacity;
      scrimRef.current.style.opacity = scrimOpacity.toFixed(3);
    }
  }, [
    isLightMode,
    isReducedMotion,
    shouldBeOpen,
    anchorEdge,
    anchorX,
    travelPx,
    cornerRadiusPx,
    dir,
    scrimRef,
    scrimMaxOpacity,
    resolvedDismissDir,
  ]);

  const stopLoop = useCallback(() => {
    const st = springRef.current;
    if (st.rafId !== null) {
      cancelAnimationFrame(st.rafId);
      st.rafId = null;
    }
  }, []);

  const ensureSpringRunning = useCallback(() => {
    const st = springRef.current;
    if (st.rafId !== null || st.isDragging) return;

    st.lastTs = performance.now();

    const tick = (now: number) => {
      const cur = springRef.current;
      if (cur.isDragging) {
        cur.rafId = null;
        return;
      }

      const activeSpringCfg =
        cur.targetProgress === 0 && (Math.abs(cur.dragY) > 4 || Math.abs(cur.dragX) > 4)
          ? MOTION_SPRINGS.decelerationSpring
          : MOTION_SPRINGS[preset];

      const rawDt = (now - cur.lastTs) / 1000;
      cur.lastTs = now;
      const dt = Math.max(0.004, Math.min(0.045, rawDt));

      if (isReducedMotion) {
        const stepDelta = dt / REDUCED_FADE_DURATION_SEC;
        if (cur.targetProgress > cur.progress) {
          cur.progress = Math.min(cur.targetProgress, cur.progress + stepDelta);
        } else {
          cur.progress = Math.max(cur.targetProgress, cur.progress - stepDelta);
        }
        cur.progressVel = 0;
        cur.dragX = cur.settledOffsetX;
        cur.dragXVel = 0;
        cur.dragY = cur.settledOffsetY;
        cur.dragYVel = 0;
        applyVisualFrame();

        if (Math.abs(cur.targetProgress - cur.progress) <= 0.004) {
          cur.progress = cur.targetProgress;
          cur.rafId = null;
          applyVisualFrame();
          if (cur.targetProgress === 0 && !isPresentRef.current) {
            transitionSurfacePhase(resolvedIdRef.current, 'closed', {progress: 0, dragOffsetY: 0, velocity: 0});
            safeToRemoveRef.current?.();
          } else {
            transitionSurfacePhase(resolvedIdRef.current, cur.targetProgress === 1 ? 'open' : 'closed', {
              progress: cur.targetProgress,
              dragOffsetY: 0,
              velocity: 0,
            });
          }
          return;
        }
        cur.rafId = requestAnimationFrame(tick);
        return;
      }

      const nextProg = stepDampedSpring(
        {value: cur.progress, velocity: cur.progressVel},
        cur.targetProgress,
        activeSpringCfg,
        dt
      );
      cur.progress = nextProg.value;
      cur.progressVel = nextProg.velocity;

      const dragSpringCfgX = MOTION_SPRINGS.interactiveSpring;
      const nextDragX = stepDampedSpring(
        {value: cur.dragX, velocity: cur.dragXVel},
        cur.targetDragX,
        dragSpringCfgX,
        dt
      );
      cur.dragX = nextDragX.value;
      cur.dragXVel = nextDragX.velocity;

      const dragSpringCfgY =
        cur.targetDragY === cur.settledOffsetY
          ? MOTION_SPRINGS.interactiveSpring
          : MOTION_SPRINGS.decelerationSpring;
      const nextDragY = stepDampedSpring(
        {value: cur.dragY, velocity: cur.dragYVel},
        cur.targetDragY,
        dragSpringCfgY,
        dt
      );
      cur.dragY = nextDragY.value;
      cur.dragYVel = nextDragY.velocity;

      if (cur.heightAnimating && hostRef.current) {
        const nextH = stepDampedSpring(
          {value: cur.heightPx, velocity: cur.heightVel},
          cur.targetHeightPx,
          MOTION_SPRINGS.panelSpring,
          dt
        );
        cur.heightPx = nextH.value;
        cur.heightVel = nextH.velocity;
        const clampedH = Math.max(120, cur.heightPx);
        hostRef.current.style.height = `${clampedH.toFixed(1)}px`;
        hostRef.current.style.maxHeight = `${Math.max(clampedH, dragHeightRef.current.compactPx).toFixed(1)}px`;
      }

      applyVisualFrame();

      const progSettled = isSpringSettled(
        {value: cur.progress, velocity: cur.progressVel},
        cur.targetProgress,
        activeSpringCfg
      );
      const dragXSettled =
        Math.abs(cur.targetDragX - cur.dragX) <= 0.4 && Math.abs(cur.dragXVel) <= 8;
      const dragYSettled =
        Math.abs(cur.targetDragY - cur.dragY) <= 0.4 && Math.abs(cur.dragYVel) <= 8;
      const heightSettled =
        !cur.heightAnimating ||
        isSpringSettled(
          {value: cur.heightPx, velocity: cur.heightVel},
          cur.targetHeightPx,
          MOTION_SPRINGS.panelSpring
        );

      if (progSettled && dragXSettled && dragYSettled && heightSettled) {
        cur.progress = cur.targetProgress;
        cur.progressVel = 0;
        cur.dragX = cur.targetDragX;
        cur.dragXVel = 0;
        cur.dragY = cur.targetDragY;
        cur.dragYVel = 0;
        if (cur.heightAnimating && hostRef.current) {
          cur.heightAnimating = false;
          cur.heightVel = 0;
          hostRef.current.style.height = '';
          hostRef.current.style.maxHeight = '';
          hostRef.current.style.transition = '';
        }
        cur.rafId = null;
        applyVisualFrame();

        if (cur.targetProgress === 0) {
          transitionSurfacePhase(resolvedIdRef.current, 'closed', {
            progress: 0,
            dragOffsetY: 0,
            velocity: 0,
          });
          if (!isPresentRef.current) {
            safeToRemoveRef.current?.();
          }
        } else {
          transitionSurfacePhase(resolvedIdRef.current, 'open', {
            progress: 1,
            dragOffsetY: 0,
            velocity: 0,
          });
        }
        return;
      }

      cur.rafId = requestAnimationFrame(tick);
    };

    st.rafId = requestAnimationFrame(tick);
  }, [applyVisualFrame, isReducedMotion, preset]);

  // Refresh anchor/target rects and compact height baseline whenever surface opens or settles
  useLayoutEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    if (
      shouldBeOpen &&
      detent === 'compact' &&
      !springRef.current.isDragging &&
      !springRef.current.heightAnimating
    ) {
      const rect = measureUntransformedRect(el);
      if (rect.height > 80) {
        dragHeightRef.current.compactPx = rect.height;
      }
      if (!isLightMode) {
        springRef.current.targetRect = rect;
      }
    }
    if (isLightMode) return;
    if (shouldBeOpen) {
      springRef.current.targetRect = measureUntransformedRect(el);
      springRef.current.sourceRect = resolveAnchorRect(originId);
      dismissedByGestureRef.current = false;
    } else if (springRef.current.sourceRect === null && originId) {
      springRef.current.sourceRect = resolveAnchorRect(originId);
    }
    applyVisualFrame();
  }, [shouldBeOpen, detent, originId, isLightMode, applyVisualFrame]);

  // Re-clamp settled floating position if window resizes while open
  useEffect(() => {
    if (!shouldBeOpen || typeof window === 'undefined') return;
    const onResize = () => {
      const st = springRef.current;
      if (!st.isFloating2D || (st.settledOffsetX === 0 && st.settledOffsetY === 0)) return;
      const el = hostRef.current;
      if (!el) return;
      const base = measureUntransformedRect(el);
      const vw = window.innerWidth;
      if (!isFloatingSheetWidth(base.width, vw)) {
        st.isFloating2D = false;
        st.settledOffsetX = 0;
        st.settledOffsetY = 0;
        st.targetDragX = 0;
        st.targetDragY = 0;
        st.dragX = 0;
        st.dragY = 0;
        applyVisualFrame();
        return;
      }
      const clamped = clampFloatingSheetOffset({
        baseRect: base,
        rawOffsetX: st.settledOffsetX,
        rawOffsetY: st.settledOffsetY,
        viewportWidth: vw,
        viewportHeight: window.innerHeight,
        safeBottomReservedPx: surfaceId === 'recite-loading-island' || anchorEdge === 'top' ? 16 : 78,
      });
      st.settledOffsetX = clamped.x;
      st.settledOffsetY = clamped.y;
      st.targetDragX = clamped.x;
      st.targetDragY = clamped.y;
      st.dragX = clamped.x;
      st.dragY = clamped.y;
      applyVisualFrame();
    };
    window.addEventListener('resize', onResize, {passive: true});
    return () => window.removeEventListener('resize', onResize);
  }, [shouldBeOpen, anchorEdge, surfaceId, applyVisualFrame]);

  // Synchronize open/close transitions seamlessly with zero jump on mid-flight interrupts
  useEffect(() => {
    const st = springRef.current;

    if (isLightMode) {
      stopLoop();
      st.progress = shouldBeOpen ? 1 : 0;
      st.progressVel = 0;
      if (!shouldBeOpen) {
        st.settledOffsetX = 0;
        st.settledOffsetY = 0;
        st.isFloating2D = false;
      }
      st.dragX = st.settledOffsetX;
      st.dragXVel = 0;
      st.dragY = st.settledOffsetY;
      st.dragYVel = 0;
      st.targetProgress = st.progress;
      applyVisualFrame();
      transitionSurfacePhase(resolvedIdRef.current, shouldBeOpen ? 'open' : 'closed', {
        progress: st.progress,
        dragOffsetY: 0,
        velocity: 0,
      });
      if (!isPresent) {
        safeToRemove?.();
      }
      return;
    }

    if (shouldBeOpen) {
      const el = hostRef.current;
      if (el) {
        st.targetRect = measureUntransformedRect(el);
      }
      st.sourceRect = resolveAnchorRect(originId);
      st.targetProgress = 1;
      st.targetDragX = st.settledOffsetX;
      st.targetDragY = st.settledOffsetY;
      dismissedByGestureRef.current = false;
      transitionSurfacePhase(resolvedIdRef.current, 'opening', {
        progress: st.progress,
        dragOffsetY: st.dragY,
        velocity: st.progressVel,
      });
      ensureSpringRunning();
    } else {
      st.sourceRect = resolveAnchorRect(originId) ?? st.sourceRect;
      st.targetProgress = 0;
      st.settledOffsetX = 0;
      st.settledOffsetY = 0;
      st.isFloating2D = false;
      st.targetDragX = 0;
      if (!dismissedByGestureRef.current) {
        st.targetDragY = 0;
      }
      transitionSurfacePhase(resolvedIdRef.current, 'closing', {
        progress: st.progress,
        dragOffsetY: st.dragY,
        velocity: st.progressVel,
      });
      ensureSpringRunning();
    }
  }, [
    shouldBeOpen,
    isPresent,
    isLightMode,
    originId,
    safeToRemove,
    stopLoop,
    applyVisualFrame,
    ensureSpringRunning,
  ]);

  useEffect(() => {
    return () => {
      stopLoop();
      transitionSurfacePhase(resolvedIdRef.current, 'closed', {
        progress: 0,
        dragOffsetY: 0,
        velocity: 0,
      });
    };
  }, [stopLoop]);

  const engageDragSession = (isFloating2D: boolean) => {
    const el = hostRef.current;
    springRef.current.heightAnimating = false;
    springRef.current.heightVel = 0;
    springRef.current.isFloating2D = isFloating2D;
    if (el) {
      const rect = measureUntransformedRect(el);
      springRef.current.targetRect = rect;
      const measuredH = rect.height;
      const fallbackCompact = Math.min(
        Math.max(220, measuredH - 96),
        Math.round(window.innerHeight * 0.56)
      );
      if (detent === 'compact' && measuredH > 80) {
        dragHeightRef.current.compactPx = measuredH;
      } else if (dragHeightRef.current.compactPx <= 80) {
        dragHeightRef.current.compactPx = fallbackCompact;
      }
      dragHeightRef.current.startPx = measuredH > 80 ? measuredH : dragHeightRef.current.compactPx;
      dragHeightRef.current.collapseSpanPx =
        detent === 'expanded'
          ? Math.max(60, dragHeightRef.current.startPx - dragHeightRef.current.compactPx)
          : 64;
      if (enableMultiDetent) {
        el.style.transition = 'none';
      }
    }
    stopLoop();
    springRef.current.isDragging = true;
    transitionSurfacePhase(resolvedIdRef.current, 'dragging', {
      progress: springRef.current.progress,
      dragOffsetY: springRef.current.dragY,
      velocity: 0,
    });
  };

  // Interactive gesture-driven free-drag / expand / collapse / dismiss handlers (Strong & Light Modes)
  const handlePointerDownInternal = (e: ReactPointerEvent<HTMLDivElement>) => {
    onPointerDown?.(e);
    if (!enableDragDismiss || isReducedMotion || !shouldBeOpen) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    const target = e.target as HTMLElement | null;
    if (!target) return;
    // Do not steal drags from range sliders, inputs, selects, buttons, links, or explicit non-drag areas
    const onHandle = Boolean(
      target.closest('[data-motion-drag-handle="true"], [data-motion-drag-zone="true"]')
    );
    if (target.closest(INTERACTIVE_DRAG_EXCLUDE_SELECTOR)) {
      return;
    }

    const el = hostRef.current;
    const baseRect = el ? measureUntransformedRect(el) : null;
    const floating2D =
      Boolean(baseRect) &&
      typeof window !== 'undefined' &&
      isFloatingSheetWidth(baseRect!.width, window.innerWidth);

    const scrollable = target.closest('.liquid-glass-scroll') as HTMLElement | null;
    dragPointerRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      baseOffsetX: springRef.current.settledOffsetX,
      baseOffsetY: springRef.current.settledOffsetY,
      baseRect,
      isFloating2D: floating2D,
      engaged: onHandle,
      startedInScrollable: scrollable,
      startedOnHandle: onHandle,
    };
    velocityTrackerRef.current.reset(e.clientX, e.clientY, e.timeStamp);

    if (onHandle) {
      lastVisualMetaRef.current.dragMovedSinceDown = false;
      engageDragSession(floating2D);
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore synthetic events
      }
    }
  };

  const handlePointerMoveInternal = (e: ReactPointerEvent<HTMLDivElement>) => {
    onPointerMove?.(e);
    if (!enableDragDismiss || isReducedMotion) return;

    const dp = dragPointerRef.current;
    if (dp.pointerId !== e.pointerId) return;

    velocityTrackerRef.current.push(e.clientX, e.clientY, e.timeStamp);
    const dy = e.clientY - dp.startY;
    const dx = e.clientX - dp.startX;

    if (Math.hypot(dx, dy) >= 5) {
      lastVisualMetaRef.current.dragMovedSinceDown = true;
    }

    if (!dp.engaged) {
      if (Math.hypot(dx, dy) < 7) return;
      const scrollEl = dp.startedInScrollable;
      const isScrollable =
        scrollEl !== null && scrollEl.scrollHeight > scrollEl.clientHeight + 2;

      if (dp.isFloating2D) {
        // Non-full-width floating sheet: body drag engages freely in 2D unless vertically scrolling active scrollable content
        if (isScrollable && Math.abs(dy) >= Math.abs(dx) * 0.9) {
          const canScrollUp = scrollEl!.scrollTop > 2 && dy > 0;
          const canScrollDown =
            scrollEl!.scrollTop + scrollEl!.clientHeight < scrollEl!.scrollHeight - 2 &&
            dy < 0;
          if (canScrollUp || canScrollDown) {
            dp.pointerId = null;
            return;
          }
        }
      } else {
        // Full-width bottom/top sheet: horizontal swipes do not drag sheet; scrollable body defers to internal scroll
        if (Math.abs(dx) > Math.abs(dy) * 1.15) {
          dp.pointerId = null;
          return;
        }
        if (isScrollable) {
          const canScrollUp = scrollEl!.scrollTop > 2 && dy > 0;
          const canScrollDown =
            scrollEl!.scrollTop + scrollEl!.clientHeight < scrollEl!.scrollHeight - 2 &&
            dy < 0;
          if (canScrollUp || canScrollDown) {
            dp.pointerId = null;
            return;
          }
        }
      }

      dp.engaged = true;
      engageDragSession(dp.isFloating2D);
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
    }

    const rawDragX = e.clientX - dp.startX;
    const rawDragY = e.clientY - dp.startY;
    const el = hostRef.current;

    if (dp.isFloating2D && dp.baseRect && typeof window !== 'undefined') {
      const clamped = clampFloatingSheetOffset({
        baseRect: dp.baseRect,
        rawOffsetX: dp.baseOffsetX + rawDragX,
        rawOffsetY: dp.baseOffsetY + rawDragY,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        safeBottomReservedPx: anchorEdge === 'top' ? 16 : 78,
        elasticEdges: true,
      });

      springRef.current.dragX = clamped.x;
      springRef.current.dragY = clamped.y;
      applyVisualFrame();
      transitionSurfacePhase(resolvedIdRef.current, 'dragging', {
        progress: springRef.current.progress,
        dragOffsetY: clamped.y,
        velocity: velocityTrackerRef.current.getVelocity().vy,
      });
      return;
    }

    // Full-width sheet vertical detent / dismiss tracking
    const signedDrag = rawDragY * resolvedDismissDir;
    let nextDragY = 0;

    if (enableMultiDetent && resolvedDismissDir === 1 && el) {
      const compactH = Math.max(180, dragHeightRef.current.compactPx || 320);
      const startH = Math.max(180, dragHeightRef.current.startPx || compactH);
      const maxExpandedH = Math.max(compactH + 80, Math.round(window.innerHeight * 0.84));
      const collapseSpan = dragHeightRef.current.collapseSpanPx;

      if (detent === 'compact') {
        if (rawDragY < 0) {
          // 1:1 finger-tracked height expansion upward with gentle ceiling rubber-banding
          const headroom = Math.max(0, maxExpandedH - startH);
          const pullUp = -rawDragY;
          const targetH =
            pullUp <= headroom
              ? startH + pullUp
              : maxExpandedH + applyRubberBand(pullUp - headroom, 36, 0.35);
          el.style.height = `${targetH.toFixed(1)}px`;
          el.style.maxHeight = `${Math.max(maxExpandedH, targetH).toFixed(1)}px`;
          nextDragY = 0;
        } else {
          el.style.height = '';
          el.style.maxHeight = '';
          nextDragY = rawDragY;
        }
      } else {
        // Expanded detent: mild/moderate downward pull smoothly shrinks height toward compact;
        // stronger downward pull past compact height continues seamlessly into dismissal drag
        if (rawDragY <= 0) {
          const targetH = startH + applyRubberBand(-rawDragY, 42, 0.35);
          el.style.height = `${targetH.toFixed(1)}px`;
          el.style.maxHeight = `${Math.max(maxExpandedH, targetH).toFixed(1)}px`;
          nextDragY = 0;
        } else if (rawDragY <= collapseSpan) {
          const targetH = Math.max(compactH, startH - rawDragY);
          el.style.height = `${targetH.toFixed(1)}px`;
          el.style.maxHeight = `${Math.max(targetH, compactH).toFixed(1)}px`;
          nextDragY = 0;
        } else {
          el.style.height = `${compactH.toFixed(1)}px`;
          el.style.maxHeight = `${compactH.toFixed(1)}px`;
          nextDragY = (rawDragY - collapseSpan) * 0.92;
        }
      }
    } else {
      nextDragY =
        signedDrag >= 0
          ? rawDragY
          : applyRubberBand(rawDragY, 100, 0.45);
    }

    springRef.current.dragX = 0;
    springRef.current.dragY = nextDragY;
    applyVisualFrame();
    transitionSurfacePhase(resolvedIdRef.current, 'dragging', {
      progress: springRef.current.progress,
      dragOffsetY: nextDragY,
      velocity: velocityTrackerRef.current.getVelocity().vy,
    });
  };

  const finishDragGesture = (e: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const dp = dragPointerRef.current;
    if (dp.pointerId !== e.pointerId) return;
    dp.pointerId = null;

    if (!dp.engaged) return;
    dp.engaged = false;

    const el = hostRef.current;
    const startAnimH = el ? measureUntransformedRect(el).height : 0;

    const clearInlineHeight = () => {
      if (el && enableMultiDetent) {
        el.style.height = '';
        el.style.maxHeight = '';
        el.style.transition = '';
      }
    };

    const st = springRef.current;
    st.isDragging = false;
    const {vx, vy} = velocityTrackerRef.current.getVelocity();
    st.dragXVel = vx * 1000;
    st.dragYVel = vy * 1000;
    const rawDragX = e.clientX - dp.startX;
    const rawDragY = e.clientY - dp.startY;
    const collapseSpan = dragHeightRef.current.collapseSpanPx;

    // Floating 2D sheet mode: settle anywhere within safe bounds, dismiss only on strong downward/edge fling
    if (dp.isFloating2D && dp.baseRect && typeof window !== 'undefined') {
      clearInlineHeight();
      st.heightAnimating = false;

      if (
        !cancelled &&
        enableMultiDetent &&
        onDetentChange &&
        dp.startedOnHandle &&
        !lastVisualMetaRef.current.dragMovedSinceDown
      ) {
        const nextDetent: SheetDetentState = detent === 'compact' ? 'expanded' : 'compact';
        onDetentChange(nextDetent);
      }

      const settledClamp = clampFloatingSheetOffset({
        baseRect: dp.baseRect,
        rawOffsetX: cancelled ? dp.baseOffsetX : dp.baseOffsetX + rawDragX,
        rawOffsetY: cancelled ? dp.baseOffsetY : dp.baseOffsetY + rawDragY,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        safeBottomReservedPx: anchorEdge === 'top' ? 16 : 78,
        elasticEdges: false,
      });

      const strongDismissFlick =
        !cancelled &&
        onRequestDismiss &&
        ((resolvedDismissDir === 1 &&
          (settledClamp.pastDismissBoundary ||
            (rawDragY > 54 && vy >= 0.62 && st.dragY >= settledClamp.maxY - 6))) ||
          (resolvedDismissDir === -1 && rawDragY < -72 && vy <= -0.55));

      if (strongDismissFlick && onRequestDismiss) {
        dismissedByGestureRef.current = true;
        st.targetProgress = 0;
        st.targetDragX = st.dragX;
        st.targetDragY =
          st.dragY + resolvedDismissDir * Math.max(64, Math.min(140, Math.abs(vy) * 120));
        st.progressVel = Math.min(-1.2, -Math.abs(vy) * 1.65);
        transitionSurfacePhase(resolvedIdRef.current, 'closing', {
          progress: st.progress,
          dragOffsetY: st.dragY,
          velocity: vy,
        });
        if (!isLightMode) {
          ensureSpringRunning();
        }
        onRequestDismiss();
        return;
      }

      st.settledOffsetX = settledClamp.x;
      st.settledOffsetY = settledClamp.y;
      st.targetProgress = 1;
      st.targetDragX = settledClamp.x;
      st.targetDragY = settledClamp.y;
      transitionSurfacePhase(resolvedIdRef.current, 'open', {
        progress: 1,
        dragOffsetY: settledClamp.y,
        velocity: vy,
      });
      if (isLightMode) {
        st.dragX = settledClamp.x;
        st.dragY = settledClamp.y;
        st.dragXVel = 0;
        st.dragYVel = 0;
        applyVisualFrame();
      } else {
        ensureSpringRunning();
      }
      return;
    }

    const launchHeightSpring = (targetDetent: SheetDetentState) => {
      if (isLightMode || isReducedMotion || !el || !enableMultiDetent || startAnimH <= 80) {
        clearInlineHeight();
        st.heightAnimating = false;
        return;
      }
      const compactTarget = Math.max(
        180,
        dragHeightRef.current.compactPx || Math.round(window.innerHeight * 0.54)
      );
      const expandedTarget = Math.max(
        compactTarget + 80,
        Math.round(window.innerHeight * 0.84)
      );
      st.heightAnimating = true;
      st.heightPx = startAnimH;
      st.heightVel = Math.max(-2400, Math.min(2400, -vy * 1000));
      st.targetHeightPx = targetDetent === 'expanded' ? expandedTarget : compactTarget;
      el.style.transition = 'none';
      el.style.height = `${startAnimH.toFixed(1)}px`;
      el.style.maxHeight = `${Math.max(startAnimH, compactTarget).toFixed(1)}px`;
    };

    // Tap on grabber toggles compact <-> expanded smoothly when multi-detent is enabled
    if (
      !cancelled &&
      enableMultiDetent &&
      onDetentChange &&
      dp.startedOnHandle &&
      !lastVisualMetaRef.current.dragMovedSinceDown
    ) {
      const nextDetent: SheetDetentState = detent === 'compact' ? 'expanded' : 'compact';
      st.targetProgress = 1;
      st.targetDragX = 0;
      st.targetDragY = 0;
      onDetentChange(nextDetent);
      launchHeightSpring(nextDetent);
      transitionSurfacePhase(resolvedIdRef.current, 'open', {
        progress: 1,
        dragOffsetY: 0,
        velocity: 0,
      });
      if (isLightMode) {
        st.dragX = 0;
        st.dragY = 0;
        st.dragXVel = 0;
        st.dragYVel = 0;
        applyVisualFrame();
      } else {
        ensureSpringRunning();
      }
      return;
    }

    if (!cancelled && enableMultiDetent && onDetentChange && resolvedDismissDir === 1) {
      const nextAction = evaluateSheetDetentSnap({
        currentDetent: detent,
        offsetPx: rawDragY,
        velocityPxPerMs: vy,
        collapseSpanPx: detent === 'expanded' ? collapseSpan : 64,
      });

      if (nextAction === 'dismiss' && onRequestDismiss) {
        dismissedByGestureRef.current = true;
        st.heightAnimating = false;
        if (el && startAnimH > 80) {
          el.style.transition = 'none';
          el.style.height = `${startAnimH.toFixed(1)}px`;
        }
        st.targetProgress = 0;
        st.targetDragX = 0;
        st.targetDragY = Math.max(88, Math.min(180, st.dragY + Math.max(0, vy) * 140));
        st.progressVel = Math.min(-1.2, -Math.abs(vy) * 1.65);
        transitionSurfacePhase(resolvedIdRef.current, 'closing', {
          progress: st.progress,
          dragOffsetY: st.dragY,
          velocity: vy,
        });
        if (!isLightMode) {
          ensureSpringRunning();
        } else {
          clearInlineHeight();
        }
        onRequestDismiss();
        return;
      }

      if (nextAction === 'expanded' || nextAction === 'compact') {
        if (nextAction !== detent) {
          onDetentChange(nextAction);
        }
        st.targetProgress = 1;
        st.targetDragX = 0;
        st.targetDragY = 0;
        launchHeightSpring(nextAction);
        transitionSurfacePhase(resolvedIdRef.current, 'open', {
          progress: 1,
          dragOffsetY: st.dragY,
          velocity: vy,
        });
        if (isLightMode) {
          st.dragX = 0;
          st.dragY = 0;
          st.dragXVel = 0;
          st.dragYVel = 0;
          applyVisualFrame();
        } else {
          ensureSpringRunning();
        }
        return;
      }
    }

    clearInlineHeight();
    st.heightAnimating = false;

    const evalResult = cancelled
      ? {dismiss: false, projectedOffsetPx: 0}
      : evaluateDragDismiss({
          offsetPx: st.dragY,
          velocityPxPerMs: vy,
          dismissDirection: resolvedDismissDir,
          dismissThresholdPx: 96,
          velocityThresholdPxPerMs: 0.44,
        });

    if (evalResult.dismiss && onRequestDismiss) {
      dismissedByGestureRef.current = true;
      st.targetProgress = 0;
      st.targetDragX = 0;
      st.targetDragY =
        resolvedDismissDir *
        Math.max(76, Math.min(170, Math.abs(st.dragY) + Math.abs(vy) * 130));
      st.progressVel = Math.min(-1.2, -Math.abs(vy) * 1.65);
      transitionSurfacePhase(resolvedIdRef.current, 'closing', {
        progress: st.progress,
        dragOffsetY: st.dragY,
        velocity: vy,
      });
      if (!isLightMode) {
        ensureSpringRunning();
      }
      onRequestDismiss();
    } else {
      st.targetProgress = 1;
      st.targetDragX = 0;
      st.targetDragY = 0;
      if (enableMultiDetent) {
        launchHeightSpring(detent);
      }
      transitionSurfacePhase(resolvedIdRef.current, 'opening', {
        progress: st.progress,
        dragOffsetY: st.dragY,
        velocity: vy,
      });
      if (isLightMode) {
        st.dragX = 0;
        st.dragY = 0;
        st.dragXVel = 0;
        st.dragYVel = 0;
        applyVisualFrame();
      } else {
        ensureSpringRunning();
      }
    }
  };

  const handlePointerUpInternal = (e: ReactPointerEvent<HTMLDivElement>) => {
    onPointerUp?.(e);
    finishDragGesture(e, false);
  };

  const handlePointerCancelInternal = (e: ReactPointerEvent<HTMLDivElement>) => {
    onPointerCancel?.(e);
    finishDragGesture(e, true);
  };

  const mergedStyle: CSSProperties = {
    ...style,
    willChange: 'auto',
  };

  const grabberHandle =
    showDragHandle && enableDragDismiss ? (
      <div
        data-motion-drag-handle="true"
        aria-hidden="true"
        className="relative z-20 w-full flex justify-center pt-2.5 pb-1.5 cursor-grab active:cursor-grabbing touch-none shrink-0"
      >
        <span
          className={`h-[5px] rounded-full transition-all duration-150 ${
            enableMultiDetent && detent === 'expanded' ? 'w-16 opacity-55' : 'w-12 opacity-40'
          }`}
          style={{backgroundColor: 'currentColor'}}
        />
      </div>
    ) : null;

  if (as === 'nav') {
    return (
      <nav
        ref={hostRef as never}
        style={mergedStyle}
        className={className}
        {...(rest as HTMLAttributes<HTMLElement>)}
      >
        {children}
      </nav>
    );
  }

  return (
    <div
      ref={hostRef}
      style={mergedStyle}
      className={className}
      onPointerDown={handlePointerDownInternal}
      onPointerMove={handlePointerMoveInternal}
      onPointerUp={handlePointerUpInternal}
      onPointerCancel={handlePointerCancelInternal}
      {...rest}
    >
      {grabberHandle}
      {children}
    </div>
  );
}
