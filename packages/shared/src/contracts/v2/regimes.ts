import { z } from 'zod';
import { slugSchema } from '../../rules/common';
import { regimeSchema } from '../../rules/regime';
import { defineContract } from '../define';
import { regimeHereSchema } from '../v1/regimes';

// One regime of the Regime Library (F1.3), as the rule document Clockwork
// evaluates. Version 2 since the international regimes (ADR-42) added fact
// paths to the rule vocabulary and the trigger's stated event time: a new
// value in an output enum breaks an older reader (docs/standards/api.md). The
// Regime Library was v1's only caller and moved with it, so v1 is gone.

const id = z.string().min(1).max(200);

export const getRegime = defineContract({
  version: 'v2',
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
