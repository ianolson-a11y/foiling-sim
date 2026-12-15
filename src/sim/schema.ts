import { z } from 'zod';

const range = z.tuple([z.number(), z.number()]).refine(([a, b]) => a <= b, 'range min must be <= max');
const pos = z.number().positive();
const nonNeg = z.number().nonnegative();

/** Strictly increasing first column, so linear interpolation is well defined. */
function increasing<T extends z.ZodTypeAny>(row: T) {
  return z
    .array(row)
    .min(2)
    .refine(
      (rows) => rows.every((r, i) => i === 0 || (r as number[])[0]! > (rows[i - 1] as number[])[0]!),
      'table first column must be strictly increasing',
    );
}

export const ClassSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  status: z.string(),
  sources: z.record(z.string(), z.string()),
  mass: z.object({ boatKg: pos, crewKg: pos }),
  hull: z.object({
    lengthM: pos,
    waterplaneAreaM2: pos,
    depthM: pos,
    wettedAreaM2: pos,
    frictionCd: pos,
    heaveDampingNsPerM: nonNeg,
    residuaryTable: increasing(z.tuple([nonNeg, nonNeg])),
  }),
  sail: z
    .object({
      areaM2: pos,
      boomMinDeg: nonNeg,
      boomMaxDeg: z.number().max(95),
      coeffTable: increasing(z.tuple([z.number().min(0).max(180), z.number(), nonNeg])),
    })
    .refine((s) => s.boomMinDeg < s.boomMaxDeg, 'boomMinDeg must be < boomMaxDeg'),
  windage: z.object({ cdaM2: nonNeg }),
  stability: z.object({ rightingMomentNm: pos, heelingArmM: pos }),
  foils: z
    .object({
      mainAreaM2: pos,
      mainSpanM: pos,
      rudderAreaM2: pos,
      rudderSpanM: pos,
      spanEfficiency: z.number().gt(0).max(1),
      profileCd0: pos,
      profileK: nonNeg,
      liftSlopePerRad: pos,
      clMin: z.number(),
      clMax: pos,
      strutLengthM: pos,
      strutChordM: pos,
      strutCd: pos,
      sprayCdAM2: nonNeg,
      sideSpanEfficiency: z.number().gt(0).max(1),
      breachMarginM: pos,
    })
    .refine((f) => f.clMin < f.clMax, 'clMin must be < clMax'),
  flightControl: z
    .object({
      clNeutral: z.number(),
      gainPerM: pos,
      flapResponseS: pos,
      rideHeightMinM: nonNeg,
      rideHeightMaxM: pos,
      rideHeightDefaultM: pos,
    })
    .refine(
      (c) => c.rideHeightMinM <= c.rideHeightDefaultM && c.rideHeightDefaultM <= c.rideHeightMaxM,
      'ride height default must sit inside min..max',
    ),
  steering: z.object({
    maxYawRateDegS: pos,
    minYawRateDegS: nonNeg,
    minTurnRadiusM: pos,
    rudderResponseS: pos,
    turnDragFactor: nonNeg,
  }),
  targets: z.object({
    takeoffTwsKn: range,
    polar: z.array(z.object({ twsKn: pos, upwindBspKn: range, downwindBspKn: range })),
  }),
});

export const VenueSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  /** Seed text the setup screen offers for this venue; each venue gets its own sequence. */
  defaultSeed: z.string().min(1),
  sources: z.record(z.string(), z.string()),
  location: z.object({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) }),
  waterDensityKgM3: z.number().min(990).max(1035),
  airDensityKgM3: z.number().min(1.0).max(1.35),
  wind: z
    .object({ twdDeg: z.number().min(0).lt(360), twsRangeKn: range, defaultTwsKn: pos })
    .refine((w) => w.defaultTwsKn >= w.twsRangeKn[0] && w.defaultTwsKn <= w.twsRangeKn[1], 'default TWS outside range'),
  seaState: z.object({ waveHeightM: nonNeg, wavePeriodS: pos }),
  course: z.object({
    legLengthM: pos,
    startLineLengthM: pos,
    boundsHalfWidthM: pos,
    boundsBelowStartM: pos,
    boundsAboveWindwardM: pos,
    markRadiusM: pos,
    startSequenceS: pos,
  }),
});

export type BoatClass = z.infer<typeof ClassSchema>;
export type Venue = z.infer<typeof VenueSchema>;

export function parseClass(data: unknown): BoatClass {
  return ClassSchema.parse(data);
}

export function parseVenue(data: unknown): Venue {
  return VenueSchema.parse(data);
}
