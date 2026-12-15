import { describe, expect, it } from 'vitest';
import { CLASSES } from '../src/data';
import { aeroForces, initialBoat, stepBoat, NO_INPUT } from '../src/sim/physics';
import type { BoatState, Environment } from '../src/sim/physics';
import { steadyState, bestSteadyState, computePolar, SIM_DT } from '../src/sim/polar';
import { steadyWind } from '../src/sim/wind';
import { DEG, knToMs, msToKn, wrapPi, clamp } from '../src/sim/units';

const cls = CLASSES[0]!;
const opts = { rhoWater: 1000, rhoAir: 1.2 };
const flatEnv = (twsKn: number): Environment => ({
  rhoWater: 1000,
  rhoAir: 1.2,
  wind: steadyWind(twsKn, 0),
  sea: { components: [] },
});

describe('aero', () => {
  it('beam reach drives forward with full power in light air', () => {
    // Apparent wind from starboard beam: air moving to port.
    const r = aeroForces(cls, 1.2, 0, -3, 70 * DEG);
    expect(r.drive).toBeGreaterThan(0);
    expect(r.depower).toBe(1);
    expect(r.side).toBeLessThan(0); // pushed to port, away from the wind
  });
  it('mirrors between tacks', () => {
    const a = aeroForces(cls, 1.2, -5, -3, 15 * DEG);
    const b = aeroForces(cls, 1.2, -5, 3, 15 * DEG);
    expect(a.drive).toBeCloseTo(b.drive);
    expect(a.side).toBeCloseTo(-b.side);
  });
  it('caps side force at righting moment over heeling arm', () => {
    const r = aeroForces(cls, 1.2, -12, -5, 10 * DEG);
    const cap = cls.stability.rightingMomentNm / cls.stability.heelingArmM;
    expect(r.depower).toBeLessThan(1);
    // Windage adds a little on top of the capped sail force.
    expect(Math.abs(r.side)).toBeLessThan(cap * 1.15);
  });
  it('gives no useful drive head to wind', () => {
    const r = aeroForces(cls, 1.2, -8, 0, 2 * DEG);
    expect(r.drive).toBeLessThanOrEqual(0);
  });
});

describe('flight', () => {
  const [lo, hi] = cls.targets.takeoffTwsKn;
  it(`stays in displacement below ${lo} kn true wind`, () => {
    const p = bestSteadyState(cls, lo - 1, 90, opts);
    expect(p.foiling).toBe(false);
  });
  it(`takes off from rest by ${hi} kn true wind on a reach`, () => {
    const p = steadyState(cls, hi, 90, { ...opts, launchSpeed: 0 });
    expect(p.foiling).toBe(true);
  });
  it('holds ride height near the wand setting when foiling', () => {
    let s: BoatState = initialBoat(cls, 1000, 0, 0, wrapPi(-70 * DEG), 0);
    const env = flatEnv(12);
    let diag = stepBoat(cls, env, s, NO_INPUT, 0, SIM_DT).diag;
    for (let i = 0; i < 60 / SIM_DT; i++) {
      const err = wrapPi(-70 * DEG - s.heading);
      const r = stepBoat(cls, env, s, { ...NO_INPUT, steer: clamp(err * 4, -1, 1) }, i * SIM_DT, SIM_DT);
      s = r.state;
      diag = r.diag;
    }
    expect(diag.foiling).toBe(true);
    expect(Math.abs(diag.rideHeight - s.rideTarget)).toBeLessThan(0.3);
    expect(Math.abs(s.vz)).toBeLessThan(0.05);
  });
  it('raising the wand setting raises the boat', () => {
    const run = (ride: number) => {
      let s: BoatState = { ...initialBoat(cls, 1000, 0, 0, wrapPi(-90 * DEG), 8), h: 0.5 };
      const env = flatEnv(12);
      let h = 0;
      for (let i = 0; i < 30 / SIM_DT; i++) {
        const r = stepBoat(cls, env, s, { ...NO_INPUT, ride: i < 120 ? ride : 0 }, i * SIM_DT, SIM_DT);
        s = r.state;
        h = r.diag.rideHeight;
      }
      return h;
    };
    expect(run(1)).toBeGreaterThan(run(-1) + 0.1);
  });
});

describe('polar against target bands', () => {
  for (const target of cls.targets.polar) {
    it(`${target.twsKn} kn: upwind and downwind boat speed inside the published bands`, () => {
      const p = computePolar(cls, target.twsKn, opts);
      const [ul, uh] = target.upwindBspKn;
      const [dl, dh] = target.downwindBspKn;
      expect(p.bestUpwind.bspKn).toBeGreaterThanOrEqual(ul);
      expect(p.bestUpwind.bspKn).toBeLessThanOrEqual(uh);
      expect(p.bestDownwind.bspKn).toBeGreaterThanOrEqual(dl);
      expect(p.bestDownwind.bspKn).toBeLessThanOrEqual(dh);
      expect(p.bestUpwind.twaDeg).toBeGreaterThanOrEqual(35);
      expect(p.bestUpwind.twaDeg).toBeLessThanOrEqual(60);
      expect(p.bestDownwind.twaDeg).toBeGreaterThanOrEqual(110);
      expect(p.bestDownwind.twaDeg).toBeLessThanOrEqual(160);
    });
  }
  it('is faster in more wind', () => {
    const a = steadyState(cls, 10, 90, { ...opts, launchSpeed: knToMs(12) });
    const b = steadyState(cls, 16, 90, { ...opts, launchSpeed: knToMs(16) });
    expect(b.bspKn).toBeGreaterThan(a.bspKn);
  });
});

describe('manoeuvres', () => {
  it('a tack costs speed', () => {
    const env = flatEnv(12);
    let s: BoatState = { ...initialBoat(cls, 1000, 0, 0, wrapPi(-45 * DEG), knToMs(14)), h: 0.6 };
    const hold = (target: number, seconds: number, t0: number) => {
      let minU = Infinity;
      for (let i = 0; i < seconds / SIM_DT; i++) {
        const err = wrapPi(target - s.heading);
        s = stepBoat(cls, env, s, { ...NO_INPUT, steer: clamp(err * 3, -1, 1) }, t0 + i * SIM_DT, SIM_DT).state;
        minU = Math.min(minU, s.u);
      }
      return minU;
    };
    hold(-45 * DEG, 30, 0);
    const before = s.u;
    const minDuring = hold(45 * DEG, 6, 30);
    expect(msToKn(minDuring)).toBeLessThan(msToKn(before) * 0.8);
  });
  it('turn rate is limited by speed and the class maximum', () => {
    const env = flatEnv(12);
    let s: BoatState = { ...initialBoat(cls, 1000, 0, 0, wrapPi(-90 * DEG), knToMs(15)), h: 0.6 };
    for (let i = 0; i < 60; i++) s = stepBoat(cls, env, s, { ...NO_INPUT, steer: 1 }, i * SIM_DT, SIM_DT).state;
    expect(s.yawRate).toBeLessThanOrEqual(cls.steering.maxYawRateDegS * DEG + 1e-9);
    expect(s.yawRate).toBeGreaterThan(0.5 * cls.steering.maxYawRateDegS * DEG);
  });
});
