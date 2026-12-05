import { z } from 'zod';
import { slugSchema } from '../../rules/common';
import { regimeSchema } from '../../rules/regime';
import { isoDateSchema } from '../../schemas';
import { defineContract } from '../define';
import { regimeSummarySchema } from './settings';

// The Regime Library (F1.3): every regime this version of Clockwork ships, in
// plain words, and what each does for the site's legal entities. Read-only.

const id = z.string().min(1).max(200);

/** What a regime does here (L3): the entities it applies to now, and those it will. */
export const regimeHereSchema = z.object({
  appliesTo: z.array(id).max(50),
  upcoming: z
    .array(
      z.object({
        entityId: id,
        effectiveFrom: isoDateSchema,
        /** Awaiting its rule-making (ADR-41): `effectiveFrom` is the enactment, not a start date. Added after v1 shipped. */
        pending: z.boolean().optional(),
      }),
    )
    .max(50),
});
export type RegimeHere = z.infer<typeof regimeHereSchema>;

export const listRegimes = defineContract({
  version: 'v1',
  area: 'regimes',
  action: 'list',
  input: z.strictObject({}),
  output: z.object({
    /** False before the site has an entity profile: nothing applies yet. */
    profile: z.boolean(),
    entities: z.array(z.object({ id, name: z.string().min(1).max(500) })).max(50),
    regimes: z
      .array(
        regimeSummarySchema.extend({ obligations: z.int().nonnegative(), here: regimeHereSchema }),
      )
      .max(100),
  }),
});

export const getRegime = defineContract({
  version: 'v1',
  area: 'regimes',
  action: 'get',
  input: z.strictObject({ id: slugSchema.max(64) }),
  output: z.object({
    /** The rule document as Clockwork validated and evaluates it (L2, L4). */
    regime: regimeSchema,
    here: regimeHereSchema,
    profile: z.boolean(),
    entities: z.array(z.object({ id, name: z.string().min(1).max(500) })).max(50),
  }),
});
