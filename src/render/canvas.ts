/**
 * Top-down Canvas 2D renderer. Reads race state only; never writes to it.
 * Screen up = upwind, the usual tactical view.
 */
import type { Race, RaceState } from '../sim/race';
import { PLAYER_COLOR } from '../sim/race';
import type { Vec } from '../sim/course';
import { DEG, wrapPi } from '../sim/units';

export interface Camera {
  /** Pixels per metre. */
  zoom: number;
  overview: boolean;
  /** Scale actually drawn last frame (differs from zoom in overview). Written by draw. */
  shownScale?: number;
}

export const ZOOM_MIN = 0.3;
export const ZOOM_MAX = 20;

/** Zoom by a factor from what is on screen now; leaves the course overview if it is showing. */
export function zoomCamera(cam: Camera, factor: number): void {
  const from = cam.overview ? (cam.shownScale ?? cam.zoom) : cam.zoom;
  cam.overview = false;
  cam.zoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, from * factor));
}

export interface TrailPoint extends Vec {
  foiling: boolean;
}

export interface Trail {
  points: TrailPoint[];
  lastTick: number;
}

export function createTrail(): Trail {
  return { points: [], lastTick: -1 };
}

export function updateTrail(trail: Trail, s: RaceState): void {
  if (s.tick < trail.lastTick) {
    trail.points = [];
  }
  if (s.tick - trail.lastTick >= 6) {
    trail.points.push({ x: s.pos.x, y: s.pos.y, foiling: s.diag?.foiling ?? false });
    trail.lastTick = s.tick;
    if (trail.points.length > 3000) trail.points.shift();
  }
}

const COLORS = {
  water: '#0d4a6b',
  waterDeep: '#0a3a55',
  grid: 'rgba(255,255,255,0.05)',
  streak: 'rgba(255,255,255,0.22)',
  bounds: 'rgba(255,255,255,0.35)',
  line: 'rgba(255,255,255,0.8)',
  layline: 'rgba(255, 220, 120, 0.35)',
  mark: '#ffd23f',
  pin: '#ff7b3a',
  trailFoil: 'rgba(120, 220, 255, 0.7)',
  trailDisp: 'rgba(255, 160, 120, 0.7)',
  hull: '#f4f4f4',
  wing: '#c9d3dc',
  sail: 'rgba(255,255,255,0.92)',
  shadow: 'rgba(0,0,0,0.35)',
};

/**
 * Draw one frame. trails[0] is the player's, trails[i] the trail of race.rivals[i - 1].
 */
