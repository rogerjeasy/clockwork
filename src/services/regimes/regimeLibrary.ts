import type { OutputOf, RegimeHere } from '@clockwork/shared';
import type { EntityProfile, Regime } from '@clockwork/shared/rules';
import { applicability } from '../../domain/evaluate';
import { NotFoundError } from '../../platform/errors';
import type { ProfileStorePort } from '../../ports/profileStore';
import { regimeSummary } from '../settings/regimeSummary';

export interface RegimeLibraryDeps {
  readonly regimes: readonly Regime[];
  readonly profiles: Pick<ProfileStorePort, 'get'>;
  readonly now: () => string;
}

export interface RegimeLibrary {
  list(): Promise<OutputOf<'v1.regimes.list'>>;
  get(id: string): Promise<OutputOf<'v2.regimes.get'>>;
}

/**
 * The Regime Library (F1.3): the regimes this version ships, read-only, and
 * what each does for the site's entities, judged by the engine's own
 * `applicability` so the library and the clocks never disagree (L3).
 */
export function createRegimeLibrary(deps: RegimeLibraryDeps): RegimeLibrary {
  function here(regime: Regime, profile: EntityProfile | null, now: string): RegimeHere {
    const appliesTo: string[] = [];
    const upcoming: RegimeHere['upcoming'] = [];
    for (const entity of profile?.entities ?? []) {
      const status = applicability(regime, entity, now);
      // In force with no notice modelled yet still applies; the detail says no notice is modelled.
      if (status === 'in_force' || status === 'not_modelled') appliesTo.push(entity.id);
      else if (status === 'not_in_force') {
        upcoming.push({
          entityId: entity.id,
          effectiveFrom: regime.effective_from,
          ...(regime.pending && { pending: true }),
        });
      }
    }
    return { appliesTo, upcoming };
  }

  async function context() {
    const profile = await deps.profiles.get();
    return {
      profile,
      now: deps.now(),
      base: {
        profile: profile !== null,
        entities: (profile?.entities ?? []).map(({ id, name }) => ({ id, name })),
      },
    };
  }

  return {
    async list() {
      const { profile, now, base } = await context();
      return {
        ...base,
        regimes: deps.regimes.map((regime) => ({
          ...regimeSummary(regime),
          obligations: regime.obligations.length,
          here: here(regime, profile, now),
        })),
      };
    },

    async get(id) {
      const regime = deps.regimes.find((candidate) => candidate.id === id);
      if (!regime) throw new NotFoundError('This version of Clockwork does not ship that regime.');
      const { profile, now, base } = await context();
      return { ...base, document: JSON.stringify(regime), here: here(regime, profile, now) };
    },
  };
}
