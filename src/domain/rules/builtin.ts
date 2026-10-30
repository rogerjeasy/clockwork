import { parseImpactCatalogue, type ImpactCatalogue } from '@clockwork/shared/impact';
import {
  parseEntityProfile,
  parseRegime,
  type EntityProfile,
  type Regime,
} from '@clockwork/shared/rules';
import northwindImpact from '../../../rules/demo/northwind-impact.json';
import northwind from '../../../rules/demo/northwind-profile.json';
import dora from '../../../rules/regimes/eu-dora.json';
import gdpr from '../../../rules/regimes/eu-gdpr.json';
import nis2 from '../../../rules/regimes/eu-nis2.json';
import fcaPra from '../../../rules/regimes/uk-fca-pra.json';
import sec from '../../../rules/regimes/us-sec-8k.json';

function nameOf(input: unknown, index: number): string {
  if (
    typeof input === 'object' &&
    input !== null &&
    'id' in input &&
    typeof input.id === 'string'
  ) {
    return input.id;
  }
  return `#${String(index)}`;
}

/**
 * Validates regime documents, failing loudly on the first invalid one: a rule
 * that does not validate must never be evaluated (ARCHITECTURE.md §7.2).
 */
export function loadRegimes(inputs: readonly unknown[]): readonly Regime[] {
  return inputs.map((input, index) => {
    const result = parseRegime(input);
    if (!result.success) {
      throw new Error(`Invalid regime "${nameOf(input, index)}": ${result.error.message}`);
    }
    return result.data;
  });
}

/** The regimes shipped with this app version (design D4). */
export const BUILTIN_REGIMES: readonly Regime[] = loadRegimes([dora, nis2, gdpr, sec, fcaPra]);

/** Validates an Entity Profile, failing loudly when it is invalid. */
export function loadProfile(input: unknown): EntityProfile {
  const result = parseEntityProfile(input);
  if (!result.success) throw new Error(`Invalid profile: ${result.error.message}`);
  return result.data;
}

/** The Northwind demo profile (DESIGN.md §9, design D7). */
export const DEMO_PROFILE: EntityProfile = loadProfile(northwind);

/** Validates an impact catalogue, failing loudly when it is invalid. */
export function loadCatalogue(input: unknown): ImpactCatalogue {
  const result = parseImpactCatalogue(input);
  if (!result.success) throw new Error(`Invalid impact catalogue: ${result.error.message}`);
  return result.data;
}

/** The Northwind demo catalogue (DESIGN.md §9); the seed links its customers to JSM. */
export const DEMO_CATALOGUE: ImpactCatalogue = loadCatalogue(northwindImpact);

/**
 * How the demo incident is linked (DESIGN.md §9): "Card authorisation failures,
 * EU" touches the gateway and the vault, and Acme Ltd raised it.
 */
export const DEMO_LINKS = {
  serviceIds: ['auth-gateway', 'card-vault'],
  namedCustomerId: 'acme',
} as const;
