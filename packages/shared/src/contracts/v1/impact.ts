import { z } from 'zod';
import { criticalitySchema, dataCategorySchema } from '../../impact/catalogue';
import { incidentImpactSchema } from '../../impact/context';
import { issueKeySchema, utcInstantSchema } from '../../schemas';
import { defineContract } from '../define';
import { idempotencyKeySchema, reasonSchema } from './mutations';

const id = z.string().min(1).max(64);

/**
 * The Impact tab (DESIGN.md S4): what the incident touches, the catalogue it
 * was resolved against, and what the caller may do. Tolerant objects, closed
 * enums (docs/standards/api.md).
 */
export const impactViewSchema = z.object({
  issueKey: issueKeySchema,
  generatedAt: utcInstantSchema,
  awarenessAt: utcInstantSchema,
  /** Null when the site has no entity profile: entities and regulators need one. */
  impact: incidentImpactSchema.nullable(),
  /** The catalogue's services, which the affected-services dialog offers. */
  catalogue: z.object({
    services: z.array(
      z.object({
        id,
        name: z.string().min(1).max(200),
        criticality: criticalitySchema,
        dataCategories: z.array(dataCategorySchema),
      }),
    ),
    customers: z.int().nonnegative(),
  }),
  /** Names for the account ids the view mentions; hidden accounts are left out. */
  people: z.array(z.object({ accountId: z.string().min(1), displayName: z.string() })),
  access: z.object({
    /** May record the affected services (Jira's Edit issues permission). */
    canEdit: z.boolean(),
    /** May load the Northwind demo here (Jira admins, while the catalogue is empty). */
    canLoadDemo: z.boolean(),
    /** May track a contract clause as an obligation (D17). */
    canTrack: z.boolean(),
  }),
});
export type ImpactView = z.infer<typeof impactViewSchema>;

/** What an incident touches and whom we may owe (PRODUCT.md F3). */
export const getImpact = defineContract({
  version: 'v1',
  area: 'impact',
  action: 'get',
  input: z.strictObject({}),
  output: impactViewSchema,
});

/**
 * Records the full set of services the incident affects; each call is an
 * evidence event with who and when (ADR-25). A reason is asked for when a
 * service is removed.
 */
export const setAffectedServices = defineContract({
  version: 'v1',
  area: 'impact',
  action: 'setServices',
  input: z.strictObject({
    serviceIds: z
      .array(id)
      .max(50)
      .refine((ids) => new Set(ids).size === ids.length, 'A service is listed twice'),
    reason: reasonSchema.nullable(),
    idempotencyKey: idempotencyKeySchema,
  }),
  output: impactViewSchema,
});

/**
 * Loads the Northwind demo: the profile if there is none, the catalogue, JSM
 * organisations for its customers and links from this incident (design D11, D13).
 */
export const loadDemoImpact = defineContract({
  version: 'v1',
  area: 'impact',
  action: 'loadDemo',
  input: z.strictObject({ idempotencyKey: idempotencyKeySchema }),
  output: impactViewSchema.extend({
    seed: z.object({
      /**
       * `not_permitted`: the caller may not create organisations or add them to
       * this service desk (D14); `no_service_desk`: the incident's project has
       * none. Either way the customers stay in Clockwork's catalogue.
       */
      organizations: z.enum(['linked', 'not_permitted', 'no_service_desk']),
    }),
  }),
});
