import { z } from 'zod';
import { issueKeySchema, roleSchema, utcInstantSchema } from '../../schemas';
import { TIMINGS } from '../../clock/timing';
import { decisionKindSchema } from '../../rules/decisionKind';
import { drillMarkSchema } from './drills';

// The Clock Board: what the issue panel, the summary strip and (later) the Rovo
// agent read. Objects are tolerant (unknown keys dropped) and enums are closed,
// so adding a field is safe and adding an enum value is a new version
// (docs/standards/api.md). `amended` is reserved now for F5 for that reason.

const shortText = z.string().min(1).max(500);

/**
 * Where the awareness instant came from. Starts as the incident's Created time;
 * the awareness field (F12) adds a value, which is a new contract version.
 */
export const awarenessSourceSchema = z.enum(['created']);
const id = z.string().min(1).max(200);

/** Every state an obligation can show (ARCHITECTURE.md §7.4). */
export const OBLIGATION_STATES = [
  'needs_decision',
  'not_started',
  'running',
  'due_soon',
  'overdue',
  'paused',
  'target',
  'target_passed',
  'submitted',
  'amended',
  'not_required',
] as const;
export const obligationStateSchema = z.enum(OBLIGATION_STATES);
export type ObligationState = z.infer<typeof obligationStateSchema>;

export const timingSchema = z.enum(TIMINGS);

const closedDayReasonSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('weekend') }),
  z.object({ kind: z.literal('holiday'), name: shortText }),
]);

/** One step of a due-time derivation, rendered by "Explain this clock". */
export const derivationStepSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('add_hours'), hours: z.number(), at: utcInstantSchema }),
  z.object({
    kind: z.literal('add_calendar_days'),
    days: z.number(),
    zone: shortText,
    at: utcInstantSchema,
  }),
  z.object({
    kind: z.literal('add_months'),
    months: z.number(),
    zone: shortText,
    at: utcInstantSchema,
    clamped: z.boolean(),
  }),
  z.object({ kind: z.literal('count_business_day'), n: z.number(), date: shortText }),
  z.object({ kind: z.literal('skip_closed_day'), date: shortText, reason: closedDayReasonSchema }),
  z.object({
    kind: z.literal('set_time_of_day'),
    date: shortText,
    time: shortText,
    zone: shortText,
    at: utcInstantSchema,
  }),
]);
export type DerivationStep = z.infer<typeof derivationStepSchema>;

const citationSchema = z.object({ ref: shortText, url: z.url() });

const clockSchema = z.object({
  id,
  label: shortText.nullable(),
  anchor: z.discriminatedUnion('event', [
    z.object({ event: z.literal('awareness'), at: utcInstantSchema }),
    z.object({ event: z.literal('decision'), at: utcInstantSchema.nullable() }),
    z.object({ event: z.literal('submission'), of: id, at: utcInstantSchema.nullable() }),
  ]),
  duration: z.object({
    amount: z.number(),
    unit: z.enum(['hours', 'calendar_days', 'business_days', 'months']),
    calendar: shortText.optional(),
  }),
  dueAt: utcInstantSchema.nullable(),
  steps: z.array(derivationStepSchema).max(400),
  status: z.enum(['governing', 'superseded', 'awaiting_anchor', 'lapsed']),
  backstop: z.boolean(),
  mode: z.enum(['hard', 'soft']),
  /** Counted from the end of the anchor's calendar year (45 CFR 164.408(c)). Added after v1 shipped. */
  fromYearEnd: z.boolean().optional(),
  /**
   * How long a pause on an oral law-enforcement statement lasts at most
   * (45 CFR 164.412(b)); present only where the rule sets it. Added after v1 shipped.
   */
  oralPauseLimitDays: z.int().positive().max(365).optional(),
  citation: citationSchema,
});
export type BoardClock = z.infer<typeof clockSchema>;

const counterpartSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('regulator'),
    name: shortText,
    shortName: shortText,
    zone: shortText,
  }),
  z.object({ kind: z.literal('party'), name: shortText }),
  z.object({ kind: z.literal('missing_regulator'), regulator: id }),
]);
export type Counterpart = z.infer<typeof counterpartSchema>;

const windowSchema = z.object({
  clockId: id,
  startedAt: utcInstantSchema,
  dueAt: utcInstantSchema,
});

