import {
  getDynamicPerformanceState,
  setDynamicPerformanceTier,
  subscribeDynamicPerformance,
  type DynamicTier,
} from './dynamicPerformanceEngine';

export type PerformanceProfile = DynamicTier;

export function loadPerformanceProfile(): PerformanceProfile {
  return getDynamicPerformanceState().tier;
}

export function savePerformanceProfile(profile: PerformanceProfile): void {
  setDynamicPerformanceTier(profile);
}

export {subscribeDynamicPerformance};
