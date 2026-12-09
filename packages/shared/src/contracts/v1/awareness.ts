import { z } from 'zod';
import { utcInstantSchema } from '../../schemas';
import { defineContract } from '../define';
import { obligationStateSchema } from './board';
import { idempotencyKeySchema } from './mutations';

// F13 Awareness forensics (ADR-44). Most statutory clocks run from awareness,
// and a supervisor's first question is "when did you become aware, and how do
// you know?". Clockwork finds the earliest signs the organisation knew, shows
// what an earlier awareness would do to every deadline, and lets a person
// record awareness as a legal action. Clockwork never moves a clock on its own.

/** Where a sign was found. */
export const signalSourceSchema = z.enum([
  'incident',
  'linked_issue',
  'comment',
  'alert',
  'confluence',
  'pull_request',
  'deployment',
]);
export type SignalSource = z.infer<typeof signalSourceSchema>;

/** What the sign is. */
export const signalKindSchema = z.enum([
  'incident.created',
  'issue.linked_created',
  'stated.time',
  'alert.created',
  'alert.acknowledged',
  'page.created',
  'pr.opened',
  'deployment.started',
]);
export type SignalKind = z.infer<typeof signalKindSchema>;

/**
 * How much a sign says about awareness: a person acting on it (an
 * acknowledgement, a stated time, a hotfix) says most; a system event says a
 * system knew; context never drives the flag.
 */
export const signalStrengthSchema = z.enum(['baseline', 'person', 'system', 'context']);
export type SignalStrength = z.infer<typeof signalStrengthSchema>;

export const awarenessSignalSchema = z.object({
  /** Stable across reads: source plus the native id (and the span for stated times). */
  id: z.string().min(1).max(300),
  source: signalSourceSchema,
  kind: signalKindSchema,
  strength: signalStrengthSchema,
  at: utcInstantSchema,
  /** Who acted, as a display name, when the source says. */
  who: z.string().max(200).nullable(),
  /** One line, as the viewer may read it; never stored in the evidence chain. */
  summary: z.string().max(300),
  /** The words a stated time was read from. */
  quote: z.string().max(300).optional(),
  /** Rendered as an href, so only an http(s) address; adapters drop any other. */
  link: z
    .string()
    .max(2000)
    .regex(/^https?:\/\//i)
    .nullable(),
});
export type AwarenessSignal = z.infer<typeof awarenessSignalSchema>;

/**
 * Why a source was not read: `not_on_site` when this site does not offer it
 * to the viewer (no access granted or consent given yet, product not
 * connected, feature off), which is normal on a fresh site; `failed` when it
 * errored or ran out of time.
 */
export const signalSourceCauseSchema = z.enum(['not_on_site', 'failed']);
export type SignalSourceCause = z.infer<typeof signalSourceCauseSchema>;

export const signalSourceStatusSchema = z.object({
  source: signalSourceSchema,
  status: z.enum(['ok', 'unavailable']),
  /** Why a source could not be read, safe to show. */
  reason: z.string().max(300).optional(),
  /** Set on an unavailable source (added 8 Dec 2026); a reader treats one without it as failed. */
  cause: signalSourceCauseSchema.optional(),
});
export type SignalSourceStatus = z.infer<typeof signalSourceStatusSchema>;

/** What an earlier awareness would do to one obligation. */
export const awarenessEffectSchema = z.object({
  obligationKey: z.string(),
  title: z.string(),
  dueBefore: utcInstantSchema.nullable(),
  dueAfter: utcInstantSchema.nullable(),
  stateBefore: obligationStateSchema,
  stateAfter: obligationStateSchema,
});
export type AwarenessEffect = z.infer<typeof awarenessEffectSchema>;

export const awarenessStatementViewSchema = z.object({
  outcome: z.enum(['corrected', 'kept']),
  at: utcInstantSchema,
  previousAt: utcInstantSchema,
  by: z.string(),
  byName: z.string().nullable(),
  recordedAt: utcInstantSchema,
  reason: z.string(),
  citedCount: z.number().int().nonnegative(),
});

export const awarenessViewSchema = z.object({
  /** The awareness every clock runs from now. */
  awarenessAt: utcInstantSchema,
  /** The issue's creation, the anchor until a person records otherwise. */
  createdAt: utcInstantSchema,
  basis: z.enum(['created', 'corrected', 'kept']),
  statement: awarenessStatementViewSchema.nullable(),
  verdict: z.enum(['consistent', 'earlier_sign', 'reviewed', 'drill']),
  earliest: awarenessSignalSchema.nullable(),
  gapMinutes: z.number().int().nonnegative().nullable(),
  signals: z.array(awarenessSignalSchema),
  sources: z.array(signalSourceStatusSchema),
  /** If awareness were the earliest sign: only the obligations that change. */
  effects: z.array(awarenessEffectSchema),
  /** Binds a recording to the signs the person saw (ADR-27 pattern). */
  signalsHash: z.string(),
  /** Whether this user may record awareness now. */
  canRecord: z.boolean(),
  /** Moving awareness later than the issue's creation needs a Compliance Owner. */
  canMoveLater: z.boolean(),
  /** The latest instant awareness may be stated at: the first decision or filing, else now. */
  latestAllowed: utcInstantSchema,
  /** The earliest instant awareness may be stated at: a day before the earliest sign. */
  earliestAllowed: utcInstantSchema,
});
export type AwarenessView = z.infer<typeof awarenessViewSchema>;

/** The awareness anchor of the incident in view, its earliest signs and their effect. */
export const getAwareness = defineContract({
  version: 'v1',
  area: 'awareness',
  action: 'get',
  input: z.strictObject({ refresh: z.boolean().optional() }),
  output: awarenessViewSchema,
});

/** Records awareness: corrected to a stated time, or kept with a reason. A legal action. */
export const recordAwareness = defineContract({
  version: 'v1',
  area: 'awareness',
  action: 'record',
  input: z
    .strictObject({
      outcome: z.enum(['corrected', 'kept']),
      at: utcInstantSchema.optional(),
      signalIds: z.array(z.string().min(1).max(300)).max(50),
      signalsHash: z.string().min(1).max(128),
      reason: z.string().trim().min(10).max(1000),
      idempotencyKey: idempotencyKeySchema,
    })
    .refine((input) => input.outcome === 'kept' || input.at !== undefined, {
      message: 'A corrected awareness needs its time.',
      path: ['at'],
    }),
  output: awarenessViewSchema,
});
