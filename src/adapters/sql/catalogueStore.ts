import { parseImpactCatalogue } from '@clockwork/shared/impact';
import { z } from 'zod';
import { ConfigError, ValidationError } from '../../platform/errors';
import type { ImpactCataloguePort } from '../../ports/impactCatalogue';
import type { SqlClient } from './client';

// One catalogue per installation (Forge SQL is per installation), kept in one row.
const CATALOGUE_ID = 'default';
const UNREADABLE =
  'Clockwork could not read this site’s services and customers. Ask your Jira admin to set them up again.';
const rowSchema = z.object({ catalogue_json: z.string(), version: z.int() });

export interface SqlCatalogueStoreDeps {
  readonly client: SqlClient;
  readonly now: () => string;
}

export function createSqlCatalogueStore(deps: SqlCatalogueStoreDeps): ImpactCataloguePort {
  return {
    async get() {
      const [row] = await deps.client.select(
        'SELECT catalogue_json, version FROM impact_catalogue WHERE id = ?',
        CATALOGUE_ID,
      );
      if (row === undefined) return null;
      const parsed = rowSchema.safeParse(row);
      if (!parsed.success) throw new ConfigError(UNREADABLE, { cause: parsed.error });
      let json: unknown;
      try {
        json = JSON.parse(parsed.data.catalogue_json);
      } catch (cause) {
        throw new ConfigError(UNREADABLE, { cause });
      }
      const catalogue = parseImpactCatalogue(json);
      if (!catalogue.success) throw new ConfigError(UNREADABLE, { cause: catalogue.error });
      return { catalogue: catalogue.data, version: parsed.data.version };
    },

    async save(catalogue, expected) {
      // Every read validates, so a write that would not is refused before it lands.
      const valid = parseImpactCatalogue(catalogue);
      if (!valid.success)
        throw new ValidationError('This catalogue is not valid.', { cause: valid.error });
      const { affectedRows } =
        expected === null
          ? await deps.client.modify(
              'INSERT IGNORE INTO impact_catalogue (id, catalogue_json, version, schema_version, updated_at) VALUES (?, ?, 1, 1, ?)',
              CATALOGUE_ID,
              JSON.stringify(catalogue),
              deps.now(),
            )
          : await deps.client.modify(
              'UPDATE impact_catalogue SET catalogue_json = ?, version = ?, updated_at = ? WHERE id = ? AND version = ?',
              JSON.stringify(catalogue),
              expected + 1,
              deps.now(),
              CATALOGUE_ID,
              expected,
            );
      return affectedRows === 1;
    },
  };
}
