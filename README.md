# Foiling race simulator: week 1 prototype

One class (International Moth), seven venues (Lake Garda north, Fremantle, Auckland, Sydney Harbour, Pensacola, Naples, Barcelona), steady wind, one windward-leeward lap, top-down view, keyboard and touch controls. Built to the week 1 scope in ARCHITECTURE.md and nothing beyond it.

```bash
npm install
npm run dev        # local dev server
npm test           # Vitest: physics, polar bands, course logic, determinism, full scripted races
npm run polar      # print the Moth polar from 5 to 22 kn, for tuning
npm run fleet      # rival bots by skill level: finish times, starts, OCS, DNF (TWS=18 npm run fleet)
npm run build      # type-check + static build to dist/ (not deployed)
```

## What is in

- `src/sim/`: pure TypeScript, no DOM or React. Fixed 60 Hz timestep, mulberry32 seeded RNG (only used for the start position and wave phases this phase). The same seed and inputs give a bit-identical race, and a test checks this.
  - `physics.ts`: apparent wind, sail lift and drag from a table, a side-force cap from righting moment, wand-controlled flap, foil lift and heave damping, hull buoyancy and drag that scale with the load the hull carries, strut drag, side-force induced drag, and a speed-limited turn rate. Takeoff and touchdown fall out of the force balance; they are not scripted.
  - `polar.ts`: builds the polar by running the physics to steady state at each true wind angle. Laylines, the HUD target speed and the tuning tests all use it.
  - `race.ts`, `course.ts`: 60 s sequence, start line, OCS with return, port rounding of the windward mark, downwind finish through the start line, course bounds flag. The race holds the player's boat and one to five rivals; every boat runs through the same per-boat rules step. Boats still racing 240 s after the first finisher are DNF. `standings()` gives the live order.
  - `bot.ts`: game-sailed rivals. A bot sees only its own state, the course and the polar, and returns the same input a player does, so skill never changes boat speed. Five levels (club, state, national, international, Olympic) differ in start timing and time-on-distance judgement, per-board angle error, helm wobble, layline calls, trim lapses and relaunch patience. Rivals draw from their own seeded stream, so adding them never changes the player's race.
  - `schema.ts`: Zod schemas. Class and venue JSON files are validated at load.
- `src/data/`: `classes/moth.json` and one file per venue in `venues/`, each carrying a `sources` block for its numbers. A venue sets water and air density, the wind direction and range, waves, course size and its own default seed (`fremantle-1` and so on), which the setup screen loads when you pick it. The new venues' wind and sea numbers are general sailing knowledge at low to medium confidence; their `sources` say which.
- `src/render/canvas.ts`: Canvas 2D (PixiJS isn't needed at this scale). Wind-up view, laylines, a trail coloured by flight state, a shadow offset by ride height, and a minimap.
- `src/ui/`: React setup screen (rival count and skill), HUD with your place and the fleet order, results table, force readout (press I), touch buttons.

## Controls

| Key | Action |
| --- | --- |
| ← → or A D | Steer, hold Shift for fine |
| ↑ ↓ or W S | Sheet in / ease (switches to manual trim) |
| T | Toggle auto trim |
| E / Q | Ride height up / down |
| Z X, + − buttons, mouse wheel | Zoom. On a touch screen, pinch. |
| V | Course overview |
| I | Force readout |
| Space or P, R | Pause, restart |

## Simplifications to know about

- No leeway: the boat moves along its heading. Side force costs induced drag on the struts instead.
- No heel or pitch states. Heel is folded into the side-force cap, and pitch is ignored.
- No capsize and no nosedive. Over-flying the foil loses lift, and the boat drops back down.
- Auto trim picks the boom angle that gives the most drive each tick. Manual trim is there to feel the difference.
- Waves only move the water surface the wand reads and the hull's waterline. They don't change wind or heading.
- `tests/autopilot.ts` is a test helm, not the phase 3 bot.
- Rivals don't interact with you or each other: no collisions, no right of way, no wind shadow. Bots don't use tactics, such as picking a favoured side or covering.

## Reference results (`npm test`, seed 7, scripted helm)

| TWS | Best upwind | Best downwind | Lap time from gun | Foiling |
| --- | --- | --- | --- | --- |
| 8 kn | 45°, 12.4 kn | 130°, 18.0 kn | 392 s | 85% |
| 12 kn | 45°, 14.8 kn | 140°, 23.5 kn | 263 s | 94% |
| 18 kn | 45°, 16.7 kn | 140°, 29.9 kn | 237 s | 90% |

Rival bots (`npm run fleet`, 12 kn, 6 seeds × 5 boats per level):

| Level | Mean finish | Mean start after gun | OCS / 30 |
| --- | --- | --- | --- |
| Club | 308 s | 13.4 s | 0 |
| State | 284 s | 8.4 s | 0 |
| National | 266 s | 4.7 s | 0 |
| International | 257 s | 3.7 s | 1 |
| Olympic | 254 s | 1.9 s | 1 |

See TUNING.md for what needs hand-tuning. Skill profiles live in `SKILLS` in `src/sim/bot.ts`.
