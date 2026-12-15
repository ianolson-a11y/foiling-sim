# Tuning register: Moth

Every physics number lives in `src/data/classes/moth.json`. Its `sources` block records where each value came from. Most are estimates and none has been checked against a published VPP yet. Run `npm run polar` after any change, then `npm test` to check the target bands in `targets`.

## Hand-tune first (largest effect on feel)

| Parameter | Current | What it does |
| --- | --- | --- |
| `flightControl.gainPerM` | 1.6 CL/m | Wand gearing. Higher gives a stiffer, twitchier ride, lower gives a softer ride that drifts more with speed. At 25 kn the boat flies about 0.25 m above its setting. |
| `flightControl.clNeutral` | 0.35 | Flap lift at zero ride-height error. Sets where equilibrium sits against the setting. |
| `foils.clMax` | 0.95 | Highest lift the flap can make, and so the takeoff speed: about 7.3 kn boat speed on 0.15 m² of foil in fresh water. |
| `foils.mainAreaM2`, `rudderAreaM2` | 0.11, 0.04 | Takeoff speed and drag at top speed. |
| `stability.rightingMomentNm` / `heelingArmM` | 1150 / 2.5 | Side-force cap (460 N). Sets upwind power and when the sailor depowers. |
| `foils.profileCd0`, `strutCd`, `sprayCdAM2` | 0.0075, 0.012, 0.0002 | Top-end drag, and so top speed. |
| `hull.residuaryTable` | generic | Displacement drag hump. Sets how hard it is to get over to foiling in marginal wind. |
| `steering.turnDragFactor` | 0.12 | Speed lost in tacks and gybes. |

## Behaviour that comes out of the model and is worth checking against real sailing

- Takeoff from rest happens at about 6 kn TWS on a reach and not at 5 kn. Foiling holds at upwind and broad angles down to about 7 kn once flying (hysteresis).
- At 8 kn the boat falls off the foils if it bears away too early. It has to reach up to flying speed first. The test helm needed that rule to finish.
- Upwind the sailor is depowered by about 45% at 14 kn. Downwind there is no depowering.
- The best downwind angle moves from 130° at 8 kn to 140° at 12 to 18 kn and 150° at 22 kn.

## Open questions for Ian

- Sailor mass: the class file assumes 75 kg. What figure should it use?
- Which published Moth polar or race GPS tracks should the targets be validated against?
- Should the wand show its real behaviour of riding higher at speed, or should the controller hold the setting more tightly?
