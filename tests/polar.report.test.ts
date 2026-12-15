import { test } from 'vitest';
import moth from '../src/data/classes/moth.json';
import { parseClass } from '../src/sim/schema';
import { computePolar, bestSteadyState } from '../src/sim/polar';

// Not an assertion test: prints the polar so tuning changes can be eyeballed. Run with `npm run polar`.
test('print Moth polar', () => {
  const cls = parseClass(moth);
  const opts = { rhoWater: 1000, rhoAir: 1.2 };
  for (const tws of [5, 6, 7, 8, 10, 12, 15, 18, 22]) {
    const p = computePolar(cls, tws, opts);
    const row = p.points.map((pt) => `${pt.twaDeg}:${pt.bspKn.toFixed(1)}${pt.foiling ? 'F' : 'd'}`).join(' ');
    console.log(
      `TWS ${tws}: up ${p.bestUpwind.twaDeg} ${p.bestUpwind.bspKn.toFixed(1)}kn vmg ${p.bestUpwind.vmgKn.toFixed(1)} | down ${p.bestDownwind.twaDeg} ${p.bestDownwind.bspKn.toFixed(1)}kn vmg ${p.bestDownwind.vmgKn.toFixed(1)}\n  ${row}`,
    );
  }
  for (const tws of [5, 6, 7, 8]) {
    const r = bestSteadyState(cls, tws, 90, { ...opts, launchSpeed: 0 });
    const rest = r;
    console.log(`from rest TWS ${tws} TWA 90: ${rest.bspKn.toFixed(1)} ${rest.foiling ? 'foiling' : 'displ'}`);
  }
}, 120000);
