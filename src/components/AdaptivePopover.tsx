import {AnimatePresence} from 'motion/react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {computeAdaptivePopoverPosition} from '../lib/adaptiveOverlay';
import {LIQUID_GLASS} from '../lib/liquidGlass';
import {resolveAnchorRect, type AnchorOriginId} from '../lib/motionEngine';
import type {PerformanceProfile} from '../lib/performanceProfile';
import {LiquidGlassSurface} from './LiquidGlassSurface';
import {MotionSurface} from './MotionSurface';

interface Props {
  open: boolean;
  surfaceId: string;
  originId: AnchorOriginId;
  preferredSide?: 'top' | 'bottom';
  popoverWidth?: number;
  estimatedHeight?: number;
  dir?: 'rtl' | 'ltr';
  performanceProfile: PerformanceProfile;
  onClose: () => void;
  children: ReactNode;
}

/**
 * Lightweight, origin-anchored Contextual Liquid Glass Popover (Strong Mode)
 * or crisp instant overlay (Light Mode). Clamps cleanly inside safe reading bounds
 * without obscuring the Mushaf page with a heavy fullscreen sheet.
 */
export function AdaptivePopover({
  open,
  surfaceId,
  originId,
  preferredSide = 'top',
  popoverWidth = 310,
  estimatedHeight = 250,
  dir = 'rtl',
  performanceProfile,
  onClose,
  children,
}: Props) {
  const boxRef = useRef<HTMLDivElement | null>(null);
  const [measuredHeight, setMeasuredHeight] = useState(estimatedHeight);
  const [viewport, setViewport] = useState(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 390,
    height: typeof window !== 'undefined' ? window.innerHeight : 844,
  }));

  const updateViewportAndMeasure = useCallback(() => {
    if (typeof window === 'undefined') return;
    setViewport({
      width: window.innerWidth,
      height: window.innerHeight,
    });
    const el = boxRef.current;
    if (el && el.offsetHeight > 40) {
      setMeasuredHeight(el.offsetHeight);
    }
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    updateViewportAndMeasure();
  }, [open, updateViewportAndMeasure]);

  useEffect(() => {
    if (!open) return;
    const onResize = () => updateViewportAndMeasure();
    window.addEventListener('resize', onResize, {passive: true});
    return () => window.removeEventListener('resize', onResize);
  }, [open, updateViewportAndMeasure]);

  const anchorRect = open ? resolveAnchorRect(originId) : null;
  const placement = computeAdaptivePopoverPosition({
    anchorRect,
    popoverWidth,
    popoverHeight: measuredHeight,
    viewportWidth: viewport.width,
    viewportHeight: viewport.height,
    preferredSide,
    gapPx: 10,
    edgePaddingX: 12,
    topSafeY: 12,
    bottomSafeOffset: 78,
  });

  return (
    <AnimatePresence>
      {open && (
        <div
          key={`${surfaceId}-backdrop`}
          dir={dir}
          onClick={onClose}
          className="fixed inset-0 z-40 pointer-events-auto"
        >
          <div
            ref={boxRef}
            onClick={(e) => e.stopPropagation()}
            style={{
              left: `${placement.leftPx}px`,
              top: `${placement.topPx}px`,
              width: `${placement.resolvedWidth}px`,
            }}
            className="fixed z-10 pointer-events-auto"
          >
            <MotionSurface
              surfaceId={surfaceId}
              originId={originId}
              anchorEdge={placement.originEdge}
              anchorX={placement.originXRatio}
              travelPx={20}
              preset="morphSpring"
              cornerRadiusPx={24}
              enableDragDismiss={true}
              dismissDirection={placement.originEdge === 'top' ? -1 : 1}
              onRequestDismiss={onClose}
              dir={dir}
              performanceProfile={performanceProfile}
              style={{color: LIQUID_GLASS.textPrimary}}
              className="liquid-glass-lens liquid-glass-clear relative w-full rounded-[24px] border overflow-hidden shadow-lg"
            >
              <LiquidGlassSurface
                performanceProfile={performanceProfile}
                tier="lens"
                cornerRadius={24}
                active={open}
              />
              <div className="relative z-10 p-3.5">{children}</div>
            </MotionSurface>
          </div>
        </div>
      )}
    </AnimatePresence>
  );
}
