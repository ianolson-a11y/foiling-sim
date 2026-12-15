import mothJson from './classes/moth.json';
import gardaJson from './venues/garda.json';
import { parseClass, parseVenue } from '../sim/schema';
import type { BoatClass, Venue } from '../sim/schema';

// Validated at load, so a bad tuning value fails loudly at startup instead of mid-race.
export const CLASSES: readonly BoatClass[] = [parseClass(mothJson)];
export const VENUES: readonly Venue[] = [parseVenue(gardaJson)];
