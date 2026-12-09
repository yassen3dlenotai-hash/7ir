import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  useMushafBackdrop,
  type BackdropOffset,
} from '../contexts/MushafBackdropContext';
import {
  getOpticalGlassMaps,
  type OpticalGlassTier,
} from '../lib/opticalGlassMaps';
import {sharedOpticalCompositor} from '../lib/opticalWebGLCompositor';
import type {PerformanceProfile} from '../lib/performanceProfile';

interface Props {
  performanceProfile?: PerformanceProfile;
  tier?: OpticalGlassTier;
  cornerRadius?: number | 'pill';
  /** Pauses animated Light Sweep & compositing when surface is visually hidden */
  active?: boolean;
  /** Optional surface tint override for readable frosted sheets */
  frostedTint?: boolean;
  /** Live audio volume activity (0..1) for sound-synchronized glass ripples and pulses */
  audioActivity?: number;
}

interface BoxRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export function LiquidGlassSurface({
  performanceProfile,
  tier = 'lens',
  cornerRadius = 'pill',
  active = true,
  frostedTint,
  audioActivity = 0,
}: Props) {
  const backdrop = useMushafBackdrop();
  const hostRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sceneGroupRef = useRef<SVGGElement | null>(null);
  const rawId = useId();
  const safeId = rawId.replace(/:/g, '_');

  const [box, setBox] = useState<BoxRect>({left: 0, top: 0, width: 0, height: 0});
  const boxRef = useRef<BoxRect>(box);
  boxRef.current = box;

  const isEnabled = performanceProfile === 'performance' && Boolean(backdrop?.enabled);
  const effectiveTier: OpticalGlassTier = frostedTint ? 'frosted' : tier;
  const isFrostedSheet = effectiveTier === 'frosted';
  const webglSupported = useMemo(
    () => (isEnabled ? sharedOpticalCompositor.isSupported() : false),
    [isEnabled]
  );

  const measureBoxNow = useCallback((): BoxRect | null => {
    const el = hostRef.current;
    if (!el) return null;
    const ow = el.offsetWidth;
    const oh = el.offsetHeight;
    const rect = el.getBoundingClientRect();

    const w = ow > 0 ? Math.round(ow) : Math.max(0, Math.round(rect.width));
    const h = oh > 0 ? Math.round(oh) : Math.max(0, Math.round(rect.height));

    let left = rect.left;
    let top = rect.top;

    // Resolve untransformed screen position while ancestor Genie transform scales/tilts the container
    const parent = el.parentElement;
    if (
      parent &&
      ow > 0 &&
      oh > 0 &&
      (Math.abs(rect.width - ow) > 1.5 || Math.abs(rect.height - oh) > 1.5)
    ) {
      const op = parent.offsetParent as HTMLElement | null;
      if (op) {
        const opRect = op.getBoundingClientRect();
        left = opRect.left + parent.offsetLeft;
        top = opRect.top + parent.offsetTop;
      }
    }

    return {
      left: Math.round(left * 10) / 10,
      top: Math.round(top * 10) / 10,
      width: w,
      height: h,
    };
  }, []);

  const measureBox = useCallback(() => {
    const measured = measureBoxNow();
    if (!measured) return;

    setBox((prev) => {
      if (
        prev.width === measured.width &&
        prev.height === measured.height &&
        Math.abs(prev.left - measured.left) < 0.5 &&
        Math.abs(prev.top - measured.top) < 0.5
      ) {
        return prev;
      }
      return measured;
    });
  }, [measureBoxNow]);

  useLayoutEffect(() => {
    if (!isEnabled) return;
    measureBox();

    const el = hostRef.current;
    if (!el) return;

    const ro = new ResizeObserver(() => measureBox());
    ro.observe(el);

    const parent = el.parentElement;
    const onSettled = () => measureBox();
    parent?.addEventListener('transitionend', onSettled);
    parent?.addEventListener('animationend', onSettled);
    window.addEventListener('resize', measureBox);

    // Re-measure after Motion Genie spring/ease completes (~360ms) so transformed panels snap to true rect
    const midTimer = window.setTimeout(measureBox, 180);
    const settleTimer = window.setTimeout(measureBox, 400);

    return () => {
      window.clearTimeout(midTimer);
      window.clearTimeout(settleTimer);
      ro.disconnect();
      parent?.removeEventListener('transitionend', onSettled);
      parent?.removeEventListener('animationend', onSettled);
      window.removeEventListener('resize', measureBox);
    };
  }, [isEnabled, measureBox, active]);

  const effectiveRadius = useMemo(() => {
    if (box.width <= 0 || box.height <= 0) return 24;
    if (cornerRadius === 'pill') {
      return Math.min(box.width, box.height) / 2;
    }
    return Math.min(cornerRadius, Math.min(box.width, box.height) / 2);
  }, [box.width, box.height, cornerRadius]);

  // Keep latest render parameters in refs so VSync & Dynamic Lighting updates trigger 0 React re-renders
  const isDark = backdrop?.theme.isDark ?? true;
  const scrollPhaseRef = useRef<number>(0);
  const pointerPhaseRef = useRef<number>(0);
  const audioPhaseRef = useRef<number>(0);
  const sweepPhaseRef = useRef<number>(0.45);
  const updateSweepPhase = useCallback(() => {
    sweepPhaseRef.current =
      0.45 + scrollPhaseRef.current + pointerPhaseRef.current + audioPhaseRef.current;
  }, []);
  const renderParamsRef = useRef({
    effectiveTier,
    effectiveRadius,
    isDark,
    active,
  });
  renderParamsRef.current = {
    effectiveTier,
    effectiveRadius,
    isDark,
    active,
  };

  const REFRACTION_FRAME_MS = 1000 / 16;
  const compositeRafRef = useRef<number | null>(null);
  const compositeTrailingTimerRef = useRef<number | null>(null);
  const lastCompositeTsRef = useRef<number>(0);
  const compositeSyncRectRef = useRef<boolean>(false);

  const compositeSurfaceNow = useCallback(
    (syncRect = false, syncBackdrop = false) => {
      if (!isEnabled || !webglSupported || !backdrop) return;
      const targetCanvas = canvasRef.current;
      if (!targetCanvas) return;

      const currentBox = syncRect ? measureBoxNow() ?? boxRef.current : boxRef.current;
      if (currentBox.width < 12 || currentBox.height < 12) return;
      boxRef.current = currentBox;

      lastCompositeTsRef.current = performance.now();
      if (syncBackdrop) {
        backdrop.syncCompositorScene();
      }

      const targetDpr = renderParamsRef.current.effectiveTier === 'frosted' ? 0.5 : 0.7;
      sharedOpticalCompositor.renderSurfaceToCanvas({
        targetCanvas,
        dpr: targetDpr,
        box: currentBox,
        cornerRadius: renderParamsRef.current.effectiveRadius,
        tier: renderParamsRef.current.effectiveTier,
        isDark: renderParamsRef.current.isDark,
        sweepPhase: sweepPhaseRef.current,
      });
    },
    [isEnabled, webglSupported, backdrop, measureBoxNow]
  );

  const scheduleComposite = useCallback(
    (syncRect = false) => {
      if (syncRect) compositeSyncRectRef.current = true;
      if (compositeRafRef.current !== null || compositeTrailingTimerRef.current !== null) {
        return;
      }

      const elapsed = performance.now() - lastCompositeTsRef.current;
      const flush = () => {
        compositeRafRef.current = requestAnimationFrame(() => {
          compositeRafRef.current = null;
          const shouldSync = compositeSyncRectRef.current;
          compositeSyncRectRef.current = false;
          compositeSurfaceNow(shouldSync, false);
        });
      };

      if (elapsed >= REFRACTION_FRAME_MS) {
        flush();
      } else {
        const waitMs = Math.max(4, Math.ceil(REFRACTION_FRAME_MS - elapsed));
        compositeTrailingTimerRef.current = window.setTimeout(() => {
          compositeTrailingTimerRef.current = null;
          flush();
        }, waitMs);
      }
    },
    [compositeSurfaceNow, REFRACTION_FRAME_MS]
  );

  useEffect(() => {
    return () => {
      if (compositeRafRef.current !== null) {
        cancelAnimationFrame(compositeRafRef.current);
        compositeRafRef.current = null;
      }
      if (compositeTrailingTimerRef.current !== null) {
        window.clearTimeout(compositeTrailingTimerRef.current);
        compositeTrailingTimerRef.current = null;
      }
    };
  }, []);

  // Re-composite cleanly whenever geometry, theme, or active visibility changes
  useLayoutEffect(() => {
    if (!isEnabled || !webglSupported || !active) return;
    compositeSurfaceNow(true, true);
  }, [
    isEnabled,
    webglSupported,
    active,
    box.left,
    box.top,
    box.width,
    box.height,
    effectiveRadius,
    effectiveTier,
    isDark,
    compositeSurfaceNow,
  ]);

  // Synchronize live optical refraction & dynamic lighting whenever Mushaf scrolls, pans, or zooms (16 FPS capped)
  useEffect(() => {
    if (!isEnabled || !webglSupported || !backdrop || !active) return;
    return backdrop.subscribeOffset((offset) => {
      scrollPhaseRef.current = (offset.x + offset.y) * 0.0045;
      updateSweepPhase();
      scheduleComposite(false);
    });
  }, [isEnabled, webglSupported, backdrop, active, scheduleComposite, updateSweepPhase]);

  // Dynamic Lighting: shift glass specular highlights smoothly with pointer/touch movement
  useEffect(() => {
    if (!isEnabled || !webglSupported || !active) return;

    const onPointerMove = (e: PointerEvent) => {
      const b = boxRef.current;
      if (b.width < 12 || b.height < 12) return;
      const cx = b.left + b.width * 0.5;
      const cy = b.top + b.height * 0.5;
      const dx = (e.clientX - cx) / Math.max(120, b.width);
      const dy = (e.clientY - cy) / Math.max(120, b.height);
      pointerPhaseRef.current = Math.max(-1.35, Math.min(1.35, dx * 0.95 + dy * 0.65));
      updateSweepPhase();
      scheduleComposite(false);
    };

    window.addEventListener('pointermove', onPointerMove, {passive: true});
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
    };
  }, [isEnabled, webglSupported, active, scheduleComposite, updateSweepPhase]);

  // Synchronize subtle dynamic sheen pulse with live recitation audio level
  useEffect(() => {
    if (!isEnabled || !webglSupported || !active) return;
    if (audioActivity > 0.02) {
      audioPhaseRef.current = Math.sin(performance.now() * 0.005) * audioActivity * 0.65;
      updateSweepPhase();
      scheduleComposite(false);
    } else if (audioPhaseRef.current !== 0) {
      audioPhaseRef.current = 0;
      updateSweepPhase();
      scheduleComposite(false);
    }
  }, [audioActivity, isEnabled, webglSupported, active, scheduleComposite, updateSweepPhase]);

  // Fallback SVG offset sync ONLY when WebGL is unavailable (15 FPS capped)
  useLayoutEffect(() => {
    if (!isEnabled || webglSupported || isFrostedSheet || !backdrop) return;

    let lastSvgTs = 0;
    const applyTransform = (offset: BackdropOffset) => {
      const now = performance.now();
      if (lastSvgTs !== 0 && now - lastSvgTs < REFRACTION_FRAME_MS) return;
      lastSvgTs = now;
      const g = sceneGroupRef.current;
      if (!g) return;
      const dx = offset.x - boxRef.current.left;
      const dy = offset.y - boxRef.current.top;
      g.setAttribute('transform', `translate(${dx.toFixed(1)}, ${dy.toFixed(1)})`);
    };

    applyTransform(backdrop.getOffset());
    return backdrop.subscribeOffset(applyTransform);
  }, [isEnabled, webglSupported, isFrostedSheet, backdrop, box.left, box.top, box.width, box.height, REFRACTION_FRAME_MS]);

  const fallbackMaps = useMemo(() => {
    if (!isEnabled || webglSupported || box.width < 12 || box.height < 12) return null;
    return getOpticalGlassMaps({
      width: box.width,
      height: box.height,
      cornerRadius: effectiveRadius,
      tier: effectiveTier,
    });
  }, [isEnabled, webglSupported, box.width, box.height, effectiveRadius, effectiveTier]);

  if (!isEnabled || !backdrop) {
    return null;
  }

  const soundScale = (performanceProfile as string) !== 'light' && typeof audioActivity === 'number' && audioActivity > 0.02
    ? 1 + Math.min(0.018, audioActivity * 0.018)
    : 1;
  const soundGlow = (performanceProfile as string) !== 'light' && typeof audioActivity === 'number' && audioActivity > 0.02
    ? `0 0 ${Math.round(6 + audioActivity * 18)}px rgba(251, 191, 36, ${Math.min(0.4, audioActivity * 0.45)})`
    : undefined;

  // Primary Path: Full 9-stage WebGL Optical Compositing + GPU-only Apple iOS 26-27 specular sheen
  if (webglSupported) {
    return (
      <div
        ref={hostRef}
        aria-hidden="true"
        style={{
          borderRadius: 'inherit',
          transform: soundScale !== 1 ? `scale(${soundScale})` : undefined,
          boxShadow: soundGlow,
          transition: 'transform 80ms ease-out, box-shadow 150ms ease-out',
        }}
        className="pointer-events-none absolute inset-0 overflow-hidden"
      >
        <canvas
          ref={canvasRef}
          style={{borderRadius: 'inherit'}}
          className="absolute inset-0 w-full h-full block"
        />
      </div>
    );
  }

  // Graceful Fallback Path when WebGL is unavailable (e.g., restricted environments)
  const {theme, viewport, slots, snapshots} = backdrop;
  const w = box.width;
  const h = box.height;
  const apron = 28;
  const filterId = `lg_opt_${safeId}`;
  const clipId = `lg_clip_${safeId}`;
  const bgGradId = `lg_bg_${safeId}`;
  const dispScale = effectiveTier === 'pill' ? 34 : effectiveTier === 'lens' ? 30 : 22;

  const surfaceWash = isFrostedSheet
    ? isDark
      ? 'rgba(20, 19, 17, 0.56)'
      : 'rgba(253, 250, 243, 0.52)'
    : isDark
    ? 'rgba(24, 23, 20, 0.12)'
    : 'rgba(255, 255, 255, 0.06)';

  const initialOffset = backdrop.getOffset();
  const initDx = initialOffset.x - box.left;
  const initDy = initialOffset.y - box.top;

  return (
    <div
      ref={hostRef}
      aria-hidden="true"
      style={{
        borderRadius: 'inherit',
        transform: soundScale !== 1 ? `scale(${soundScale})` : undefined,
        boxShadow: soundGlow,
        transition: 'transform 80ms ease-out, box-shadow 150ms ease-out',
      }}
      className="pointer-events-none absolute inset-0 overflow-hidden"
    >
      {isFrostedSheet ? (
        <div
          style={{
            borderRadius: 'inherit',
            backgroundColor: surfaceWash,
            backdropFilter: 'blur(4px) saturate(120%)',
            WebkitBackdropFilter: 'blur(4px) saturate(120%)',
          }}
          className="absolute inset-0"
        />
      ) : (
        <>
          {w > 0 && h > 0 && fallbackMaps && fallbackMaps.dispMapUrl && (
            <svg
              width={w}
              height={h}
              viewBox={`0 0 ${w} ${h}`}
              className="absolute inset-0 block w-full h-full"
              style={{overflow: 'hidden'}}
            >
              <defs>
                <clipPath id={clipId}>
                  <rect
                    x={0}
                    y={0}
                    width={w}
                    height={h}
                    rx={effectiveRadius}
                    ry={effectiveRadius}
                  />
                </clipPath>

                {isDark ? (
                  <radialGradient id={bgGradId} cx="50%" cy="42%" r="65%">
                    <stop offset="0%" stopColor="#1D1C19" />
                    <stop offset="58%" stopColor="#141412" />
                    <stop offset="100%" stopColor="#0E0E0C" />
                  </radialGradient>
                ) : (
                  <linearGradient id={bgGradId} x1="0%" y1="0%" x2="0%" y2="100%">
                    <stop offset="0%" stopColor="#FDF9EE" />
                    <stop offset="100%" stopColor="#F8F1DF" />
                  </linearGradient>
                )}

                <filter
                  id={filterId}
                  filterUnits="userSpaceOnUse"
                  x={-apron}
                  y={-apron}
                  width={w + apron * 2}
                  height={h + apron * 2}
                  colorInterpolationFilters="sRGB"
                >
                  <feImage
                    href={fallbackMaps.dispMapUrl}
                    x={0}
                    y={0}
                    width={w}
                    height={h}
                    preserveAspectRatio="none"
                    result="dispMap"
                  />
                  <feDisplacementMap
                    in="SourceGraphic"
                    in2="dispMap"
                    scale={dispScale}
                    xChannelSelector="R"
                    yChannelSelector="G"
                  />
                </filter>
              </defs>

              <g clipPath={`url(#${clipId})`}>
                <g filter={`url(#${filterId})`}>
                  <rect
                    x={-box.left - apron}
                    y={-box.top - apron}
                    width={Math.max(viewport.width, w) + apron * 2}
                    height={Math.max(viewport.height, h) + apron * 2}
                    fill={`url(#${bgGradId})`}
                  />
                  <g
                    ref={sceneGroupRef}
                    transform={`translate(${initDx.toFixed(1)}, ${initDy.toFixed(1)})`}
                  >
                    {slots.map((slot) => {
                      const snapUrl = snapshots[`${slot.page}:${theme.id}`];
                      if (!snapUrl) return null;
                      return (
                        <image
                          key={slot.key}
                          href={snapUrl}
                          x={slot.x}
                          y={slot.y}
                          width={slot.width}
                          height={slot.height}
                          preserveAspectRatio="xMidYMid meet"
                        />
                      );
                    })}
                  </g>
                </g>
              </g>
            </svg>
          )}
          <div
            style={{
              borderRadius: 'inherit',
              backgroundColor: surfaceWash,
            }}
            className="absolute inset-0"
          />
        </>
      )}

      {fallbackMaps && fallbackMaps.rimSpecularUrl && (
        <img
          src={fallbackMaps.rimSpecularUrl}
          alt=""
          draggable={false}
          style={{
            borderRadius: 'inherit',
            opacity: isDark ? (isFrostedSheet ? 0.52 : 0.72) : isFrostedSheet ? 0.72 : 0.92,
          }}
          className="absolute inset-0 w-full h-full object-fill select-none"
        />
      )}
    </div>
  );
}
