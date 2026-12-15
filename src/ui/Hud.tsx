import type { Standing } from '../sim/race';
import type { HudModel } from './hudModel';
import { fmtClock } from './hudModel';

export function Hud({ m, debug, paused, place }: { m: HudModel; debug: boolean; paused: boolean; place?: string }) {
  const ridePct = Math.max(0, Math.min(1, m.rideHeight / m.rideMax));
  const targetPct = Math.max(0, Math.min(1, m.rideTarget / m.rideMax));
  const perf = m.targetKn > 0 ? Math.round((100 * m.bspKn) / m.targetKn) : 0;
  return (
    <>
      <div className="hud hud-top">
        <div className={`clock ${m.t < 0 ? 'pre' : ''}`}>{fmtClock(m.finishTime ?? m.t)}</div>
        <div className="next">
          {m.next}
          {m.phase !== 'finished' && <span className="dim"> · {Math.round(m.nextDistM)} m</span>}
        </div>
        {place && <div className="place">{place}</div>}
        {m.ocs && <div className="flag warn">OCS: return below the line</div>}
        {m.outOfBounds && <div className="flag warn">Outside the course area</div>}
        {paused && <div className="flag">Paused</div>}
      </div>

      <div className="hud hud-left">
        <div className="big">
          {m.bspKn.toFixed(1)}
          <span className="unit"> kn</span>
        </div>
        <div className="row">
          <span>Target</span>
          <b>
            {m.targetKn.toFixed(1)} kn ({perf}%)
          </b>
        </div>
        <div className="row">
          <span>VMG</span>
          <b>{m.vmgKn.toFixed(1)} kn</b>
        </div>
        <div className="row">
          <span>TWA</span>
          <b>
            {Math.abs(m.twaDeg).toFixed(0)}° {m.tack === 'Starboard' ? 'stbd' : 'port'}
          </b>
        </div>
        <div className="row hide-narrow">
          <span>AWA/AWS</span>
          <b>
            {Math.abs(m.awaDeg).toFixed(0)}° / {m.awsKn.toFixed(1)} kn
          </b>
        </div>
        <div className="row">
          <span>TWS</span>
          <b>{m.twsKn.toFixed(1)} kn</b>
        </div>
        <div className="row dim hide-narrow">
          <span>Best angles</span>
          <b>
            {m.bestUpTwa}° / {m.bestDownTwa}°
          </b>
        </div>
      </div>

      <div className="hud hud-right">
        <div className={`state ${m.foiling ? 'fly' : 'wet'}`}>{m.foiling ? 'FOILING' : 'IN THE WATER'}</div>
        <div className="ride">
          <div className="ride-bar">
            <div className="ride-fill" style={{ height: `${ridePct * 100}%` }} />
            <div className="ride-target" style={{ bottom: `${targetPct * 100}%` }} />
          </div>
          <div className="ride-label">
            Ride {m.rideHeight.toFixed(2)} m
            <br />
            <span className="dim">set {m.rideTarget.toFixed(2)} m</span>
          </div>
        </div>
        <div className="row">
          <span>Trim</span>
          <b>{m.autoTrim ? 'auto' : 'manual'}</b>
        </div>
        <div className="row hide-narrow">
          <span>Boom</span>
          <b>{m.boomDeg.toFixed(0)}°</b>
        </div>
        <div className="row">
          <span>Sail AoA</span>
          <b className={m.alphaDeg < 0 ? 'warn-text' : m.alphaDeg > 25 ? 'warn-text' : ''}>
            {m.alphaDeg < 0 ? 'luffing' : `${m.alphaDeg.toFixed(0)}°`}
          </b>
        </div>
        <div className="row">
          <span>Depowered</span>
          <b>{m.depowerPct}%</b>
        </div>
      </div>

      {debug && (
        <div className="hud hud-debug">
          <div className="dim">Forces (N), for tuning</div>
          {m.forces.map((f) => (
            <div className="row" key={f.label}>
              <span>{f.label}</span>
              <b>{f.n.toFixed(0)}</b>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

/** Fleet order: compact live list in the corner, or the full results table in the finish panel. */
export function Standings({ rows, compact = false }: { rows: Standing[]; compact?: boolean }) {
  const winner = rows.find((r) => r.status === 'finished')?.state.finishTime ?? null;
  const detail = (r: Standing): string => {
    if (r.status === 'dnf') return 'DNF';
    if (r.status === 'finished') {
      const t = r.state.finishTime!;
      return winner !== null && t > winner ? `+${(t - winner).toFixed(1)} s` : fmtClock(t);
    }
    if (r.status === 'prestart') return r.state.ocs ? 'OCS' : 'not started';
    return r.state.leg === 0 ? 'beat' : 'run';
  };
  return (
    <div className={compact ? 'hud hud-standings' : 'standings'}>
      {compact && <div className="dim">Fleet</div>}
      {rows.map((r, i) => (
        <div className={`row ${r.id === 0 ? 'me' : ''}`} key={r.id}>
          <span>
            <b>{i + 1}</b> <i className="dot" style={{ background: r.color }} /> {r.name}
          </span>
          <span className="dim">{detail(r)}</span>
        </div>
      ))}
    </div>
  );
}
