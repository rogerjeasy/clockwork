import { z } from 'zod';
import { canonicalJson, nextEvent, type Hasher } from '../../domain/evidence/chain';
import { firedEscalations } from '../../domain/escalation/escalations';
import { enteredFactsOf } from '../../domain/classify/entered';
import { approvalsOf, requestsOf, withdrawalsOf } from '../../domain/drafts/approvals';
import { proposalsOf } from '../../domain/drafts/proposals';
import { factProposalsOf } from '../../domain/classify/factProposals';
import { draftsOf } from '../../domain/drafts/stored';
import { affectedServicesOf } from '../../domain/impact/affected';
import { EVENT_TYPE, foldChanges, type RecordChange } from '../../domain/evidence/changes';
import { IntegrityError, ValidationError } from '../../platform/errors';
import type { IncidentStorePort, LoadedIncident, StoredEvent } from '../../ports/incidentStore';
import { demoMarkOf } from '../../domain/evidence/demo';
import { lastBriefOf } from '../../domain/brief/brief';
import type { IncidentFactPath } from '@clockwork/shared/rules';
import { isIncidentFactPath } from '@clockwork/shared/rules';
import { recordChangeSchema } from './changeSchema';
import { sqlCount, type SqlClient } from './client';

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
  return interpreted(change.data);
}

type ParsedChange = z.infer<typeof recordChangeSchema>;

/**
 * A stored change as this version reads it: a fact or a fact proposal this
 * version does not know (renamed or retired later) is kept, not interpreted.
 */
