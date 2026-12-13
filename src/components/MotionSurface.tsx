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
  clampMenuDragOffset,
  computeFlipMorphFrame,
  evaluateDragDismiss,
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
  /** Enable interactive pointer drag-to-dismiss with rubber-banding & velocity carryover */
  enableDragDismiss?: boolean;
  /** Enable free 2D menu dragging anywhere on screen, strictly clamped within viewport bounds */
  enableFreeDrag?: boolean;
  /** Minimum safe margin (px) from viewport edges when dragging freely in 2D */
  dragBoundsPaddingPx?: number;
  /** Direction along Y that dismisses (+1 = drag down, -1 = drag up). Default: bottom/center -> +1, top -> -1 */
  dismissDirection?: 1 | -1;
  /** Callback when user drag-dismisses the surface */
  onRequestDismiss?: () => void;
  showDragHandle?: boolean;
  /** Optional ref to backdrop scrim element to sync opacity 1:1 with progress & drag */
  scrimRef?: React.RefObject<HTMLDivElement | null>;
  /** Maximum scrim opacity when fully open (default 1) */
  scrimMaxOpacity?: number;
  as?: 'div' | 'nav';
  dir?: 'rtl' | 'ltr';
  style?: CSSProperties;
}

const REDUCED_FADE_DURATION_SEC = 0.14;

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
  enableFreeDrag = false,
  dragBoundsPaddingPx = 8,
  dismissDirection,
  onRequestDismiss,
  scrimRef,
  scrimMaxOpacity = 1,
  showDragHandle,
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
  const wasOpenRef = useRef(false);

  const springRef = useRef({
    progress: isLightMode ? (shouldBeOpen ? 1 : 0) : 0,
    progressVel: 0,
    dragX: 0,
    dragXVel: 0,
    dragY: 0,
    dragYVel: 0,
    targetProgress: shouldBeOpen ? 1 : 0,
    targetDragX: 0,
    targetDragY: 0,
    isDragging: false,
    rafId: null as number | null,
    lastTs: 0,
    targetRect: null as MotionRect | null,
    sourceRect: null as MotionRect | null,
    baseRect: null as MotionRect | null,
  });

  const dragPointerRef = useRef<{
    pointerId: number | null;
    startX: number;
    startY: number;
    startDragX: number;
    startDragY: number;
    engaged: boolean;
    startedInScrollable: HTMLElement | null;
    startedOnDragZone: boolean;
  }>({
    pointerId: null,
    startX: 0,
    startY: 0,
    startDragX: 0,
    startDragY: 0,
    engaged: false,
    startedInScrollable: null,
    startedOnDragZone: false,
  });

  const resolvedDismissDir: 1 | -1 =
    dismissDirection ?? (anchorEdge === 'top' ? -1 : 1);

  const lastVisualMetaRef = useRef<{
    wasAtRest: boolean;
    contentWasSynced: boolean;
  }>({wasAtRest: true, contentWasSynced: true});

  const getBaseLayoutRect = useCallback((): MotionRect | null => {
    const el = hostRef.current;
    if (!el) return null;
    const measured = measureUntransformedRect(el);
    if (!el.offsetParent && el.style.transform && el.style.transform !== 'none') {
      const st = springRef.current;
      if (Math.abs(st.progress - 1) < 0.01) {
        return {
          left: measured.left - st.dragX,
          top: measured.top - st.dragY,
          width: measured.width,
          height: measured.height,
        };
      }
    }
    return measured;
  }, []);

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
        if (child.dataset.motionShell === 'true') {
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
      const dragX =
        (enableFreeDrag || st.isDragging) && Math.abs(st.dragX) > 0.2 ? st.dragX : 0;
      const dragY =
        (enableFreeDrag || st.isDragging) && Math.abs(st.dragY) > 0.2 ? st.dragY : 0;
      el.style.transform =
        dragX !== 0 || dragY !== 0
          ? `translate3d(${dragX.toFixed(1)}px, ${dragY.toFixed(1)}px, 0)`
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
        const dragDim =
          enableFreeDrag || !enableDragDismiss
            ? 1
            : Math.max(0, 1 - Math.max(0, dragY * resolvedDismissDir) / 260);
        scrimRef.current.style.opacity = shouldBeOpen
          ? (dragDim * scrimMaxOpacity).toFixed(3)
          : '0';
      }
      return;
    }

    if (isReducedMotion) {
      const op = Math.max(0, Math.min(1, st.progress));
      const dragX = enableFreeDrag && Math.abs(st.dragX) > 0.2 ? st.dragX : 0;
      const dragY = enableFreeDrag && Math.abs(st.dragY) > 0.2 ? st.dragY : 0;
      el.style.transform =
        dragX !== 0 || dragY !== 0
          ? `translate3d(${dragX.toFixed(1)}px, ${dragY.toFixed(1)}px, 0)`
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
      disableDragFade: enableFreeDrag,
    });

    const isAtRest =
      frame.transform === 'none' ||
      (enableFreeDrag && !st.isDragging && Math.abs(st.progress - 1) < 0.002);
    const meta = lastVisualMetaRef.current;
    if (meta.wasAtRest !== isAtRest) {
      el.style.willChange = isAtRest ? 'auto' : 'transform, opacity';
      meta.wasAtRest = isAtRest;
    }

    el.style.transform = frame.transform;
    el.style.transformOrigin = frame.transformOrigin;
    el.style.opacity = frame.opacity.toFixed(3);

    if (isAtRest && Math.abs(st.dragX) < 0.25 && Math.abs(st.dragY) < 0.25) {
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
      const dragDim = enableFreeDrag
        ? 1
        : Math.max(0, 1 - Math.max(0, st.dragY * resolvedDismissDir) / 260);
      const scrimOpacity = Math.max(0, Math.min(1, st.progress)) * dragDim * scrimMaxOpacity;
      scrimRef.current.style.opacity = scrimOpacity.toFixed(3);
    }
  }, [
    isLightMode,
    isReducedMotion,
    shouldBeOpen,
    enableFreeDrag,
    enableDragDismiss,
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
        !enableFreeDrag && cur.targetProgress === 0 && Math.abs(cur.dragY) > 4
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
        if (!enableFreeDrag) {
          cur.dragX = 0;
          cur.dragXVel = 0;
          cur.dragY = 0;
          cur.dragYVel = 0;
        }
        applyVisualFrame();

        if (Math.abs(cur.targetProgress - cur.progress) <= 0.004) {
          cur.progress = cur.targetProgress;
          cur.rafId = null;
          applyVisualFrame();
          if (cur.targetProgress === 0 && !isPresentRef.current) {
            transitionSurfacePhase(resolvedIdRef.current, 'closed', {
              progress: 0,
              dragOffsetY: 0,
              velocity: 0,
            });
            safeToRemoveRef.current?.();
          } else {
            transitionSurfacePhase(
              resolvedIdRef.current,
              cur.targetProgress === 1 ? 'open' : 'closed',
              {
                progress: cur.targetProgress,
                dragOffsetY: cur.dragY,
                velocity: 0,
              }
            );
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

      const dragSpringCfgX = enableFreeDrag
        ? MOTION_SPRINGS.interactiveSpring
        : MOTION_SPRINGS.decelerationSpring;
      const nextDragX = stepDampedSpring(
        {value: cur.dragX, velocity: cur.dragXVel},
        cur.targetDragX,
        dragSpringCfgX,
        dt
      );
      cur.dragX = nextDragX.value;
      cur.dragXVel = nextDragX.velocity;

      const dragSpringCfgY =
        enableFreeDrag || cur.targetDragY === 0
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

      // Never allow post-release spring inertia to poke outside screen bounds
      if (enableFreeDrag && cur.baseRect && cur.targetProgress === 1 && typeof window !== 'undefined') {
        const clamped = clampMenuDragOffset({
          baseRect: cur.baseRect,
          dragX: cur.dragX,
          dragY: cur.dragY,
          viewportWidth: window.innerWidth,
          viewportHeight: window.innerHeight,
          edgePaddingPx: dragBoundsPaddingPx,
        });
        if (Math.abs(clamped.x - cur.dragX) > 0.01) {
          cur.dragX = clamped.x;
          cur.dragXVel = 0;
          cur.targetDragX = clamped.x;
        }
        if (Math.abs(clamped.y - cur.dragY) > 0.01) {
          cur.dragY = clamped.y;
          cur.dragYVel = 0;
          cur.targetDragY = clamped.y;
        }
      }

      applyVisualFrame();

      const progSettled = isSpringSettled(
        {value: cur.progress, velocity: cur.progressVel},
        cur.targetProgress,
        activeSpringCfg
      );
      const dragSettled =
        Math.abs(cur.targetDragX - cur.dragX) <= 0.4 &&
        Math.abs(cur.dragXVel) <= 8 &&
        Math.abs(cur.targetDragY - cur.dragY) <= 0.4 &&
        Math.abs(cur.dragYVel) <= 8;

      if (progSettled && dragSettled) {
        cur.progress = cur.targetProgress;
        cur.progressVel = 0;
        cur.dragX = cur.targetDragX;
        cur.dragXVel = 0;
        cur.dragY = cur.targetDragY;
        cur.dragYVel = 0;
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
            dragOffsetY: cur.dragY,
            velocity: 0,
          });
        }
        return;
      }

      cur.rafId = requestAnimationFrame(tick);
    };

    st.rafId = requestAnimationFrame(tick);
  }, [applyVisualFrame, isReducedMotion, preset, enableFreeDrag, dragBoundsPaddingPx]);

  // Refresh anchor/target/base rects whenever surface opens
  useLayoutEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    if (shouldBeOpen) {
      const base = getBaseLayoutRect();
      springRef.current.baseRect = base;
      if (!isLightMode) {
        springRef.current.targetRect = base;
        springRef.current.sourceRect = resolveAnchorRect(originId);
        dismissedByGestureRef.current = false;
      }
    } else if (!isLightMode && springRef.current.sourceRect === null && originId) {
      springRef.current.sourceRect = resolveAnchorRect(originId);
    }
    applyVisualFrame();
  }, [shouldBeOpen, originId, isLightMode, applyVisualFrame, getBaseLayoutRect]);

  // Keep freely-dragged menus strictly clamped if content dimensions or viewport resize
  useEffect(() => {
    if (!enableFreeDrag || !shouldBeOpen) return;
    const el = hostRef.current;
    if (!el || typeof window === 'undefined') return;

    const reclampBounds = () => {
      const st = springRef.current;
      const base = getBaseLayoutRect();
      if (!base) return;
      st.baseRect = base;
      st.targetRect = base;

      if (st.dragX === 0 && st.dragY === 0 && st.targetDragX === 0 && st.targetDragY === 0) {
        return;
      }

      const clampedLive = clampMenuDragOffset({
        baseRect: base,
        dragX: st.dragX,
        dragY: st.dragY,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        edgePaddingPx: dragBoundsPaddingPx,
      });
      const clampedTarget = clampMenuDragOffset({
        baseRect: base,
        dragX: st.targetDragX,
        dragY: st.targetDragY,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        edgePaddingPx: dragBoundsPaddingPx,
      });

      if (
        Math.abs(clampedLive.x - st.dragX) > 0.25 ||
        Math.abs(clampedLive.y - st.dragY) > 0.25 ||
        Math.abs(clampedTarget.x - st.targetDragX) > 0.25 ||
        Math.abs(clampedTarget.y - st.targetDragY) > 0.25
      ) {
        st.dragX = clampedLive.x;
        st.dragY = clampedLive.y;
        st.targetDragX = clampedTarget.x;
        st.targetDragY = clampedTarget.y;
        applyVisualFrame();
      }
    };

    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(reclampBounds) : null;
    ro?.observe(el);
    window.addEventListener('resize', reclampBounds, {passive: true});
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', reclampBounds);
    };
  }, [enableFreeDrag, shouldBeOpen, dragBoundsPaddingPx, getBaseLayoutRect, applyVisualFrame]);

  // Synchronize open/close transitions seamlessly
  useEffect(() => {
    const st = springRef.current;
    const newlyOpening = shouldBeOpen && !wasOpenRef.current;
    wasOpenRef.current = shouldBeOpen;

    if (newlyOpening) {
      st.dragX = 0;
      st.dragXVel = 0;
      st.dragY = 0;
      st.dragYVel = 0;
      st.targetDragX = 0;
      st.targetDragY = 0;
    }

    if (isLightMode) {
      stopLoop();
      st.progress = shouldBeOpen ? 1 : 0;
      st.progressVel = 0;
      if (!shouldBeOpen) {
        st.dragX = 0;
        st.dragY = 0;
        st.targetDragX = 0;
        st.targetDragY = 0;
      }
      st.dragXVel = 0;
      st.dragYVel = 0;
      st.targetProgress = st.progress;
      applyVisualFrame();
      transitionSurfacePhase(resolvedIdRef.current, shouldBeOpen ? 'open' : 'closed', {
        progress: st.progress,
        dragOffsetY: st.dragY,
        velocity: 0,
      });
      if (!isPresent) {
        safeToRemove?.();
      }
      return;
    }

    if (shouldBeOpen) {
      const base = getBaseLayoutRect();
      if (base) {
        st.baseRect = base;
        st.targetRect = base;
      }
      st.sourceRect = resolveAnchorRect(originId);
      st.targetProgress = 1;
      if (!enableFreeDrag) {
        st.targetDragX = 0;
        st.targetDragY = 0;
      }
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
      if (enableFreeDrag) {
        // Close smoothly toward anchor starting from dragged position
        st.targetDragX = st.dragX;
        st.targetDragY = st.dragY;
      } else if (!dismissedByGestureRef.current) {
        st.targetDragX = 0;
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
    enableFreeDrag,
    safeToRemove,
    stopLoop,
    applyVisualFrame,
    ensureSpringRunning,
    getBaseLayoutRect,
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

  const engageDragSession = () => {
    const base = getBaseLayoutRect();
    if (base) {
      springRef.current.baseRect = base;
      springRef.current.targetRect = base;
    }
    stopLoop();
    springRef.current.isDragging = true;
    transitionSurfacePhase(resolvedIdRef.current, 'dragging', {
      progress: springRef.current.progress,
      dragOffsetY: springRef.current.dragY,
      velocity: 0,
    });
  };

  // Interactive 2D free drag or optional dismiss drag handlers (Strong & Light Modes)
  const handlePointerDownInternal = (e: ReactPointerEvent<HTMLDivElement>) => {
    onPointerDown?.(e);
    if (!shouldBeOpen) return;
    if (!enableFreeDrag && (!enableDragDismiss || isReducedMotion)) return;

    const target = e.target as HTMLElement | null;
    if (!target) return;

    // Never hijack clicks/drags on interactive controls or explicit opt-outs
    if (
      target.closest(
        'input, select, textarea, button, a, label, [role="slider"], [data-no-sheet-drag="true"]'
      )
    ) {
      return;
    }

    const onDragZone = Boolean(target.closest('[data-motion-drag-zone="true"]'));
    const scrollable = target.closest('.liquid-glass-scroll') as HTMLElement | null;
    const st = springRef.current;

    dragPointerRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startDragX: st.dragX,
      startDragY: st.dragY,
      engaged: onDragZone,
      startedInScrollable: scrollable,
      startedOnDragZone: onDragZone,
    };
    velocityTrackerRef.current.reset(e.clientX, e.clientY, e.timeStamp);

    if (onDragZone) {
      engageDragSession();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore synthetic events
      }
    }
  };

  const handlePointerMoveInternal = (e: ReactPointerEvent<HTMLDivElement>) => {
    onPointerMove?.(e);
    if (!enableFreeDrag && (!enableDragDismiss || isReducedMotion)) return;

    const dp = dragPointerRef.current;
    if (dp.pointerId !== e.pointerId) return;

    velocityTrackerRef.current.push(e.clientX, e.clientY, e.timeStamp);
    const dx = e.clientX - dp.startX;
    const dy = e.clientY - dp.startY;

    if (!dp.engaged) {
      if (Math.hypot(dx, dy) < 7) return;

      if (enableFreeDrag) {
        const scrollEl = dp.startedInScrollable;
        const canScrollVertically =
          Boolean(scrollEl) && scrollEl!.scrollHeight > scrollEl!.clientHeight + 2;
        if (canScrollVertically && Math.abs(dy) >= Math.abs(dx) * 1.15) {
          dp.pointerId = null;
          return;
        }
        dp.engaged = true;
        dp.startX = e.clientX;
        dp.startY = e.clientY;
        dp.startDragX = springRef.current.dragX;
        dp.startDragY = springRef.current.dragY;
        engageDragSession();
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Ignore
        }
      } else {
        if (Math.abs(dx) > Math.abs(dy) * 1.1) {
          dp.pointerId = null;
          return;
        }
        const pullingDismissWay = dy * resolvedDismissDir > 4;
        const scrollEl = dp.startedInScrollable;
        const atScrollBoundary =
          !scrollEl ||
          (resolvedDismissDir === 1
            ? scrollEl.scrollTop <= 2
            : scrollEl.scrollTop + scrollEl.clientHeight >= scrollEl.scrollHeight - 2);

        if (!pullingDismissWay || !atScrollBoundary) {
          dp.pointerId = null;
          return;
        }

        dp.engaged = true;
        dp.startY = e.clientY;
        engageDragSession();
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Ignore
        }
      }
    }

    const st = springRef.current;
    if (enableFreeDrag) {
      const rawX = dp.startDragX + (e.clientX - dp.startX);
      const rawY = dp.startDragY + (e.clientY - dp.startY);
      const base = st.baseRect ?? getBaseLayoutRect();
      if (base && typeof window !== 'undefined') {
        st.baseRect = base;
        const clamped = clampMenuDragOffset({
          baseRect: base,
          dragX: rawX,
          dragY: rawY,
          viewportWidth: window.innerWidth,
          viewportHeight: window.innerHeight,
          edgePaddingPx: dragBoundsPaddingPx,
        });
        st.dragX = clamped.x;
        st.dragY = clamped.y;
      } else {
        st.dragX = rawX;
        st.dragY = rawY;
      }
    } else {
      const rawDrag = e.clientY - dp.startY;
      const signedDrag = rawDrag * resolvedDismissDir;
      st.dragY =
        signedDrag >= 0
          ? rawDrag
          : applyRubberBand(rawDrag, 100, 0.45);
    }

    applyVisualFrame();
    transitionSurfacePhase(resolvedIdRef.current, 'dragging', {
      progress: st.progress,
      dragOffsetY: st.dragY,
      velocity: velocityTrackerRef.current.getVelocity().vy,
    });
  };

  const finishDragGesture = (e: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const dp = dragPointerRef.current;
    if (dp.pointerId !== e.pointerId) return;
    dp.pointerId = null;

    if (!dp.engaged) return;
    dp.engaged = false;

    const st = springRef.current;
    st.isDragging = false;
    const {vx, vy} = velocityTrackerRef.current.getVelocity();

    if (enableFreeDrag) {
      st.targetProgress = 1;
      const base = st.baseRect ?? getBaseLayoutRect();
      if (isLightMode || isReducedMotion || cancelled) {
        if (base && typeof window !== 'undefined') {
          const clamped = clampMenuDragOffset({
            baseRect: base,
            dragX: st.dragX,
            dragY: st.dragY,
            viewportWidth: window.innerWidth,
            viewportHeight: window.innerHeight,
            edgePaddingPx: dragBoundsPaddingPx,
          });
          st.dragX = clamped.x;
          st.dragY = clamped.y;
        }
        st.targetDragX = st.dragX;
        st.targetDragY = st.dragY;
        st.dragXVel = 0;
        st.dragYVel = 0;
        applyVisualFrame();
      } else {
        // Gentle velocity carry-over strictly clamped inside viewport bounds
        const projX = st.dragX + Math.max(-24, Math.min(24, vx * 34));
        const projY = st.dragY + Math.max(-24, Math.min(24, vy * 34));
        if (base && typeof window !== 'undefined') {
          st.baseRect = base;
          const clamped = clampMenuDragOffset({
            baseRect: base,
            dragX: projX,
            dragY: projY,
            viewportWidth: window.innerWidth,
            viewportHeight: window.innerHeight,
            edgePaddingPx: dragBoundsPaddingPx,
          });
          st.targetDragX = clamped.x;
          st.targetDragY = clamped.y;
        } else {
          st.targetDragX = projX;
          st.targetDragY = projY;
        }
        st.dragXVel = vx * 850;
        st.dragYVel = vy * 850;
        ensureSpringRunning();
      }
      transitionSurfacePhase(resolvedIdRef.current, 'open', {
        progress: st.progress,
        dragOffsetY: st.dragY,
        velocity: 0,
      });
      return;
    }

    st.dragYVel = vy * 1000;
    const evalResult = cancelled
      ? {dismiss: false, projectedOffsetPx: 0}
      : evaluateDragDismiss({
          offsetPx: st.dragY,
          velocityPxPerMs: vy,
          dismissDirection: resolvedDismissDir,
          dismissThresholdPx: 84,
          velocityThresholdPxPerMs: 0.38,
        });

    if (evalResult.dismiss && onRequestDismiss) {
      dismissedByGestureRef.current = true;
      st.targetProgress = 0;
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
      st.targetDragY = 0;
      transitionSurfacePhase(resolvedIdRef.current, 'opening', {
        progress: st.progress,
        dragOffsetY: st.dragY,
        velocity: vy,
      });
      if (isLightMode) {
        st.dragY = 0;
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
      {showDragHandle && (
        <div
          data-motion-drag-zone="true"
          className="relative z-20 shrink-0 w-full flex items-center justify-center pt-2.5 pb-1.5 touch-none cursor-grab active:cursor-grabbing select-none"
        >
          <span
            aria-hidden="true"
            className="w-16 sm:w-20 h-[5px] rounded-full bg-black/25 dark:bg-white/35 transition-opacity duration-150"
          />
        </div>
      )}
      {children}
    </div>
  );
}
