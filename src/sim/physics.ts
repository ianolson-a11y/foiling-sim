/**
 * Boat physics for a single foiling dinghy, 2D top-down plus heave.
 *
 * Model, in plain terms:
 * - The boat moves along its heading (no leeway). Side force is balanced by the foils and
 *   costs induced drag on the vertical struts.
 * - Sail force comes from a lift/drag table against angle of attack. The sailor can only hold
 *   so much side force (righting moment / heeling arm); above that the rig is depowered.
 * - Vertical: foil lift (wand-controlled flap) + hull buoyancy - weight, with heave damping
 *   from the change in foil angle of attack when the boat moves up or down.
 * - Hull drag scales with the share of weight the hull carries, so takeoff falls out of the
 *   balance between foil lift and speed instead of being scripted.
 *
 * Pure module: no DOM, no rendering, no wall-clock time. Same inputs give the same outputs.
 */
import type { BoatClass } from './schema';
import type { SeaState } from './seaState';
import { surfaceElevation } from './seaState';
import type { WindField } from './wind';
import { windVelocity } from './wind';
import { DEG, G, clamp, interp, wrapPi } from './units';

export interface BoatState {
  x: number; // m east
  y: number; // m north
  heading: number; // rad clockwise from north
  u: number; // forward speed, m/s
  yawRate: number; // rad/s, positive clockwise
  h: number; // hull bottom height above mean water level, m (negative = immersed)
  vz: number; // vertical velocity, m/s
  flapCl: number; // current flap-commanded lift coefficient
  boom: number; // boom angle off centreline, rad (always >= 0, sail sits to leeward)
  boomTarget: number; // manual trim target, rad
  rideTarget: number; // wand ride-height setting, m
}

export interface BoatInput {
  /** -1 (turn to port) .. +1 (turn to starboard). */
  steer: number;
  /** -1 (sheet in) .. +1 (ease). Rate input, only used when autoTrim is off. */
  sheet: number;
  /** -1 (lower) .. +1 (higher). Rate input on the wand ride-height setting. */
  ride: number;
  autoTrim: boolean;
}

export const NO_INPUT: BoatInput = { steer: 0, sheet: 0, ride: 0, autoTrim: true };

export interface Environment {
  rhoWater: number;
  rhoAir: number;
  wind: WindField;
  sea: SeaState;
}

export interface Diagnostics {
  tws: number;
  twd: number;
  twa: number; // signed, + = wind from starboard
  aws: number;
  awa: number; // signed
  vmg: number; // m/s towards the wind
  drive: number;
  side: number;
  depower: number; // 1 = full power, < 1 = sailor easing to hold the boat flat
  alphaDeg: number; // sail angle of attack
  foilLift: number;
  buoyancy: number;
  weight: number;
  rideHeight: number; // hull bottom above local water surface
  foiling: boolean;
  drag: { foilProfile: number; foilInduced: number; strut: number; sideInduced: number; hull: number; turn: number };
}

const SHEET_RATE = 35 * DEG; // rad/s, manual trim speed
const AUTO_TRIM_RATE = 60 * DEG; // rad/s, how fast auto-trim can move the boom
const RIDE_RATE = 0.25; // m/s, ride-height setting change rate
const FOILING_CLEARANCE = 0.03; // hull bottom this far clear of the local surface counts as foiling

export function massOf(cls: BoatClass): number {
  return cls.mass.boatKg + cls.mass.crewKg;
}

export function initialBoat(
  cls: BoatClass,
  rhoWater: number,
  x: number,
  y: number,
  heading: number,
  u = 0,
): BoatState {
  const m = massOf(cls);
  // Static float: buoyancy carries the full weight.
  const h = -m / (rhoWater * cls.hull.waterplaneAreaM2);
  return {
    x,
    y,
    heading,
    u,
    yawRate: 0,
    h,
    vz: 0,
    flapCl: cls.foils.clMax,
    boom: 20 * DEG,
    boomTarget: 20 * DEG,
    rideTarget: cls.flightControl.rideHeightDefaultM,
  };
}

export interface AeroResult {
  drive: number;
  side: number;
  depower: number;
  alphaDeg: number;
}

/**
 * Sail and windage forces in the boat frame.
 * af, as: apparent wind velocity (direction the air moves) along the bow and to starboard.
 */