function interpreted(data: ParsedChange): RecordChange | null {
  if (data.kind === 'fact') {
    const { path } = data.fact;
    return isIncidentFactPath(path) ? { kind: 'fact', fact: { ...data.fact, path } } : null;
  }
  if (data.kind === 'fact_proposed') {
    return {
      kind: 'fact_proposed',
      proposals: data.proposals.flatMap((p) => {
        const { path } = p;
        return isIncidentFactPath(path) ? [{ ...p, path }] : [];
      }),
    };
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

// Loose on purpose: a damaged hash column must reach verification, which names
// the event, rather than fail the read (F7 V7).
const chainRowSchema = eventRowSchema.extend({
  issue_key: z.string(),
  actor: z.string(),
  at: z.string(),
  hash: z.string(),
  prev_hash: z.string(),
});

/**
 * An event exactly as stored, for the Evidence tab and verification (F7 V6).
 * Nothing here throws on content: a damaged row must still be shown, and its
 * hash then fails to match, which is what verification reports.
 */
function storedFrom(row: z.infer<typeof chainRowSchema>): StoredEvent {
  let payload: Readonly<Record<string, unknown>>;
  try {
    const parsed: unknown = JSON.parse(row.payload_json);
    payload =
      typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : { unreadable: row.payload_json };
  } catch {
    payload = { unreadable: row.payload_json };
  }
  const known = RECORD_TYPES.has(row.type) ? recordChangeSchema.safeParse(payload) : null;
  const data = known?.success ? known.data : null;
  return {
    seq: row.seq,
    issueKey: row.issue_key,
    type: row.type,
    payload,
    actor: row.actor,
    at: row.at,
    prevHash: row.prev_hash,
    hash: row.hash,
    // A retired fact path is still described, by its recorded name; the timeline never folds it.
    change: data === null ? null : described(data),
  };
}

/** A stored change for the timeline: every fact path kept as recorded, known or not. */
function described(data: ParsedChange): RecordChange {
  if (data.kind === 'fact') {
    return { kind: 'fact', fact: { ...data.fact, path: data.fact.path as IncidentFactPath } };
  }
  if (data.kind === 'fact_proposed') {
    return {
      kind: 'fact_proposed',
      proposals: data.proposals.map((p) => ({ ...p, path: p.path as IncidentFactPath })),
    };
  }
  return data;
}

const activeRowSchema = z.object({ issue_id: z.string() });
const issueEventRowSchema = eventRowSchema.extend({ issue_id: z.string() });
// A bulk read asks for this many incidents per SELECT: a busy incident's events
// times 50 stays far below Forge SQL's 4 MiB response limit (F4.4 D6).
const LOAD_CHUNK = 50;

// The events a report folds (F11): records, approvals and requests. A saved
// notice (`draft.saved`) holds its full text, so a report never reads it.
const REPORT_TYPES: readonly string[] = [
  EVENT_TYPE.decision,
  EVENT_TYPE.pause,
  EVENT_TYPE.resume,
  EVENT_TYPE.extension,
  EVENT_TYPE.manual,
  EVENT_TYPE.submission,
  EVENT_TYPE.draft_approved,
  EVENT_TYPE.draft_approval_withdrawn,
  EVENT_TYPE.approval_requested,
  EVENT_TYPE.approval_request_unposted,
  // A report leaves drills out by their evidence (ADR-39), not by their label.
  EVENT_TYPE.drill_started,
  EVENT_TYPE.drill_ended,
  // Every awareness clock runs from the latest recorded awareness (F13).
  EVENT_TYPE.awareness,
  // Recurring incidents are matched by the root cause people entered (ADR-54).
  EVENT_TYPE.fact,
];

type EventRow = z.infer<typeof eventRowSchema>;

function parseRow<T>(schema: z.ZodType<T>, row: unknown): T {
  const parsed = schema.safeParse(row);
  if (!parsed.success) throw new IntegrityError({ cause: parsed.error });
  return parsed.data;
}

/** An incident's events, oldest first, folded into what the services read. */
function loadedFrom(events: readonly EventRow[]): LoadedIncident {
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
    drafts: draftsOf(changes),
    approvals: approvalsOf(changes),
    withdrawals: withdrawalsOf(changes),
    requests: requestsOf(changes),
    ...proposalsOf(changes),
    ...factProposalsOf(changes),
    head: last ? { seq: last.seq, hash: last.hash } : null,
    demo: demoMarkOf(changes.map((change) => ({ change }))) !== null,
    lastBrief: lastBriefOf(changes),
  };
}

export function createSqlIncidentStore(deps: SqlIncidentStoreDeps): IncidentStorePort {
  const { client } = deps;

  /** Each incident's events, oldest first, in the order asked; only `types` when given. */
  async function eventsOf(
    issueIds: readonly string[],
    types?: readonly string[],
  ): Promise<EventRow[][]> {
    // Insertion order is the order asked, so the answer lines up with `issueIds`.
    const events = new Map<string, EventRow[]>(issueIds.map((issueId) => [issueId, []]));
    const typeClause = types ? ` AND type IN (${types.map(() => '?').join(', ')})` : '';
    for (let start = 0; start < issueIds.length; start += LOAD_CHUNK) {
      const chunk = issueIds.slice(start, start + LOAD_CHUNK);
      const rows = await client.select(
        `SELECT issue_id, seq, type, payload_json, hash FROM incident_event WHERE issue_id IN (${chunk.map(() => '?').join(', ')})${typeClause} ORDER BY issue_id, seq`,
        ...chunk,
        ...(types ?? []),
      );
      for (const row of rows) {
        const { issue_id: issueId, ...event } = parseRow(issueEventRowSchema, row);
        const list = events.get(issueId);
        if (!list) throw new IntegrityError();
        list.push(event);
      }
    }
    return [...events.values()];
  }

  return {
    async load(issueId) {
      const rows = await client.select(
        'SELECT seq, type, payload_json, hash FROM incident_event WHERE issue_id = ? ORDER BY seq',
        issueId,
      );
      return loadedFrom(rows.map((row) => parseRow(eventRowSchema, row)));
    },

    async chain(issueId) {
      const rows = await client.select(
        'SELECT seq, issue_key, type, payload_json, actor, at, prev_hash, hash FROM incident_event WHERE issue_id = ? ORDER BY seq',
        issueId,
      );
      return rows.map((row) => storedFrom(parseRow(chainRowSchema, row)));
    },

    async loadMany(issueIds) {
      return (await eventsOf(issueIds)).map(loadedFrom);
    },

    async loadReports(issueIds) {
      const loaded = (await eventsOf(issueIds, REPORT_TYPES)).map(loadedFrom);
      return loaded.map(({ records, approvals, requests, facts }) => ({
        records,
        approvals,
        requests,
        facts,
      }));
    },

    async activeSince(since, limit) {
      if (limit < 1) throw new RangeError('limit');
      // `at` holds UTC ISO-8601 strings of one format, so text order is time order.
      const rows = await client.select(
        `SELECT issue_id, MAX(at) AS last_at FROM incident_event WHERE at >= ? AND issue_id NOT IN (SELECT issue_id FROM incident_event WHERE type = ?) GROUP BY issue_id ORDER BY last_at DESC LIMIT ${sqlCount(limit)}`,
        since,
        // A drill's events carry its virtual time, hours ahead of real time; they
        // would push real incidents out of the limit (ADR-39). Drills are found by
        // their own register, and the wall's recent search, instead.
        EVENT_TYPE.drill_started,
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
