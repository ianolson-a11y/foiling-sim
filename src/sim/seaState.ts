import type { Rng } from './rng';
import { G } from './units';

/**
 * Simple wave surface: a few long-crested components around the venue's peak period,
 * with seeded phases. The wand reads ride height against this local surface.
 * This is a feel model, not a spectral sea.
 */
export interface WaveComponent {
  amp: number;
  k: number; // wavenumber, rad/m
  omega: number; // rad/s
  dir: number; // direction of travel, radians clockwise from north
  phase: number;
}

export interface SeaState {
  components: WaveComponent[];
}

export function createSeaState(waveHeightM: number, periodS: number, travelDir: number, rng: Rng): SeaState {
  if (waveHeightM <= 0) return { components: [] };
  // Split significant height over three components so the sum of amplitudes is about Hs/2.
  const spec = [
    { ampFrac: 0.5, periodMul: 1.0, dirOff: 0 },
    { ampFrac: 0.3, periodMul: 0.8, dirOff: 0.35 },
    { ampFrac: 0.2, periodMul: 1.25, dirOff: -0.3 },
  ];
  const components = spec.map((c) => {
    const T = periodS * c.periodMul;
    const omega = (2 * Math.PI) / T;
    return {
      amp: (waveHeightM / 2) * c.ampFrac,
      omega,
      k: (omega * omega) / G, // deep-water dispersion
      dir: travelDir + c.dirOff,
      phase: rng.range(0, 2 * Math.PI),
    };
  });
  return { components };
}

export function surfaceElevation(sea: SeaState, x: number, y: number, t: number): number {
  let eta = 0;
  for (const c of sea.components) {
    const d = x * Math.sin(c.dir) + y * Math.cos(c.dir);
    eta += c.amp * Math.cos(c.k * d - c.omega * t + c.phase);
  }
  return eta;
}
