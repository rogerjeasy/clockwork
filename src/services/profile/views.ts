import type { OutputOf } from '@clockwork/shared';
import type { ProfileChange } from '../../domain/profile/changes';
import type { EntityReadiness } from '../../domain/profile/readiness';

// The domain's readonly values as the v1 contracts carry them.

/** An entity's readiness (F1.1 P10). */
export function readinessView(
  readiness: EntityReadiness,
): OutputOf<'v2.profile.get'>['readiness'][number] {
  return {
    entityId: readiness.entityId,
    applies: [...readiness.applies],
    upcoming: readiness.upcoming.map((regime) => ({ ...regime })),
    regulators: readiness.regulators.map((slot) => ({ ...slot, regimeIds: [...slot.regimeIds] })),
    missing: [...readiness.missing],
  };
}

/** One change between profile versions (F1.1 P7). */
export function changeView(
  change: ProfileChange,
): OutputOf<'v2.profile.review'>['changes'][number] {
  return change.kind === 'entity_changed' ? { ...change, fields: [...change.fields] } : change;
}
