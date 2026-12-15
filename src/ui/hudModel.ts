import type { Race } from '../sim/race';
import { nextTarget } from '../sim/race';
import { DEG, interp, msToKn } from '../sim/units';

export interface HudModel {
  t: number;
  phase: string;
  started: boolean;
  ocs: boolean;
  outOfBounds: boolean;
  finishTime: number | null;
  foilingPct: number;
  bspKn: number;
  targetKn: number;
  vmgKn: number;
  twsKn: number;
  twaDeg: number;
  awaDeg: number;
  awsKn: number;
  rideHeight: number;
  rideTarget: number;
  rideMax: number;
  foiling: boolean;
  depowerPct: number;
  boomDeg: number;
  alphaDeg: number;
  autoTrim: boolean;
  tack: 'Starboard' | 'Port';
  next: string;
  nextDistM: number;
  nextBearingDeg: number;
  bestUpTwa: number;
  bestDownTwa: number;
  forces: { label: string; n: number }[];
}

export function hudModel(race: Race, autoTrim: boolean): HudModel {
  const s = race.state;
  const d = s.diag;
  const twaDeg = d ? d.twa / DEG : 0;
  const table = race.polar.points.map((p) => [p.twaDeg, p.bspKn]);
  const target = nextTarget(race);
  const dx = target.pos.x - s.pos.x;
  const dy = target.pos.y - s.pos.y;
  const elapsed = s.started ? (s.finishTime ?? s.t) : 0;
  return {
    t: s.t,
    phase: s.phase,
    started: s.started,
    ocs: s.ocs,
    outOfBounds: s.outOfBounds,
    finishTime: s.finishTime,
    foilingPct: elapsed > 0 ? (100 * s.foilingTime) / elapsed : 0,
    bspKn: msToKn(s.boat.u),
    targetKn: interp(table, Math.abs(twaDeg)),
    vmgKn: d ? msToKn(d.vmg) : 0,
    twsKn: d ? msToKn(d.tws) : race.setup.twsKn,
    twaDeg,
    awaDeg: d ? d.awa / DEG : 0,
    awsKn: d ? msToKn(d.aws) : 0,
    rideHeight: d ? d.rideHeight : 0,
    rideTarget: s.boat.rideTarget,
    rideMax: race.setup.cls.foils.strutLengthM,
    foiling: d?.foiling ?? false,
    depowerPct: d ? Math.round(100 * (1 - d.depower)) : 0,
    boomDeg: s.boat.boom / DEG,
    alphaDeg: d ? d.alphaDeg : 0,
    autoTrim,
    tack: twaDeg >= 0 ? 'Starboard' : 'Port',
    next: target.name,
    nextDistM: Math.hypot(dx, dy),
    nextBearingDeg: (Math.atan2(dx, dy) / DEG + 360) % 360,
    bestUpTwa: race.polar.bestUpwind.twaDeg,
    bestDownTwa: race.polar.bestDownwind.twaDeg,
    forces: d
      ? [
          { label: 'Sail drive', n: d.drive },
          { label: 'Side force', n: d.side },
          { label: 'Foil lift', n: d.foilLift },
          { label: 'Hull buoyancy', n: d.buoyancy },
          { label: 'Weight', n: d.weight },
          { label: 'Drag: foil profile', n: d.drag.foilProfile },
          { label: 'Drag: foil induced', n: d.drag.foilInduced },
          { label: 'Drag: struts + spray', n: d.drag.strut },
          { label: 'Drag: side induced', n: d.drag.sideInduced },
          { label: 'Drag: hull', n: d.drag.hull },
          { label: 'Drag: turning', n: d.drag.turn },
        ]
      : [],
  };
}

export function fmtClock(sec: number): string {
  const neg = sec < 0;
  const a = Math.abs(sec);
  const m = Math.floor(a / 60);
  const s = Math.floor(a % 60);
  return `${neg ? '-' : ''}${m}:${s.toString().padStart(2, '0')}`;
}
