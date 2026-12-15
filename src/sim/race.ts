/**
 * Race: setup -> deterministic state, advanced by fixed ticks with recorded inputs.
 * Rendering and UI read RaceState; they never change it.
 */
import type { BoatClass, Venue } from './schema';
import type { BoatInput, BoatState, Diagnostics, Environment } from './physics';
import { initialBoat, stepBoat } from './physics';
import { createRng } from './rng';
import { createSeaState } from './seaState';
import { steadyWind } from './wind';
import type { Course, Vec } from './course';
import { createCourse, crossHorizontal, insideBounds, roundedToPort, toCourse, toWorld } from './course';
import { SIM_DT, computePolar } from './polar';
import type { Polar } from './polar';
import { DEG, clamp, wrapPi } from './units';

export { SIM_DT };

export interface RaceSetup {
  cls: BoatClass;
  venue: Venue;
  twsKn: number;
  seed: number;
}

export type Phase = 'prestart' | 'racing' | 'finished';

export interface RaceState {
  tick: number;
  /** Seconds relative to the starting signal. Negative before the gun. */
  t: number;
  phase: Phase;
  boat: BoatState;
  diag: Diagnostics | null;
  /** Course-frame position, cached for render and rules. */
  pos: Vec;
  started: boolean;
  /** Above the line at the gun and not yet returned. */
  ocs: boolean;
  /** 0 = to the windward mark, 1 = to the finish. */
  leg: number;
  finishTime: number | null;
  outOfBounds: boolean;
  /** Time spent foiling since the start, seconds. */
  foilingTime: number;
}

export interface Race {
  setup: RaceSetup;
  env: Environment;
  course: Course;
  polar: Polar;
  state: RaceState;
}

/** Wave height grows with wind relative to the venue's default; a feel scaling, not a sea model. */
function waveHeightFor(venue: Venue, twsKn: number): number {
  const ratio = twsKn / venue.wind.defaultTwsKn;
  return venue.seaState.waveHeightM * clamp(ratio * ratio, 0.2, 2);
}

export function createRace(setup: RaceSetup): Race {
  const { cls, venue, twsKn, seed } = setup;
  const rng = createRng(seed);
  const axis = venue.wind.twdDeg * DEG;
  const env: Environment = {
    rhoWater: venue.waterDensityKgM3,
    rhoAir: venue.airDensityKgM3,
    wind: steadyWind(twsKn, venue.wind.twdDeg),
    sea: createSeaState(waveHeightFor(venue, twsKn), venue.seaState.wavePeriodS, axis + Math.PI, rng),
  };
  const course = createCourse(venue, axis);
  const polar = computePolar(cls, twsKn, { rhoWater: env.rhoWater, rhoAir: env.rhoAir });

  // Start below the line on starboard tack, on a close reach, with a seeded small offset.
  const startCx = rng.range(-40, 40);
  const startCy = -180 + rng.range(-20, 20);
  const w = toWorld(course, startCx, startCy);
  // Starboard tack, wind 100 degrees off the starboard bow: heading = axis - 100 degrees.
  const heading = wrapPi(axis - 100 * DEG);
  const boat = initialBoat(cls, env.rhoWater, w.x, w.y, heading, 1.5);
  const state: RaceState = {
    tick: 0,
    t: -venue.course.startSequenceS,
    phase: 'prestart',
    boat,
    diag: null,
    pos: toCourse(course, w.x, w.y),
    started: false,
    ocs: false,
    leg: 0,
    finishTime: null,
    outOfBounds: false,
    foilingTime: 0,
  };
  return { setup, env, course, polar, state };
}

export function stepRace(race: Race, input: BoatInput): RaceState {
  const { setup, env, course } = race;
  const s = race.state;
  if (s.phase === 'finished') return s;

  const simT = s.tick * SIM_DT;
  const { state: boat, diag } = stepBoat(setup.cls, env, s.boat, input, simT, SIM_DT);
  const prev = s.pos;
  const pos = toCourse(course, boat.x, boat.y);
  const tickNext = s.tick + 1;
  const t = -setup.venue.course.startSequenceS + tickNext * SIM_DT;
  const gunJustFired = s.t < 0 && t >= 0;

  let phase: Phase = s.phase;
  let { started, ocs, leg, finishTime, foilingTime } = s;
  const lineX0 = course.pin.x;
  const lineX1 = course.committee.x;

  if (gunJustFired && pos.y > 0) ocs = true;

  if (t >= 0 && !started) {
    if (ocs) {
      // Must return to the pre-start side, around the ends or through the line.
      if (pos.y < 0) ocs = false;
    } else if (crossHorizontal(prev, pos, 0, lineX0, lineX1) === 1) {
      started = true;
      phase = 'racing';
    }
  }

  if (started && leg === 0 && roundedToPort(prev, pos, course.windward)) leg = 1;

  if (started && leg === 1 && crossHorizontal(prev, pos, 0, lineX0, lineX1) === -1) {
    phase = 'finished';
    finishTime = t;
  }

  if (started && diag.foiling) foilingTime += SIM_DT;

  const next: RaceState = {
    tick: tickNext,
    t,
    phase,
    boat,
    diag,
    pos,
    started,
    ocs,
    leg,
    finishTime,
    outOfBounds: !insideBounds(course, pos),
    foilingTime,
  };
  race.state = next;
  return next;
}

/** Next target for the HUD: the windward mark, or the middle of the finish line. */
export function nextTarget(race: Race): { name: string; pos: Vec } {
  const s = race.state;
  if (!s.started) return { name: s.ocs ? 'Return below the line' : 'Start line', pos: { x: 0, y: 0 } };
  if (s.leg === 0) return { name: 'Windward mark (leave to port)', pos: race.course.windward };
  return { name: 'Finish line', pos: { x: 0, y: 0 } };
}
