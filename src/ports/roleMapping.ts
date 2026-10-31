import type { RoleMapping } from '@clockwork/shared';
import type { SettingStore } from './settings';

/** Which Jira groups and project roles hold each Clockwork role (F1.1 P3), kept as a log. */
export type RoleMappingStorePort = SettingStore<RoleMapping>;
