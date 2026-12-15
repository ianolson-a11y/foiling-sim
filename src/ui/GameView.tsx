import { useEffect, useRef, useState } from 'react';
import type { PointerEvent, WheelEvent } from 'react';
import type { RaceSetup, Race, Standing } from '../sim/race';
import { createRace, stepRace, raceOver, standings, SIM_DT } from '../sim/race';
import { draw, createTrail, updateTrail, zoomCamera } from '../render/canvas';
import type { Camera, Trail } from '../render/canvas';
import { createControls, toBoatInput, KEYMAP } from './input';
import { hudModel } from './hudModel';
import type { HudModel } from './hudModel';
import { fmtClock } from './hudModel';
import { Hud, Standings } from './Hud';
import { SKILLS } from '../sim/bot';
import { TouchControls } from './TouchControls';

const MAX_STEPS_PER_FRAME = 12;
const HUD_INTERVAL_MS = 100;
const ZOOM_STEP = 1.25;

export function GameView({ setup, onExit }: { setup: RaceSetup; onExit: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const raceRef = useRef<Race | null>(null);
  const controls = useRef(createControls()).current;
  const camRef = useRef<Camera>({ zoom: 3, overview: false });
  const pausedRef = useRef(false);
  const [hud, setHud] = useState<HudModel | null>(null);
  const [paused, setPaused] = useState(false);
  const [debug, setDebug] = useState(false);
  const [runId, setRunId] = useState(0);
  const [table, setTable] = useState<Standing[]>([]);
  const [over, setOver] = useState(false);

  // Build the race after first paint so the "computing polar" note shows.
  useEffect(() => {
    raceRef.current = null;
    setHud(null);
    setTable([]);
    setOver(false);
    const id = setTimeout(() => {
      raceRef.current = createRace(setup);
    }, 30);
    return () => clearTimeout(id);
  }, [setup, runId]);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext('2d')!;
    let trails: Trail[] = [];
    let raf = 0;
    let last = performance.now();
    let acc = 0;
    let lastHud = 0;

    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(canvas.clientWidth * dpr);
      canvas.height = Math.round(canvas.clientHeight * dpr);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const frame = (now: number) => {
      const race = raceRef.current;
      const dt = Math.min(0.25, (now - last) / 1000);
      last = now;
      if (race) {
        if (trails.length !== race.rivals.length + 1) trails = [race.state, ...race.rivals].map(() => createTrail());
        if (!pausedRef.current && !raceOver(race)) {
          acc += dt;
          let n = 0;
          while (acc >= SIM_DT && n < MAX_STEPS_PER_FRAME) {
            stepRace(race, toBoatInput(controls));
            acc -= SIM_DT;
            n++;
          }
          if (n === MAX_STEPS_PER_FRAME) acc = 0; // fell behind: drop time rather than spiral
        }
        updateTrail(trails[0]!, race.state);
        race.rivals.forEach((r, i) => updateTrail(trails[i + 1]!, r.state));
        draw(ctx, race, camRef.current, trails, now / 1000);
        if (now - lastHud > HUD_INTERVAL_MS) {
          lastHud = now;
          setHud(hudModel(race, controls.autoTrim));
          setTable(standings(race).map((x) => ({ ...x })));
          setOver(raceOver(race));
        }
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [runId, controls]);

  useEffect(() => {
    const onKey = (down: boolean) => (e: KeyboardEvent) => {
      const action = KEYMAP[e.code];
      if (!action) return;
      e.preventDefault();
      switch (action) {
        case 'left':
        case 'right':
        case 'fine':
        case 'rideUp':
        case 'rideDown':
          controls[action] = down;
          break;
        case 'sheetIn':
        case 'sheetOut':
          controls[action] = down;
          if (down) controls.autoTrim = false;
          break;
        default:
          if (!down || e.repeat) return;
          if (action === 'toggleTrim') controls.autoTrim = !controls.autoTrim;
          if (action === 'pause') {
            pausedRef.current = !pausedRef.current;
            setPaused(pausedRef.current);
          }
          if (action === 'restart') setRunId((r) => r + 1);
          if (action === 'zoomIn') zoomCamera(camRef.current, ZOOM_STEP);
          if (action === 'zoomOut') zoomCamera(camRef.current, 1 / ZOOM_STEP);
          if (action === 'overview') camRef.current.overview = !camRef.current.overview;
          if (action === 'debug') setDebug((v) => !v);
      }
    };
    const kd = onKey(true);
    const ku = onKey(false);
    const blur = () => Object.assign(controls, { left: false, right: false, sheetIn: false, sheetOut: false, rideUp: false, rideDown: false, fine: false });
    window.addEventListener('keydown', kd);
    window.addEventListener('keyup', ku);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', kd);
      window.removeEventListener('keyup', ku);
      window.removeEventListener('blur', blur);
    };
  }, [controls]);

  const onWheel = (e: WheelEvent) => zoomCamera(camRef.current, e.deltaY < 0 ? 1.1 : 1 / 1.1);

  // Pinch to zoom: track touch points on the canvas; two fingers scale by their spread.
  const touches = useRef(new Map<number, { x: number; y: number }>()).current;
  const pinch = useRef<{ dist: number } | null>(null);
  const spread = () => {
    const [a, b] = [...touches.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };
  const onPointerDown = (e: PointerEvent) => {
    if (e.pointerType !== 'touch') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.size === 2) pinch.current = { dist: spread() };
  };
  const onPointerMove = (e: PointerEvent) => {
    if (!touches.has(e.pointerId)) return;
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const p = pinch.current;
    if (!p || touches.size !== 2) return;
    const d = spread();
    if (p.dist > 10 && d > 10) {
      zoomCamera(camRef.current, d / p.dist);
      p.dist = d;
    }
  };
  const onPointerEnd = (e: PointerEvent) => {
    touches.delete(e.pointerId);
    if (touches.size < 2) pinch.current = null;
  };

  return (
    <div className="game" onWheel={onWheel}>
      <canvas
        ref={canvasRef}
        className="view"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
      />
      <div className="zoom-buttons">
        <button aria-label="Zoom in" title="Zoom in (Z)" onClick={() => zoomCamera(camRef.current, ZOOM_STEP)}>
          +
        </button>
        <button aria-label="Zoom out" title="Zoom out (X)" onClick={() => zoomCamera(camRef.current, 1 / ZOOM_STEP)}>
          −
        </button>
      </div>
      {!hud && <div className="loading">Computing the polar for {setup.twsKn} kn…</div>}
      {hud && <Hud m={hud} debug={debug} paused={paused} place={placeText(table)} />}
      <div className="topbar">
        <button onClick={onExit}>Menu</button>
        <button onClick={() => setRunId((r) => r + 1)}>Restart</button>
        <button
          onClick={() => {
            pausedRef.current = !pausedRef.current;
            setPaused(pausedRef.current);
          }}
        >
          {paused ? 'Resume' : 'Pause'}
        </button>
        <button onClick={() => (camRef.current.overview = !camRef.current.overview)}>Overview</button>
        <button onClick={() => setDebug((v) => !v)}>Forces</button>
      </div>
      <TouchControls
        controls={controls}
        onToggleTrim={() => (controls.autoTrim = !controls.autoTrim)}
        onManual={() => (controls.autoTrim = false)}
      />
      {table.length > 1 && !over && <Standings rows={table} compact />}
      {hud && (over || (hud.phase === 'finished' && hud.finishTime !== null)) && (
        <div className="panel finish">
          <h2>{over ? 'Results' : 'Finished'}</h2>
          {hud.finishTime !== null ? (
            <p className="big">{fmtClock(hud.finishTime)}</p>
          ) : (
            <p className="big">DNF</p>
          )}
          {hud.finishTime !== null && <p>Foiling {hud.foilingPct.toFixed(0)}% of the race</p>}
          {table.length > 1 && <Standings rows={table} />}
          {!over && <p className="dim small">Waiting for the fleet to finish…</p>}
          <p className="dim">
            Seed {setup.seed} · {setup.twsKn} kn
            {setup.fleet && setup.fleet.count > 0 && ` · ${setup.fleet.count} ${SKILLS[setup.fleet.skill].label.toLowerCase()} rival${setup.fleet.count > 1 ? 's' : ''}`}
          </p>
          <div className="buttons">
            <button onClick={() => setRunId((r) => r + 1)}>Race again</button>
            <button onClick={onExit}>Menu</button>
          </div>
        </div>
      )}
    </div>
  );
}

function ordinal(n: number): string {
  const v = n % 100;
  const suf = v >= 11 && v <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
  return `${n}${suf}`;
}

function placeText(table: Standing[]): string | undefined {
  if (table.length < 2) return undefined;
  const i = table.findIndex((r) => r.id === 0);
  const me = table[i]!;
  if (me.status === 'prestart' || me.status === 'dnf') return undefined;
  return `${ordinal(i + 1)} of ${table.length}`;
}
