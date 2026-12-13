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
import {getLiquidGlassCapabilities} from '../lib/liquidGlass/browserGlassSupport';
import {getOrGenerateDisplacementMap} from '../lib/liquidGlass/displacementMapGenerator';
import {
  getLiquidGlassTierPreset,
  type LiquidGlassSurfaceType,
  type LiquidGlassTier,
} from '../lib/liquidGlass/liquidGlassConfig';
import {
  ensureLiquidGlassSvgFilter,
  getOrGenerateSpecularHighlight,
  removeLiquidGlassSvgFilter,
} from '../lib/liquidGlass/specularHighlight';
import {loadReadingSettings} from '../lib/mushafStore';
import {subscribeReactiveGlassMotion} from '../lib/motionEngine';
import {sharedOpticalCompositor} from '../lib/opticalWebGLCompositor';
import type {PerformanceProfile} from '../lib/performanceProfile';
import {getThemeRenderKey, mixHexColors} from '../types/mushaf';

interface Props {
  performanceProfile?: PerformanceProfile;
  tier?: LiquidGlassTier;
  cornerRadius?: number | 'pill';
  /** Pauses animated Light Sweep & compositing when surface is visually hidden */
  active?: boolean;
  /** Optional surface tint override for readable frosted sheets */
  frostedTint?: boolean;
  /** Live audio volume activity (0..1) for sound-synchronized glass ripples and pulses */
  audioActivity?: number;
  glassThickness?: number;
  bezelWidth?: number;
  specularOpacity?: number;
  specularSaturation?: number;
  surfaceType?: LiquidGlassSurfaceType;
  /**
   * - 'auto': Desktop Chromium uses native SVG `<feDisplacementMap>` + `<feBlend>` `backdrop-filter`;
   *   Android / Safari / Firefox seamlessly use the WebGL Snell Compositor (for Mushaf-backed UI) or CSS Blur + Specular PNG.
   * - 'dom': Always refracts DOM content directly behind the element (never paints Mushaf WebGL canvas over DOM controls/patterns).
   * - 'mushaf': Prefers the WebGL Snell + Squircle Mushaf scene compositor.
   */
  backdropMode?: 'auto' | 'mushaf' | 'dom';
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
  glassThickness,
  bezelWidth,
  specularOpacity,
  specularSaturation,
  surfaceType,
  backdropMode = 'auto',
}: Props) {
  const backdrop = useMushafBackdrop();
  const hostRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sceneGroupRef = useRef<SVGGElement | null>(null);
  const rawId = useId();
  const safeId = rawId.replace(/:/g, '_');
  const svgFilterId = `boslah_lg_filter_${safeId}`;

  const [box, setBox] = useState<BoxRect>({left: 0, top: 0, width: 0, height: 0});
  const boxRef = useRef<BoxRect>(box);
  boxRef.current = box;

  // Strong Device Mode ONLY — Weak Device Mode ('light') returns null immediately
  const isStrongMode = performanceProfile === 'performance';
  const isEnabled = isStrongMode && (backdropMode === 'dom' || Boolean(backdrop?.enabled));

  const capabilities = useMemo(
    () => (isEnabled ? getLiquidGlassCapabilities() : null),
    [isEnabled]
  );

  const effectiveTier: LiquidGlassTier = frostedTint ? 'frosted' : tier;
  const tierPreset = getLiquidGlassTierPreset(effectiveTier);
  const isFrostedSheet = effectiveTier === 'frosted';
  const isCoarsePointer = useMemo(
    () =>
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(pointer: coarse)').matches),
    []
  );

  const savedSettings = isEnabled ? loadReadingSettings() : null;
  const resolvedSurfaceType: LiquidGlassSurfaceType =
    surfaceType ??
    (effectiveTier === 'control'
      ? tierPreset.defaultSurfaceType
      : savedSettings?.surfaceType ?? tierPreset.defaultSurfaceType);
  const resolvedThickness =
    glassThickness ??
    (savedSettings
      ? savedSettings.glassThickness * (tierPreset.glassThickness / 1.2)
      : tierPreset.glassThickness);
  const resolvedBezelWidth = bezelWidth ?? savedSettings?.bezelWidth ?? 26;
  const resolvedSpecularOpacity =
    specularOpacity ??
    (savedSettings
      ? savedSettings.specularOpacity * (tierPreset.specularOpacity / 0.85)
      : tierPreset.specularOpacity);
  const resolvedSpecularSaturation =
    specularSaturation ?? savedSettings?.specularSaturation ?? tierPreset.specularSaturation;

  // Route Mushaf-backed surfaces through the cross-browser WebGL Snell + Squircle Compositor
  // when available (immune to Chromium backdrop-filter: url(#...) compositor drops over transformed/fixed layers).
  // Use native CSS SVG backdrop-filter for DOM-backed controls (`backdropMode === 'dom'`) or non-WebGL environments.
  const useWebglFallback = Boolean(
    backdropMode !== 'dom' &&
      backdrop?.enabled &&
      capabilities?.webglCompositor
  );
  const useSvgBackdropFilter = Boolean(
    !useWebglFallback &&
      capabilities?.svgBackdropFilter &&
      backdropMode !== 'mushaf'
  );

  const measureBoxNow = useCallback((): BoxRect | null => {
    const el = hostRef.current;
    if (!el) return null;
    const ow = el.offsetWidth;
    const oh = el.offsetHeight;
    const rect = el.getBoundingClientRect();

    // Always prefer visual screen bounds when transformed so moving/appearing glass
    // samples exact underlying Mushaf coordinates vertically & horizontally.
    const w =
      rect.width >= 12
        ? Math.round(rect.width * 10) / 10
        : ow > 0
          ? ow
          : 0;
    const h =
      rect.height >= 12
        ? Math.round(rect.height * 10) / 10
        : oh > 0
          ? oh
          : 0;

    return {
      left: Math.round(rect.left * 10) / 10,
      top: Math.round(rect.top * 10) / 10,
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
    if (!isEnabled || !active) return;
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

    // One-shot post-spring settle check (avoids per-frame DOM reflow during animations)
    const settleTimer = window.setTimeout(measureBox, 420);

    return () => {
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

  const isDark =
    backdrop?.theme.isDark ??
    (typeof document !== 'undefined'
      ? document.documentElement.classList.contains('dark')
      : true);

  // Quantized & cached Snell Displacement Map + Directional Specular Highlight PNGs
  // Never generated on scroll or animation frames — cached by quantized box/optical signature.
  const needsCachedMaps = isEnabled && (useSvgBackdropFilter || !useWebglFallback);
  const cachedMaps = useMemo(() => {
    if (!needsCachedMaps || box.width < 12 || box.height < 12) return null;
    const scaledBezel = Math.max(
      tierPreset.minBezelPx,
      Math.min(
        Math.min(box.width, box.height) * 0.5,
        Math.min(tierPreset.maxBezelPx * 1.45, resolvedBezelWidth * (tierPreset.bezelRatio / 0.44))
      )
    );
    const dispMap = getOrGenerateDisplacementMap({
      width: box.width,
      height: box.height,
      cornerRadius: effectiveRadius,
      bezelWidth: scaledBezel,
      glassThickness: resolvedThickness,
      refractionStrength: tierPreset.refractionStrength,
      surfaceType: resolvedSurfaceType,
    });
    const specular = getOrGenerateSpecularHighlight({
      width: box.width,
      height: box.height,
      cornerRadius: effectiveRadius,
      bezelWidth: scaledBezel,
      specularOpacity: resolvedSpecularOpacity,
      specularSaturation: resolvedSpecularSaturation,
      surfaceType: resolvedSurfaceType,
      isDark,
    });
    return {dispMap, specular};
  }, [
    needsCachedMaps,
    box.width,
    box.height,
    effectiveRadius,
    tierPreset.minBezelPx,
    tierPreset.maxBezelPx,
    tierPreset.bezelRatio,
    tierPreset.refractionStrength,
    resolvedBezelWidth,
    resolvedThickness,
    resolvedSurfaceType,
    resolvedSpecularOpacity,
    resolvedSpecularSaturation,
    isDark,
  ]);

  const [svgFilterReady, setSvgFilterReady] = useState(false);

  useEffect(() => {
    if (!useSvgBackdropFilter || !cachedMaps) {
      setSvgFilterReady(false);
      return;
    }
    if (!active) {
      return;
    }

    let cancelled = false;
    const readyNow = cachedMaps.dispMap.isDecoded && cachedMaps.specular.isDecoded;

    const injectAndMark = () => {
      if (cancelled) return;
      const injected = ensureLiquidGlassSvgFilter({
        filterId: svgFilterId,
        dispMap: cachedMaps.dispMap,
        specular: cachedMaps.specular,
        blurRadius: tierPreset.blurRadius,
        targetWidth: box.width,
        targetHeight: box.height,
      });
      setSvgFilterReady(injected);
    };

    if (readyNow) {
      injectAndMark();
    } else {
      setSvgFilterReady(false);
      void Promise.all([
        cachedMaps.dispMap.waitDecoded(),
        cachedMaps.specular.waitDecoded(),
      ]).then(injectAndMark);
    }

    return () => {
      cancelled = true;
    };
  }, [
    useSvgBackdropFilter,
    cachedMaps,
    active,
    svgFilterId,
    tierPreset.blurRadius,
    box.width,
    box.height,
  ]);

  useEffect(() => {
    return () => {
      removeLiquidGlassSvgFilter(svgFilterId);
    };
  }, [svgFilterId]);

  // --------------------------------------------------------------------------
  // WebGL Snell + Convex Squircle Compositor Path (fallback for non-Chromium)
  // --------------------------------------------------------------------------
  const scrollPhaseRef = useRef<number>(0);
  const pointerPhaseRef = useRef<number>(0);
  const audioPhaseRef = useRef<number>(0);
  const motionPhaseRef = useRef<number>(0);
  const motionEnergyRef = useRef<number>(0);
  const sweepPhaseRef = useRef<number>(0.45);
  const updateSweepPhase = useCallback(() => {
    sweepPhaseRef.current =
      0.45 +
      scrollPhaseRef.current +
      pointerPhaseRef.current +
      audioPhaseRef.current +
      motionPhaseRef.current;
  }, []);
  const renderParamsRef = useRef({
    effectiveTier,
    effectiveRadius,
    isDark,
    active,
    resolvedThickness,
    resolvedBezelWidth,
    resolvedSpecularOpacity,
    resolvedSpecularSaturation,
    resolvedSurfaceType,
  });
  renderParamsRef.current = {
    effectiveTier,
    effectiveRadius,
    isDark,
    active,
    resolvedThickness,
    resolvedBezelWidth,
    resolvedSpecularOpacity,
    resolvedSpecularSaturation,
    resolvedSurfaceType,
  };

  const REFRACTION_FRAME_MS = isCoarsePointer ? 1000 / 48 : 1000 / 60;
  const compositeRafRef = useRef<number | null>(null);
  const compositeTrailingTimerRef = useRef<number | null>(null);
  const lastCompositeTsRef = useRef<number>(0);
  const compositeSyncRectRef = useRef<boolean>(false);

  const compositeSurfaceNow = useCallback(
    (syncRect = false, syncBackdrop = false) => {
      if (!isEnabled || !useWebglFallback || !backdrop) return;
      const targetCanvas = canvasRef.current;
      if (!targetCanvas) return;

      const currentBox = syncRect ? measureBoxNow() ?? boxRef.current : boxRef.current;
      if (currentBox.width < 12 || currentBox.height < 12) return;
      boxRef.current = currentBox;

      lastCompositeTsRef.current = performance.now();
      if (syncBackdrop) {
        backdrop.syncCompositorScene();
      }

      const rp = renderParamsRef.current;
      const energy = motionEnergyRef.current;
      const deviceDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1.5 : 1.5;
      const targetDpr =
        rp.effectiveTier === 'frosted'
          ? Math.min(1.0, deviceDpr * 0.6)
          : Math.min(2.0, Math.max(1.25, deviceDpr));
      sharedOpticalCompositor.renderSurfaceToCanvas({
        targetCanvas,
        dpr: targetDpr,
        box: currentBox,
        cornerRadius: rp.effectiveRadius,
        tier: rp.effectiveTier,
        isDark: rp.isDark,
        sweepPhase: sweepPhaseRef.current,
        thickness: rp.resolvedThickness * (1 + energy * 0.24),
        bezelWidth: rp.resolvedBezelWidth * (1 + energy * 0.14),
        specularOpacity: Math.min(1, rp.resolvedSpecularOpacity + energy * 0.26),
        specularSaturation: rp.resolvedSpecularSaturation,
        surfaceType: rp.resolvedSurfaceType,
      });
    },
    [isEnabled, useWebglFallback, backdrop, measureBoxNow, isCoarsePointer]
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

  useLayoutEffect(() => {
    if (!isEnabled || !useWebglFallback || !active) return;
    compositeSurfaceNow(true, true);
  }, [
    isEnabled,
    useWebglFallback,
    active,
    box.left,
    box.top,
    box.width,
    box.height,
    effectiveRadius,
    effectiveTier,
    isDark,
    resolvedThickness,
    resolvedBezelWidth,
    resolvedSpecularOpacity,
    resolvedSpecularSaturation,
    resolvedSurfaceType,
    compositeSurfaceNow,
  ]);

  useEffect(() => {
    if (!isEnabled || !useWebglFallback || !backdrop || !active) return;
    return backdrop.subscribeOffset((offset) => {
      scrollPhaseRef.current = (offset.x + offset.y) * 0.0045;
      updateSweepPhase();
      scheduleComposite(true);
    });
  }, [isEnabled, useWebglFallback, backdrop, active, scheduleComposite, updateSweepPhase]);

  useEffect(() => {
    if (!isEnabled || !useWebglFallback || !active || isFrostedSheet || isCoarsePointer) return;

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
  }, [isEnabled, useWebglFallback, active, isFrostedSheet, isCoarsePointer, scheduleComposite, updateSweepPhase]);

  useEffect(() => {
    if (!isEnabled || !useWebglFallback || !active) return;
    if (audioActivity > 0.02) {
      audioPhaseRef.current = Math.sin(performance.now() * 0.005) * audioActivity * 0.65;
      updateSweepPhase();
      scheduleComposite(false);
    } else if (audioPhaseRef.current !== 0) {
      audioPhaseRef.current = 0;
      updateSweepPhase();
      scheduleComposite(false);
    }
  }, [audioActivity, isEnabled, useWebglFallback, active, scheduleComposite, updateSweepPhase]);

  useEffect(() => {
    if (!isEnabled || !useWebglFallback || !active) return;
    return subscribeReactiveGlassMotion((snap) => {
      const nextPhase = snap.motionEnergy * 0.68 + snap.scrollProgress * 0.28;
      const isActivelyMoving = snap.isDragging || snap.motionEnergy > 0.02;
      if (
        !isActivelyMoving &&
        Math.abs(nextPhase - motionPhaseRef.current) < 0.008 &&
        Math.abs(snap.motionEnergy - motionEnergyRef.current) < 0.015
      ) {
        return;
      }
      if (isFrostedSheet && !snap.isDragging) {
        return;
      }
      motionPhaseRef.current = nextPhase;
      motionEnergyRef.current = snap.motionEnergy;
      updateSweepPhase();
      scheduleComposite(true);
    });
  }, [isEnabled, useWebglFallback, active, isFrostedSheet, scheduleComposite, updateSweepPhase]);

  // Legacy SVG Scene Fallback ONLY when neither SVG backdrop-filter nor WebGL is supported
  const useLegacySvgMushafFallback = Boolean(
    !useSvgBackdropFilter &&
      !useWebglFallback &&
      backdropMode !== 'dom' &&
      backdrop?.enabled &&
      !isFrostedSheet
  );

  useLayoutEffect(() => {
    if (!isEnabled || !useLegacySvgMushafFallback || !backdrop) return;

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
  }, [
    isEnabled,
    useLegacySvgMushafFallback,
    backdrop,
    box.left,
    box.top,
    box.width,
    box.height,
    REFRACTION_FRAME_MS,
  ]);

  if (!isEnabled) {
    return null;
  }

  const soundScale =
    typeof audioActivity === 'number' && audioActivity > 0.02
      ? 1 + Math.min(0.016, audioActivity * 0.016)
      : 1;
  const soundGlow =
    typeof audioActivity === 'number' && audioActivity > 0.02
      ? `0 0 ${Math.round(6 + audioActivity * 16)}px rgba(251, 191, 36, ${Math.min(0.36, audioActivity * 0.4)})`
      : undefined;

  const surfaceWashAlpha = isDark ? tierPreset.surfaceOpacityDark : tierPreset.surfaceOpacityLight;
  const surfaceWash = isDark
    ? `rgba(20, 19, 17, ${surfaceWashAlpha.toFixed(2)})`
    : `rgba(253, 250, 243, ${surfaceWashAlpha.toFixed(2)})`;

  // --------------------------------------------------------------------------
  // Path 1: Native Desktop Chromium SVG `backdrop-filter: url(#filterId)`
  // (Refracts real DOM / Mushaf pixels via Snell + Squircle + <feBlend mode="screen">)
  // --------------------------------------------------------------------------
  if (useSvgBackdropFilter) {
    const fallbackBlur = Math.max(1.2, tierPreset.blurRadius);
    const activeFilterStyle = svgFilterReady
      ? `url(#${svgFilterId})`
      : capabilities?.cssBackdropBlur
      ? `blur(${fallbackBlur}px) saturate(120%)`
      : undefined;

    return (
      <div
        ref={hostRef}
        aria-hidden="true"
        data-motion-shell="true"
        data-lg-engine={svgFilterReady ? 'svg-backdrop-filter' : 'css-blur-warmup'}
        style={{
          borderRadius: 'inherit',
          transform: soundScale !== 1 ? `scale(${soundScale})` : undefined,
          boxShadow: soundGlow,
          transition: `transform ${tierPreset.transitionDurationMs}ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 150ms ease-out`,
        }}
        className="pointer-events-none absolute inset-0 overflow-hidden"
      >
        <div
          style={{
            borderRadius: 'inherit',
            backgroundColor: surfaceWash,
            backdropFilter: activeFilterStyle,
            WebkitBackdropFilter: activeFilterStyle,
          }}
          className="absolute inset-0"
        />
        {cachedMaps?.specular.specularUrl && (
          <img
            src={cachedMaps.specular.specularUrl}
            alt=""
            draggable={false}
            style={{
              borderRadius: 'inherit',
              mixBlendMode: 'screen',
              opacity: isDark ? (isFrostedSheet ? 0.56 : 0.78) : isFrostedSheet ? 0.68 : 0.88,
            }}
            className="absolute inset-0 w-full h-full object-fill select-none"
          />
        )}
        <div aria-hidden="true" style={{borderRadius: 'inherit'}} className="lg-motion-specular" />
      </div>
    );
  }

  // --------------------------------------------------------------------------
  // Path 2: WebGL Snell + Convex Squircle Compositor (Android / Safari / Firefox Mushaf UI)
  // --------------------------------------------------------------------------
  if (useWebglFallback) {
    return (
      <div
        ref={hostRef}
        aria-hidden="true"
        data-motion-shell="true"
        data-lg-engine="webgl-snell"
        style={{
          borderRadius: 'inherit',
          transform: soundScale !== 1 ? `scale(${soundScale})` : undefined,
          boxShadow: soundGlow,
          transition: `transform ${tierPreset.transitionDurationMs}ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 150ms ease-out`,
        }}
        className="pointer-events-none absolute inset-0 overflow-hidden"
      >
        <canvas
          ref={canvasRef}
          style={{
            borderRadius: 'inherit',
            transform: 'translateZ(0)',
            contain: 'strict',
          }}
          className="absolute inset-0 w-full h-full block"
        />
        <div aria-hidden="true" style={{borderRadius: 'inherit'}} className="lg-motion-specular" />
      </div>
    );
  }

  // --------------------------------------------------------------------------
  // Path 3: Compatible CSS Blur + Cached Directional Specular PNG Fallback
  // (DOM-backed controls on non-Chromium browsers or SVG-no-WebGL environments)
  // --------------------------------------------------------------------------
  const w = box.width;
  const h = box.height;
  const apron = 24;
  const legacyFilterId = `lg_legacy_${safeId}`;
  const clipId = `lg_clip_${safeId}`;
  const bgGradId = `lg_bg_${safeId}`;
  const cssBlurPx = isFrostedSheet ? 8 : Math.max(1.5, tierPreset.blurRadius);
  const initialOffset = backdrop?.getOffset() ?? {x: 0, y: 0};
  const initDx = initialOffset.x - box.left;
  const initDy = initialOffset.y - box.top;

  return (
    <div
      ref={hostRef}
      aria-hidden="true"
      data-motion-shell="true"
      data-lg-engine={useLegacySvgMushafFallback ? 'svg-scene-fallback' : 'css-blur-specular'}
      style={{
        borderRadius: 'inherit',
        transform: soundScale !== 1 ? `scale(${soundScale})` : undefined,
        boxShadow: soundGlow,
        transition: `transform ${tierPreset.transitionDurationMs}ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 150ms ease-out`,
      }}
      className="pointer-events-none absolute inset-0 overflow-hidden"
    >
      {useLegacySvgMushafFallback &&
        backdrop &&
        w > 0 &&
        h > 0 &&
        cachedMaps?.dispMap.dispMapUrl && (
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
                  <stop
                    offset="0%"
                    stopColor={mixHexColors(backdrop.theme.bg, '#FFFFFF', 0.04)}
                  />
                  <stop offset="58%" stopColor={backdrop.theme.bg} />
                  <stop
                    offset="100%"
                    stopColor={mixHexColors(backdrop.theme.bg, '#000000', 0.25)}
                  />
                </radialGradient>
              ) : (
                <linearGradient id={bgGradId} x1="0%" y1="0%" x2="0%" y2="100%">
                  <stop
                    offset="0%"
                    stopColor={mixHexColors(backdrop.theme.bg, '#FFFFFF', 0.24)}
                  />
                  <stop
                    offset="100%"
                    stopColor={mixHexColors(backdrop.theme.bg, '#000000', 0.04)}
                  />
                </linearGradient>
              )}

              <filter
                id={legacyFilterId}
                filterUnits="userSpaceOnUse"
                x={-apron}
                y={-apron}
                width={w + apron * 2}
                height={h + apron * 2}
                colorInterpolationFilters="sRGB"
              >
                <feImage
                  href={cachedMaps.dispMap.dispMapUrl}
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
                  scale={cachedMaps.dispMap.maxDisplacementPx}
                  xChannelSelector="R"
                  yChannelSelector="G"
                />
              </filter>
            </defs>

            <g clipPath={`url(#${clipId})`}>
              <g filter={`url(#${legacyFilterId})`}>
                <rect
                  x={-box.left - apron}
                  y={-box.top - apron}
                  width={Math.max(backdrop.viewport.width, w) + apron * 2}
                  height={Math.max(backdrop.viewport.height, h) + apron * 2}
                  fill={`url(#${bgGradId})`}
                />
                <g
                  ref={sceneGroupRef}
                  transform={`translate(${initDx.toFixed(1)}, ${initDy.toFixed(1)})`}
                >
                  {backdrop.slots.map((slot) => {
                    const edition = slot.payload.edition ?? 'madinah-clean';
                    const snapUrl =
                      backdrop.snapshots[
                        `${edition}:${slot.page}:${getThemeRenderKey(backdrop.theme)}`
                      ];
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
          backdropFilter: useLegacySvgMushafFallback
            ? undefined
            : `blur(${cssBlurPx}px) saturate(125%)`,
          WebkitBackdropFilter: useLegacySvgMushafFallback
            ? undefined
            : `blur(${cssBlurPx}px) saturate(125%)`,
        }}
        className="absolute inset-0"
      />

      {cachedMaps?.specular.specularUrl && (
        <img
          src={cachedMaps.specular.specularUrl}
          alt=""
          draggable={false}
          style={{
            borderRadius: 'inherit',
            mixBlendMode: 'screen',
            opacity: isDark ? (isFrostedSheet ? 0.56 : 0.78) : isFrostedSheet ? 0.68 : 0.88,
          }}
          className="absolute inset-0 w-full h-full object-fill select-none"
        />
      )}
      <div aria-hidden="true" style={{borderRadius: 'inherit'}} className="lg-motion-specular" />
    </div>
  );
}
