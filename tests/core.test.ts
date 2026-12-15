import { describe, expect, it } from 'vitest';
import { createRng, seedFromString } from '../src/sim/rng';
import { DEG, interp, wrapPi, wrap2Pi, knToMs, msToKn } from '../src/sim/units';
import { crossHorizontal, roundedToPort, toCourse, toWorld, createCourse } from '../src/sim/course';
import { VENUES } from '../src/data';

describe('rng', () => {
  it('repeats exactly for the same seed', () => {
    const a = createRng(42);
    const b = createRng(42);
    for (let i = 0; i < 1000; i++) expect(a.next()).toBe(b.next());
  });
  it('differs between seeds and stays in [0,1)', () => {
    const a = createRng(1);
    const b = createRng(2);
    let same = 0;
    for (let i = 0; i < 1000; i++) {
      const x = a.next();
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
      if (x === b.next()) same++;
    }
    expect(same).toBeLessThan(5);
  });
  it('hashes text seeds stably', () => {
    expect(seedFromString('garda')).toBe(seedFromString('garda'));
    expect(seedFromString('garda')).not.toBe(seedFromString('Garda'));
  });
});

describe('units', () => {
  it('wraps angles', () => {
    expect(wrapPi(3 * Math.PI)).toBeCloseTo(Math.PI);
    expect(wrapPi(-3 * Math.PI / 2)).toBeCloseTo(Math.PI / 2);
    expect(wrap2Pi(-Math.PI / 2)).toBeCloseTo(1.5 * Math.PI);
  });
  it('converts knots', () => {
    expect(msToKn(knToMs(12.3))).toBeCloseTo(12.3);
  });
  it('interpolates and clamps', () => {
    const t = [[0, 0], [10, 1], [20, 3]];
    expect(interp(t, 5)).toBeCloseTo(0.5);
    expect(interp(t, 15)).toBeCloseTo(2);
    expect(interp(t, -5)).toBe(0);
    expect(interp(t, 50)).toBe(3);
  });
});

describe('course geometry', () => {
  const course = createCourse(VENUES[0]!, 195 * DEG);
  it('world and course frames are inverse', () => {
    const w = toWorld(course, 123, -45);
    const c = toCourse(course, w.x, w.y);
    expect(c.x).toBeCloseTo(123);
    expect(c.y).toBeCloseTo(-45);
  });
  it('upwind in the course frame points at the wind source', () => {
    const w = toWorld(course, 0, 100);
    // Bearing of that point from origin should equal the TWD.
    const bearing = wrap2Pi(Math.atan2(w.x, w.y));
    expect(bearing / DEG).toBeCloseTo(195);
  });
  it('detects line crossings with direction and ends', () => {
    expect(crossHorizontal({ x: 0, y: -1 }, { x: 0, y: 1 }, 0, -10, 10)).toBe(1);
    expect(crossHorizontal({ x: 0, y: 1 }, { x: 0, y: -1 }, 0, -10, 10)).toBe(-1);
    expect(crossHorizontal({ x: 20, y: -1 }, { x: 20, y: 1 }, 0, -10, 10)).toBe(0);
    expect(crossHorizontal({ x: 0, y: -2 }, { x: 0, y: -1 }, 0, -10, 10)).toBe(0);
  });
  it('accepts only port roundings over the top of the mark', () => {
    const m = { x: 0, y: 800 };
    expect(roundedToPort({ x: 3, y: 810 }, { x: -1, y: 811 }, m)).toBe(true);
    expect(roundedToPort({ x: -1, y: 810 }, { x: 3, y: 811 }, m)).toBe(false); // starboard rounding
    expect(roundedToPort({ x: 3, y: 790 }, { x: -1, y: 791 }, m)).toBe(false); // below the mark
  });
});
