import { z } from 'zod';
import { slugSchema } from '../../rules/common';
import { defineContract } from '../define';
import { regimeHereSchema } from '../v1/regimes';

// One regime of the Regime Library (F1.3), as the rule document Clockwork
// evaluates. Version 2 since the international regimes (ADR-42) added fact
// paths to the rule vocabulary and the trigger's stated event time: a new
// value in an output enum breaks an older reader (docs/standards/api.md). The
// Regime Library was v1's only caller and moved with it, so v1 is gone.
// The document now travels as JSON text: the rule vocabulary grows with every
// release, and a closed enum in this output would force a new version each time.

const id = z.string().min(1).max(200);

/** The longest rule document the library serves; the largest built-in is about 15 kB. */
export const MAX_RULE_DOCUMENT = 200_000;

export const getRegime = defineContract({
  version: 'v2',
  area: 'regimes',
  action: 'get',
  input: z.strictObject({ id: slugSchema.max(64) }),
  output: z.object({
    /**
     * The rule document as Clockwork validated and evaluates it (L2, L4), as
     * JSON text. Readers parse it with the rule schema of their own version.
     */
    document: z.string().min(2).max(MAX_RULE_DOCUMENT),
    here: regimeHereSchema,
    profile: z.boolean(),
    entities: z.array(z.object({ id, name: z.string().min(1).max(500) })).max(50),
  }),
});
