import { utcInstantSchema } from '@clockwork/shared';
import { parseImpactCatalogue, type ImpactCatalogue } from '@clockwork/shared/impact';
import { z } from 'zod';
import type { Hasher } from '../../domain/evidence/chain';
import { ConfigError, ValidationError } from '../../platform/errors';
import type { ImpactCataloguePort } from '../../ports/impactCatalogue';
import type { SettingVersion } from '../../ports/settings';
import type { SqlClient } from './client';
import { createSqlSettingLog, withVersionZero } from './settingLog';

// One catalogue per installation (Forge SQL is per installation), kept as the
// `catalogue` log of setting_event (F1.2 C4). A catalogue saved before the log
// existed lives in impact_catalogue (v004) and reads as version 0 until the
// first edit; that row is never written again.
const CATALOGUE_ID = 'default';
const UNREADABLE =
  'Clockwork could not read this site’s services and customers. Ask your Jira admin to set them up again.';
const legacySchema = z.object({ catalogue_json: z.string(), updated_at: utcInstantSchema });

function parseCatalogue(json: unknown): ImpactCatalogue {
  const catalogue = parseImpactCatalogue(json);
  if (!catalogue.success) throw new ConfigError(UNREADABLE, { cause: catalogue.error });
  return catalogue.data;
}

export interface SqlCatalogueStoreDeps {
  readonly client: SqlClient;
  readonly sha256: Hasher;
}

export function createSqlCatalogueStore(deps: SqlCatalogueStoreDeps): ImpactCataloguePort {
  async function legacy(): Promise<SettingVersion<ImpactCatalogue> | null> {
    const [row] = await deps.client.select(
      'SELECT catalogue_json, updated_at FROM impact_catalogue WHERE id = ?',
      CATALOGUE_ID,
    );
    if (row === undefined) return null;
    const parsed = legacySchema.safeParse(row);
    if (!parsed.success) throw new ConfigError(UNREADABLE, { cause: parsed.error });
    let json: unknown;
    try {
      json = JSON.parse(parsed.data.catalogue_json);
    } catch (cause) {
      throw new ConfigError(UNREADABLE, { cause });
    }
    return {
      version: 0,
      doc: parseCatalogue(json),
      by: null,
      at: parsed.data.updated_at,
      reason: null,
    };
  }

  const log = withVersionZero(createSqlSettingLog(deps).of('catalogue', parseCatalogue), legacy);

  return {
    ...log,

    async save(write) {
      // Every read validates, so a write that would not is refused before it lands.
      const valid = parseImpactCatalogue(write.doc);
      if (!valid.success)
        throw new ValidationError('This catalogue is not valid.', { cause: valid.error });
      return log.save(write);
    },

    async get() {
      const current = await log.current();
      return current && { catalogue: current.doc, version: current.version };
    },
  };
}
