import type {SpringPhysicsConfig} from './motionTokens';

export interface SpringState1D {
  value: number;
  velocity: number;
}

/**
 * Exact semi-analytical damped harmonic oscillator step.
 * Handles underdamped, critically damped, and overdamped springs with
 * guaranteed numerical stability across variable frame times (dt <= 50ms)
 * and full position/velocity continuity when target changes mid-flight.
 */
export function stepDampedSpring(
  state: SpringState1D,
  target: number,
  config: SpringPhysicsConfig,
  dtSec: number
): SpringState1D {
  const dt = Math.max(0, Math.min(0.05, Number.isFinite(dtSec) ? dtSec : 0.016));
  const m = Math.max(0.1, config.mass || 1);
  const k = Math.max(1, config.stiffness || 300);
  const c = Math.max(0.5, config.damping || 26);

  if (dt === 0) return state;

  const omega0 = Math.sqrt(k / m);
  const zeta = c / (2 * Math.sqrt(k * m));

  const x0 = state.value - target;
  const v0 = state.velocity;

  let nextX = 0;
  let nextV = 0;

  if (zeta < 0.999) {
    // Underdamped
    const omegaD = omega0 * Math.sqrt(1 - zeta * zeta);
    const exp = Math.exp(-zeta * omega0 * dt);
    const sin = Math.sin(omegaD * dt);
    const cos = Math.cos(omegaD * dt);
    const coeffB = (v0 + zeta * omega0 * x0) / Math.max(1e-5, omegaD);

    nextX = exp * (x0 * cos + coeffB * sin);
    nextV =
      exp *
      ((coeffB * omegaD - zeta * omega0 * x0) * cos -
        (x0 * omegaD + zeta * omega0 * coeffB) * sin);
  } else if (zeta <= 1.001) {
    // Critically damped
    const exp = Math.exp(-omega0 * dt);
    const b = v0 + omega0 * x0;
    nextX = (x0 + b * dt) * exp;
    nextV = (b - omega0 * (x0 + b * dt)) * exp;
  } else {
    // Overdamped
    const sqrtTerm = Math.sqrt(zeta * zeta - 1);
    const r1 = -omega0 * (zeta - sqrtTerm);
    const r2 = -omega0 * (zeta + sqrtTerm);
    const denom = Math.max(1e-5, r1 - r2);
    const c1 = (v0 - r2 * x0) / denom;
    const c2 = x0 - c1;
    const e1 = Math.exp(r1 * dt);
    const e2 = Math.exp(r2 * dt);

    nextX = c1 * e1 + c2 * e2;
    nextV = c1 * r1 * e1 + c2 * r2 * e2;
  }

  let outValue = target + nextX;
  let outVel = nextV;

  // Optional calm overshoot clamp (keeps movement strictly bounded in [min, max] if desired)
  if (config.clampOvershoot) {
    if (x0 < 0 && outValue > target) {
      outValue = target;
      outVel = 0;
    } else if (x0 > 0 && outValue < target) {
      outValue = target;
      outVel = 0;
    }
  }

  if (!Number.isFinite(outValue) || !Number.isFinite(outVel)) {
    return {value: target, velocity: 0};
  }

  return {value: outValue, velocity: outVel};
}

export function isSpringSettled(
  state: SpringState1D,
  target: number,
  config: SpringPhysicsConfig
): boolean {
  const restDelta = config.restDelta ?? 0.001;
  const restSpeed = config.restSpeed ?? 0.005;
  return (
    Math.abs(target - state.value) <= restDelta && Math.abs(state.velocity) <= restSpeed
  );
}

/**
 * Logarithmic iOS rubber-band resistance for pulling past valid bounds.
 */
export function applyRubberBand(
  offsetPx: number,
  dimensionPx = 120,
  coefficient = 0.55
): number {
  const abs = Math.abs(offsetPx);
  if (abs === 0) return 0;
  const dim = Math.max(24, dimensionPx);
  const damped = (abs * coefficient * dim) / (dim + coefficient * abs);
  return offsetPx < 0 ? -damped : damped;
}