/** The saved version of a notice a submission names as the text that was filed (F5.2 E8). */
export const filedDraftSchema = z.object({
  version: z.int().positive(),
  contentHash: z.string().regex(/^[0-9a-f]{64}$/),
});
export type FiledDraft = z.infer<typeof filedDraftSchema>;

/** How a notice reached its counterpart. */
export const submissionChannelSchema = z.enum(['portal', 'email', 'form', 'other']);
export type SubmissionChannel = z.infer<typeof submissionChannelSchema>;

export const boardObligationSchema = z.object({
  key: id,
  entityId: id.nullable(),
  regime: z.object({ id, version: shortText, name: shortText, shortName: shortText }),
  kind: id,
  label: shortText,
  counterpart: counterpartSchema,
  ownerRole: roleSchema.nullable(),
  ownerAccount: id.nullable(),
  approvals: z.array(roleSchema),
  decisionKind: decisionKindSchema.nullable(),
  awaitingDecision: z.boolean(),
  decision: z
    .object({
      id,
      outcome: id,
      outcomeLabel: shortText,
      decidedAt: utcInstantSchema,
      /**
       * The stated time the clocks run from, for a regime that asks when the
       * event happened (ADR-42): the earliest any decision on the incident
       * states, which can be an earlier decision's.
       */
      occurredAt: utcInstantSchema.optional(),
      /**
       * A later time this decision stated, which did not move the clocks: a
       * later statement never makes a deadline later (ADR-42).
       */
      restatedAt: utcInstantSchema.optional(),
      decidedBy: id,
    })
    .nullable(),
  missedBeforeDowngrade: utcInstantSchema.nullable(),
  state: obligationStateSchema,
  timing: timingSchema.nullable(),
  startedAt: utcInstantSchema.nullable(),
  dueAt: utcInstantSchema.nullable(),
  mode: z.enum(['hard', 'soft']),
  pausable: z.boolean(),
  dependsOn: id.nullable(),
  clocks: z.array(clockSchema).max(20),
  source: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('rule') }),
    z.object({
      kind: z.literal('manual'),
      createdBy: id,
      createdAt: utcInstantSchema,
      /** The contract clause it tracks, when added from the Impact tab. */
      contractId: id.optional(),
    }),
  ]),
  adjustments: z.object({
    extension: z
      .object({
        dueAt: utcInstantSchema,
        grantedAt: utcInstantSchema,
        grantedBy: shortText,
        reason: shortText,
      })
      .nullable(),
    pausedMs: z.number().nonnegative(),
    activePause: z
      .object({
        pausedAt: utcInstantSchema,
        reason: shortText,
        /** The law-enforcement statement it rests on (ADR-41). Added after v1 shipped. */
        statement: z.enum(['oral', 'written']).optional(),
        /** When it ends by itself; null when only a resume ends it. Added after v1 shipped. */
        endsAt: utcInstantSchema.nullable().optional(),
      })
      .nullable(),
  }),
  relief: z
    .object({
      latestAt: utcInstantSchema,
      closedDays: z.array(z.object({ date: shortText, reason: closedDayReasonSchema })).max(30),
      citation: citationSchema,
    })
    .nullable(),
  escalation: z.object({
    thresholds: z.array(z.number()),
    crossed: z.array(z.number()),
    window: windowSchema.nullable(),
  }),
  /** How and when it was filed; absent until it is (added after v1 shipped, so optional). */
  submission: z
    .object({
      submittedAt: utcInstantSchema,
      recordedAt: utcInstantSchema,
      recordedBy: id,
      channel: submissionChannelSchema,
      reference: shortText.nullable(),
      /** The saved version of the notice that was filed, when recorded from the draft (F5.2 E8). */
      draft: filedDraftSchema.optional(),
      /** Filed without the approvals its rule requires, and why (F6 A5). */
      unapproved: z
        .object({ roles: z.array(roleSchema).min(1), reason: z.string().min(1).max(1000) })
        .optional(),
    })
    .nullable()
    .optional(),
  /**
   * The latest saved version of its notice and the approvals that apply to it
   * (F6 A9); null version before the first save. Never any draft content.
   */
  approval: z
    .object({
      version: z.int().positive().nullable(),
      approved: z.array(z.object({ role: roleSchema, by: id, at: utcInstantSchema })).max(6),
    })
    .optional(),
  /** What the caller may do with this obligation now, by the policy the server enforces. */
  actions: z.object({ recordSubmission: z.boolean() }).optional(),
});
export type BoardObligation = z.infer<typeof boardObligationSchema>;

