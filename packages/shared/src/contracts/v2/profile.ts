import { z } from 'zod';
import { utcInstantSchema } from '../../schemas';
import { defineContract } from '../define';
import { entityReadinessSchema, peopleSchema, profileEdit } from '../v1/settings';

// The Entity profile's review and history (F1.1 P7). Version 2 since an entity
// gained its LEI, reporting currency and contacts: the fields a change names
// is a closed output enum, and a new value breaks an older reader
// (docs/standards/api.md). The profile page was v1's only caller and moved
// with it, so v1 is gone.

const id = z.string().min(1).max(200);
const text = z.string().min(1).max(500);

const entityFieldSchema = z.enum([
  'name',
  'country',
  'zone',
  'calendar',
  'sectorTags',
  'jurisdictions',
  'regulators',
  'parentId',
  'annualTurnoverEur',
  'lei',
  'reportingCurrency',
  'contacts',
]);

/** One change between two versions of the profile (P7). */
export const profileChangeSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('profile_named'), name: text }),
  z.object({ kind: z.literal('entity_added'), entityId: id, name: text }),
  z.object({ kind: z.literal('entity_removed'), entityId: id, name: text }),
  z.object({
    kind: z.literal('entity_changed'),
    entityId: id,
    name: text,
    fields: z.array(entityFieldSchema).max(20),
  }),
  z.object({ kind: z.literal('closures_changed') }),
]);
export type ProfileChangeView = z.infer<typeof profileChangeSchema>;

/** What an edit does to one obligation of an open incident (P7). */
export const obligationEffectSchema = z.object({
  issueKey: id,
  summary: z.string().max(1000),
  obligationKey: id,
  title: text,
  kind: z.enum(['added', 'removed', 'moved']),
  /** For a removal: it has a decision, draft or submission, whose evidence stays on the incident. */
  recorded: z.boolean(),
  from: utcInstantSchema.nullable(),
  to: utcInstantSchema.nullable(),
});
export type ObligationEffectView = z.infer<typeof obligationEffectSchema>;

export const reviewProfile = defineContract({
  version: 'v2',
  area: 'profile',
  action: 'review',
  input: z.strictObject(profileEdit),
  output: z.object({
    changes: z.array(profileChangeSchema).max(200),
    readiness: z.array(entityReadinessSchema).max(50),
    effects: z.array(obligationEffectSchema).max(200),
    /** More effects than are listed, or incidents beyond the ones one read covers. */
    truncated: z.boolean(),
    /** Removing an obligation that carries a record needs a reason (P7). */
    reasonRequired: z.boolean(),
  }),
});

export const profileHistory = defineContract({
  version: 'v2',
  area: 'profile',
  action: 'history',
  input: z.strictObject({}),
  output: z.object({
    entries: z
      .array(
        z.object({
          version: z.int().nonnegative(),
          at: utcInstantSchema,
          by: id.nullable(),
          reason: z.string().max(2000).nullable(),
          changes: z.array(profileChangeSchema).max(200),
        }),
      )
      .max(50),
    people: peopleSchema,
  }),
});
