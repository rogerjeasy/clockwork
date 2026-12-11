import { z } from 'zod';

// Its own module so the contracts, which every surface bundles, need not pull
// in the regime document's validator.

/** The human decision that makes a regime's obligations required. */
export const decisionKindSchema = z.enum(['classification', 'materiality', 'data_risk']);
export type DecisionKind = z.infer<typeof decisionKindSchema>;
