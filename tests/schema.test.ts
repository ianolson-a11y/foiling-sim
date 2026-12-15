import { describe, expect, it } from 'vitest';
import moth from '../src/data/classes/moth.json';
import garda from '../src/data/venues/garda.json';
import { ClassSchema, VenueSchema } from '../src/sim/schema';
import { VENUES } from '../src/data';

describe('data files', () => {
  it('Moth class validates', () => {
    expect(ClassSchema.safeParse(moth).success).toBe(true);
  });
  it('Garda venue validates', () => {
    expect(VenueSchema.safeParse(garda).success).toBe(true);
  });
  it('every venue loads, with a unique id and default seed', () => {
    expect(VENUES.map((v) => v.id)).toEqual(['garda-north', 'fremantle', 'auckland', 'sydney', 'pensacola', 'naples', 'barcelona']);
    expect(new Set(VENUES.map((v) => v.defaultSeed)).size).toBe(VENUES.length);
  });
  it('rejects inverted foil lift limits', () => {
    const bad = structuredClone(moth);
    bad.foils.clMin = 2;
    expect(ClassSchema.safeParse(bad).success).toBe(false);
  });
  it('rejects a non-monotonic sail table', () => {
    const bad = structuredClone(moth);
    bad.sail.coeffTable[3]![0] = 1;
    expect(ClassSchema.safeParse(bad).success).toBe(false);
  });
  it('rejects a default wind outside the venue range', () => {
    const bad = structuredClone(garda);
    bad.wind.defaultTwsKn = 40;
    expect(VenueSchema.safeParse(bad).success).toBe(false);
  });
});
