import { drillReportSchema } from '@clockwork/shared';
import { z } from 'zod';
import { IntegrityError } from '../../platform/errors';
import type { DrillIssue, DrillRun, DrillStorePort, StoredDrill } from '../../ports/drillStore';
import type { SqlClient } from './client';

// Drill Mode's register (F10, ADR-39), table `drill` (v008). The request and
// the incident are one JSON document; status and beat are columns, because
// they are compared and set in single statements.

const SCHEMA_VERSION = 1;
const COLUMNS = 'id, status, doc_json, report_json, beat, beat_at, created_at, request_hash';

const docSchema = z.object({
  scenario: z.string(),
  projectKey: z.string(),
  entityId: z.string().nullable(),
  compression: z.number().positive(),
  startedBy: z.string(),
  issue: z.object({ id: z.string(), key: z.string(), summary: z.string() }).nullable(),
  run: z.object({ startedAt: z.string(), stopsBy: z.string() }).nullable().default(null),
  end: z
    .object({ reason: z.enum(['ended', 'completed', 'time_limit']), endedAt: z.string() })
    .nullable()
    .default(null),
});

// INT columns come back as numbers or strings depending on the driver.
const rowSchema = z.object({
  id: z.string(),
  status: z.enum(['starting', 'running', 'ended']),
  doc_json: z.string(),
  report_json: z.string().nullable(),
  beat: z.coerce.number().int().nonnegative(),
  beat_at: z.string().nullable(),
  created_at: z.string(),
  request_hash: z.string(),
});

function toDrill(row: unknown): { drill: StoredDrill; requestHash: string } {
  try {
    const parsed = rowSchema.parse(row);
    const doc = docSchema.parse(JSON.parse(parsed.doc_json));
    const report =
      parsed.report_json === null ? null : drillReportSchema.parse(JSON.parse(parsed.report_json));
    return {
      drill: {
        id: parsed.id,
        status: parsed.status,
        ...doc,
        createdAt: parsed.created_at,
        report,
        beat: parsed.beat,
        beatAt: parsed.beat_at,
      },
      requestHash: parsed.request_hash,
    };
  } catch (cause) {
    throw new IntegrityError({ cause });
  }
}

export function createSqlDrillStore(deps: { readonly client: SqlClient }): DrillStorePort {
  const { client } = deps;

  async function one(query: string, ...params: string[]) {
    const [row] = await client.select(query, ...params);
    return row === undefined ? null : toDrill(row);
  }

  const byId = (id: string) => one(`SELECT ${COLUMNS} FROM drill WHERE id = ?`, id);

  return {
    async reserve(drill) {
      const { affectedRows } = await client.modify(
        'INSERT IGNORE INTO drill (id, status, doc_json, report_json, beat, beat_at, created_at, idempotency_key, request_hash, schema_version) VALUES (?, ?, ?, NULL, 0, NULL, ?, ?, ?, ?)',
        drill.id,
        'starting',
        docJson({ ...drill, issue: null, run: null, end: null }),
        drill.createdAt,
        drill.idempotencyKey,
        drill.requestHash,
        SCHEMA_VERSION,
      );
      if (affectedRows === 1) return { outcome: 'reserved' };
      const existing = await one(
        `SELECT ${COLUMNS} FROM drill WHERE idempotency_key = ?`,
        drill.idempotencyKey,
      );
      // INSERT IGNORE reports a used key and a used id alike; ids are fresh UUIDs.
      if (!existing) throw new IntegrityError();
      return { outcome: 'exists', ...existing };
    },

    async get(id) {
      return (await byId(id))?.drill ?? null;
    },

    async list(limit) {
      const rows = await client.select(
        `SELECT ${COLUMNS} FROM drill WHERE status <> 'starting' ORDER BY created_at DESC LIMIT ${String(Math.max(1, Math.floor(limit)))}`,
      );
      return rows.map((row) => toDrill(row).drill);
    },

    async running() {
      const rows = await client.select(`SELECT ${COLUMNS} FROM drill WHERE status = 'running'`);
      return rows.map((row) => toDrill(row).drill);
    },

    async leaseStart(id, at, staleBefore) {
      // `beat_at` is free while a drill starts; its beats claim it once it runs.
      const { affectedRows } = await client.modify(
        "UPDATE drill SET beat_at = ? WHERE id = ? AND status = 'starting' AND issue_id IS NULL AND (beat_at IS NULL OR beat_at < ?)",
        at,
        id,
        staleBefore,
      );
      return affectedRows === 1;
    },

    async recordIssue(id, issue: DrillIssue) {
      const found = await byId(id);
      if (!found) return null;
      // Compare-and-set on the column: of two incidents created for one drill, one is its.
      const { affectedRows } = await client.modify(
        "UPDATE drill SET issue_id = ?, doc_json = ? WHERE id = ? AND status = 'starting' AND issue_id IS NULL",
        issue.id,
        docJson({ ...found.drill, issue }),
        id,
      );
      if (affectedRows === 1) return issue;
      return (await byId(id))?.drill.issue ?? null;
    },

    async attachIssue(id, issue: DrillIssue, run: DrillRun) {
      const found = await byId(id);
      if (!found) return;
      await client.modify(
        "UPDATE drill SET doc_json = ?, status = 'running' WHERE id = ? AND status = 'starting' AND issue_id = ?",
        docJson({ ...found.drill, issue, run }),
        id,
        issue.id,
      );
    },

    async starting(createdBefore) {
      const rows = await client.select(
        `SELECT ${COLUMNS} FROM drill WHERE status = 'starting' AND created_at < ?`,
        createdBefore,
      );
      return rows.map((row) => toDrill(row).drill);
    },

    async abandon(id) {
      await client.modify(
        "UPDATE drill SET status = 'ended' WHERE id = ? AND status = 'starting' AND issue_id IS NULL",
        id,
      );
    },

    async countRestart(id, max) {
      const { affectedRows } = await client.modify(
        'UPDATE drill SET restarts = restarts + 1 WHERE id = ? AND restarts < ?',
        id,
        max,
      );
      return affectedRows === 1;
    },

    async claimBeat(id, beat, at) {
      const { affectedRows } = await client.modify(
        "UPDATE drill SET beat = ?, beat_at = ? WHERE id = ? AND beat = ? AND status = 'running'",
        beat,
        at,
        id,
        beat - 1,
      );
      return affectedRows === 1;
    },

    async finish(id, end, report) {
      const found = await byId(id);
      if (!found) return;
      await client.modify(
        "UPDATE drill SET status = 'ended', doc_json = ?, report_json = ? WHERE id = ?",
        docJson({ ...found.drill, end }),
        JSON.stringify(report),
        id,
      );
    },
  };
}

function docJson(
  drill: Omit<StoredDrill, 'status' | 'createdAt' | 'report' | 'beat' | 'beatAt' | 'id'>,
) {
  const { scenario, projectKey, entityId, compression, startedBy, issue, run, end } = drill;
  return JSON.stringify({
    scenario,
    projectKey,
    entityId,
    compression,
    startedBy,
    issue,
    run,
    end,
  });
}
