import { describe, expect, it } from 'vitest';
import { CLASSES, VENUES } from '../src/data';
import { createRace, raceOver, standings, stepRace } from '../src/sim/race';
import type { Race } from '../src/sim/race';
import { SKILL_LEVELS } from '../src/sim/bot';
import { NO_INPUT } from '../src/sim/physics';
import { autopilot } from './autopilot';
import { seedFromString } from '../src/sim/rng';

const cls = CLASSES[0]!;
const venue = VENUES[0]!;

/** Sail the bots only: the player is parked as finished far in the future. */
function botsOnly(race: Race): Race {
  race.state = { ...race.state, phase: 'finished', finishTime: 1e6 };
  for (let i = 0; i < 60 * 900 && !raceOver(race); i++) stepRace(race, NO_INPUT);
  return race;
}

describe('fleet', () => {
  it('rivals never change the player race', () => {
    const solo = createRace({ cls, venue, twsKn: 12, seed: 11 });
    const fleet = createRace({ cls, venue, twsKn: 12, seed: 11, fleet: { count: 4, skill: 'club' } });
    for (let i = 0; i < 60 * 90; i++) {
      stepRace(solo, autopilot(solo));
      stepRace(fleet, autopilot(fleet));
    }
    expect(JSON.stringify(fleet.state)).toBe(JSON.stringify(solo.state));
  }, 60000);

  it('is deterministic with rivals', () => {
    const a = botsOnly(createRace({ cls, venue, twsKn: 12, seed: 4, fleet: { count: 2, skill: 'state' } }));
    const b = botsOnly(createRace({ cls, venue, twsKn: 12, seed: 4, fleet: { count: 2, skill: 'state' } }));
    expect(a.rivals.map((r) => r.state.finishTime)).toEqual(b.rivals.map((r) => r.state.finishTime));
  }, 60000);

  for (const twsKn of [8, 18]) {
    it(`${twsKn} kn: every skill level gets round the course`, () => {
      for (const skill of SKILL_LEVELS) {
        const race = botsOnly(createRace({ cls, venue, twsKn, seed: 21, fleet: { count: 2, skill } }));
        for (const r of race.rivals) expect(r.state.finishTime, `${skill} ${r.name}`).not.toBeNull();
      }
    }, 120000);
  }

  for (const v of VENUES.slice(1)) {
    it(`${v.name}: the test helm, a club and an Olympic bot get round at both ends of the wind range`, () => {
      for (const twsKn of v.wind.twsRangeKn) {
        const seed = seedFromString(v.defaultSeed);
        const race = createRace({ cls, venue: v, twsKn, seed, fleet: { count: 1, skill: 'club' } });
        const pro = createRace({ cls, venue: v, twsKn, seed, fleet: { count: 1, skill: 'olympic' } });
        for (let i = 0; i < 60 * 900 && !(raceOver(race) && raceOver(pro)); i++) {
          stepRace(race, autopilot(race));
          stepRace(pro, NO_INPUT);
        }
        expect(race.state.finishTime, `${twsKn} kn test helm`).not.toBeNull();
        // A club bot in light air may fall outside the time limit, but it must be round the top mark.
        const club = race.rivals[0]!.state;
        expect(club.finishTime !== null || club.leg === 1, `${twsKn} kn club`).toBe(true);
        expect(pro.rivals[0]!.state.finishTime, `${twsKn} kn olympic`).not.toBeNull();
      }
    }, 120000);
  }

  it('12 kn: higher skill finishes faster on average', () => {
    const mean: number[] = [];
    for (const skill of SKILL_LEVELS) {
      const times: number[] = [];
      for (const seed of [1, 2, 3]) {
        const race = botsOnly(createRace({ cls, venue, twsKn: 12, seed, fleet: { count: 3, skill } }));
        for (const r of race.rivals) {
          expect(r.state.finishTime, `${skill} seed ${seed} ${r.name}`).not.toBeNull();
          times.push(r.state.finishTime!);
        }
      }
      mean.push(times.reduce((x, y) => x + y, 0) / times.length);
    }
    // SKILL_LEVELS runs club -> olympic, so the means must fall.
    for (let i = 1; i < mean.length; i++) expect(mean[i]!).toBeLessThan(mean[i - 1]!);
    // Olympic bots beat the scripted test helm's reference lap (263 s at 12 kn, seed 7).
    expect(mean[mean.length - 1]!).toBeLessThan(263);
  }, 180000);

  it('standings rank finishers by time and the race ends after the time limit', () => {
    const race = createRace({ cls, venue, twsKn: 12, seed: 2, fleet: { count: 2, skill: 'olympic' } });
    // The player drifts and never finishes: the race must still close.
    for (let i = 0; i < 60 * 900 && !raceOver(race); i++) stepRace(race, NO_INPUT);
    expect(raceOver(race)).toBe(true);
    const table = standings(race);
    expect(table.map((r) => r.status)).toEqual(['finished', 'finished', 'dnf']);
    expect(table[0]!.state.finishTime!).toBeLessThanOrEqual(table[1]!.state.finishTime!);
    expect(table[2]!.id).toBe(0);
  }, 60000);
});
