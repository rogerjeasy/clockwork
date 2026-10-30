import { z } from 'zod';
import { isoDateSchema, zoneSchema } from '../schemas';
import { calendarIdSchema, duplicates, slugSchema } from './common';

// The Entity Profile (PRODUCT.md F1): the legal entities an installation reports
// for. Stored data, so keys are camelCase like the rest of the app's records.

const regulatorSchema = z.strictObject({
  name: z.string().min(1),
  shortName: z.string().min(1).max(16),
  /** The zone the regulator's deadlines are shown and counted in. */
  zone: zoneSchema,
});

const entitySchema = z.strictObject({
  id: slugSchema,
  name: z.string().min(1),
  country: z.string().regex(/^[A-Z]{2}$/, 'Must be an ISO 3166 alpha-2 code'),
  zone: zoneSchema,
  /** The entity's public-holiday calendar, used for closed-day relief. */
  calendar: calendarIdSchema,
  sectorTags: z.array(slugSchema),
  jurisdictions: z.array(z.string().min(2).max(8)),
  /** Keyed by the `counterpart.regulator` names that regimes use, such as `dora`. */
  regulators: z.record(slugSchema, regulatorSchema),
});

const closureSchema = z.strictObject({
  calendar: calendarIdSchema,
  date: isoDateSchema,
  name: z.string().min(1),
});

/** A validated Entity Profile. */
export const entityProfileSchema = z
  .strictObject({
    schemaVersion: z.literal(1),
    name: z.string().min(1),
    entities: z.array(entitySchema).min(1),
    /** Ad-hoc closures no rule can predict, such as an unscheduled SEC closure. */
    closures: z.array(closureSchema).default([]),
  })
  .superRefine((profile, ctx) => {
    for (const id of duplicates(profile.entities.map((entity) => entity.id))) {
      ctx.addIssue({ code: 'custom', message: `Duplicate entity "${id}"` });
    }
  });

export type EntityProfile = z.output<typeof entityProfileSchema>;
export type EntityProfileInput = z.input<typeof entityProfileSchema>;
export type Entity = EntityProfile['entities'][number];
export type Closure = EntityProfile['closures'][number];

/** Validates an unknown value as an Entity Profile. */
export function parseEntityProfile(input: unknown): z.ZodSafeParseResult<EntityProfile> {
  return entityProfileSchema.safeParse(input);
}
