import { z } from 'zod';
import { canonicalJson, nextEvent, type Hasher } from '../../domain/evidence/chain';
import { firedEscalations } from '../../domain/escalation/escalations';
import { enteredFactsOf } from '../../domain/classify/entered';
import { affectedServicesOf } from '../../domain/impact/affected';
import { EVENT_TYPE, foldChanges, type RecordChange } from '../../domain/evidence/changes';
import { IntegrityError, ValidationError } from '../../platform/errors';
import type { IncidentStorePort } from '../../ports/incidentStore';
import { isIncidentFactPath } from '@clockwork/shared/rules';
import { recordChangeSchema } from './changeSchema';
import type { SqlClient } from './client';

// Event-sourced store (ADR-20). Forge SQL has no transactions, so a legal action
// is exactly one INSERT at the place in the chain the service validated
// against: the (issue_id, seq) primary key turns a concurrent write into a
// conflict the service resolves by reloading and re-validating. INSERT IGNORE
// reports both a taken place and a used idempotency key as zero rows; a SELECT
// tells them apart.

/** Evidence rows written by this version. */
const SCHEMA_VERSION = 1;
const RECORD_TYPES: ReadonlySet<string> = new Set(Object.values(EVENT_TYPE));

// INSERT IGNORE downgrades "data too long" to a warning and truncates, which
// would break the hash; so every value is checked against its column first.
const COLUMN_LIMITS = {
  issueId: 32,
  issueKey: 255,
  type: 64,
  actor: 128,
  at: 32,
  idempotencyKey: 64,
  payload: 1_000_000,
} as const;

// BIGINT columns come back as strings (Forge SQL data types).
const eventRowSchema = z.object({
  seq: z.coerce.number().int().positive(),
  type: z.string(),
  payload_json: z.string(),
  hash: z.string().length(64),
});
const appliedRowSchema = z.object({ issue_id: z.string(), request_hash: z.string() });

export interface SqlIncidentStoreDeps {
  readonly client: SqlClient;
  readonly sha256: Hasher;
}

function parseChange(type: string, json: string): RecordChange | null {
  if (!RECORD_TYPES.has(type)) return null;
  let payload: unknown;
  try {
    payload = JSON.parse(json);
  } catch (cause) {
    throw new IntegrityError({ cause });
  }
  const change = recordChangeSchema.safeParse(payload);
  if (!change.success) throw new IntegrityError({ cause: change.error });
  const data = change.data;
  if (data.kind === 'fact') {
    const { path } = data.fact;
    // A fact this version does not know (renamed or retired later) is kept, not interpreted.
    return isIncidentFactPath(path) ? { kind: 'fact', fact: { ...data.fact, path } } : null;
  }
  return data;
}

function assertFits(values: Record<keyof typeof COLUMN_LIMITS, string>): void {
  for (const [column, value] of Object.entries(values)) {
    if (value.length > COLUMN_LIMITS[column as keyof typeof COLUMN_LIMITS]) {
      throw new ValidationError('This record is too large to store.');
    }
  }
}

const activeRowSchema = z.object({ issue_id: z.string() });

export function createSqlIncidentStore(deps: SqlIncidentStoreDeps): IncidentStorePort {
  const { client } = deps;
  return {
    async load(issueId) {
      const rows = await client.select(
        'SELECT seq, type, payload_json, hash FROM incident_event WHERE issue_id = ? ORDER BY seq',
        issueId,
      );
      const events = rows.map((row) => {
        const event = eventRowSchema.safeParse(row);
        if (!event.success) throw new IntegrityError({ cause: event.error });
        return event.data;
      });
      // Event types this version does not model (added later) are kept, not interpreted.
      const changes = events
        .map((event) => parseChange(event.type, event.payload_json))
        .filter((change) => change !== null);
      const last = events.at(-1);
      return {
        records: foldChanges(changes),
        escalated: firedEscalations(changes),
        affected: affectedServicesOf(changes),
        facts: enteredFactsOf(changes),
        head: last ? { seq: last.seq, hash: last.hash } : null,
      };
    },

    async activeSince(since, limit) {
      // Forge SQL rejects a bound LIMIT, so the limit is written into the query;
      // it comes from code, and only a positive whole number gets that far.
      if (!Number.isSafeInteger(limit) || limit < 1) throw new RangeError('limit');
      // `at` holds UTC ISO-8601 strings of one format, so text order is time order.
      const rows = await client.select(
        `SELECT issue_id, MAX(at) AS last_at FROM incident_event WHERE at >= ? GROUP BY issue_id ORDER BY last_at DESC LIMIT ${String(limit)}`,
        since,
      );
      return rows.map((row) => {
        const parsed = activeRowSchema.safeParse(row);
        if (!parsed.success) throw new IntegrityError({ cause: parsed.error });
        return parsed.data.issue_id;
      });
    },

    async findApplied(idempotencyKey) {
      const [row] = await client.select(
        'SELECT issue_id, request_hash FROM incident_event WHERE idempotency_key = ?',
        idempotencyKey,
      );
      if (row === undefined) return null;
      const applied = appliedRowSchema.safeParse(row);
      if (!applied.success) throw new IntegrityError({ cause: applied.error });
      return { issueId: applied.data.issue_id, requestHash: applied.data.request_hash };
    },

    async append(request) {
      const { change } = request;
      const event = nextEvent(
        request.expectedHead,
        {
          issueKey: request.issueKey,
          type: EVENT_TYPE[change.kind],
          payload: change,
          actor: request.actor,
          at: request.at,
        },
        deps.sha256,
      );
      const payload = canonicalJson(event.payload);
      assertFits({
        issueId: request.issueId,
        issueKey: request.issueKey,
        type: event.type,
        actor: event.actor,
        at: event.at,
        idempotencyKey: request.idempotencyKey,
        payload,
      });
      const { affectedRows } = await client.modify(
        `INSERT IGNORE INTO incident_event
          (issue_id, seq, issue_key, type, payload_json, actor, at, prev_hash, hash,
           idempotency_key, request_hash, schema_version)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        request.issueId,
        String(event.seq),
        request.issueKey,
        event.type,
        payload,
        event.actor,
        event.at,
        event.prevHash,
        event.hash,
        request.idempotencyKey,
        request.requestHash,
        SCHEMA_VERSION,
      );
      if (affectedRows === 1) return 'appended';
      const used = await client.select(
        'SELECT 1 AS found FROM incident_event WHERE idempotency_key = ?',
        request.idempotencyKey,
      );
      return used.length > 0 ? 'duplicate' : 'conflict';
    },
  };
}
