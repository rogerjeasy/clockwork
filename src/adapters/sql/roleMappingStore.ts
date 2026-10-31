import { parseRoleMapping, type RoleMapping } from '@clockwork/shared';
import type { Hasher } from '../../domain/evidence/chain';
import { ConfigError } from '../../platform/errors';
import type { RoleMappingStorePort } from '../../ports/roleMapping';
import type { SqlClient } from './client';
import { createSqlSettingLog } from './settingLog';

const UNREADABLE =
  'Clockwork could not read this site’s role mapping. Ask your Jira admin to map the roles again.';

function parseMapping(json: unknown): RoleMapping {
  const mapping = parseRoleMapping(json);
  if (!mapping.success) throw new ConfigError(UNREADABLE, { cause: mapping.error });
  return mapping.data;
}

/** The role mapping (F1.1 P3), kept as the `roles` log of setting_event. */
export function createSqlRoleMappingStore(deps: {
  readonly client: SqlClient;
  readonly sha256: Hasher;
}): RoleMappingStorePort {
  return createSqlSettingLog(deps).of('roles', parseMapping);
}
