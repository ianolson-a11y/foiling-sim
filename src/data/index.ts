import mothJson from './classes/moth.json';
import gardaJson from './venues/garda.json';
import fremantleJson from './venues/fremantle.json';
import aucklandJson from './venues/auckland.json';
import sydneyJson from './venues/sydney.json';
import pensacolaJson from './venues/pensacola.json';
import naplesJson from './venues/naples.json';
import barcelonaJson from './venues/barcelona.json';
import { parseClass, parseVenue } from '../sim/schema';
import type { BoatClass, Venue } from '../sim/schema';

// Validated at load, so a bad tuning value fails loudly at startup instead of mid-race.
export const CLASSES: readonly BoatClass[] = [parseClass(mothJson)];
// Garda stays first: the tests and the reference results in the README use it.
export const VENUES: readonly Venue[] = [
  gardaJson,
  fremantleJson,
  aucklandJson,
  sydneyJson,
  pensacolaJson,
  naplesJson,
  barcelonaJson,
].map(parseVenue);