const decisionTargetSchema = z.object({
  regimeId: id,
  regimeName: shortText,
  regimeShortName: shortText,
  decisionKind: decisionKindSchema,
  entityIds: z.array(id).min(1),
  outcomes: z.array(z.object({ id, label: shortText, notifiable: z.boolean() })).min(2),
  /**
   * The regime counts from an event the decision records (ADR-42): a notifiable
   * outcome then needs the time it happened, which `v1.decisions.record` takes.
   */
  eventTime: z.object({ label: shortText, help: z.string().min(1).max(500).nullable() }).optional(),
});
export type DecisionTarget = z.infer<typeof decisionTargetSchema>;

/** The board for one incident. */
export const boardSchema = z.object({
  issueKey: issueKeySchema,
  /** The server instant the board was evaluated at; countdowns run from the client clock. */
  generatedAt: utcInstantSchema,
  awareness: z.object({
    at: utcInstantSchema,
    source: awarenessSourceSchema,
    /**
     * Present once a person recorded awareness (F13, ADR-44): `at` is then
     * the recorded awareness, which every awareness clock runs from.
     */
    statement: z
      .object({
        outcome: z.enum(['corrected', 'kept']),
        by: z.string(),
        recordedAt: utcInstantSchema,
      })
      .optional(),
  }),
  profile: z.discriminatedUnion('status', [
    z.object({ status: z.literal('configured'), name: shortText }),
    z.object({ status: z.literal('missing') }),
  ]),
  entities: z.array(z.object({ id, name: shortText })).max(50),
  /** Account ids on the board with their display names, for "Confirmed by". */
  people: z.array(z.object({ accountId: id, displayName: shortText })).max(100),
  /** Sources that were unavailable; the board still shows everything else. */
  degraded: z.array(z.enum(['people'])),
  /** Every in-force regime a decision can be recorded for, decided or not (reclassification). */
  decidable: z.array(decisionTargetSchema).max(50),
  /** Regimes whose decision is still open, with the outcomes a decider may record. */
  decisionsNeeded: z.array(decisionTargetSchema).max(50),
  obligations: z.array(boardObligationSchema).max(300),
  upcoming: z
    .array(
      z.object({
        regimeId: id,
        name: shortText,
        shortName: shortText,
        effectiveFrom: shortText,
        entityIds: z.array(id),
        reason: z.enum(['not_in_force', 'not_modelled']),
        /**
         * Awaiting its rule-making (ADR-41): no start date is set yet and
         * `effectiveFrom` is the enactment. Added after v1 shipped.
         */
        pending: z.boolean().optional(),
      }),
    )
    .max(50),
  /** What the caller may do here. The UI hides actions with it; the server enforces it. */
  access: z.object({
    roles: z.array(roleSchema),
    /** `project_admin`: no roles are mapped yet, so project admins act for them (design D6). */
    source: z.enum(['mapped', 'project_admin', 'none']),
    /** The decision kinds this caller may record; the dialog offers only those regimes. */
    decisionKinds: z.array(decisionKindSchema),
    can: z.object({
      recordDecision: z.boolean(),
      pauseExtend: z.boolean(),
      addManual: z.boolean(),
      useDemoProfile: z.boolean(),
      /** May open the Drafts tab: holds a role that drafts some notice (F5 D6). Added after v1 shipped. */
      draft: z.boolean().optional(),
      /** May open the Evidence tab (F7 V1). Added after v1 shipped. */
      evidence: z.boolean().optional(),
    }),
  }),
  /** Present when the incident is a drill (F10, ADR-39): its clocks run on this timeline. */
  drill: drillMarkSchema.optional(),
  /**
   * Present when the incident sits in a Done status while obligations that
   * keep it from closing are still open (F11 soft guard): closing it in Jira
   * stops no clock. Added after v1 shipped.
   */
  closedWithOpen: z.object({ open: z.int().positive() }).optional(),
});
export type Board = z.infer<typeof boardSchema>;
