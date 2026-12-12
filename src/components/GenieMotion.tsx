import type {DockAction} from '../components/BottomControlDock';
import {DOCK_FALLBACK_ANCHOR_X, type GenieAnchorEdge} from '../lib/macGenie';
import type {MotionPresetName} from '../lib/motionEngine';
import type {PerformanceProfile} from '../lib/performanceProfile';
import {MotionSurface, type MotionSurfaceProps} from './MotionSurface';

interface Props extends Omit<MotionSurfaceProps, 'originId' | 'anchorEdge'> {
  performanceProfile: PerformanceProfile;
  open?: boolean;
  anchorEdge?: GenieAnchorEdge;
  anchorX?: number;
  dockAction?: DockAction;
  travelPx?: number;
  spoutHalfWidth?: number;
  preset?: MotionPresetName;
}

/**
 * Compatibility facade routing GenieMotionBox surfaces directly through
 * the centralized Motion Engine (`MotionSurface`) with spring physics,
 * FLIP shared-element expansion, and mid-flight interruptibility.
 */
export function GenieMotionBox({
  performanceProfile,
  open = true,
  anchorEdge = 'bottom',
  anchorX = 0.5,
  dockAction,
  travelPx = 46,
  spoutHalfWidth: _spoutHalfWidth,
  preset = 'panelSpring',
  ...rest
}: Props) {
  const resolvedAnchorX = dockAction
    ? DOCK_FALLBACK_ANCHOR_X[dockAction] ?? anchorX
    : anchorX;

  return (
    <MotionSurface
      surfaceId={rest.surfaceId ?? (dockAction ? `dock-panel-${dockAction}` : undefined)}
      performanceProfile={performanceProfile}
      open={open}
      originId={dockAction}
      anchorEdge={anchorEdge}
      anchorX={resolvedAnchorX}
      travelPx={travelPx}
      preset={preset}
      {...rest}
    />
  );
}
