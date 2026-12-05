import type { OutputOf } from '@clockwork/shared';
import type { Regime } from '@clockwork/shared/rules';

type RegimeSummary = OutputOf<'v2.setup.get'>['regimes'][number];

/** A regime as the setup and the profile editor name it: no rule detail. */
export function regimeSummary(regime: Regime): RegimeSummary {
  return {
    id: regime.id,
    name: regime.name,
    shortName: regime.short_name,
    version: regime.version,
    jurisdiction: regime.jurisdiction,
    effectiveFrom: regime.effective_from,
    effectiveTo: regime.effective_to,
    ...(regime.pending && { pending: true }),
  };
}