export function aeroForces(cls: BoatClass, rhoAir: number, af: number, as: number, boom: number): AeroResult {
  const aws = Math.hypot(af, as);
  if (aws < 1e-6) return { drive: 0, side: 0, depower: 1, alphaDeg: 0 };
  const beta = Math.abs(Math.atan2(-as, -af)); // apparent wind angle off the bow, 0..PI
  const alphaDeg = (beta - boom) / DEG;
  let cl: number;
  let cd: number;
  if (alphaDeg < 0) {
    // Boom eased past the wind: sail luffs and flogs.
    cl = 0;
    cd = 0.1;
  } else {
    cl = interp(cls.sail.coeffTable, alphaDeg, 1);
    cd = interp(cls.sail.coeffTable, alphaDeg, 2);
  }
  const q = 0.5 * rhoAir * aws * aws;
  const L = q * cls.sail.areaM2 * cl;
  const D = q * cls.sail.areaM2 * cd;
  const vf = af / aws;
  const vs = as / aws;
  // Lift is perpendicular to the apparent wind, on the side that points forward.
  const sgn = -vs >= 0 ? 1 : -1;
  const lf = sgn * -vs;
  const ls = sgn * vf;
  let ff = L * lf + D * vf;
  let fs = L * ls + D * vs;
  const sideMax = cls.stability.rightingMomentNm / cls.stability.heelingArmM;
  let depower = 1;
  if (Math.abs(fs) > sideMax) {
    depower = sideMax / Math.abs(fs);
    ff *= depower;
    fs *= depower;
  }
  // Hull, wings and sailor windage: pure drag along the apparent wind.
  const dw = q * cls.windage.cdaM2;
  ff += dw * vf;
  fs += dw * vs;
  return { drive: ff, side: fs, depower, alphaDeg };
}

/** Boom angle that gives the most drive at this apparent wind. Golden-section search. */
export function bestBoom(cls: BoatClass, rhoAir: number, af: number, as: number): number {
  const beta = Math.abs(Math.atan2(-as, -af));
  const lo0 = cls.sail.boomMinDeg * DEG;
  const hi0 = Math.max(lo0, Math.min(cls.sail.boomMaxDeg * DEG, beta));
  let lo = lo0;
  let hi = hi0;
  const gr = (Math.sqrt(5) - 1) / 2;
  let c = hi - gr * (hi - lo);
  let d = lo + gr * (hi - lo);
  let fc = aeroForces(cls, rhoAir, af, as, c).drive;
  let fd = aeroForces(cls, rhoAir, af, as, d).drive;
  for (let i = 0; i < 18; i++) {
    if (fc > fd) {
      hi = d;
      d = c;
      fd = fc;
      c = hi - gr * (hi - lo);
      fc = aeroForces(cls, rhoAir, af, as, c).drive;
    } else {
      lo = c;
      c = d;
      fc = fd;
      d = lo + gr * (hi - lo);
      fd = aeroForces(cls, rhoAir, af, as, d).drive;
    }
  }
  return (lo + hi) / 2;
}

export interface StepResult {
  state: BoatState;
  diag: Diagnostics;
}

