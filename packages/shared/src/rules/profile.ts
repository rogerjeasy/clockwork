import { z } from 'zod';
import { isoDateSchema, zoneSchema } from '../schemas';
import { calendarIdSchema, countryCodeSchema, duplicates, slugSchema } from './common';
import { isLei } from './lei';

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

/** An LEI (ISO 17442) whose check digits are right. */
export const leiSchema = z
  .string()
  .refine(isLei, 'Must be an LEI (ISO 17442) with valid check digits');

/** An ISO 4217 currency code. Any three capitals: the list changes, and a regulator names its own. */
export const currencyCodeSchema = z
  .string()
  .regex(/^[A-Z]{3}$/, 'Must be an ISO 4217 code such as EUR');

const PHONE = /^\+[\d ().-]{1,31}$/;

/**
 * A phone number written with its international prefix, as DORA 1.9 asks
 * ("+33XXXXXXXXX"): a plus, then 7 to 15 digits (E.164's limit), with the
 * spaces, dots, dashes and brackets people write between them.
 */
export function isPhoneNumber(value: string): boolean {
  const digits = value.replace(/\D/g, '').length;
  return PHONE.test(value) && digits >= 7 && digits <= 15;
}

/** Someone a regulator can call about a notice. Personal data: never logged. */
export const contactSchema = z.strictObject({
  name,
  email: z.email().max(254),
  phone: z.string().refine(isPhoneNumber, 'Must be a phone number with its international prefix'),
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
  // Stable facts every notice asks for (DORA ITS 2025/302 fields 1.3, 1.7–1.15),
  // kept here so nobody retypes them under a deadline. All optional: profiles
  // stored before them stay valid at schemaVersion 1.
  lei: leiSchema.optional(),
  /** The currency the entity's notices report amounts in (DORA 1.15). */
  reportingCurrency: currencyCodeSchema.optional(),
  /** Who regulators call about the entity's notices (DORA 1.7–1.12). */
  contacts: z
    .strictObject({ primary: contactSchema.optional(), secondary: contactSchema.optional() })
    .optional(),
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
export type Contact = z.output<typeof contactSchema>;

/** Validates an unknown value as an Entity Profile. */
export function parseEntityProfile(input: unknown): z.ZodSafeParseResult<EntityProfile> {
  return entityProfileSchema.safeParse(input);
}
