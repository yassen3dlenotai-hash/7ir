import {memo, useEffect, useRef} from 'react';
import {subscribeReciteAudioLevel} from '../lib/reciteStatusStore';
import type {PerformanceProfile} from '../lib/performanceProfile';

interface Props {
  active: boolean;
  performanceProfile?: PerformanceProfile;
  isDark?: boolean;
}

/**
 * ReciteAuroraBackdrop:
 * Positioned strictly in the lower dock zone BETWEEN the Mushaf background/text (below)
 * and the BottomControlDock (above). Never extends over center or top Quranic text.
 * Appears exclusively during Follow Recitation (متابعة التلاوة) and responds live to voice intensity.
 */
export const ReciteAuroraBackdrop = memo(function ReciteAuroraBackdrop({
  active,
  performanceProfile = 'performance',
  isDark = true,
}: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const glowBarRef = useRef<HTMLDivElement | null>(null);
  const blobLeftRef = useRef<HTMLDivElement | null>(null);
  const blobRightRef = useRef<HTMLDivElement | null>(null);

  const audioLevelRef = useRef<number>(0);
  const smoothLevelRef = useRef<number>(0);
  const phaseRef = useRef<number>(0);
  const rafIdRef = useRef<number | null>(null);

  const isLightProfile = performanceProfile === 'light';

  useEffect(() => {
    if (!active) {
      audioLevelRef.current = 0;
      smoothLevelRef.current = 0;
      return;
    }
    return subscribeReciteAudioLevel((level) => {
      audioLevelRef.current = Math.max(0, Math.min(1, level));
    });
  }, [active]);

  useEffect(() => {
    if (!active) {
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      return;
    }

    let lastTs = performance.now();

    const frame = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.008, (now - lastTs) / 1000));
      lastTs = now;

      const raw = audioLevelRef.current;
      const attack = 22;
      const decay = 5.5;
      const rate = raw > smoothLevelRef.current ? attack : decay;
      smoothLevelRef.current += (raw - smoothLevelRef.current) * Math.min(1, rate * dt);

      const smooth = smoothLevelRef.current;
      // Higher voice accelerates the aurora ribbon flow smoothly
      phaseRef.current += dt * (1.25 + smooth * 3.6);
      const p = phaseRef.current;

      const container = containerRef.current;
      if (container) {
        // Louder voice produces clearer, brighter aurora behind the transparent bottom bar
        const targetOpacity = 0.34 + smooth * 0.66;
        container.style.opacity = targetOpacity.toFixed(3);
      }

      if (!isLightProfile) {
        const sin1 = Math.sin(p * 0.85);
        const cos1 = Math.cos(p * 0.65);
        const sin2 = Math.sin(p * 1.15 + 1.4);

        const scaleX = 1.0 + smooth * 0.24;
        const scaleY = 1.0 + smooth * 0.18;

        if (blobLeftRef.current) {
          const dx = sin1 * (24 + smooth * 38);
          const dy = cos1 * (6 + smooth * 10);
          blobLeftRef.current.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${scaleX.toFixed(3)}, ${scaleY.toFixed(3)})`;
        }

        if (blobRightRef.current) {
          const dx = cos1 * (26 + smooth * 42);
          const dy = sin2 * (6 + smooth * 10);
          blobRightRef.current.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${scaleX.toFixed(3)}, ${scaleY.toFixed(3)})`;
        }

        if (glowBarRef.current) {
          const glowW = 62 + smooth * 32;
          const glowAlpha = 0.42 + smooth * 0.58;
          glowBarRef.current.style.width = `${glowW.toFixed(1)}%`;
          glowBarRef.current.style.opacity = glowAlpha.toFixed(3);
        }
      }

      rafIdRef.current = requestAnimationFrame(frame);
    };

    rafIdRef.current = requestAnimationFrame(frame);

    return () => {
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
    };
  }, [active, isLightProfile]);

  if (!active) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-x-0 bottom-0 h-[138px] sm:h-[154px] z-[34] overflow-hidden select-none"
      style={{
        maskImage:
          'linear-gradient(to top, rgba(0,0,0,1) 0%, rgba(0,0,0,0.92) 44%, rgba(0,0,0,0.34) 74%, rgba(0,0,0,0) 100%)',
        WebkitMaskImage:
          'linear-gradient(to top, rgba(0,0,0,1) 0%, rgba(0,0,0,0.92) 44%, rgba(0,0,0,0.34) 74%, rgba(0,0,0,0) 100%)',
      }}
    >
      {/* Aurora gradient ribbon strictly localized behind BottomControlDock */}
      <div
        ref={containerRef}
        className="absolute inset-0 w-full h-full transition-opacity duration-150 ease-out"
        style={{
          opacity: 0.36,
          willChange: 'opacity',
          background: isDark
            ? 'linear-gradient(to top, rgba(13, 21, 58, 0.92) 0%, rgba(16, 26, 74, 0.62) 48%, rgba(13, 21, 58, 0) 100%)'
            : 'linear-gradient(to top, rgba(219, 234, 254, 0.65) 0%, rgba(224, 231, 255, 0.35) 50%, rgba(224, 231, 255, 0) 100%)',
        }}
      >
        {/* Left Sapphire / Indigo Wave */}
        <div
          ref={blobLeftRef}
          className="absolute -bottom-[24%] left-[4%] w-[60%] h-[115%] rounded-full will-change-transform"
          style={{
            background: isDark
              ? 'radial-gradient(ellipse at 50% 60%, rgba(29, 78, 216, 0.78) 0%, rgba(56, 189, 248, 0.38) 44%, transparent 76%)'
              : 'radial-gradient(ellipse at 50% 60%, rgba(59, 130, 246, 0.48) 0%, rgba(56, 189, 248, 0.24) 44%, transparent 76%)',
            filter: isLightProfile ? 'none' : 'blur(26px)',
            mixBlendMode: isDark ? 'screen' : 'multiply',
          }}
        />

        {/* Right Electric Violet / Cyan Wave */}
        <div
          ref={blobRightRef}
          className="absolute -bottom-[24%] right-[4%] w-[60%] h-[115%] rounded-full will-change-transform"
          style={{
            background: isDark
              ? 'radial-gradient(ellipse at 50% 60%, rgba(99, 102, 241, 0.75) 0%, rgba(168, 85, 247, 0.36) 46%, transparent 76%)'
              : 'radial-gradient(ellipse at 50% 60%, rgba(99, 102, 241, 0.42) 0%, rgba(168, 85, 247, 0.20) 46%, transparent 76%)',
            filter: isLightProfile ? 'none' : 'blur(28px)',
            mixBlendMode: isDark ? 'screen' : 'multiply',
          }}
        />

        {/* Core Dock Horizon Glow directly behind the bottom navigation pill */}
        <div
          ref={glowBarRef}
          className="absolute bottom-[10px] sm:bottom-[14px] left-1/2 -translate-x-1/2 h-[54px] rounded-full"
          style={{
            width: '62%',
            opacity: 0.48,
            background: isDark
              ? 'linear-gradient(90deg, transparent 0%, rgba(56, 189, 248, 0.82) 22%, rgba(99, 102, 241, 0.94) 50%, rgba(192, 132, 252, 0.82) 78%, transparent 100%)'
              : 'linear-gradient(90deg, transparent 0%, rgba(56, 189, 248, 0.48) 22%, rgba(99, 102, 241, 0.56) 50%, rgba(192, 132, 252, 0.48) 78%, transparent 100%)',
            filter: isLightProfile ? 'none' : 'blur(18px)',
            mixBlendMode: isDark ? 'screen' : 'multiply',
          }}
        />
      </div>
    </div>
  );
});
