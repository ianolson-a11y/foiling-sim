import { useState } from 'react';
import { CLASSES, VENUES } from '../data';
import type { RaceSetup } from '../sim/race';
import { seedFromString } from '../sim/rng';
import { SKILL_LEVELS, SKILLS } from '../sim/bot';
import type { SkillLevel } from '../sim/bot';

const FLEET_SIZES = [1, 2, 3, 4, 5];

function waterKind(rho: number): string {
  if (rho < 1005) return 'Fresh water';
  if (rho < 1020) return 'Brackish water';
  return 'Salt water';
}

const LATER_CLASSES = ['AC40', 'AC75', 'SailGP F50', 'Nacra 17', 'WASZP', 'iQFOiL'];

export function Setup({ onStart }: { onStart: (s: RaceSetup) => void }) {
  const cls = CLASSES[0]!;
  const [venueId, setVenueId] = useState(VENUES[0]!.id);
  const venue = VENUES.find((v) => v.id === venueId) ?? VENUES[0]!;
  const [tws, setTws] = useState(venue.wind.defaultTwsKn);
  const [seedText, setSeedText] = useState(venue.defaultSeed);
  const pickVenue = (id: string) => {
    const v = VENUES.find((x) => x.id === id)!;
    setVenueId(id);
    setTws(v.wind.defaultTwsKn);
    setSeedText(v.defaultSeed);
  };
  const [rivals, setRivals] = useState(3);
  const [skill, setSkill] = useState<SkillLevel>('national');

  return (
    <div className="setup">
      <h1>Foiling race simulator</h1>
      <p className="dim">Prototype: one class, seven venues, steady wind, one windward-leeward lap against game-sailed rivals.</p>

      <label>Class</label>
      <div className="choices">
        <button className="choice active">{cls.name}</button>
        {LATER_CLASSES.map((c) => (
          <button key={c} className="choice" disabled title="Later phase">
            {c}
          </button>
        ))}
      </div>

      <label>Venue</label>
      <div className="choices">
        {VENUES.map((v) => (
          <button key={v.id} className={`choice ${v.id === venue.id ? 'active' : ''}`} onClick={() => pickVenue(v.id)}>
            {v.name}
          </button>
        ))}
      </div>
      <p className="dim small">
        {waterKind(venue.waterDensityKgM3)}, wind from {venue.wind.twdDeg}° ({venue.wind.twsRangeKn[0]} to{' '}
        {venue.wind.twsRangeKn[1]} kn), waves about {venue.seaState.waveHeightM} m at {venue.wind.defaultTwsKn} kn,{' '}
        {venue.course.legLengthM} m legs.
      </p>

      <label>
        Wind: <b>{tws} kn</b> steady
      </label>
      <input
        type="range"
        min={venue.wind.twsRangeKn[0]}
        max={venue.wind.twsRangeKn[1]}
        step={1}
        value={tws}
        onChange={(e) => setTws(Number(e.target.value))}
      />

      <label>Rivals</label>
      <div className="choices">
        {FLEET_SIZES.map((n) => (
          <button key={n} className={`choice ${n === rivals ? 'active' : ''}`} onClick={() => setRivals(n)}>
            {n}
          </button>
        ))}
      </div>

      <label>Rival skill</label>
      <div className="choices">
        {SKILL_LEVELS.map((k) => (
          <button key={k} className={`choice ${k === skill ? 'active' : ''}`} onClick={() => setSkill(k)}>
            {SKILLS[k].label}
          </button>
        ))}
      </div>
      <p className="dim small skill-blurb">{SKILLS[skill].blurb}</p>

      <label>Seed</label>
      <input className="seed" value={seedText} onChange={(e) => setSeedText(e.target.value)} />
      <p className="dim small">
        Same seed and inputs give the same race. Each venue starts from its own seed sequence ({venue.defaultSeed}); change
        the number for a new start draw.
      </p>

      <button
        className="start"
        onClick={() =>
          onStart({ cls, venue, twsKn: tws, seed: seedFromString(seedText), fleet: { count: rivals, skill } })
        }
      >
        Go to the start
      </button>

      <div className="help">
        <h3>Controls</h3>
        <table>
          <tbody>
            <tr><td>← → or A D</td><td>Steer (hold Shift for fine steering)</td></tr>
            <tr><td>↑ ↓ or W S</td><td>Sheet in / ease (switches to manual trim)</td></tr>
            <tr><td>T</td><td>Toggle auto trim</td></tr>
            <tr><td>E / Q</td><td>Ride height up / down (wand setting)</td></tr>
            <tr><td>Z X, + − buttons, mouse wheel</td><td>Zoom (pinch on a touch screen)</td></tr>
            <tr><td>V</td><td>Course overview</td></tr>
            <tr><td>I</td><td>Force readout for tuning</td></tr>
            <tr><td>Space or P / R</td><td>Pause / restart</td></tr>
          </tbody>
        </table>
        <p className="dim small">
          The race: 60 s countdown, cross the line upwards after the gun, round the windward mark leaving it to port,
          finish downwind through the start line. Laylines are drawn from the boat's own polar. Rivals sail
          the same boat under the same physics and rules; skill changes their starts, angles, layline calls and
          trim, not their boat speed. Boats pass through each other: there are no collisions or right-of-way rules yet.
        </p>
      </div>
    </div>
  );
}