export function draw(ctx: CanvasRenderingContext2D, race: Race, cam: Camera, trails: Trail[], wallTime: number): void {
  const trail = trails[0]!;
  const { width, height } = ctx.canvas;
  const dpr = window.devicePixelRatio || 1;
  const W = width / dpr;
  const H = height / dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const s = race.state;
  const course = race.course;
  const b = course.bounds;

  // Camera centre and scale.
  let scale = cam.zoom;
  let cx = s.pos.x;
  let cy = s.pos.y;
  if (cam.overview) {
    const spanX = b.maxX - b.minX;
    const spanY = b.maxY - b.minY;
    scale = Math.min(W / (spanX * 1.05), H / (spanY * 1.05));
    cx = (b.minX + b.maxX) / 2;
    cy = (b.minY + b.maxY) / 2;
  } else {
    // Look a little ahead of the boat.
    const hdgC = s.boat.heading - course.axis;
    const ahead = Math.min(W, H) * 0.18 / scale;
    cx += Math.sin(hdgC) * ahead;
    cy += Math.cos(hdgC) * ahead;
  }
  cam.shownScale = scale;
  const toS = (p: Vec): Vec => ({ x: W / 2 + (p.x - cx) * scale, y: H / 2 - (p.y - cy) * scale });

  // Water.
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, COLORS.waterDeep);
  g.addColorStop(1, COLORS.water);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // Grid every 100 m.
  ctx.strokeStyle = COLORS.grid;
  ctx.lineWidth = 1;
  const gridStep = scale < 0.6 ? 500 : 100;
  const left = cx - W / 2 / scale;
  const right = cx + W / 2 / scale;
  const bottom = cy - H / 2 / scale;
  const top = cy + H / 2 / scale;
  ctx.beginPath();
  for (let x = Math.floor(left / gridStep) * gridStep; x <= right; x += gridStep) {
    const p = toS({ x, y: 0 });
    ctx.moveTo(p.x, 0);
    ctx.lineTo(p.x, H);
  }
  for (let y = Math.floor(bottom / gridStep) * gridStep; y <= top; y += gridStep) {
    const p = toS({ x: 0, y });
    ctx.moveTo(0, p.y);
    ctx.lineTo(W, p.y);
  }
  ctx.stroke();

  // Wind streaks drifting downwind (screen down), in world metres so they read as wind speed.
  const tws = s.diag?.tws ?? 5;
  ctx.strokeStyle = COLORS.streak;
  ctx.lineWidth = 1.2;
  const cell = 40;
  const drift = (wallTime * tws * 0.6) % cell;
  ctx.beginPath();
  for (let gx = Math.floor(left / cell) - 1; gx <= right / cell + 1; gx++) {
    for (let gy = Math.floor(bottom / cell) - 1; gy <= top / cell + 1; gy++) {
      const h = Math.sin(gx * 12.9898 + gy * 78.233) * 43758.5453;
      const r = h - Math.floor(h);
      if (r > 0.25) continue;
      const wx = gx * cell + r * 160;
      const wy = gy * cell - drift;
      const p = toS({ x: wx, y: wy });
      const len = Math.max(6, tws * 1.4 * Math.min(scale, 3));
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x, p.y + len);
    }
  }
  ctx.stroke();

  // Course bounds.
  ctx.setLineDash([8, 8]);
  ctx.strokeStyle = COLORS.bounds;
  const bl = toS({ x: b.minX, y: b.minY });
  const tr = toS({ x: b.maxX, y: b.maxY });
  ctx.strokeRect(bl.x, tr.y, tr.x - bl.x, bl.y - tr.y);
  ctx.setLineDash([]);

  // Laylines to the windward mark (upwind) and to the finish (downwind).
  const up = race.polar.bestUpwind.twaDeg * DEG;
  const down = race.polar.bestDownwind.twaDeg * DEG;
  const L = 900;
  ctx.strokeStyle = COLORS.layline;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  const wm = course.windward;
  for (const sgn of [1, -1]) {
    const a = toS(wm);
    const e = toS({ x: wm.x + sgn * Math.sin(up) * L, y: wm.y - Math.cos(up) * L });
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(e.x, e.y);
    const f0 = toS({ x: 0, y: 0 });
    const f1 = toS({ x: sgn * Math.sin(Math.PI - down) * L, y: Math.cos(Math.PI - down) * L });
    ctx.moveTo(f0.x, f0.y);
    ctx.lineTo(f1.x, f1.y);
  }
  ctx.stroke();

  // Start / finish line.
  const pin = toS(course.pin);
  const cb = toS(course.committee);
  ctx.strokeStyle = COLORS.line;
  ctx.lineWidth = 1.5;
  ctx.setLineDash([6, 4]);
  ctx.beginPath();
  ctx.moveTo(pin.x, pin.y);
  ctx.lineTo(cb.x, cb.y);
  ctx.stroke();
  ctx.setLineDash([]);
  drawBuoy(ctx, pin, COLORS.pin, Math.max(4, 2 * scale));
  // Committee boat.
  ctx.fillStyle = '#e8e8e8';
  const cbw = Math.max(8, 10 * scale);
  ctx.fillRect(cb.x - cbw / 2, cb.y - cbw / 4, cbw, cbw / 2);
  ctx.fillStyle = '#d33';
  ctx.fillRect(cb.x - 1, cb.y - cbw * 0.8, 2, cbw * 0.6);

  // Windward mark with a port-rounding arrow.
  const wmS = toS(wm);
  drawBuoy(ctx, wmS, COLORS.mark, Math.max(5, 2.5 * scale));
  ctx.strokeStyle = 'rgba(255,210,63,0.7)';
  ctx.lineWidth = 2;
  const rr = Math.max(14, 12 * scale);
  ctx.beginPath();
  // Counter-clockwise on screen from right side over the top to the left.
  ctx.arc(wmS.x, wmS.y, rr, 0.1 * Math.PI, -1.1 * Math.PI, true);
  ctx.stroke();
  const ah = { x: wmS.x + rr * Math.cos(-1.1 * Math.PI), y: wmS.y + rr * Math.sin(-1.1 * Math.PI) };
  ctx.beginPath();
  ctx.moveTo(ah.x - 5, ah.y - 6);
  ctx.lineTo(ah.x, ah.y + 2);
  ctx.lineTo(ah.x + 6, ah.y - 4);
  ctx.stroke();

  // Rivals' wakes: thin, in their own colour.
  ctx.lineWidth = 1.2;
  race.rivals.forEach((r, i) => {
    const tr = trails[i + 1];
    if (!tr || tr.points.length < 2) return;
    ctx.strokeStyle = r.color;
    ctx.globalAlpha = 0.45;
    ctx.beginPath();
    const n = tr.points.length;
    const from = Math.max(0, n - 200); // last ~20 s
    const p0 = toS(tr.points[from]!);
    ctx.moveTo(p0.x, p0.y);
    for (let k = from + 1; k < n; k++) {
      const q = toS(tr.points[k]!);
      ctx.lineTo(q.x, q.y);
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
  });

  // Trail, coloured by flight: blue foiling, orange in the water.
  ctx.lineWidth = 2;
  for (let i = 1; i < trail.points.length; i++) {
    const a = trail.points[i - 1]!;
    const c = trail.points[i]!;
    const pa = toS(a);
    const pc = toS(c);
    ctx.strokeStyle = c.foiling ? COLORS.trailFoil : COLORS.trailDisp;
    ctx.beginPath();
    ctx.moveTo(pa.x, pa.y);
    ctx.lineTo(pc.x, pc.y);
    ctx.stroke();
  }

  for (const r of race.rivals) {
    const rp = toS(r.state.pos);
    if (rp.x < -60 || rp.x > W + 60 || rp.y < -60 || rp.y > H + 60) continue;
    drawBoat(ctx, race, r.state, rp, scale, r.color);
    drawLabel(ctx, rp, r.name, r.color, Math.max(cls(race) * scale, 26));
  }
  drawBoat(ctx, race, s, toS(s.pos), scale, PLAYER_COLOR);
  if (race.rivals.length) drawLabel(ctx, toS(s.pos), 'You', PLAYER_COLOR, Math.max(cls(race) * scale, 26));
  if (!cam.overview) drawOffscreen(ctx, race, toS, W, H);

  if (!cam.overview && W >= 700) drawMinimap(ctx, race, trail, W);
}

