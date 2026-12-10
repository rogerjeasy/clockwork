import { decisionKindSchema } from '@clockwork/shared/rules';
import {
  factEntrySchema,
  factSourceSchema,
  factValueSchema,
  NOTICE_FORMATS,
  roleSchema,
  signalKindSchema,
  signalSourceSchema,
  submissionChannelSchema,
  utcInstantSchema,
} from '@clockwork/shared';
import { z } from 'zod';
import type { RecordChange } from '../../domain/evidence/changes';

// Validates stored change payloads at the edge (docs/standards/engineering.md).
// Fact paths are plain text: a fact renamed or retired later must never make
// an incident's events unreadable.
// Readers are tolerant of added fields, so a later schema version can add data
// without breaking this one.

const text = z.string().min(1);

const pauseSchema = z.object({
  id: text,
  obligationKey: text,
  pausedAt: text,
  resumedAt: text.nullable(),
  reason: z.string(),
  // A law-enforcement statement (45 CFR 164.412, ADR-41).
  statement: z.enum(['oral', 'written']).optional(),
  until: text.optional(),
});

export const recordChangeSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('decision'),
    rationale: z.string(),
    decision: z.object({
      id: text,
      regimeId: text,
      entityIds: z.array(text),
      kind: decisionKindSchema,
      outcome: text,
      decidedAt: text,
      /**
       * The event time a decision states (ADR-42); absent on every other
       * decision. It anchors legal clocks, so it is read as an instant.
       */
      occurredAt: utcInstantSchema.optional(),
      decidedBy: text,
      basis: z
        .object({
          factsHash: text,
          awarenessAt: text,
          regimeVersion: text,
          reviewed: z.boolean(),
          facts: z.array(
            z.object({
              path: text,
              entityId: text.nullable(),
              value: factValueSchema.nullable(),
              bound: z.enum(['exact', 'at_least']),
              source: factSourceSchema,
            }),
          ),
          assessments: z.array(
            z.object({
              entityId: text,
              verdict: z.enum(['met', 'not_met', 'unknown', 'judgement']),
              suggestedOutcome: text.nullable(),
            }),
          ),
        })
        .optional(),
    }),
  }),
  z.object({
    kind: z.literal('pause'),
    pause: pauseSchema,
    also: z.array(pauseSchema).optional(),
  }),
  z.object({
    kind: z.literal('resume'),
    pauseId: text,
    obligationKey: text,
    resumedAt: text,
    also: z.array(z.object({ pauseId: text, obligationKey: text })).optional(),
  }),
  z.object({
    kind: z.literal('extension'),
    extension: z.object({
      id: text,
      obligationKey: text,
      clockId: text.nullable(),
      dueAt: text,
      grantedAt: text,
      grantedBy: z.string(),
      reason: z.string(),
    }),
  }),
  z.object({
    kind: z.literal('escalation'),
    obligationKey: text,
    threshold: z.number(),
    clockId: text,
    startedAt: text,
    dueAt: text,
    extensionId: text.nullable(),
    mentioned: z.array(text),
  }),
  z.object({
    kind: z.literal('escalation_unposted'),
    escalations: z.array(z.object({ obligationKey: text, threshold: z.number() })),
  }),
  z.object({
    kind: z.literal('manual'),
    manual: z.object({
      id: text,
      label: text,
      counterpart: text,
      dueAt: text,
      ownerAccount: text.nullable(),
      createdAt: text,
      createdBy: text,
      contractId: text.optional(),
    }),
  }),
  z.object({
    kind: z.literal('submission'),
    submission: z.object({
      id: text,
      obligationKey: text,
      submittedAt: text,
      recordedAt: text,
      recordedBy: text,
      channel: submissionChannelSchema,
      reference: text.nullable(),
      draft: z.object({ version: z.int().positive(), contentHash: text }).optional(),
      unapproved: z.object({ roles: z.array(roleSchema).min(1), reason: text }).optional(),
    }),
  }),
  z.object({
    kind: z.literal('fact'),
    fact: z.object({
      path: text,
      entityId: text.nullable(),
      entry: factEntrySchema,
      note: text.nullable(),
      by: text,
      at: text,
      proposalId: text.optional(),
    }),
  }),
  z.object({
    kind: z.literal('fact_proposed'),
    proposals: z.array(
      z.object({
        id: text,
        path: text,
        entityId: text.nullable(),
        value: factValueSchema,
        quote: text,
        source: z.enum(['description', 'comment']),
        commentId: text.nullable(),
        via: z.enum(['agent']),
        by: text,
        at: text,
      }),
    ),
  }),
  z.object({
    kind: z.literal('fact_proposal_dismissed'),
    dismissal: z.object({ proposalId: text, by: text, at: text }),
  }),
  z.object({
    kind: z.literal('draft'),
    draft: z.object({
      id: text,
      obligationKey: text,
      version: z.int().positive(),
      template: z.object({ id: text, version: text, report: text }),
      // Field ids are the template's own: a field renamed later stays readable.
      fields: z.record(
        text,
        z.object({
          value: z.union([z.string(), z.number(), z.boolean(), z.array(z.string())]).nullable(),
          origin: z.enum(['filled', 'edited', 'person', 'missing']),
          sources: z.array(text),
        }),
      ),
      contentHash: text,
      savedBy: text,
      savedAt: text,
      accepted: z.array(text).optional(),
    }),
  }),
  z.object({
    kind: z.literal('draft_proposed'),
    proposal: z.object({
      id: text,
      obligationKey: text,
      fieldId: text,
      text,
      basis: text.nullable(),
      via: z.enum(['agent']),
      by: text,
      at: text,
    }),
  }),
  z.object({
    kind: z.literal('draft_proposal_dismissed'),
    dismissal: z.object({ proposalId: text, by: text, at: text }),
  }),
  z.object({
    kind: z.literal('draft_exported'),
    exported: z.object({
      id: text,
      obligationKey: text,
      version: z.int().positive(),
      contentHash: text,
      format: z.enum(NOTICE_FORMATS),
      masked: z.int().nonnegative(),
      by: text,
      at: text,
    }),
  }),
  z.object({
    kind: z.literal('draft_approved'),
    approval: z.object({
      id: text,
      obligationKey: text,
      version: z.int().positive(),
      contentHash: text,
      role: roleSchema,
      by: text,
      at: text,
      comment: text.nullable(),
      fourEyesWaived: z.literal('demo').optional(),
    }),
  }),
  z.object({
    kind: z.literal('draft_approval_withdrawn'),
    withdrawal: z.object({
      id: text,
      approvalId: text,
      obligationKey: text,
      version: z.int().positive(),
      role: roleSchema,
      by: text,
      at: text,
      reason: text,
    }),
  }),
  z.object({
    kind: z.literal('approval_requested'),
    request: z.object({
      id: text,
      obligationKey: text,
      version: z.int().positive(),
      roles: z.array(roleSchema),
      mentioned: z.array(text),
      by: text,
      at: text,
    }),
  }),
  z.object({ kind: z.literal('approval_request_unposted'), requestId: text, at: text }),
  z.object({
    kind: z.literal('pack_exported'),
    pack: z.object({ id: text, coversSeq: z.int().nonnegative(), by: text, at: text }),
  }),
  z.object({
    kind: z.literal('brief_posted'),
    brief: z.object({
      id: text,
      contentHash: text,
      commentId: text.nullable(),
      source: z.enum(['agent', 'automation']),
      by: text,
      at: text,
    }),
  }),
  z.object({
    kind: z.literal('drill_started'),
    drill: z.object({
      id: text,
      scenario: text,
      compression: z.number().positive(),
      startedAt: text,
      stopsBy: text,
      entityIds: z.array(text).nullable(),
      by: text,
    }),
  }),
  z.object({
    kind: z.literal('drill_ended'),
    end: z.object({
      drillId: text,
      reason: z.enum(['ended', 'completed', 'time_limit']),
      endedAt: text,
      by: text,
    }),
  }),
  z.object({
    kind: z.literal('demo_marked'),
    demo: z.object({
      story: z.literal('northwind'),
      role: z.enum(['live', 'history_major', 'history_minor']),
      requestedBy: text,
      at: text,
    }),
  }),
  z.object({
    kind: z.literal('awareness'),
    statement: z.object({
      id: text,
      outcome: z.enum(['corrected', 'kept']),
      at: text,
      previousAt: text,
      recordedAt: text,
      recordedBy: text,
      reason: text,
      signals: z.array(
        z.object({
          id: text,
          kind: signalKindSchema,
          source: signalSourceSchema,
          at: text,
          link: z.string().nullable(),
        }),
      ),
      seenSignalIds: z.array(text),
      unavailableSources: z.array(signalSourceSchema),
      signalsHash: text,
    }),
  }),
  z.object({
    kind: z.literal('impact_services'),
    services: z.array(z.object({ id: text, name: text })),
    reason: text.nullable(),
    by: text,
    at: text,
  }),
]);

// Every change the domain records has a stored schema: a kind added without one
// would make each incident holding it unreadable (IntegrityError on load).
type StoredKinds = z.infer<typeof recordChangeSchema>['kind'];
type Unstored = Exclude<RecordChange['kind'], StoredKinds>;
/** Does not compile while some kind of change lacks a schema above. */
export const EVERY_KIND_STORED: [Unstored] extends [never] ? true : Unstored = true;
