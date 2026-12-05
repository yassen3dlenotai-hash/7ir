import {animate, motion, useMotionValue, usePresence, useTransform} from 'motion/react';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  type CSSProperties,
  type HTMLAttributes,
  type ReactNode,
} from 'react';
import type {DockAction} from '../components/BottomControlDock';
import {
  computeGenieClipPath,
  computeGenieFilter,
  computeGenieOpacity,
  computeGenieOrigin,
  computeGenieTransform,
  DOCK_FALLBACK_ANCHOR_X,
  resolveDockAnchorX,
  type GenieAnchorEdge,
} from '../lib/macGenie';
import type {PerformanceProfile} from '../lib/performanceProfile';

interface Props extends Omit<HTMLAttributes<HTMLElement>, 'style'> {
  children: ReactNode;
  performanceProfile: PerformanceProfile;
  /** Controlled open toggle for always-mounted components (e.g. BottomControlDock). Defaults to true inside AnimatePresence. */
  open?: boolean;
  anchorEdge?: GenieAnchorEdge;
  /** Fixed normalized horizontal anchor (0..1) when not targeting a dock button. */
  anchorX?: number;
  /** Targets a specific BottomControlDock button by data-dock-action for exact Genie suction. */
  dockAction?: DockAction;
  travelPx?: number;
  spoutHalfWidth?: number;
  as?: 'div' | 'nav';
  style?: CSSProperties;
}

const GENIE_ENTER_EASE: [number, number, number, number] = [0.16, 1, 0.3, 1];
const GENIE_EXIT_EASE: [number, number, number, number] = [0.36, 0, 0.2, 1];

export function GenieMotionBox({
  children,
  performanceProfile,
  open = true,
  anchorEdge = 'bottom',
  anchorX = 0.5,
  dockAction,
  travelPx = 46,
  spoutHalfWidth = 0.095,
  as = 'div',
  className,
  style,
  ...rest
}: Props) {
  const [isPresent, safeToRemove] = usePresence();
  const hostRef = useRef<HTMLDivElement | null>(null);
  const isLight = performanceProfile === 'light';
  const shouldBeOpen = isPresent && open;

  const initialAnchorX = dockAction
    ? DOCK_FALLBACK_ANCHOR_X[dockAction] ?? anchorX
    : anchorX;
  const anchorXRef = useRef<number>(initialAnchorX);
  anchorXRef.current = initialAnchorX;

  const isDarkRef = useRef<boolean>(false);
  isDarkRef.current =
    typeof document !== 'undefined' && document.documentElement.classList.contains('dark');

  const progress = useMotionValue(isLight ? (shouldBeOpen ? 1 : 0) : 0);

  const clipPath = useTransform(progress, (p) =>
    isLight
      ? 'none'
      : computeGenieClipPath({
          progress: p,
          anchorEdge,
          anchorX: anchorXRef.current,
          spoutHalfWidth,
        })
  );
  const transform = useTransform(progress, (p) =>
    isLight
      ? 'none'
      : computeGenieTransform({
          progress: p,
          anchorEdge,
          anchorX: anchorXRef.current,
          travelPx,
        })
  );
  const filter = useTransform(progress, (p) =>
    isLight ? 'none' : computeGenieFilter(p, isDarkRef.current)
  );
  const opacity = useTransform(progress, (p) => computeGenieOpacity(p));
  const transformOrigin = computeGenieOrigin(anchorEdge, initialAnchorX);

  useLayoutEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const resolvedX = dockAction ? resolveDockAnchorX(el, dockAction) : anchorX;
    anchorXRef.current = resolvedX;
    el.style.transformOrigin = computeGenieOrigin(anchorEdge, resolvedX);
  }, [dockAction, anchorX, anchorEdge, shouldBeOpen]);

  useEffect(() => {
    const el = hostRef.current;
    if (el) {
      const resolvedX = dockAction ? resolveDockAnchorX(el, dockAction) : anchorX;
      anchorXRef.current = resolvedX;
      el.style.transformOrigin = computeGenieOrigin(anchorEdge, resolvedX);
    }

    if (isLight) {
      progress.jump(shouldBeOpen ? 1 : 0);
      if (!isPresent) {
        safeToRemove?.();
      }
      return;
    }

    const target = shouldBeOpen ? 1 : 0;
    const controls = animate(progress, target, {
      duration: shouldBeOpen ? 0.36 : 0.27,
      ease: shouldBeOpen ? GENIE_ENTER_EASE : GENIE_EXIT_EASE,
      onComplete: () => {
        if (!isPresent) {
          safeToRemove?.();
        }
      },
    });

    return () => {
      controls.stop();
    };
  }, [shouldBeOpen, isPresent, isLight, dockAction, anchorX, anchorEdge, progress, safeToRemove]);

  const sharedStyle = {
    ...style,
    clipPath,
    WebkitClipPath: clipPath,
    transform,
    transformOrigin,
    filter,
    opacity,
    willChange: isLight ? 'auto' : 'transform, clip-path, opacity',
  };

  if (as === 'nav') {
    return (
      <motion.nav
        ref={hostRef as never}
        style={sharedStyle}
        className={className}
        {...(rest as Record<string, unknown>)}
      >
        {children}
      </motion.nav>
    );
  }

  return (
    <motion.div
      ref={hostRef}
      style={sharedStyle}
      className={className}
      {...(rest as Record<string, unknown>)}
    >
      {children}
    </motion.div>
  );
}
