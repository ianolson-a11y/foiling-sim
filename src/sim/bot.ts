/**
 * Game-sailed rivals. A bot reads only what a sailor could see (its own RaceState, the course,
 * the boat's polar) and returns the same BoatInput a player produces, so it obeys the same
 * physics and rules. Skill changes the quality of the sailing, never the boat.
 *
 * Where skill shows up:
 * - Start: how late the bot crosses after the gun, and how well it judges time to the line.
 * - Angles: a per-board error in the target TWA, plus helm wobble that costs turning drag.
 * - Laylines: overstanding or tacking short, which adds distance and extra manoeuvres.
 * - Trim: lapses where the sheet drifts off the best setting for a few seconds.
 * - Flight: how readily the bot puts the bow down to relaunch after a touchdown.
 *
 * Pure and deterministic: all randomness comes from the bot's own seeded stream.
 */
import type { BoatInput } from './physics';
import type { Race, RaceState } from './race';
import { SIM_DT } from './polar';
import type { Rng } from './rng';
import { createRng } from './rng';
import { DEG, clamp, interp, knToMs, wrapPi } from './units';

export const SKILL_LEVELS = ['club', 'state', 'national', 'international', 'olympic'] as const;
export type SkillLevel = (typeof SKILL_LEVELS)[number];

export interface SkillProfile {
  label: string;
  blurb: string;
  /** Aimed crossing time after the gun, seconds: mean and spread. */
  startLateS: [number, number];
  /** Error in the time-to-line estimate, as a fraction of the estimate (spread). */
  startJudgement: number;
  /** Spread of the per-board error in the target TWA, degrees. */
  angleSdDeg: number;
  /** Helm wobble amplitude, degrees, and its correlation time, seconds. */
  wobbleDeg: number;
  wobbleTauS: number;
  /** Spread of the layline call, degrees. Positive overstands, negative tacks short. */
  laylineSdDeg: number;
  /** Proportional helm gain: heading error (rad) to tiller. */
  helmGain: number;
  /** Trim lapses: how often (per minute), how far off (degrees of boom) and how long (s). */
  lapsePerMin: number;
  lapseDeg: number;
  lapseS: number;
  /** Boat speed (kn) the sailor waits for before bearing away again after a touchdown downwind. */
  relaunchDownKn: number;
  /** Boat speed (kn) the sailor waits for before heading up again after a touchdown upwind. */
  relaunchUpKn: number;
}

export const SKILLS: Record<SkillLevel, SkillProfile> = {
  club: {
    label: 'Club',
    blurb: 'Late, conservative starts, wanders off the angles, misjudges laylines.',
    startLateS: [9, 4],
    startJudgement: 0.2,
    angleSdDeg: 6,
    wobbleDeg: 4.5,
    wobbleTauS: 2.5,
    laylineSdDeg: 12,
    helmGain: 2,
    lapsePerMin: 2,
    lapseDeg: 16,
    lapseS: 12,
    relaunchDownKn: 9.5,
    relaunchUpKn: 8,
  },
  state: {
    label: 'State',
    blurb: 'Solid boat handling, starts a few seconds late, loose on laylines.',
    startLateS: [5, 2.5],
    startJudgement: 0.12,
    angleSdDeg: 4.5,
    wobbleDeg: 3,
    wobbleTauS: 2.5,
    laylineSdDeg: 8,
    helmGain: 2.3,
    lapsePerMin: 1.4,
    lapseDeg: 12,
    lapseS: 10,
    relaunchDownKn: 10,
    relaunchUpKn: 8.5,
  },
  national: {
    label: 'National',
    blurb: 'Good starts and angles, the odd layline error or trim lapse.',
    startLateS: [2.5, 1.5],
    startJudgement: 0.07,
    angleSdDeg: 3,
    wobbleDeg: 2,
    wobbleTauS: 3,
    laylineSdDeg: 5,
    helmGain: 2.6,
    lapsePerMin: 0.8,
    lapseDeg: 9,
    lapseS: 8,
    relaunchDownKn: 10.5,
    relaunchUpKn: 9,
  },
  international: {
    label: 'International',
    blurb: 'Hits the line within a second or two, tight angles, rare mistakes.',
    startLateS: [1.2, 0.8],
    startJudgement: 0.04,
    angleSdDeg: 1.5,
    wobbleDeg: 1.2,
    wobbleTauS: 3,
    laylineSdDeg: 3,
    helmGain: 2.8,
    lapsePerMin: 0.4,
    lapseDeg: 6,
    lapseS: 6,
    relaunchDownKn: 11,
    relaunchUpKn: 9,
  },
  olympic: {
    label: 'Olympic',
    blurb: 'On the line at the gun at full speed, on the numbers, laylines to the metre.',
    startLateS: [0.4, 0.3],
    startJudgement: 0.015,
    angleSdDeg: 0.5,
    wobbleDeg: 0.5,
    wobbleTauS: 3,
    laylineSdDeg: 1.5,
    helmGain: 3,
    lapsePerMin: 0,
    lapseDeg: 0,
    lapseS: 0,
    relaunchDownKn: 11,
    relaunchUpKn: 9,
  },
};

