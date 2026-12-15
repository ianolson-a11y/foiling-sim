export const KN = 0.514444; // m/s per knot
export const G = 9.80665;
export const DEG = Math.PI / 180;

export const knToMs = (kn: number): number => kn * KN;
export const msToKn = (ms: number): number => ms / KN;

export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

/** Wrap an angle in radians to (-PI, PI]. */
export function wrapPi(a: number): number {
  let r = a % (2 * Math.PI);
  if (r <= -Math.PI) r += 2 * Math.PI;
  if (r > Math.PI) r -= 2 * Math.PI;
  return r;
}

/** Wrap an angle in radians to [0, 2PI). */
export function wrap2Pi(a: number): number {
  const r = a % (2 * Math.PI);
  return r < 0 ? r + 2 * Math.PI : r;
}

/** Linear interpolation in a table whose first column is strictly increasing. Clamps at the ends. */
export function interp(table: readonly (readonly number[])[], x: number, col = 1): number {
  const first = table[0]!;
  const last = table[table.length - 1]!;
  if (x <= first[0]!) return first[col]!;
  if (x >= last[0]!) return last[col]!;
  for (let i = 1; i < table.length; i++) {
    const b = table[i]!;
    if (x <= b[0]!) {
      const a = table[i - 1]!;
      const t = (x - a[0]!) / (b[0]! - a[0]!);
      return a[col]! + t * (b[col]! - a[col]!);
    }
  }
  return last[col]!;
}
