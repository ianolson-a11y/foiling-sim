/**
 * Fleet tuning report: `npm run fleet` (TWS=18 npm run fleet for another wind; default 12 kn).
 * Skipped in the normal `npm test` run because it sails 90 boats.
 */
import { it } from 'vitest';
import { CLASSES, VENUES } from '../src/data';
import { createRace, stepRace, raceOver } from '../src/sim/race';
import { SKILL_LEVELS } from '../src/sim/bot';
import { NO_INPUT } from '../src/sim/physics';

const asked = import.meta.env.MODE === 'fleet';

it.runIf(asked)('fleet report', () => {
  const cls = CLASSES[0]!;
  const venue = VENUES[0]!;
  const tws = Number(process.env.TWS ?? 12);
  const seeds = [1, 2, 3, 4, 5, 6];
  const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / Math.max(a.length, 1);
  console.log(`${tws} kn, ${seeds.length} races of 5 boats per level`);
  console.log('level          finish avg (min-max)    start after gun avg (max)  foiling  OCS  DNF');
  for (const skill of SKILL_LEVELS) {
    const fins: number[] = [];
    const starts: number[] = [];
    const foil: number[] = [];
    let dnf = 0;
    let ocs = 0;
    for (const seed of seeds) {
      const race = createRace({ cls, venue, twsKn: tws, seed, fleet: { count: 5, skill } });
      // Park the player as finished far in the future so only the bots race.
      race.state = { ...race.state, phase: 'finished', finishTime: 1e6 };
      const st = race.rivals.map(() => NaN);
      const wasOcs = race.rivals.map(() => false);
      for (let i = 0; i < 60 * 900 && !raceOver(race); i++) {
        stepRace(race, NO_INPUT);
        race.rivals.forEach((r, k) => {
          if (r.state.started && Number.isNaN(st[k])) st[k] = r.state.t;
          if (r.state.ocs) wasOcs[k] = true;
        });
      }
      race.rivals.forEach((r, k) => {
        if (r.state.finishTime === null) dnf++;
        else {
          fins.push(r.state.finishTime);
          foil.push(r.state.foilingTime / r.state.finishTime);
        }
        if (!Number.isNaN(st[k])) starts.push(st[k]!);
        if (wasOcs[k]) ocs++;
      });
    }
    console.log(
      `${skill.padEnd(14)} ${avg(fins).toFixed(1).padStart(6)} s (${Math.min(...fins).toFixed(0)}-${Math.max(...fins).toFixed(0)})` +
        `       ${avg(starts).toFixed(1).padStart(5)} s (${Math.max(...starts).toFixed(1)})` +
        `             ${(100 * avg(foil)).toFixed(0)}%     ${ocs}    ${dnf}`,
    );
  }
}, 600000);
