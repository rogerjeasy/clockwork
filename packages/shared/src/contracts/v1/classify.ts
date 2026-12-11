import { z } from 'zod';
import { decisionKindSchema } from '../../rules/decisionKind';
import { INCIDENT_FACTS } from '../../rules/incidentFacts';
import { issueKeySchema, utcInstantSchema } from '../../schemas';
import { defineContract } from '../define';
import { idempotencyKeySchema } from './mutations';

// The Classify tab (F2, DESIGN.md S3). Tolerant objects, closed enums
// (docs/standards/api.md).

const id = z.string().min(1).max(200);
const text = z.string().min(1).max(2000);
const citationSchema = z.object({ ref: text, url: z.url() });

type IncidentFactPath = keyof typeof INCIDENT_FACTS;
export const incidentFactPathSchema = z.enum(
  Object.keys(INCIDENT_FACTS) as [IncidentFactPath, ...IncidentFactPath[]],
);

/** A fact's value: yes or no, a number, a choice, or a set of choices. */
export const factValueSchema = z.union([
  z.boolean(),
  z.number().nonnegative(),
  z.string().min(1).max(64),
  z.array(z.string().min(1).max(64)).max(20),
]);

/** What a person enters (F2 D19): a value, unknown over a derived value, or back to derived. */
export const factEntrySchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('value'), value: factValueSchema }),
  z.strictObject({ kind: z.literal('unknown') }),
  z.strictObject({ kind: z.literal('derived') }),
]);
export type FactEntryInput = z.infer<typeof factEntrySchema>;

/** Where a fact's value came from (F2 §8.2). */
export const factSourceSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('derived'), from: z.enum(['incident', 'impact', 'profile']) }),
  z.object({
    kind: z.literal('entered'),
    by: id,
    at: utcInstantSchema,
    note: text.nullable(),
    overrides: z.boolean(),
    /** Accepted from an agent's proposal (ADR-49): who ran the agent, and when it proposed. */
    proposal: z.object({ by: id, at: utcInstantSchema }).optional(),
  }),
  z.object({
    kind: z.literal('unknown'),
    forced: z.object({ by: id, at: utcInstantSchema }).nullable(),
  }),
]);

// Paths in the view are plain text, so a fact added later is not a breaking
// change for older readers; they skip a path they do not know.
const factKeySchema = z.object({ path: id, entityId: id.nullable() });

const assessmentSchema = z.object({
  entityId: id,
  /** `judgement`: the checklist names factors and no rule (GDPR, SEC). */
  verdict: z.enum(['met', 'not_met', 'unknown', 'judgement']),
  suggestedOutcome: id.nullable(),
  pointsTowards: z.array(z.object({ testId: id, outcome: id })),
  missingFacts: z.array(factKeySchema),
  tests: z.array(
    z.object({
      id,
      status: z.enum(['met', 'not_met', 'unknown', 'not_applicable']),
      facts: z.array(id),
    }),
  ),
});

const clockStartSchema = z.object({
  obligationKey: id,
  entityId: id,
  label: text,
  counterpart: text,
  dueAt: utcInstantSchema,
  /**
   * The clock runs from the time the decision states (ADR-42), so `dueAt` is
   * only the latest it can be; `hours` lets the dialog count from the time entered.
   */
  stated: z.object({ hours: z.int().positive().nullable() }).optional(),
});

/** The most a fact proposal may quote from the incident (ADR-49). */
export const MAX_FACT_QUOTE = 500;

/** Where in the incident a fact proposal's quote is from. */
export const quoteSourceSchema = z.enum(['description', 'comment']);

/**
 * A value an agent proposed for a fact, with the words of the incident it
 * read it from (ADR-49): a proposal, never a value, until a person accepts it.
 */
export const factProposalViewSchema = factKeySchema.extend({
  id,
  value: factValueSchema,
  quote: z.string().min(1).max(MAX_FACT_QUOTE),
  source: quoteSourceSchema,
  /** The Jira comment quoted; null for the description. */
  commentId: id.nullable(),
  via: z.enum(['agent']),
  /** Who ran the agent. */
  by: id,
  at: utcInstantSchema,
  /** A person already recorded another value for this fact. */
  differs: z.boolean(),
});
export type FactProposalView = z.infer<typeof factProposalViewSchema>;

