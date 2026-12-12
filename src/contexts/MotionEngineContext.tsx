import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  registerMotionAnchorElement,
  setTransientMotionOrigin,
  type AnchorOriginId,
  type MotionRect,
} from '../lib/motionEngine/sharedElement';
import type {PerformanceProfile} from '../lib/performanceProfile';

export type MotionFidelityMode = 'full' | 'reduced' | 'light';

interface MotionEngineContextValue {
  performanceProfile: PerformanceProfile;
  prefersReducedMotion: boolean;
  motionMode: MotionFidelityMode;
  isMotionEnabled: boolean;
  registerAnchor: (id: AnchorOriginId, el: HTMLElement | null) => void;
  setInteractionOrigin: (id: AnchorOriginId, rect: MotionRect) => void;
}

const MotionEngineContext = createContext<MotionEngineContextValue>({
  performanceProfile: 'performance',
  prefersReducedMotion: false,
  motionMode: 'full',
  isMotionEnabled: true,
  registerAnchor: registerMotionAnchorElement,
  setInteractionOrigin: setTransientMotionOrigin,
});

export function MotionEngineProvider({
  performanceProfile,
  children,
}: {
  performanceProfile: PerformanceProfile;
  children: ReactNode;
}) {
  const [prefersReducedMotion, setPrefersReducedMotion] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setPrefersReducedMotion(mq.matches);
    onChange();
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
    mq.addListener(onChange);
    return () => mq.removeListener(onChange);
  }, []);

  const registerAnchor = useCallback((id: AnchorOriginId, el: HTMLElement | null) => {
    registerMotionAnchorElement(id, el);
  }, []);

  const setInteractionOrigin = useCallback((id: AnchorOriginId, rect: MotionRect) => {
    setTransientMotionOrigin(id, rect);
  }, []);

  const motionMode: MotionFidelityMode =
    performanceProfile === 'light'
      ? 'light'
      : prefersReducedMotion
        ? 'reduced'
        : 'full';

  const value = useMemo<MotionEngineContextValue>(
    () => ({
      performanceProfile,
      prefersReducedMotion,
      motionMode,
      isMotionEnabled: motionMode === 'full',
      registerAnchor,
      setInteractionOrigin,
    }),
    [performanceProfile, prefersReducedMotion, motionMode, registerAnchor, setInteractionOrigin]
  );

  return (
    <MotionEngineContext.Provider value={value}>
      {children}
    </MotionEngineContext.Provider>
  );
}

export function useMotionEngine(): MotionEngineContextValue {
  return useContext(MotionEngineContext);
}
