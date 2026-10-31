import type { Counterpart } from '@clockwork/shared';
import { COPY } from '../copy';

/** Who an obligation is owed to, in a few words. */
export function counterpartName(counterpart: Counterpart): string {
  switch (counterpart.kind) {
    case 'regulator':
      return counterpart.shortName;
    case 'party':
      return counterpart.name;
    case 'missing_regulator':
      return COPY.obligation.missingRegulator;
  }
}

/** The regime and obligation, e.g. `DORA · Initial notification`. */
export function obligationTitle(obligation: {
  readonly regime: { readonly shortName: string };
  readonly label: string;
}): string {
  return `${obligation.regime.shortName} · ${obligation.label}`;
}
