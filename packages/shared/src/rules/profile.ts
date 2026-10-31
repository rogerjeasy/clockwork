import { z } from 'zod';
import { isoDateSchema, zoneSchema } from '../schemas';
import { calendarIdSchema, countryCodeSchema, duplicates, slugSchema } from './common';

// The Entity Profile (PRODUCT.md F1): the legal entities an installation reports
// for. Stored data, so keys are camelCase like the rest of the app's records.

// Every view of the profile lists all of it (F1.1, F1.2), so these caps are
// the views' own: a profile within them can always be served.
const name = z.string().min(1).max(200);
const MAX_LIST = 50;
const MAX_ENTITIES = 50;

const regulatorSchema = z.strictObject({
  name,
  shortName: z.string().min(1).max(16),
  /** The zone the regulator's deadlines are shown and counted in. */
  zone: zoneSchema,
});

const entitySchema = z.strictObject({
  id: slugSchema,
  name,
  country: countryCodeSchema,
  zone: zoneSchema,
  /** The entity's public-holiday calendar, used for closed-day relief. */
  calendar: calendarIdSchema,
  sectorTags: z.array(slugSchema).max(MAX_LIST),
  jurisdictions: z.array(z.string().min(2).max(8)).max(MAX_LIST),
  /** Keyed by the `counterpart.regulator` names that regimes use, such as `dora`. */
  regulators: z
    .record(slugSchema, regulatorSchema)
    .refine((regulators) => Object.keys(regulators).length <= MAX_LIST, 'Too many regulators'),
  /**
   * The group entity this one belongs to. A parent is affected whenever a
   * subsidiary is: a listed parent reports a subsidiary's incident (SEC Item 1.05).
   */
  parentId: slugSchema.optional(),
  /** Last financial year's turnover; NIS2 IR 2024/2690 Art. 3(1)(a) compares losses with it. */
  annualTurnoverEur: z.number().positive().optional(),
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
    name,
    entities: z.array(entitySchema).min(1).max(MAX_ENTITIES),
    /** Ad-hoc closures no rule can predict, such as an unscheduled SEC closure. */
    closures: z.array(closureSchema).max(500).default([]),
  })
  .superRefine((profile, ctx) => {
    for (const id of duplicates(profile.entities.map((entity) => entity.id))) {
      ctx.addIssue({ code: 'custom', message: `Duplicate entity "${id}"` });
    }
    const parents = new Map(profile.entities.map((entity) => [entity.id, entity.parentId]));
    for (const entity of profile.entities) {
      if (entity.parentId !== undefined && !parents.has(entity.parentId)) {
        ctx.addIssue({
          code: 'custom',
          message: `Entity "${entity.id}" names unknown parent "${entity.parentId}"`,
        });
      }
      const seen = new Set<string>();
      for (let at = entity.parentId; at !== undefined && !seen.has(at); at = parents.get(at)) {
        if (at === entity.id) {
          ctx.addIssue({ code: 'custom', message: `Entity "${entity.id}" is its own ancestor` });
        }
        seen.add(at);
      }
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
