# Foiling race simulator: week 1 prototype

One class (International Moth), one venue (Lake Garda north, Ora thermal), steady wind, one windward-leeward lap, top-down view, keyboard and touch controls. Built to the week 1 scope in ARCHITECTURE.md and nothing beyond it.

```bash
npm install
npm run dev        # local dev server
npm test           # Vitest: physics, polar bands, course logic, determinism, full scripted races
npm run polar      # print the Moth polar from 5 to 22 kn, for tuning
npm run build      # type-check + static build to dist/ (not deployed)
```

## What is in

- `src/sim/`: pure TypeScript, no DOM or React. Fixed 60 Hz timestep, mulberry32 seeded RNG (only used for the start position and wave phases this phase). The same seed and inputs give a bit-identical race, and a test checks this.
  - `physics.ts`: apparent wind, sail lift and drag from a table, a side-force cap from righting moment, wand-controlled flap, foil lift and heave damping, hull buoyancy and drag that scale with the load the hull carries, strut drag, side-force induced drag, and a speed-limited turn rate. Takeoff and touchdown fall out of the force balance; they are not scripted.
  - `polar.ts`: builds the polar by running the physics to steady state at each true wind angle. Laylines, the HUD target speed and the tuning tests all use it.
  - `race.ts`, `course.ts`: 60 s sequence, start line, OCS with return, port rounding of the windward mark, downwind finish through the start line, course bounds flag.
  - `schema.ts`: Zod schemas. Class and venue JSON files are validated at load.
- `src/data/`: `classes/moth.json` and `venues/garda.json`, each carrying a `sources` block for its numbers.
- `src/render/canvas.ts`: Canvas 2D (PixiJS isn't needed at this scale). Wind-up view, laylines, a trail coloured by flight state, a shadow offset by ride height, and a minimap.
- `src/ui/`: React setup screen, HUD, force readout (press I), touch buttons.

## Controls

| Key | Action |
| --- | --- |
| ← → or A D | Steer, hold Shift for fine |
| ↑ ↓ or W S | Sheet in / ease (switches to manual trim) |
| T | Toggle auto trim |
| E / Q | Ride height up / down |
| Z X, mouse wheel | Zoom |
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

## Reference results (`npm test`, seed 7, scripted helm)

| TWS | Best upwind | Best downwind | Lap time from gun | Foiling |
| --- | --- | --- | --- | --- |
| 8 kn | 45°, 12.4 kn | 130°, 18.0 kn | 392 s | 85% |
| 12 kn | 45°, 14.8 kn | 140°, 23.5 kn | 263 s | 94% |
| 18 kn | 45°, 16.7 kn | 140°, 29.9 kn | 237 s | 90% |

See TUNING.md for what needs hand-tuning.
