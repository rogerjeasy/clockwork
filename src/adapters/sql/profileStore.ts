import { utcInstantSchema } from '@clockwork/shared';
import { parseEntityProfile, type EntityProfile } from '@clockwork/shared/rules';
import { z } from 'zod';
import type { Hasher } from '../../domain/evidence/chain';
import { ConfigError } from '../../platform/errors';
import type { ProfileStorePort } from '../../ports/profileStore';
import type { SettingVersion } from '../../ports/settings';
import type { SqlClient } from './client';
import { createSqlSettingLog } from './settingLog';

// One profile per installation (Forge SQL is per installation), kept as the
// `profile` log of setting_event (F1.1 P5). A profile saved before the log
// existed lives in entity_profile (v002) and reads as version 0 until the
// first edit; that row is never written again.
const PROFILE_ID = 'default';
const UNREADABLE =
  'Clockwork could not read this site’s entity profile. Ask your Jira admin to set it up again.';
const legacySchema = z.object({ profile_json: z.string(), updated_at: utcInstantSchema });
const firstSchema = z.object({ at: utcInstantSchema });

function parseProfile(json: unknown): EntityProfile {
  const profile = parseEntityProfile(json);
  if (!profile.success) throw new ConfigError(UNREADABLE, { cause: profile.error });
  return profile.data;
}

export interface SqlProfileStoreDeps {
  readonly client: SqlClient;
  readonly sha256: Hasher;
}

export function createSqlProfileStore(deps: SqlProfileStoreDeps): ProfileStorePort {
  const log = createSqlSettingLog(deps).of('profile', parseProfile);

  async function legacy(): Promise<SettingVersion<EntityProfile> | null> {
    const [row] = await deps.client.select(
      'SELECT profile_json, updated_at FROM entity_profile WHERE id = ?',
      PROFILE_ID,
    );
    if (row === undefined) return null;
    const parsed = legacySchema.safeParse(row);
    if (!parsed.success) throw new ConfigError(UNREADABLE, { cause: parsed.error });
    let json: unknown;
    try {
      json = JSON.parse(parsed.data.profile_json);
    } catch (cause) {
      throw new ConfigError(UNREADABLE, { cause });
    }
    return {
      version: 0,
      doc: parseProfile(json),
      by: null,
      at: parsed.data.updated_at,
      reason: null,
    };
  }

  async function current() {
    return (await log.current()) ?? (await legacy());
  }

  return {
    current,
    applied: (key) => log.applied(key),
    save: (write) => log.save(write),

    async history(limit) {
      const versions = await log.history(limit);
      if (versions.length >= limit) return versions;
      const old = await legacy();
      return old ? [...versions, old] : versions;
    },

    async get() {
      return (await current())?.doc ?? null;
    },

    async activatedAt() {
      // The tick chases only thresholds crossed after this, so an edit never moves it.
      const old = await legacy();
      if (old) return old.at;
      const [row] = await deps.client.select(
        'SELECT at FROM setting_event WHERE kind = ? AND version = ?',
        'profile',
        1,
      );
      if (row === undefined) return null;
      const parsed = firstSchema.safeParse(row);
      if (!parsed.success) throw new ConfigError(UNREADABLE, { cause: parsed.error });
      return parsed.data.at;
    },
  };
}
