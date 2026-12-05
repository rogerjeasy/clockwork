// The demo profile with its US parent also licensed by NYDFS, a HIPAA covered
// entity and a CIRCIA covered entity (ADR-41). Tests and UI fixtures only:
// the Northwind demo profile itself is stream B's to change.
import type { EntityProfile } from '@clockwork/shared/rules';
import { DEMO_PROFILE } from '../domain/rules/builtin';

const NEW_YORK = 'America/New_York';

export const US_PROFILE: EntityProfile = {
  ...DEMO_PROFILE,
  entities: DEMO_PROFILE.entities.map((entity) =>
    entity.id === 'northwind-holdings'
      ? {
          ...entity,
          sectorTags: [
            ...entity.sectorTags,
            'nydfs_covered_entity',
            'hipaa_covered_entity',
            'circia_covered_entity',
          ],
          regulators: {
            ...entity.regulators,
            nydfs: {
              name: 'New York State Department of Financial Services',
              shortName: 'NYDFS',
              zone: NEW_YORK,
            },
            hhs: {
              name: 'U.S. Department of Health and Human Services, Office for Civil Rights',
              shortName: 'HHS OCR',
              zone: NEW_YORK,
            },
          },
        }
      : entity,
  ),
};