function drawBuoy(ctx: CanvasRenderingContext2D, p: Vec, color: string, r: number): void {
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath();
  ctx.arc(p.x + 2, p.y + 2, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
  ctx.fill();
}

function cls(race: Race): number {
  return race.setup.cls.hull.lengthM;
}

function drawLabel(ctx: CanvasRenderingContext2D, p: Vec, text: string, color: string, boatPx: number): void {
  ctx.font = '600 12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  const y = p.y - boatPx * 0.75 - 4;
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  const w = ctx.measureText(text).width + 8;
  ctx.fillRect(p.x - w / 2, y - 15, w, 16);
  ctx.fillStyle = color;
  ctx.fillText(text, p.x, y);
}

/** Arrows at the screen edge pointing to rivals out of view. */
function drawOffscreen(ctx: CanvasRenderingContext2D, race: Race, toS: (p: Vec) => Vec, W: number, H: number): void {
  const m = 18;
  for (const r of race.rivals) {
    const p = toS(r.state.pos);
    if (p.x >= 0 && p.x <= W && p.y >= 0 && p.y <= H) continue;
    const dx = p.x - W / 2;
    const dy = p.y - H / 2;
    const k = Math.min((W / 2 - m) / Math.abs(dx || 1e-6), (H / 2 - m) / Math.abs(dy || 1e-6));
    const ex = W / 2 + dx * k;
    const ey = H / 2 + dy * k;
    const a = Math.atan2(dy, dx);
    ctx.save();
    ctx.translate(ex, ey);
    ctx.rotate(a);
    ctx.fillStyle = r.color;
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.moveTo(8, 0);
    ctx.lineTo(-6, -6);
    ctx.lineTo(-6, 6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

function drawBoat(ctx: CanvasRenderingContext2D, race: Race, s: RaceState, p: Vec, scale: number, crewColor: string): void {
  const d = s.diag;
  const cls = race.setup.cls;
  // Exaggerate the boat when zoomed out so it stays visible.
  const lenPx = Math.max(cls.hull.lengthM * scale, 26);
  const k = lenPx / cls.hull.lengthM; // px per boat-metre
  const hdgC = wrapPi(s.boat.heading - race.course.axis);
  const ride = d ? d.rideHeight : 0;
  const foiling = d?.foiling ?? false;

  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(hdgC); // canvas rotation is clockwise on screen, same as heading

  // Spray when the hull or wings touch the water.
  if (!foiling && s.boat.u > 1) {
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    for (let i = 0; i < 6; i++) {
      const a = (i / 5 - 0.5) * 1.2;
      ctx.beginPath();
      ctx.arc(Math.sin(a) * 0.6 * k, -0.9 * k + Math.abs(a) * 0.4 * k, 0.12 * k, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Shadow offset grows with ride height, so flight reads at a glance.
  const off = Math.max(0, ride) * k * 0.9;
  ctx.save();
  ctx.translate(off, off);
  ctx.fillStyle = COLORS.shadow;
  hullPath(ctx, k);
  ctx.fill();
  ctx.restore();

  // Foil wake: two short lines from the struts when flying.
  if (foiling) {
    ctx.strokeStyle = 'rgba(200,240,255,0.6)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, -0.3 * k);
    ctx.lineTo(0, 1.2 * k);
    ctx.moveTo(0, 1.6 * k);
    ctx.lineTo(0, 2.8 * k);
    ctx.stroke();
  }

  // Wings (racks).
  ctx.fillStyle = COLORS.wing;
  ctx.beginPath();
  ctx.moveTo(-1.1 * k, 0.2 * k);
  ctx.lineTo(1.1 * k, 0.2 * k);
  ctx.lineTo(0.9 * k, 0.9 * k);
  ctx.lineTo(-0.9 * k, 0.9 * k);
  ctx.closePath();
  ctx.globalAlpha = 0.7;
  ctx.fill();
  ctx.globalAlpha = 1;

  ctx.fillStyle = COLORS.hull;
  hullPath(ctx, k);
  ctx.fill();

  // Sailor on the windward wing.
  const awa = d?.awa ?? 0;
  const windSide = awa >= 0 ? 1 : -1; // + = wind from starboard
  ctx.fillStyle = crewColor;
  ctx.beginPath();
  ctx.arc(windSide * 0.85 * k, 0.55 * k, 0.22 * k, 0, Math.PI * 2);
  ctx.fill();

  // Sail: mast a third of the way back, boom swung to leeward.
  const mastY = -0.55 * k; // canvas y down = towards the stern in boat-local frame
  const boom = s.boat.boom;
  const lee = -windSide;
  const boomLen = 2.1 * k;
  ctx.strokeStyle = COLORS.sail;
  ctx.lineWidth = Math.max(2, 0.12 * k);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, mastY);
  // Slight camber: quadratic curve to the clew.
  const ex = lee * Math.sin(boom) * boomLen;
  const ey = mastY + Math.cos(boom) * boomLen;
  // Camber bulges to leeward; a luffing sail goes nearly flat.
  const camber = 0.3 * k * (d && d.alphaDeg < 0 ? 0.15 : 1);
  ctx.quadraticCurveTo(ex / 2 + camber * lee * Math.cos(boom), (mastY + ey) / 2 - camber * Math.sin(boom), ex, ey);
  ctx.stroke();
  ctx.fillStyle = '#333';
  ctx.beginPath();
  ctx.arc(0, mastY, Math.max(1.5, 0.08 * k), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Hull outline in boat-local px: bow at -y (canvas up before rotation). */
function hullPath(ctx: CanvasRenderingContext2D, k: number): void {
  const L = 3.355;
  ctx.beginPath();
  ctx.moveTo(0, -L * 0.5 * k);
  ctx.quadraticCurveTo(0.22 * k, -L * 0.2 * k, 0.2 * k, L * 0.5 * k);
  ctx.lineTo(-0.2 * k, L * 0.5 * k);
  ctx.quadraticCurveTo(-0.22 * k, -L * 0.2 * k, 0, -L * 0.5 * k);
  ctx.closePath();
}

function drawMinimap(ctx: CanvasRenderingContext2D, race: Race, trail: Trail, W: number): void {
  const b = race.course.bounds;
  // Top-left, under the speed panel, clear of the touch controls.
  const mw = Math.min(130, W * 0.22);
  const mh = mw * ((b.maxY - b.minY) / (b.maxX - b.minX));
  const x0 = 10;
  const y0 = 225;
  const sc = mw / (b.maxX - b.minX);
  const m = (p: Vec): Vec => ({ x: x0 + (p.x - b.minX) * sc, y: y0 + (b.maxY - p.y) * sc });
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(x0, y0, mw, mh);
  ctx.strokeStyle = 'rgba(255,255,255,0.4)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x0, y0, mw, mh);
  const a = m(race.course.pin);
  const c = m(race.course.committee);
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(c.x, c.y);
  ctx.stroke();
  const wm = m(race.course.windward);
  ctx.fillStyle = COLORS.mark;
  ctx.beginPath();
  ctx.arc(wm.x, wm.y, 3, 0, Math.PI * 2);
  ctx.fill();
  if (trail.points.length > 1) {
    ctx.strokeStyle = COLORS.trailFoil;
    ctx.beginPath();
    const p0 = m(trail.points[0]!);
    ctx.moveTo(p0.x, p0.y);
    for (let i = 1; i < trail.points.length; i += 3) {
      const p = m(trail.points[i]!);
      ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
  }
  for (const r of race.rivals) {
    const rp = m(r.state.pos);
    ctx.fillStyle = r.color;
    ctx.beginPath();
    ctx.arc(rp.x, rp.y, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }
  const bp = m(race.state.pos);
  ctx.fillStyle = PLAYER_COLOR;
  ctx.beginPath();
  ctx.arc(bp.x, bp.y, 3, 0, Math.PI * 2);
  ctx.fill();
}
