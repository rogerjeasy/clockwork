import { z } from 'zod';
import { EVIDENCE_COPY } from '../../evidence';
import { utcInstantSchema } from '../../schemas';
import { defineContract } from '../define';
import { obligationStateSchema } from './board';
import { idempotencyKeySchema } from './mutations';

// The Evidence tab (DESIGN.md S8, F7.1) and the evidence pack (F7.2). Tolerant
// objects, closed enums (docs/standards/api.md).

const id = z.string().min(1).max(200);
const label = z.string().min(1).max(200);
const sha256Hex = z.string().regex(/^[0-9a-f]{64}$/);
/** A hash as stored: shown even when damaged, which is what verification then reports (F7 V7). */
const storedHash = z.string().min(1).max(200);

/** How the record groups events, as the tab labels them. */
export const EVIDENCE_CATEGORIES = Object.keys(EVIDENCE_COPY.category) as [
  keyof typeof EVIDENCE_COPY.category,
  ...(keyof typeof EVIDENCE_COPY.category)[],
];

/** One detail of an event: text, an instant each surface writes in its zone, people, or a hash. */
export const entryDetailSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('text'), label, text: z.string().max(4000) }),
  z.object({ kind: z.literal('instant'), label, at: utcInstantSchema }),
  z.object({ kind: z.literal('people'), label, accountIds: z.array(id).max(50) }),
  z.object({ kind: z.literal('hash'), label, hash: storedHash }),
]);
export type EntryDetailView = z.infer<typeof entryDetailSchema>;

export const evidenceEntrySchema = z.object({
  seq: z.int().positive(),
  /** As stored and hashed: a UTC ISO-8601 string. */
  at: z.string().min(1).max(32),
  type: z.string().min(1).max(64),
  category: z.enum(EVIDENCE_CATEGORIES),
  /** Null when Clockwork itself acted. */
  actor: id.nullable(),
  title: z.string().min(1).max(1000),
  details: z.array(entryDetailSchema).max(50),
  hash: storedHash,
  prevHash: storedHash,
  /** The event's payload as recorded, as JSON, with a notice's field values withheld (F7 V3). */
  data: z.string().max(200_000),
});
export type EvidenceEntryView = z.infer<typeof evidenceEntrySchema>;

/** The Confluence Regulatory Record of one incident (F7.3). */
export const recordStatusSchema = z.object({
  /**
   * `not_connected`: Clockwork cannot reach Confluence on this site; `pending`: an
   * update is on its way; `restricted`: the incident has an issue security level,
   * so it gets no Confluence record (F7 C10).
   */
  status: z.enum(['not_connected', 'pending', 'ready', 'restricted']),
  url: z.url().max(2000).nullable(),
  syncedAt: utcInstantSchema.nullable(),
});
export type RecordStatusView = z.infer<typeof recordStatusSchema>;

/** The most entries the tab receives; older ones are counted in `omitted` (F7 V5). */
export const MAX_EVIDENCE_ENTRIES = 1000;

export const evidenceViewSchema = z.object({
  generatedAt: utcInstantSchema,
  issueKey: id,
  /** Oldest first. */
  entries: z.array(evidenceEntrySchema).max(MAX_EVIDENCE_ENTRIES),
  /** Older events left out of `entries`; the evidence pack holds every one. */
  omitted: z.int().nonnegative(),
  head: z.object({ seq: z.int().positive(), hash: storedHash }).nullable(),
  people: z.array(z.object({ accountId: id, displayName: z.string().min(1).max(500) })).max(500),
  degraded: z.array(z.enum(['people'])),
  can: z.object({ exportPack: z.boolean() }),
  /** Where the incident's Confluence record stands (F7 C6, C7). Added after v1 shipped. */
  record: recordStatusSchema.optional(),
  /** Present when the incident is demo data (F12, ADR-38): its chain starts with a demo mark. Added after v1 shipped. */
  demo: z.object({ requestedBy: id, at: utcInstantSchema }).optional(),
});
export type EvidenceView = z.infer<typeof evidenceViewSchema>;

export const getEvidence = defineContract({
  version: 'v1',
  area: 'evidence',
  action: 'get',
  input: z.strictObject({}),
  output: evidenceViewSchema,
});

/** Why a chain fails verification (ARCHITECTURE.md §11). */
export const chainBreakSchema = z.enum(['sequence_gap', 'broken_link', 'hash_mismatch']);

/** Every stored event's hash recomputed on the server (F7 V6). */
export const verifyEvidence = defineContract({
  version: 'v1',
  area: 'evidence',
  action: 'verify',
  input: z.strictObject({}),
  output: z.discriminatedUnion('status', [
    z.object({ status: z.literal('empty'), verifiedAt: utcInstantSchema }),
    z.object({
      status: z.literal('valid'),
      events: z.int().positive(),
      headHash: sha256Hex,
      verifiedAt: utcInstantSchema,
    }),
    z.object({
      status: z.literal('broken'),
      events: z.int().positive(),
      brokenAt: z.int().positive(),
      reason: chainBreakSchema,
      verifiedAt: utcInstantSchema,
    }),
  ]),
});
export type ChainCheck = z.infer<typeof verifyEvidence.output>;

/** The evidence pack as a ZIP (F7.2), recorded as evidence of who took it. */
export const exportEvidencePack = defineContract({
  version: 'v1',
  area: 'evidence',
  action: 'exportPack',
  input: z.strictObject({ idempotencyKey: idempotencyKeySchema }),
  output: z.object({
    filename: z.string().min(1).max(200),
    mediaType: z.literal('application/zip'),
    /** Forge resolver responses are JSON, so bytes travel as base64 (F7 P6). */
    base64: z.base64().max(4_000_000),
    files: z.int().positive(),
  }),
});

/** Brings the incident's Confluence record up to date now (F7 C8), without new evidence. */
export const syncEvidenceRecord = defineContract({
  version: 'v1',
  area: 'evidence',
  action: 'syncRecord',
  input: z.strictObject({}),
  output: z.object({ scheduled: z.literal(true) }),
});

/** The most steps a replay holds; a longer chain is replayed from its start (F7.4). */
export const MAX_REPLAY_STEPS = 400;

/**
 * The supervisor's replay (F7.4): the clocks as they stood right after each
 * recorded event, rebuilt from the chain by the deterministic engine.
 */
export const replayEvidence = defineContract({
  version: 'v1',
  area: 'evidence',
  action: 'replay',
  input: z.strictObject({}),
  output: z.object({
    issueKey: id,
    steps: z
      .array(
        z.object({
          seq: z.int().positive(),
          at: utcInstantSchema,
          /** The instant the clocks are read at; on a drill, its own timeline. */
          asOf: utcInstantSchema,
          title: z.string().min(1).max(1000),
          category: z.enum(EVIDENCE_CATEGORIES),
          awarenessAt: utcInstantSchema,
          clocks: z
            .array(
              z.object({
                key: id,
                state: obligationStateSchema,
                dueAt: utcInstantSchema.nullable(),
              }),
            )
            .max(200),
        }),
      )
      .max(MAX_REPLAY_STEPS),
    /** Each obligation that appears at some step, named as it is today. */
    obligations: z
      .array(
        z.object({
          key: id,
          title: z.string().min(1).max(500),
          /** The legal entity that owes it; null for one not tied to an entity. */
          entity: z.string().max(500).nullable(),
          counterpart: z.string().max(500),
        }),
      )
      .max(500),
    /** Steps after the last one returned, left out. */
    omitted: z.int().nonnegative(),
  }),
});
export type ReplayView = z.infer<typeof replayEvidence.output>;
