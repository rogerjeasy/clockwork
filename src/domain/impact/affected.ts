import type { RecordChange } from '../evidence/changes';
import type { AffectedServicesRecord } from './resolve';

/** The services the incident affects as last recorded, or null if nobody has recorded them. */
export function affectedServicesOf(
  changes: readonly RecordChange[],
): AffectedServicesRecord | null {
  let latest: AffectedServicesRecord | null = null;
  for (const change of changes) {
    if (change.kind === 'impact_services')
      latest = { services: change.services, by: change.by, at: change.at };
  }
  return latest;
}
