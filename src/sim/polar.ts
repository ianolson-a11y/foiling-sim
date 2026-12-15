/**
 * Steady-state polar from the physics itself: hold a fixed true wind angle on flat water,
 * let speed and ride height settle, and read the result. Used for laylines, the HUD target
 * speed, and tests that check the tuning against published bands.
 */
import type { BoatClass } from './schema';
import type { Environment, BoatState } from './physics';
import { initialBoat, stepBoat } from './physics';
import { steadyWind } from './wind';
import { DEG, clamp, knToMs, msToKn, wrapPi } from './units';

export const SIM_DT = 1 / 60;

export interface PolarPoint {
  twaDeg: number;
  bspKn: number;
  vmgKn: number;
  foiling: boolean;
}

export interface Polar {
  twsKn: number;
  points: PolarPoint[];
  bestUpwind: PolarPoint;
  bestDownwind: PolarPoint;
}

export interface SteadyOpts {
  rhoWater: number;
  rhoAir: number;
  /** Start already foiling at this speed (m/s). Use 0 to start from rest in the water. */
  launchSpeed?: number;
  seconds?: number;
}

export function steadyState(cls: BoatClass, twsKn: number, twaDeg: number, opts: SteadyOpts): PolarPoint {
  const twd = 0; // wind from north; heading = -TWA puts the wind on the starboard side
  const env: Environment = {
    rhoWater: opts.rhoWater,
    rhoAir: opts.rhoAir,
    wind: steadyWind(twsKn, twd),
    sea: { components: [] },
  };
  const launch = opts.launchSpeed ?? 0;
  const targetHeading = wrapPi(twd - twaDeg * DEG);
  let s: BoatState = initialBoat(cls, opts.rhoWater, 0, 0, targetHeading, launch);
  if (launch > 0) {
    s = { ...s, h: cls.flightControl.rideHeightDefaultM, flapCl: cls.flightControl.clNeutral };
  }
  const seconds = opts.seconds ?? 60;
  const steps = Math.round(seconds / SIM_DT);
  const avgFrom = steps - Math.round(10 / SIM_DT);
  let sumU = 0;
  let foilTicks = 0;
  let n = 0;
  for (let i = 0; i < steps; i++) {
    // Simple heading hold, so the result does not depend on steering feel.
    const err = wrapPi(targetHeading - s.heading);
    const steer = clamp(err * 4, -1, 1);
    const r = stepBoat(cls, env, s, { steer, sheet: 0, ride: 0, autoTrim: true }, i * SIM_DT, SIM_DT);
    s = r.state;
    if (i >= avgFrom) {
      sumU += s.u;
      if (r.diag.foiling) foilTicks++;
      n++;
    }
  }
  const bsp = sumU / n;
  return {
    twaDeg,
    bspKn: msToKn(bsp),
    vmgKn: msToKn(bsp * Math.cos(twaDeg * DEG)),
    foiling: foilTicks > n * 0.9,
  };
}

/** Best of a start from rest and a flying start: foiling boats have hysteresis around takeoff. */
export function bestSteadyState(cls: BoatClass, twsKn: number, twaDeg: number, opts: SteadyOpts): PolarPoint {
  const fromRest = steadyState(cls, twsKn, twaDeg, { ...opts, launchSpeed: 0 });
  const flying = steadyState(cls, twsKn, twaDeg, { ...opts, launchSpeed: knToMs(Math.max(10, twsKn)) });
  return flying.bspKn > fromRest.bspKn ? flying : fromRest;
}

export function computePolar(
  cls: BoatClass,
  twsKn: number,
  opts: SteadyOpts,
  twas: number[] = [35, 40, 45, 50, 55, 60, 70, 80, 90, 105, 120, 130, 140, 150, 160, 170],
): Polar {
  const points = twas.map((a) => bestSteadyState(cls, twsKn, a, opts));
  const up = points.filter((p) => p.twaDeg < 90);
  const down = points.filter((p) => p.twaDeg > 90);
  const bestUpwind = up.reduce((a, b) => (b.vmgKn > a.vmgKn ? b : a));
  const bestDownwind = down.reduce((a, b) => (b.vmgKn < a.vmgKn ? b : a));
  return { twsKn, points, bestUpwind, bestDownwind };
}
