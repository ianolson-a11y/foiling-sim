/**
 * Scripted helm used by tests only. Not the phase 3 bot: no tactics, just enough to sail
 * the course so the race logic and physics can be exercised end to end.
 */
import type { BoatInput } from '../src/sim/physics';
import type { Race } from '../src/sim/race';
import { DEG, clamp, knToMs, wrapPi } from '../src/sim/units';

export function autopilot(race: Race): BoatInput {
  const s = race.state;
  const axis = race.course.axis;
  const p = s.pos;
  const hdgC = wrapPi(s.boat.heading - axis); // course-frame heading, 0 = straight upwind
  const up = race.polar.bestUpwind.twaDeg * DEG;
  const down = race.polar.bestDownwind.twaDeg * DEG;
  const onStarboard = hdgC < 0; // heading left of the wind axis = wind over the starboard side

  let want: number;
  const bearingTo = (x: number, y: number) => Math.atan2(x - p.x, y - p.y);

  if (!s.started && (s.t < -40 || s.ocs)) {
    want = s.ocs ? Math.PI : -130 * DEG; // run back below the line, or reach away
  } else if (!s.started || s.leg === 0) {
    const wm = race.course.windward;
    // Beat to a point just below and right of the mark, so the final approach is on starboard
    // with the mark to port; then reach up and over the top of it.
    const nearTop = s.started && p.x > wm.x && p.y > wm.y - 25 && Math.hypot(p.x - wm.x, p.y - wm.y) < 60;
    if (nearTop) {
      want = bearingTo(wm.x - 20, wm.y + 15);
    } else {
      const aimX = s.started ? wm.x + 20 : 0;
      const aimY = s.started ? wm.y - 10 : 5;
      const b = bearingTo(aimX, aimY);
      if (onStarboard) want = b >= up || p.x < -250 ? up : -up;
      else want = b <= -up || p.x > 250 ? -up : up;
    }
  } else {
    // Angle of the finish from dead downwind; positive = down and to the left.
    const o = wrapPi(bearingTo(0, -10) - Math.PI);
    const lay = Math.PI - down;
    if (onStarboard) want = o <= -lay ? down : -down;
    else want = o >= lay ? -down : down;
  }
  // Fell off the foils: head up to a reach (downwind) or bear off a little (upwind) to relaunch,
  // as a sailor would. Without this the boat can sit in displacement mode, which is real hysteresis.
  // Hold the relaunch angle until the boat is at real flying speed, not just clear of the water.
  if (s.started && s.diag) {
    const side = want < 0 ? -1 : 1;
    const a = Math.abs(want);
    const slow = !s.diag.foiling || s.boat.u < knToMs(11);
    if (slow && a > 100 * DEG) want = side * 95 * DEG;
    else if ((!s.diag.foiling || s.boat.u < knToMs(9)) && a < 60 * DEG) want = side * 60 * DEG;
  }
  const err = wrapPi(want - hdgC);
  return { steer: clamp(err * 3, -1, 1), sheet: 0, ride: 0, autoTrim: true };
}