/** Advance one boat by dt seconds. t is sim time, used only for the wave surface and wind field. */
export function stepBoat(
  cls: BoatClass,
  env: Environment,
  s: BoatState,
  input: BoatInput,
  t: number,
  dt: number,
): StepResult {
  const m = massOf(cls);
  const W = m * G;
  const rhoW = env.rhoWater;
  const f = cls.foils;
  const fc = cls.flightControl;

  // --- Wind and apparent wind -------------------------------------------------------------
  const wind = env.wind.sample(s.x, s.y, t);
  const vtw = windVelocity(wind);
  const fx = Math.sin(s.heading);
  const fy = Math.cos(s.heading);
  // Starboard unit vector: heading rotated 90 degrees clockwise.
  const sx = Math.cos(s.heading);
  const sy = -Math.sin(s.heading);
  const u = Math.max(0, s.u);
  const af = vtw.x * fx + vtw.y * fy - u;
  const as = vtw.x * sx + vtw.y * sy;
  const aws = Math.hypot(af, as);
  const awa = Math.atan2(-as, -af);
  const twa = wrapPi(wind.twd - s.heading);

  // --- Sail trim ---------------------------------------------------------------------------
  let boomTarget = s.boomTarget;
  let boom = s.boom;
  if (input.autoTrim) {
    const want = bestBoom(cls, env.rhoAir, af, as);
    const step = AUTO_TRIM_RATE * dt;
    boom += clamp(want - boom, -step, step);
    boomTarget = boom;
  } else {
    boomTarget = clamp(
      boomTarget + clamp(input.sheet, -1, 1) * SHEET_RATE * dt,
      cls.sail.boomMinDeg * DEG,
      cls.sail.boomMaxDeg * DEG,
    );
    const step = AUTO_TRIM_RATE * dt;
    boom += clamp(boomTarget - boom, -step, step);
  }
  const aero = aeroForces(cls, env.rhoAir, af, as, boom);

  // --- Heave: foils, hull, wand ------------------------------------------------------------
  const eta = surfaceElevation(env.sea, s.x, s.y, t);
  const hLocal = s.h - eta;
  const immersion = clamp(-hLocal, 0, cls.hull.depthM);
  const buoyancy = rhoW * G * cls.hull.waterplaneAreaM2 * immersion;
  const foilDepth = f.strutLengthM - hLocal;
  const breach = clamp(foilDepth / f.breachMarginM, 0, 1);

  const rideTarget = clamp(
    s.rideTarget + clamp(input.ride, -1, 1) * RIDE_RATE * dt,
    fc.rideHeightMinM,
    fc.rideHeightMaxM,
  );
  const clCmd = clamp(fc.clNeutral + fc.gainPerM * (rideTarget - hLocal), f.clMin, f.clMax);
  const flapCl = s.flapCl + (clCmd - s.flapCl) * Math.min(1, dt / fc.flapResponseS);

  const qW = 0.5 * rhoW * u * u;
  const foilArea = f.mainAreaM2 + f.rudderAreaM2;
  // Rising lowers the foil's angle of attack, sinking raises it: natural heave damping.
  const clEff = clamp(flapCl - f.liftSlopePerRad * (s.vz / Math.max(u, 1)), f.clMin - 0.3, f.clMax + 0.15);
  const foilLift = qW * foilArea * clEff * breach;

  const hullDamp = immersion > 0 ? cls.hull.heaveDampingNsPerM * s.vz : 0;
  const az = (foilLift + buoyancy - W - hullDamp) / m;
  let vz = s.vz + az * dt;
  let h = s.h + vz * dt;
  // Hull cannot sink below its own depth in this model.
  const hMin = eta - cls.hull.depthM;
  if (h < hMin) {
    h = hMin;
    if (vz < 0) vz = 0;
  }

  // --- Drag --------------------------------------------------------------------------------
  const qSafe = Math.max(qW, 1e-3);
  const foilProfile = qW * foilArea * (f.profileCd0 + f.profileK * clEff * clEff);
  const foilInduced = qW > 1 ? (foilLift * foilLift) / (qSafe * Math.PI * f.spanEfficiency * f.mainSpanM * f.mainSpanM) : 0;
  const wetStrut = clamp(foilDepth, 0, f.strutLengthM);
  const strut = qW * (2 * f.strutChordM * wetStrut * f.strutCd + 2 * f.sprayCdAM2);
  // Side force shared over two struts: total induced drag = Fs^2 / (2 q pi e d^2).
  const dEff = Math.max(wetStrut, 0.08);
  let sideInduced = (aero.side * aero.side) / (2 * qSafe * Math.PI * f.sideSpanEfficiency * dEff * dEff);
  // At very low speed the boat makes leeway instead of building infinite drag.
  sideInduced = Math.min(sideInduced, 0.6 * Math.abs(aero.side));
  const fn = u / Math.sqrt(G * cls.hull.lengthM);
  const hullLoad = buoyancy / W;
  const hull = hullLoad * (qW * cls.hull.frictionCd * cls.hull.wettedAreaM2 + W * interp(cls.hull.residuaryTable, fn, 1));
  const turn = cls.steering.turnDragFactor * m * u * Math.abs(s.yawRate);
  const dragTotal = foilProfile + foilInduced + strut + sideInduced + hull + turn;

  // --- Surge ---------------------------------------------------------------------------------
  const du = ((aero.drive - dragTotal) / m) * dt;
  const uNew = Math.max(0, u + du);

  // --- Steering ------------------------------------------------------------------------------
  const st = cls.steering;
  const yawCap = clamp(u / st.minTurnRadiusM, st.minYawRateDegS * DEG, st.maxYawRateDegS * DEG);
  const yawTarget = clamp(input.steer, -1, 1) * yawCap;
  const yawRate = s.yawRate + (yawTarget - s.yawRate) * Math.min(1, dt / st.rudderResponseS);
  const heading = wrapPi(s.heading + yawRate * dt);

  const state: BoatState = {
    x: s.x + uNew * Math.sin(heading) * dt,
    y: s.y + uNew * Math.cos(heading) * dt,
    heading,
    u: uNew,
    yawRate,
    h,
    vz,
    flapCl,
    boom,
    boomTarget,
    rideTarget,
  };

  const diag: Diagnostics = {
    tws: wind.tws,
    twd: wind.twd,
    twa,
    aws,
    awa,
    vmg: u * Math.cos(twa),
    drive: aero.drive,
    side: aero.side,
    depower: aero.depower,
    alphaDeg: aero.alphaDeg,
    foilLift,
    buoyancy,
    weight: W,
    rideHeight: hLocal,
    foiling: hLocal > FOILING_CLEARANCE,
    drag: { foilProfile, foilInduced, strut, sideInduced, hull, turn },
  };
  return { state, diag };
}
