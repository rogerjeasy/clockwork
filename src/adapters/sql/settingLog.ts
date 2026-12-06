import { z } from 'zod';
import { canonicalJson, GENESIS_HASH, type Hasher } from '../../domain/evidence/chain';
import { IntegrityError, ValidationError } from '../../platform/errors';
import {
  MAX_SETTING_BYTES,
  type AppliedKey,
  type SaveOutcome,
  type SettingStore,
  type SettingVersion,
} from '../../ports/settings';
import { sqlCount, type SqlClient } from './client';

// Site-wide settings as a hash-chained log (F1.1 P5). Forge SQL has no
// transactions, so a change and its audit record are one INSERT: the
// (kind, version) primary key makes every save compare-and-set, and INSERT
// IGNORE reports a taken version and a used idempotency key alike as zero
// rows, which a SELECT tells apart.

const SCHEMA_VERSION = 1;
export type SettingKind = 'profile' | 'roles' | 'catalogue';

// INSERT IGNORE truncates an oversized value with a warning, which would break
// the hash; every value is checked against its column first.
const LIMITS = { actor: 128, at: 32, idempotencyKey: 64, reason: 4000 } as const;
// Rows per history query: three documents at MAX_SETTING_BYTES stay under Forge SQL's 4 MiB answer.
const HISTORY_PAGE = 3;

// INT columns may come back as strings (Forge SQL data types).
const rowSchema = z.object({
  version: z.coerce.number().int().nonnegative(),
  doc_json: z.string(),
  reason: z.string().nullable(),
  actor: z.string(),
  at: z.string(),
  hash: z.string().length(64),
});
const appliedSchema = z.object({
  kind: z.string(),
  version: z.coerce.number().int().positive(),
  request_hash: z.string(),
});
const COLUMNS = 'version, doc_json, reason, actor, at, hash';

export interface SqlSettingLogDeps {
  readonly client: SqlClient;
  readonly sha256: Hasher;
}

export interface SqlSettingLog {
  /** The log of one kind of setting, its documents read through `parse` (which throws when invalid). */
  of<T>(kind: SettingKind, parse: (value: unknown) => T): SettingStore<T>;
}

export function createSqlSettingLog(deps: SqlSettingLogDeps): SqlSettingLog {
  return {
    of<T>(kind: SettingKind, parse: (value: unknown) => T): SettingStore<T> {
      function toVersion(raw: unknown): SettingVersion<T> {
        const row = rowSchema.safeParse(raw);
        if (!row.success) throw new IntegrityError({ cause: row.error });
        let json: unknown;
        try {
          json = JSON.parse(row.data.doc_json);
        } catch (cause) {
          throw new IntegrityError({ cause });
        }
        const { version, reason, actor, at } = row.data;
        return { version, doc: parse(json), by: actor, at, reason };
      }

      async function hashOf(version: number): Promise<string | null> {
        if (version === 0) return GENESIS_HASH;
        const [raw] = await deps.client.select(
          `SELECT ${COLUMNS} FROM setting_event WHERE kind = ? AND version = ?`,
          kind,
          version,
        );
        const row = rowSchema.safeParse(raw);
        return row.success ? row.data.hash : null;
      }

      async function applied(idempotencyKey: string): Promise<AppliedKey | null> {
        const [raw] = await deps.client.select(
          'SELECT kind, version, request_hash FROM setting_event WHERE idempotency_key = ?',
          idempotencyKey,
        );
        if (raw === undefined) return null;
        const row = appliedSchema.safeParse(raw);
        if (!row.success) throw new IntegrityError({ cause: row.error });
        return row.data.kind === kind
          ? { kind: 'applied', version: row.data.version, requestHash: row.data.request_hash }
          : { kind: 'elsewhere' };
      }

      return {
        applied,

        async current() {
          const [row] = await deps.client.select(
            `SELECT ${COLUMNS} FROM setting_event WHERE kind = ? ORDER BY version DESC LIMIT 1`,
            kind,
          );
          return row === undefined ? null : toVersion(row);
        },

        async save(write): Promise<SaveOutcome> {
          const doc = canonicalJson(write.doc);
          if (new TextEncoder().encode(doc).length > MAX_SETTING_BYTES) {
            throw new ValidationError('This change is too large to store.');
          }
          const sizes = {
            actor: write.by,
            at: write.at,
            idempotencyKey: write.idempotencyKey,
            reason: write.reason ?? '',
          };
          for (const [column, value] of Object.entries(sizes)) {
            if (value.length > LIMITS[column as keyof typeof LIMITS]) {
              throw new ValidationError('This change is too large to store.');
            }
          }
          const prevHash = await hashOf(write.expectedVersion);
          if (prevHash === null) return { kind: 'conflict' };
          const version = write.expectedVersion + 1;
          const hash = deps.sha256(
            canonicalJson({
              kind,
              version,
              doc: write.doc,
              reason: write.reason,
              actor: write.by,
              at: write.at,
              prevHash,
            }),
          );
          const { affectedRows } = await deps.client.modify(
            'INSERT IGNORE INTO setting_event (kind, version, doc_json, reason, actor, at, prev_hash, hash, idempotency_key, request_hash, schema_version) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            kind,
            version,
            doc,
            write.reason,
            write.by,
            write.at,
            prevHash,
            hash,
            write.idempotencyKey,
            write.requestHash,
            SCHEMA_VERSION,
          );
          if (affectedRows === 1) return { kind: 'saved', version };
          const used = await applied(write.idempotencyKey);
          if (used === null) return { kind: 'conflict' };
          return used.kind === 'applied' && used.requestHash === write.requestHash
            ? { kind: 'repeat', version: used.version }
            : { kind: 'key_reused' };
        },

        async history(limit) {
          const versions: SettingVersion<T>[] = [];
          while (versions.length < limit) {
            const size = Math.min(HISTORY_PAGE, limit - versions.length);
            const rows = await deps.client.select(
              `SELECT ${COLUMNS} FROM setting_event WHERE kind = ? ORDER BY version DESC LIMIT ${sqlCount(size)} OFFSET ${sqlCount(versions.length)}`,
              kind,
            );
            versions.push(...rows.slice(0, size).map(toVersion));
            if (rows.length < size) break;
          }
          return versions;
        },
      };
    },
  };
}

/**
 * A setting that existed before its log: the old single-row document reads as
 * version 0 until the first save, and closes the history (F1.1 P5, F1.2 C4).
 */
export function withVersionZero<T>(
  log: SettingStore<T>,
  legacy: () => Promise<SettingVersion<T> | null>,
): SettingStore<T> {
  return {
    applied: (key) => log.applied(key),
    save: (write) => log.save(write),
    async current() {
      return (await log.current()) ?? (await legacy());
    },
    async history(limit) {
      const versions = await log.history(limit);
      if (versions.length >= limit) return versions;
      const old = await legacy();
      return old ? [...versions, old] : versions;
    },
  };
}
