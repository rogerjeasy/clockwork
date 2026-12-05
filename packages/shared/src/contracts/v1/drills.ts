import { z } from 'zod';
import { DRILL_COMPRESSIONS } from '../../clock/drill';
import { issueKeySchema, utcInstantSchema } from '../../schemas';
import { defineContract } from '../define';
import { idempotencyKeySchema } from './mutations';

// Drill Mode (F10, ADR-39): tabletop exercises on a virtual clock, started and
// reviewed on the global page's Drills route. Tolerant objects, closed enums
// (docs/standards/api.md).

const id = z.string().min(1).max(200);
const shortText = z.string().min(1).max(500);
const span = z.int().nonnegative().nullable();

/**
 * What marks an incident as a drill wherever it is shown, and how its time
 * runs: virtual = start + (real − start) × compression, standing still from
 * `stopsAt` (`virtualEpochMs` in `@clockwork/shared/clock`).
 */
export const drillMarkSchema = z.object({
  id,
  scenarioTitle: shortText,
  startedAt: utcInstantSchema,
  compression: z.number().positive().max(10_000),
  /** Real time: when the drill stopped, or will stop at the latest. */
  stopsAt: utcInstantSchema,
  ended: z.boolean(),
});
export type DrillMark = z.infer<typeof drillMarkSchema>;

/** How an obligation fared against its virtual deadline. */
export const DRILL_RESULTS = ['met', 'late', 'missed', 'open', 'not_required'] as const;
export type DrillResult = (typeof DRILL_RESULTS)[number];

/** The drill report (F10): written when a drill ends. Spans are virtual milliseconds. */
export const drillReportSchema = z.object({
  /** The virtual instant the drill stood still at. */
  endedAt: utcInstantSchema,
  obligations: z
    .array(
      z.object({
        key: z.string().min(1).max(300),
        title: shortText,
        counterpart: shortText,
        dueAt: utcInstantSchema.nullable(),
        submittedAt: utcInstantSchema.nullable(),
        result: z.enum(DRILL_RESULTS),
      }),
    )
    .max(300),
  /** From awareness to the first decision recorded; null when none was. */
  timeToClassifyMs: span,
  /** From awareness to the first notice filed; null when none was. */
  timeToFirstNoticeMs: span,
  /** From each version's save to its approvals. */
  approvals: z.object({ count: z.int().nonnegative(), averageMs: span, longestMs: span }),
  escalations: z
    .array(
      z.object({
        title: shortText,
        threshold: z.number().min(0).max(1),
        at: utcInstantSchema,
      }),
    )
    .max(1000),
});
export type DrillReport = z.infer<typeof drillReportSchema>;

export const DRILL_END_REASONS = ['ended', 'completed', 'time_limit'] as const;

export const drillSummarySchema = z.object({
  id,
  scenario: z.object({ id, title: shortText }),
  issueKey: issueKeySchema,
  summary: z.string().max(1000),
  projectKey: id,
  /** The legal entities exercised; null for every entity. */
  entityIds: z.array(id).max(50).nullable(),
  startedBy: id,
  mark: drillMarkSchema,
  status: z.enum(['running', 'ended']),
  endReason: z.enum(DRILL_END_REASONS).nullable(),
  /** Real time. */
  endedAt: utcInstantSchema.nullable(),
  /** Written when the drill ends. */
  report: drillReportSchema.nullable(),
});
export type DrillSummary = z.infer<typeof drillSummarySchema>;

export const drillsViewSchema = z.object({
  generatedAt: utcInstantSchema,
  profile: z.enum(['ready', 'missing']),
  /** Whether the caller may run a drill in at least one of `projects`. */
  canRun: z.boolean(),
  scenarios: z.array(z.object({ id, title: shortText, brief: shortText })).max(50),
  compressions: z.array(z.number().positive()).max(20),
  defaultCompression: z.number().positive(),
  entities: z.array(z.object({ id, name: shortText })).max(50),
  /** Projects with an incident issue type the caller may start a drill in. */
  projects: z.array(z.object({ key: id, name: shortText })).max(200),
  /** Running first, then the most recent; only drills whose incident the caller can open. */
  drills: z.array(drillSummarySchema).max(200),
  /** Names for whoever started a drill; hidden accounts are left out. */
  people: z.array(z.object({ accountId: id, displayName: shortText })).max(200),
});
export type DrillsView = z.infer<typeof drillsViewSchema>;

export const listDrills = defineContract({
  version: 'v1',
  area: 'drills',
  action: 'list',
  input: z.strictObject({}),
  output: drillsViewSchema,
});

export const drillStartSchema = z.strictObject({
  scenario: z.string().min(1).max(64),
  /** One legal entity to exercise; every entity when absent. */
  entityId: z.string().min(1).max(64).optional(),
  compression: z
    .number()
    .refine((value) => (DRILL_COMPRESSIONS as readonly number[]).includes(value))
    .optional(),
  /** The project to create the incident in; the first incident project when absent. */
  projectKey: z.string().min(1).max(255).optional(),
  idempotencyKey: idempotencyKeySchema,
});

export const startDrill = defineContract({
  version: 'v1',
  area: 'drills',
  action: 'start',
  input: drillStartSchema,
  output: drillSummarySchema,
});

export const endDrill = defineContract({
  version: 'v1',
  area: 'drills',
  action: 'end',
  input: z.strictObject({ drillId: id, idempotencyKey: idempotencyKeySchema }),
  output: drillSummarySchema,
});

export const exportDrillReport = defineContract({
  version: 'v1',
  area: 'drills',
  action: 'exportReport',
  input: z.strictObject({ drillId: id, format: z.enum(['pdf', 'json']) }),
  output: z.object({
    filename: z.string().min(1).max(200),
    mediaType: z.enum(['application/pdf', 'application/json']),
    /** Forge resolver responses are JSON, so bytes travel as base64. */
    base64: z.base64().max(4_000_000),
  }),
});
