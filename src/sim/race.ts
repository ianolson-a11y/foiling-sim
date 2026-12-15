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
import type { Bot, SkillLevel } from './bot';
import { createBot, botInput } from './bot';

export { SIM_DT };

export interface RaceSetup {
  cls: BoatClass;
  venue: Venue;
  twsKn: number;
  seed: number;
  /** Game-sailed boats. Omitted or count 0 means a solo race (the tests use this). */
  fleet?: FleetSetup;
}

export interface FleetSetup {
  count: number;
  skill: SkillLevel;
}

/** A boat sailed by the game. Its RaceState follows the same rules as the player's. */
export interface Rival {
  id: number;
  name: string;
  color: string;
  skill: SkillLevel;
  state: RaceState;
  bot: Bot;
}

/** Boats still racing this long after the first boat finishes are scored DNF. */
export const TIME_LIMIT_AFTER_FIRST_S = 240;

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
  /** The player's boat. */
  state: RaceState;
  rivals: Rival[];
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

  const state = startState(setup, course, env, rng.range(-40, 40), -180 + rng.range(-20, 20));

  // Rivals draw from their own stream, so adding boats never changes the player's race.
  const rivals: Rival[] = [];
  const fleet = setup.fleet;
  if (fleet && fleet.count > 0) {
    const frng = createRng((seed ^ 0x9e3779b9) >>> 0);
    for (let i = 0; i < fleet.count; i++) {
      const id = i + 1;
      // Spread the fleet along the reaching lane below the line, clear of the player.
      const cx = -60 + 120 * ((i + 0.5) / fleet.count) + frng.range(-15, 15);
      const cy = -180 - 30 * (i % 2 === 0 ? 1 : -1) + frng.range(-10, 10);
      rivals.push({
        id,
        name: RIVAL_NAMES[i % RIVAL_NAMES.length]!,
        color: RIVAL_COLORS[i % RIVAL_COLORS.length]!,
        skill: fleet.skill,
        state: startState(setup, course, env, cx, cy),
        bot: createBot(fleet.skill, (frng.next() * 4294967296) >>> 0),
      });
    }
  }
  return { setup, env, course, polar, state, rivals };
}

export const RIVAL_NAMES = ['Aurora', 'Bora', 'Mistral', 'Pampero', 'Sirocco', 'Zonda', 'Levante', 'Tramontana'];
export const RIVAL_COLORS = ['#ffd23f', '#7be08a', '#c792ff', '#ff9f43', '#5ad1ff', '#ff7eb6', '#e0e0e0', '#9fd356'];
export const PLAYER_COLOR = '#ff5a5f';

function startState(setup: RaceSetup, course: Course, env: Environment, startCx: number, startCy: number): RaceState {
  // Start below the line on starboard tack, on a close reach.
  const axis = course.axis;
  const w = toWorld(course, startCx, startCy);
  // Starboard tack, wind 100 degrees off the starboard bow: heading = axis - 100 degrees.
  const heading = wrapPi(axis - 100 * DEG);
  const boat = initialBoat(setup.cls, env.rhoWater, w.x, w.y, heading, 1.5);
  return {
    tick: 0,
    t: -setup.venue.course.startSequenceS,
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
}

/**
 * Advance the race one tick: the player's boat with the given input, every rival with its bot.
 * A finished boat stops; the race keeps running until raceOver says everyone is done.
 */
export function stepRace(race: Race, input: BoatInput): RaceState {
  const limit = timeLimit(race);
  if (race.state.phase !== 'finished' && !(limit !== null && race.state.t > limit)) race.state = advance(race, race.state, input);
  for (const r of race.rivals) {
    if (r.state.phase === 'finished') continue;
    if (limit !== null && r.state.t > limit) continue;
    r.state = advance(race, r.state, botInput(race, r.state, r.bot));
  }
  return race.state;
}

/** Race time after which unfinished boats are DNF, or null before anyone has finished. */
export function timeLimit(race: Race): number | null {
  let first = Infinity;
  for (const s of [race.state, ...race.rivals.map((r) => r.state)]) if (s.finishTime !== null) first = Math.min(first, s.finishTime);
  return first === Infinity ? null : first + TIME_LIMIT_AFTER_FIRST_S;
}

/** True once every boat, the player's included, has finished or run out of time. */
export function raceOver(race: Race): boolean {
  const limit = timeLimit(race);
  if (limit === null) return false;
  return [race.state, ...race.rivals.map((r) => r.state)].every((s) => s.phase === 'finished' || s.t > limit);
}

/** One boat, one tick. Pure apart from reading the shared environment. */
function advance(race: Race, s: RaceState, input: BoatInput): RaceState {
  const { setup, env, course } = race;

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
  return next;
}

/** Next target for the HUD: the windward mark, or the middle of the finish line. */
export function nextTarget(race: Race, s: RaceState = race.state): { name: string; pos: Vec } {
  if (!s.started) return { name: s.ocs ? 'Return below the line' : 'Start line', pos: { x: 0, y: 0 } };
  if (s.leg === 0) return { name: 'Windward mark (leave to port)', pos: race.course.windward };
  return { name: 'Finish line', pos: { x: 0, y: 0 } };
}

export interface Standing {
  /** 0 for the player, otherwise the rival's id. */
  id: number;
  name: string;
  color: string;
  state: RaceState;
  status: 'finished' | 'racing' | 'prestart' | 'dnf';
}

/**
 * Current order of the fleet: finishers by time, then boats on the course by leg and distance
 * to their next mark, then boats yet to start, then DNFs.
 */
export function standings(race: Race): Standing[] {
  const limit = timeLimit(race);
  const all: Standing[] = [
    { id: 0, name: 'You', color: PLAYER_COLOR, state: race.state, status: statusOf(race.state, limit) },
    ...race.rivals.map((r) => ({ id: r.id, name: r.name, color: r.color, state: r.state, status: statusOf(r.state, limit) })),
  ];
  const rank = { finished: 0, racing: 1, prestart: 2, dnf: 3 } as const;
  const progress = (s: RaceState): number => {
    const t = nextTarget(race, s).pos;
    return s.leg * 1e5 - Math.hypot(t.x - s.pos.x, t.y - s.pos.y);
  };
  return all.sort((a, b) => {
    if (a.status !== b.status) return rank[a.status] - rank[b.status];
    if (a.status === 'finished') return a.state.finishTime! - b.state.finishTime!;
    if (a.status === 'racing') return progress(b.state) - progress(a.state);
    return a.id - b.id;
  });
}

function statusOf(s: RaceState, limit: number | null): Standing['status'] {
  if (s.phase === 'finished') return 'finished';
  if (limit !== null && s.t > limit) return 'dnf';
  return s.started ? 'racing' : 'prestart';
}