export interface Bot {
  skill: SkillLevel;
  rng: Rng;
  /** Burning time below the line on a reach before heading up for the start. */
  burning: boolean;
  /** Chosen crossing point on the start line, course-frame x. */
  startX: number;
  /** Aimed crossing time after the gun, seconds. */
  late: number;
  /** Multiplier on the bot's own time-to-line estimate (1 = perfect judgement). */
  judge: number;
  /** Current board: -1 starboard (heading left of the wind), +1 port. 0 before the first board. */
  board: number;
  leg: number;
  angleErr: number; // rad, added to the target TWA on this board
  layErr: number; // rad, added to the layline threshold on this board
  wobble: number; // rad
  lapseTicks: number;
  lapseSheetTicks: number;
  lapseDir: number;
}

function gauss(rng: Rng): number {
  const u = Math.max(rng.next(), 1e-12);
  const v = rng.next();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export function createBot(skill: SkillLevel, seed: number): Bot {
  const p = SKILLS[skill];
  const rng = createRng(seed);
  const bot: Bot = {
    skill,
    rng,
    burning: false,
    startX: rng.range(-55, 55),
    late: Math.max(0.1, p.startLateS[0] + p.startLateS[1] * gauss(rng)),
    judge: 1 + p.startJudgement * gauss(rng),
    board: 0,
    leg: -1,
    angleErr: 0,
    layErr: 0,
    wobble: 0,
    lapseTicks: 0,
    lapseSheetTicks: 0,
    lapseDir: 1,
  };
  return bot;
}

function newBoard(bot: Bot, board: number, leg: number): void {
  const p = SKILLS[bot.skill];
  bot.board = board;
  bot.leg = leg;
  bot.angleErr = p.angleSdDeg * DEG * gauss(bot.rng);
  bot.layErr = p.laylineSdDeg * DEG * gauss(bot.rng);
  bot.lapseTicks = 0;
}

/** How far out to either side the bot will sail before tacking back, metres. */
function sideLimit(race: Race): number {
  return Math.min(250, 0.6 * race.course.bounds.maxX);
}

/** Polar boat speed at a true wind angle, m/s. */
function polarSpeed(race: Race, twaRad: number): number {
  const table = race.polar.points.map((q) => [q.twaDeg, q.bspKn] as [number, number]);
  return knToMs(interp(table, Math.abs(twaRad) / DEG));
}

/**
 * Course-frame heading the bot wants before it has started. Time on distance: it beats towards
 * its chosen spot on the line, and whenever it judges it has time in hand it bears away to a
 * reach on the same board to burn it, then heads back up.
 */
function prestartHeading(race: Race, s: RaceState, bot: Bot, hdgC: number): number {
  // Above the line without a start (early, or crossed outside the ends): get back below it.
  if (s.pos.y > -2) return Math.atan2(bot.startX - s.pos.x, -25 - s.pos.y);
  const up = race.polar.bestUpwind.twaDeg * DEG;
  const depth = Math.max(-s.pos.y, 0);
  const vmg = Math.max(polarSpeed(race, up) * Math.cos(up), 1);
  const line = race.course;
  const b = Math.atan2(bot.startX - s.pos.x, 2 - s.pos.y);
  let side = hdgC < 0 ? -1 : 1;
  // Already fetching the line on this board: stay on it. Otherwise tack on the layline to the spot.
  const fetches = (sd: number) => {
    const x = s.pos.x + sd * depth * Math.tan(up);
    return x > line.pin.x + 5 && x < line.committee.x - 5;
  };
  if (!fetches(side)) {
    if (side < 0 && b >= up) side = 1;
    else if (side > 0 && b <= -up) side = -1;
  }
  // Time to the line: the beat itself, a tack if this board does not fetch, and the time to
  // build back up to speed from a reach or a luff.
  const tackS = fetches(side) ? 0 : 4;
  const vUp = polarSpeed(race, up);
  const accelS = Math.max(0, (vUp - s.boat.u) / 1.5);
  const tLine = (depth / vmg + tackS + accelS * 0.5) * bot.judge;
  const spare = -s.t + bot.late - tLine;
  // Close to the line, check the plan against the boat's actual speed: never arrive early.
  const vNow = Math.max(s.boat.u * Math.cos(up), 0.5);
  if (depth < 40 && depth / vNow < -s.t - 0.2) bot.burning = true;
  else if (bot.burning) {
    if (spare < 0) bot.burning = false;
  } else if (spare > 1.5) {
    bot.burning = true;
  }
  return side * (bot.burning ? 100 * DEG : up);
}

/** The bot's helm for one tick. Mutates only the bot's own memory. */
export function botInput(race: Race, s: RaceState, bot: Bot): BoatInput {
  const prof = SKILLS[bot.skill];
  const rng = bot.rng;
  const axis = race.course.axis;
  const p = s.pos;
  const hdgC = wrapPi(s.boat.heading - axis);
  const up = race.polar.bestUpwind.twaDeg * DEG;
  const down = race.polar.bestDownwind.twaDeg * DEG;
  const onStarboard = hdgC < 0;
  const bearingTo = (x: number, y: number) => Math.atan2(x - p.x, y - p.y);
  const legNow = s.started ? s.leg : -1;
  if (legNow !== bot.leg) newBoard(bot, onStarboard ? -1 : 1, legNow);

  let want: number;
  let clean = true; // steady sailing on a board, not manoeuvring

  if (!s.started && s.ocs) {
    want = Math.PI; // dip back below the line
    clean = false;
  } else if (!s.started) {
    want = prestartHeading(race, s, bot, hdgC);
    clean = false;
  } else if (s.leg === 0) {
    const wm = race.course.windward;
    const upA = up + bot.angleErr;
    const nearTop = p.x > wm.x && p.y > wm.y - 25 && Math.hypot(p.x - wm.x, p.y - wm.y) < 60;
    if (nearTop) {
      want = bearingTo(wm.x - 20, wm.y + 15);
      clean = false;
    } else if (p.y > wm.y - 10) {
      // Overstood above the mark: come back down to its right-hand side and round from there.
      want = bearingTo(wm.x + 25, wm.y - 10);
      clean = false;
    } else {
      const b = bearingTo(wm.x + 20, wm.y - 10);
      const lay = up + bot.layErr;
      const edge = sideLimit(race);
      if (onStarboard) want = b >= lay || p.x < -edge ? upA : -upA;
      else want = b <= -lay || p.x > edge ? -upA : upA;
    }
  } else {
    const downA = clamp(down + bot.angleErr, 100 * DEG, 175 * DEG);
    const o = wrapPi(bearingTo(0, -10) - Math.PI);
    const lay = Math.PI - down + bot.layErr;
    const reach = Math.PI - downA; // finish angle from dead downwind that this gybe lays
    if (onStarboard) want = o <= -lay ? downA : -downA;
    else want = o >= lay ? -downA : downA;
    // Below the layline of the gybe it is on (far out to one side): head straight for the line.
    if (Math.sign(want) > 0 && o < -reach) want = bearingTo(0, -10);
    else if (Math.sign(want) < 0 && o > reach) want = bearingTo(0, -10);
  }

  // A new board after a tack or gybe: fresh angle and layline judgement.
  const wantBoard = want < 0 ? -1 : 1;
  if (s.started && wantBoard !== bot.board && Math.sign(hdgC) === wantBoard) newBoard(bot, wantBoard, legNow);

  // Relaunch after a touchdown, as in the test helm but with skill-dependent patience.
  if (s.started && s.diag) {
    const side = want < 0 ? -1 : 1;
    const a = Math.abs(want);
    if ((!s.diag.foiling || s.boat.u < knToMs(prof.relaunchDownKn)) && a > 100 * DEG) {
      want = side * 95 * DEG;
      clean = false;
    } else if ((!s.diag.foiling || s.boat.u < knToMs(prof.relaunchUpKn)) && a < 60 * DEG) {
      want = side * 60 * DEG;
      clean = false;
    }
  }

  // Helm wobble: an Ornstein-Uhlenbeck drift around the intended heading.
  const tau = prof.wobbleTauS;
  bot.wobble += (-bot.wobble / tau) * SIM_DT + prof.wobbleDeg * DEG * Math.sqrt((2 * SIM_DT) / tau) * gauss(rng);
  const err = wrapPi(want + bot.wobble - hdgC);
  if (Math.abs(err) > 20 * DEG) clean = false;

  // Trim lapses on steady boards only. Auto trim stands in for a sailor on the numbers.
  let autoTrim = true;
  let sheet = 0;
  if (bot.lapseTicks > 0) {
    if (!clean) {
      bot.lapseTicks = 0;
    } else {
      bot.lapseTicks--;
      autoTrim = false;
      if (bot.lapseSheetTicks > 0) {
        bot.lapseSheetTicks--;
        sheet = bot.lapseDir;
      }
    }
  } else if (clean && s.started && prof.lapsePerMin > 0 && rng.next() < (prof.lapsePerMin / 60) * SIM_DT) {
    bot.lapseTicks = Math.round((prof.lapseS * (0.5 + rng.next())) / SIM_DT);
    // Sheet rate is 35 degrees a second in the physics.
    bot.lapseSheetTicks = Math.round(prof.lapseDeg / 35 / SIM_DT);
    bot.lapseDir = rng.next() < 0.5 ? -1 : 1;
  }

  return { steer: clamp(err * prof.helmGain, -1, 1), sheet, ride: 0, autoTrim };
}
