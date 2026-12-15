import { useEffect, useRef, useState } from 'react';
import type { WheelEvent } from 'react';
import type { RaceSetup, Race } from '../sim/race';
import { createRace, stepRace, SIM_DT } from '../sim/race';
import { draw, createTrail, updateTrail } from '../render/canvas';
import type { Camera } from '../render/canvas';
import { createControls, toBoatInput, KEYMAP } from './input';
import { hudModel } from './hudModel';
import type { HudModel } from './hudModel';
import { fmtClock } from './hudModel';
import { Hud } from './Hud';
import { TouchControls } from './TouchControls';

const MAX_STEPS_PER_FRAME = 12;
const HUD_INTERVAL_MS = 100;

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

  // Build the race after first paint so the "computing polar" note shows.
  useEffect(() => {
    raceRef.current = null;
    setHud(null);
    const id = setTimeout(() => {
      raceRef.current = createRace(setup);
    }, 30);
    return () => clearTimeout(id);
  }, [setup, runId]);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext('2d')!;
    const trail = createTrail();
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
        if (!pausedRef.current && race.state.phase !== 'finished') {
          acc += dt;
          let n = 0;
          while (acc >= SIM_DT && n < MAX_STEPS_PER_FRAME) {
            stepRace(race, toBoatInput(controls));
            acc -= SIM_DT;
            n++;
          }
          if (n === MAX_STEPS_PER_FRAME) acc = 0; // fell behind: drop time rather than spiral
        }
        updateTrail(trail, race);
        draw(ctx, race, camRef.current, trail, now / 1000);
        if (now - lastHud > HUD_INTERVAL_MS) {
          lastHud = now;
          setHud(hudModel(race, controls.autoTrim));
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
          if (action === 'zoomIn') camRef.current.zoom = Math.min(20, camRef.current.zoom * 1.25);
          if (action === 'zoomOut') camRef.current.zoom = Math.max(0.3, camRef.current.zoom / 1.25);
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

  const onWheel = (e: WheelEvent) => {
    const c = camRef.current;
    c.zoom = Math.max(0.3, Math.min(20, c.zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1)));
  };

  return (
    <div className="game" onWheel={onWheel}>
      <canvas ref={canvasRef} className="view" />
      {!hud && <div className="loading">Computing the polar for {setup.twsKn} kn…</div>}
      {hud && <Hud m={hud} debug={debug} paused={paused} />}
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
      {hud?.phase === 'finished' && hud.finishTime !== null && (
        <div className="panel finish">
          <h2>Finished</h2>
          <p className="big">{fmtClock(hud.finishTime)}</p>
          <p>Foiling {hud.foilingPct.toFixed(0)}% of the race</p>
          <p className="dim">Seed {setup.seed} · {setup.twsKn} kn</p>
          <div className="buttons">
            <button onClick={() => setRunId((r) => r + 1)}>Race again</button>
            <button onClick={onExit}>Menu</button>
          </div>
        </div>
      )}
    </div>
  );
}