/** The Classify tab: the facts, their hash, and each regime's assessment. */
export const classifyViewSchema = z.object({
  issueKey: issueKeySchema,
  generatedAt: utcInstantSchema,
  awarenessAt: utcInstantSchema,
  /** The hash a decision binds to (F2 D16). */
  factsHash: z.string().regex(/^[0-9a-f]{64}$/),
  entities: z.array(z.object({ id, name: text })),
  facts: z.array(
    factKeySchema.extend({
      value: factValueSchema.nullable(),
      bound: z.enum(['exact', 'at_least']),
      source: factSourceSchema,
    }),
  ),
  regimes: z.array(
    z.object({
      regimeId: id,
      version: id,
      name: text,
      shortName: text,
      decisionKind: decisionKindSchema,
      reading: text.nullable(),
      notes: z.array(z.object({ text, citation: citationSchema })),
      tests: z.array(z.object({ id, label: text, citation: citationSchema })),
      assessments: z.array(assessmentSchema),
      decision: z
        .object({
          outcome: id,
          decidedAt: utcInstantSchema,
          decidedBy: id,
          entityIds: z.array(id),
        })
        .nullable(),
      /** Each outcome and the clocks deciding it now would start (F2 D11). */
      outcomes: z.array(
        z.object({
          id,
          label: text,
          notifiable: z.boolean(),
          starts: z.array(clockStartSchema),
        }),
      ),
    }),
  ),
  /** The fact proposals waiting for a person, the latest per fact (ADR-49). */
  proposals: z.array(factProposalViewSchema).optional(),
  people: z.array(z.object({ accountId: z.string().min(1), displayName: z.string() })),
  access: z.object({
    /** May enter facts: Jira's Edit issues permission (F2 D9). */
    canEnterFacts: z.boolean(),
    decisionKinds: z.array(decisionKindSchema),
  }),
});
export type ClassifyView = z.infer<typeof classifyViewSchema>;

/** The Classification Assistant for this incident (PRODUCT.md F2). */
export const getClassification = defineContract({
  version: 'v1',
  area: 'classify',
  action: 'get',
  input: z.strictObject({}),
  output: classifyViewSchema,
});

/**
 * Recurring incidents (ADR-54, DORA RTS 2024/1772 Art. 8(2)): for each regime
 * that counts them, this incident with the others of the same apparent root
 * cause that the caller can open, and the checklist applied to them together.
 */
export const recurringViewSchema = z.object({
  issueKey: issueKeySchema,
  generatedAt: utcInstantSchema,
  /** The search for other incidents reached its limit; older ones may be missing. */
  capped: z.boolean(),
  regimes: z.array(
    z.object({
      regimeId: id,
      shortName: text,
      outcome: id,
      outcomeLabel: text,
      /** Null until a person records it: nothing is compared before then. */
      rootCause: text.nullable(),
      windowStart: utcInstantSchema,
      windowMonths: z.int().positive(),
      minOccurrences: z.int().positive(),
      citation: citationSchema,
      entities: z.array(
        z.object({
          entityId: id,
          status: z.enum(['excluded', 'major_alone', 'out_of_window', 'too_few', 'assessed']),
          /** Oldest first, this incident among them; empty when excluded or major alone. */
          occurrences: z.array(
            z.object({ issueKey: issueKeySchema, awarenessAt: utcInstantSchema }),
          ),
          /** The checklist's facts across the occurrences, when assessed. */
          facts: z.array(
            factKeySchema.extend({
              value: factValueSchema.nullable(),
              bound: z.enum(['exact', 'at_least']),
            }),
          ),
          /** The checklist's verdict on them together; null unless assessed. */
          verdict: z.enum(['met', 'not_met', 'unknown', 'judgement']).nullable(),
          tests: z.array(
            z.object({ id, status: z.enum(['met', 'not_met', 'unknown', 'not_applicable']) }),
          ),
        }),
      ),
    }),
  ),
});
export type RecurringView = z.infer<typeof recurringViewSchema>;

export const getRecurring = defineContract({
  version: 'v1',
  area: 'classify',
  action: 'recurring',
  input: z.strictObject({}),
  output: recurringViewSchema,
});

/** Records a fact for the checklist; each entry is an evidence event (F2 D9). */
export const recordFact = defineContract({
  version: 'v1',
  area: 'facts',
  action: 'record',
  input: z.strictObject({
    path: incidentFactPathSchema,
    /** The legal entity an entity-scoped fact is about; null for an incident fact. */
    entityId: z.string().min(1).max(64).nullable(),
    entry: factEntrySchema,
    note: z.string().trim().min(1).max(500).nullable(),
    /** The waiting proposal this records, accepted by the caller (ADR-49). */
    proposalId: id.optional(),
    idempotencyKey: idempotencyKeySchema,
  }),
  output: classifyViewSchema,
});

/** Turns a fact proposal down (ADR-49), as evidence; no fact changes. */
export const dismissFactProposal = defineContract({
  version: 'v1',
  area: 'facts',
  action: 'dismissProposal',
  input: z.strictObject({ proposalId: id, idempotencyKey: idempotencyKeySchema }),
  output: classifyViewSchema,
});
