import {motion} from 'motion/react';
import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {hasPlayedFullIntro, markFullIntroPlayed} from '../lib/i18n';

interface Props {
  onComplete: () => void;
}

const SHORT_INTRO_DURATION_SEC = 1.5;

export function IntroSplashSequence({onComplete}: Props) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const completedRef = useRef<boolean>(false);
  const isFirstRunRef = useRef<boolean>(!hasPlayedFullIntro());
  const shortTimerRef = useRef<number | null>(null);
  const [fadingOut, setFadingOut] = useState<boolean>(false);

  // Always start from t=0 of orientation-matched intro video:
  // - First launch: plays full video with audio
  // - Subsequent launches: plays first 1.5s then fades out smoothly
  const videoSrc = useMemo(() => {
    const isPortrait =
      typeof window !== 'undefined' ? window.innerHeight > window.innerWidth : true;
    return isPortrait ? './intro-portrait.mp4' : './intro-landscape.mp4';
  }, []);

  const finishSequence = useCallback(
    (markAsPlayed: boolean) => {
      if (completedRef.current) return;
      completedRef.current = true;
      if (shortTimerRef.current !== null) {
        window.clearTimeout(shortTimerRef.current);
        shortTimerRef.current = null;
      }
      if (markAsPlayed && isFirstRunRef.current) {
        markFullIntroPlayed();
      }
      setFadingOut(true);
      const fadeMs = isFirstRunRef.current ? 340 : 560;
      window.setTimeout(() => {
        try {
          videoRef.current?.pause();
        } catch {
          // Ignore pause error
        }
        onComplete();
      }, fadeMs);
    },
    [onComplete]
  );

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    let unmuteBound = false;
    const handleUnlockAudio = () => {
      if (!video || !isFirstRunRef.current) return;
      video.muted = false;
      video.volume = 1;
      if (video.paused && !completedRef.current) {
        void video.play().catch(() => {});
      }
      if (unmuteBound) {
        window.removeEventListener('pointerdown', handleUnlockAudio);
        window.removeEventListener('touchstart', handleUnlockAudio);
        window.removeEventListener('keydown', handleUnlockAudio);
        unmuteBound = false;
      }
    };

    const scheduleShortCutoff = () => {
      if (isFirstRunRef.current || shortTimerRef.current !== null || completedRef.current) return;
      const remainingMs = Math.max(
        60,
        (SHORT_INTRO_DURATION_SEC - (video.currentTime || 0)) * 1000
      );
      shortTimerRef.current = window.setTimeout(() => {
        finishSequence(false);
      }, remainingMs);
    };

    const onPlaying = () => {
      scheduleShortCutoff();
    };

    const onTimeUpdate = () => {
      if (!isFirstRunRef.current && video.currentTime >= SHORT_INTRO_DURATION_SEC) {
        finishSequence(false);
      }
    };

    video.addEventListener('playing', onPlaying);
    video.addEventListener('timeupdate', onTimeUpdate);

    const startPlayback = async () => {
      try {
        video.currentTime = 0;
        if (isFirstRunRef.current) {
          video.muted = false;
          video.volume = 1;
        } else {
          // Subsequent launches: muted 1.5s reveal for smooth, click-free fade-out
          video.muted = true;
        }
        await video.play();
      } catch {
        // Browser blocked unmuted autoplay prior to user interaction on first launch;
        // start muted seamlessly and unlock audio silently on first touch/key.
        video.muted = true;
        try {
          await video.play();
        } catch {
          finishSequence(false);
          return;
        }
        if (isFirstRunRef.current) {
          unmuteBound = true;
          window.addEventListener('pointerdown', handleUnlockAudio, {passive: true});
          window.addEventListener('touchstart', handleUnlockAudio, {passive: true});
          window.addEventListener('keydown', handleUnlockAudio, {passive: true});
        }
      }
    };

    void startPlayback();

    const maxSafetyMs = isFirstRunRef.current ? 13000 : 5200;
    const safetyTimer = window.setTimeout(() => {
      const playedMostly = isFirstRunRef.current && (video.currentTime || 0) >= 4.0;
      finishSequence(playedMostly);
    }, maxSafetyMs);

    return () => {
      window.clearTimeout(safetyTimer);
      if (shortTimerRef.current !== null) {
        window.clearTimeout(shortTimerRef.current);
        shortTimerRef.current = null;
      }
      video.removeEventListener('playing', onPlaying);
      video.removeEventListener('timeupdate', onTimeUpdate);
      if (unmuteBound) {
        window.removeEventListener('pointerdown', handleUnlockAudio);
        window.removeEventListener('touchstart', handleUnlockAudio);
        window.removeEventListener('keydown', handleUnlockAudio);
      }
    };
  }, [finishSequence]);

  return (
    <motion.div
      initial={{opacity: 1}}
      animate={{opacity: fadingOut ? 0 : 1}}
      transition={{
        duration: isFirstRunRef.current ? 0.34 : 0.56,
        ease: [0.22, 1, 0.36, 1],
      }}
      className="fixed inset-0 z-[120] bg-[#142e4d] overflow-hidden select-none pointer-events-auto"
    >
      <video
        ref={videoRef}
        src={videoSrc}
        autoPlay
        playsInline
        preload="auto"
        disablePictureInPicture
        controlsList="nodownload nofullscreen noremoteplayback"
        onEnded={() => finishSequence(true)}
        onError={() => finishSequence(false)}
        className="w-full h-full object-cover block"
      />
    </motion.div>
  );
}
