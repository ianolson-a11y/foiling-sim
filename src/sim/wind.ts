import { DEG, knToMs } from './units';

/**
 * Wind field interface. Week 1 ships only a steady field; phase 2 adds oscillation layers,
 * gust fields and historical import behind the same interface.
 */
export interface WindSample {
  /** True wind speed, m/s. */
  tws: number;
  /** True wind direction the wind comes FROM, radians clockwise from north. */
  twd: number;
}

export interface WindField {
  sample(x: number, y: number, t: number): WindSample;
}

export function steadyWind(twsKn: number, twdDeg: number): WindField {
  const s: WindSample = { tws: knToMs(twsKn), twd: twdDeg * DEG };
  return { sample: () => s };
}

/** Velocity vector of the air (where it moves TO), world frame, x east and y north. */
export function windVelocity(w: WindSample): { x: number; y: number } {
  return { x: -w.tws * Math.sin(w.twd), y: -w.tws * Math.cos(w.twd) };
}
