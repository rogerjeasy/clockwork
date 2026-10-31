import { z } from 'zod';
import {
  contractSchema,
  customerSchema,
  impactCatalogueSchema,
  serviceSchema,
} from '../../impact/catalogue';
import { utcInstantSchema } from '../../schemas';
import { defineContract } from '../define';
import { idempotencyKeySchema } from './mutations';

// The services, customers and contracts editor (F1.2): a subpage of the global
// page. Tolerant objects, closed enums (docs/standards/api.md).

const id = z.string().min(1).max(200);
const text = z.string().min(1).max(500);
const people = z.array(z.object({ accountId: id, displayName: text })).max(500);
const itemId = z.string().min(1).max(64);

export const catalogueViewSchema = z.object({
  /**
   * The stored document itself, validated as stored, so an edit applies to
   * exactly what the page read. Null before anything is described.
   */
  catalogue: impactCatalogueSchema.nullable(),
  /** Who changed it last; null before anyone saved it through Clockwork. */
  changed: z
    .object({ version: z.int().nonnegative(), at: utcInstantSchema, by: id.nullable() })
    .nullable(),
  /** The profile's legal entities, which may provide a service. */
  entities: z.array(z.object({ id, name: text })).max(50),
  /** Jira admins, and Compliance and Account Owners granted through a group (C2). */
  canEdit: z.boolean(),
  people,
});
export type CatalogueView = z.infer<typeof catalogueViewSchema>;

export const getCatalogue = defineContract({
  version: 'v1',
  area: 'catalogue',
  action: 'get',
  input: z.strictObject({}),
  output: catalogueViewSchema,
});

/** One edit (C3): add or replace one item by its id, or remove one. */
export const catalogueChangeSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('service.upsert'), service: serviceSchema }),
  z.strictObject({ kind: z.literal('service.remove'), id: itemId }),
  z.strictObject({ kind: z.literal('customer.upsert'), customer: customerSchema }),
  z.strictObject({ kind: z.literal('customer.remove'), id: itemId }),
  z.strictObject({ kind: z.literal('contract.upsert'), contract: contractSchema }),
  z.strictObject({ kind: z.literal('contract.remove'), id: itemId }),
]);
export type CatalogueChangeInput = z.infer<typeof catalogueChangeSchema>;

export const changeCatalogue = defineContract({
  version: 'v1',
  area: 'catalogue',
  action: 'change',
  input: z.strictObject({
    change: catalogueChangeSchema,
    /** The version the page read; a change on top of someone else's is refused. */
    expectedVersion: z.int().nonnegative(),
    idempotencyKey: idempotencyKeySchema,
  }),
  output: catalogueViewSchema,
});

export const catalogueOrganizations = defineContract({
  version: 'v1',
  area: 'catalogue',
  action: 'organizations',
  input: z.strictObject({}),
  output: z.object({
    organizations: z
      .array(z.object({ id: z.string().regex(/^\d+$/).max(32), name: text }))
      .max(5000),
  }),
});

/** One difference between two versions, named as people read it (C9). */
export const catalogueItemChangeSchema = z.object({
  kind: z.enum(['added', 'changed', 'removed']),
  item: z.enum(['service', 'customer', 'contract']),
  id: itemId,
  name: text,
});

export const catalogueHistory = defineContract({
  version: 'v1',
  area: 'catalogue',
  action: 'history',
  input: z.strictObject({}),
  output: z.object({
    entries: z
      .array(
        z.object({
          version: z.int().nonnegative(),
          at: utcInstantSchema,
          by: id.nullable(),
          changes: z.array(catalogueItemChangeSchema).max(20_000),
        }),
      )
      .max(50),
    people,
  }),
});
