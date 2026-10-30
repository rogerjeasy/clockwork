import { utcInstantSchema } from '@clockwork/shared';
import { parseEntityProfile } from '@clockwork/shared/rules';
import { z } from 'zod';
import { ConfigError } from '../../platform/errors';
import type { ProfileStorePort } from '../../ports/profileStore';
import type { SqlClient } from './client';

// One profile per installation (Forge SQL is per installation), kept in one row.
const PROFILE_ID = 'default';
const SCHEMA_VERSION = 1;
const UNREADABLE =
  'Clockwork could not read this site’s entity profile. Ask your Jira admin to set it up again.';
const rowSchema = z.object({ profile_json: z.string() });
const activationSchema = z.object({ updated_at: utcInstantSchema });

export interface SqlProfileStoreDeps {
  readonly client: SqlClient;
  readonly now: () => string;
}

export function createSqlProfileStore(deps: SqlProfileStoreDeps): ProfileStorePort {
  return {
    async get() {
      const [row] = await deps.client.select(
        'SELECT profile_json FROM entity_profile WHERE id = ?',
        PROFILE_ID,
      );
      if (row === undefined) return null;
      const parsed = rowSchema.safeParse(row);
      let json: unknown;
      try {
        json = parsed.success ? JSON.parse(parsed.data.profile_json) : null;
      } catch (cause) {
        throw new ConfigError(UNREADABLE, { cause });
      }
      const profile = parseEntityProfile(json);
      if (!profile.success) throw new ConfigError(UNREADABLE, { cause: profile.error });
      return profile.data;
    },

    async activatedAt() {
      // The row is written once (createIfMissing), so its time is the set-up time.
      // Profile editing must keep it, or the tick would forget what it chased.
      const [row] = await deps.client.select(
        'SELECT updated_at FROM entity_profile WHERE id = ?',
        PROFILE_ID,
      );
      if (row === undefined) return null;
      const parsed = activationSchema.safeParse(row);
      if (!parsed.success) throw new ConfigError(UNREADABLE, { cause: parsed.error });
      return parsed.data.updated_at;
    },

    async createIfMissing(profile) {
      const { affectedRows } = await deps.client.modify(
        'INSERT IGNORE INTO entity_profile (id, profile_json, schema_version, updated_at) VALUES (?, ?, ?, ?)',
        PROFILE_ID,
        JSON.stringify(profile),
        SCHEMA_VERSION,
        deps.now(),
      );
      return affectedRows === 1;
    },

    async replace(expected, next) {
      // `updated_at` is the activation time the tick reads, so it is left alone.
      // The stored JSON is what `get` parsed `expected` from, so it compares exactly.
      const { affectedRows } = await deps.client.modify(
        'UPDATE entity_profile SET profile_json = ? WHERE id = ? AND profile_json = ?',
        JSON.stringify(next),
        PROFILE_ID,
        JSON.stringify(expected),
      );
      return affectedRows === 1;
    },
  };
}
