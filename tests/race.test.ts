import { describe, expect, it } from 'vitest';
import { CLASSES, VENUES } from '../src/data';
import { createRace, stepRace } from '../src/sim/race';
import type { Race } from '../src/sim/race';
import { autopilot } from './autopilot';
import { toWorld } from '../src/sim/course';

const cls = CLASSES[0]!;
const venue = VENUES[0]!;

function sail(race: Race, maxSeconds: number): Race {
  const maxTicks = Math.round(maxSeconds * 60);
  for (let i = 0; i < maxTicks && race.state.phase !== 'finished'; i++) stepRace(race, autopilot(race));
  return race;
}

describe('race', () => {
  for (const twsKn of [8, 12, 18]) {
    it(`${twsKn} kn: the scripted helm starts, rounds the windward mark and finishes`, () => {
      const race = sail(createRace({ cls, venue, twsKn, seed: 7 }), 900);
      expect(race.state.started).toBe(true);
      expect(race.state.leg).toBe(1);
      expect(race.state.phase).toBe('finished');
      const elapsed = race.state.finishTime!;
      // 1.6 km of course at foiling speeds: a few minutes, not tens of minutes.
      expect(elapsed).toBeGreaterThan(60);
      expect(elapsed).toBeLessThan(600);
      expect(race.state.foilingTime / elapsed).toBeGreaterThan(0.6);
    }, 60000);
  }

  it('is deterministic: same seed and inputs give an identical race', () => {
    const a = sail(createRace({ cls, venue, twsKn: 12, seed: 99 }), 120);
    const b = sail(createRace({ cls, venue, twsKn: 12, seed: 99 }), 120);
    expect(JSON.stringify(a.state)).toBe(JSON.stringify(b.state));
  }, 60000);

  it('different seeds give different races', () => {
    const a = createRace({ cls, venue, twsKn: 12, seed: 1 });
    const b = createRace({ cls, venue, twsKn: 12, seed: 2 });
    expect(a.state.boat.x).not.toBe(b.state.boat.x);
  });

  it('a boat over the line at the gun is OCS, must dip back, then can start', () => {
    const race = createRace({ cls, venue, twsKn: 12, seed: 3 });
    const place = (cx: number, cy: number) => {
      const w = toWorld(race.course, cx, cy);
      race.state = { ...race.state, boat: { ...race.state.boat, x: w.x, y: w.y, u: 0 }, pos: { x: cx, y: cy } };
    };
    const tick = () => stepRace(race, { steer: 0, sheet: 0, ride: 0, autoTrim: true });
    // Jump to one tick before the gun, sitting 20 m above the line.
    race.state = { ...race.state, tick: Math.round(venue.course.startSequenceS * 60) - 1, t: -1 / 60 };
    place(0, 20);
    tick();
    expect(race.state.t).toBeGreaterThanOrEqual(0);
    expect(race.state.ocs).toBe(true);
    // Crossing upwards again while still OCS does not count.
    place(0, -1);
    tick();
    expect(race.state.ocs).toBe(false);
    expect(race.state.started).toBe(false);
    // Now a clean crossing from below starts the race.
    place(0, -0.01);
    race.state = { ...race.state, pos: { x: 0, y: -0.5 } };
    const w = toWorld(race.course, 0, 0.5);
    race.state = { ...race.state, boat: { ...race.state.boat, x: w.x, y: w.y } };
    // stepRace compares the previous cached pos (-0.5) with the new boat position (~0.5).
    tick();
    expect(race.state.started).toBe(true);
    expect(race.state.phase).toBe('racing');
  });

  it('crossing the line before the gun does not start the race', () => {
    const race = createRace({ cls, venue, twsKn: 12, seed: 5 });
    // Steer straight upwind-ish with the autopilot but only until the line, well before the gun.
    for (let i = 0; i < 60 * 30; i++) stepRace(race, autopilot(race));
    expect(race.state.t).toBeLessThan(0);
    expect(race.state.started).toBe(false);
  });
});
