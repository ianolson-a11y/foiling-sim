/**
 * Windward-leeward course in a "course frame": origin at the middle of the start line,
 * +cy points upwind (towards the wind's source), +cx is to the right looking upwind.
 * One lap: start upwards through the line, round the windward mark leaving it to port,
 * finish downwards through the same line.
 */
import type { Venue } from './schema';

export interface Vec {
  x: number;
  y: number;
}

export interface Course {
  /** Wind axis, radians clockwise from north (direction the wind comes from). */
  axis: number;
  pin: Vec; // port end of the line, course frame
  committee: Vec; // starboard end
  windward: Vec;
  bounds: { minX: number; maxX: number; minY: number; maxY: number };
  markRadius: number;
}

export function createCourse(venue: Venue, axis: number): Course {
  const c = venue.course;
  const half = c.startLineLengthM / 2;
  return {
    axis,
    pin: { x: -half, y: 0 },
    committee: { x: half, y: 0 },
    windward: { x: 0, y: c.legLengthM },
    bounds: {
      minX: -c.boundsHalfWidthM,
      maxX: c.boundsHalfWidthM,
      minY: -c.boundsBelowStartM,
      maxY: c.legLengthM + c.boundsAboveWindwardM,
    },
    markRadius: c.markRadiusM,
  };
}

/** World (x east, y north) to course frame. */
export function toCourse(course: Course, wx: number, wy: number): Vec {
  const ux = Math.sin(course.axis);
  const uy = Math.cos(course.axis);
  // Right of the upwind direction: rotate 90 degrees clockwise.
  const rx = uy;
  const ry = -ux;
  return { x: wx * rx + wy * ry, y: wx * ux + wy * uy };
}

/** Course frame to world. */
export function toWorld(course: Course, cx: number, cy: number): Vec {
  const ux = Math.sin(course.axis);
  const uy = Math.cos(course.axis);
  const rx = uy;
  const ry = -ux;
  return { x: cx * rx + cy * ux, y: cx * ry + cy * uy };
}

/**
 * Did the segment a->b cross the horizontal line y = lineY between x0 and x1?
 * Returns +1 crossing upwards, -1 downwards, 0 none.
 */
export function crossHorizontal(a: Vec, b: Vec, lineY: number, x0: number, x1: number): number {
  const da = a.y - lineY;
  const db = b.y - lineY;
  if (da === db) return 0;
  if ((da < 0 && db >= 0) || (da >= 0 && db < 0)) {
    const t = da / (da - db);
    const x = a.x + t * (b.x - a.x);
    if (x >= Math.min(x0, x1) && x <= Math.max(x0, x1)) return db >= 0 ? 1 : -1;
  }
  return 0;
}

/**
 * Port rounding of a windward mark: the boat crosses the ray going straight upwind from the
 * mark, travelling from its right to its left. That means it went up the right-hand side and
 * across the top with the mark on its port side.
 */
export function roundedToPort(a: Vec, b: Vec, mark: Vec, rayLength = 250): boolean {
  if (!(a.x > mark.x && b.x <= mark.x)) return false;
  const t = (a.x - mark.x) / (a.x - b.x);
  const y = a.y + t * (b.y - a.y);
  return y >= mark.y && y <= mark.y + rayLength;
}

export function insideBounds(course: Course, p: Vec): boolean {
  const b = course.bounds;
  return p.x >= b.minX && p.x <= b.maxX && p.y >= b.minY && p.y <= b.maxY;
}
