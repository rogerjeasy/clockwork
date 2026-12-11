import { z } from 'zod';
import { decisionKindSchema } from '../../rules/decisionKind';
import { REQUIREMENTS } from '../../rules/templateTypes';
import { isoDateSchema, issueKeySchema, utcInstantSchema } from '../../schemas';
import { obligationStateSchema } from './board';
import { recordStatusSchema } from './evidence';

// What the Rovo agent and MCP clients read (F8, F9): compact, factual answers
// built from the same services as the incident panel, with every time written
// the way the UI writes it. A model turns them into words, so the objects
// are tolerant and carry text people can read, not internal ids alone.

const text = z.string().min(1).max(2000);
const id = z.string().min(1).max(600);

/** An instant: UTC for machines, and as every surface writes it for people. */
export const agentTimeSchema = z.object({
  utc: utcInstantSchema,
  /** In the caller's time zone: `2026-11-14 05:44 CET (04:44 UTC)`. */
  local: text,
  /** In the regulator's time zone, when that differs from the caller's. */
  regulator: text.optional(),
});
export type AgentTime = z.infer<typeof agentTimeSchema>;

export const agentIncidentSchema = z.object({
  key: issueKeySchema,
  summary: z.string().max(1000),
  /** Created by Drill Mode: a rehearsal, and every answer about it starts with DRILL. */
  drill: z.boolean(),
  /** The incident in Jira; null when the site address could not be read. */
  url: z.url().max(2000).nullable(),
});
export type AgentIncident = z.infer<typeof agentIncidentSchema>;

/** What should happen next and who does it; every answer ends with one (DESIGN.md S13). */
export const nextActionSchema = z.object({
  action: text,
  owner: text,
  /** Where in Jira to do it. */
  where: text.nullable(),
});
export type NextAction = z.infer<typeof nextActionSchema>;

const answerBase = {
  generatedAt: agentTimeSchema,
  /** The caller's time zone every `local` time is written in. */
  timeZone: text,
  nextAction: nextActionSchema.nullable(),
  /** Things the answer could not establish, or must be read with. */
  notes: z.array(text).max(20),
};

export const agentObligationSchema = z.object({
  /** Pass to cw-draft-notification and cw-what-changed. */
  id,
  title: text,
  regimeId: id,
  entity: text.nullable(),
  counterpart: text,
  state: obligationStateSchema,
  awaitingDecision: z.boolean(),
  /** `soft`: a target with no statutory deadline, never overdue. */
  mode: z.enum(['hard', 'soft']),
  due: agentTimeSchema.nullable(),
  /** The owning role, and the person when one is named. */
  owner: text.nullable(),
  approvals: z.object({
    required: z.array(text).max(6),
    given: z.array(text).max(6),
  }),
  filed: agentTimeSchema.nullable(),
});
export type AgentObligation = z.infer<typeof agentObligationSchema>;

export const obligationsAnswerSchema = z.object({
  ...answerBase,
  scope: z.enum(['incident', 'all_incidents']),
  profile: z.enum(['ready', 'missing']),
  incidents: z
    .array(
      z.object({
        incident: agentIncidentSchema,
        /** Regimes whose classification decision is still open, with the entities. */
        decisionsNeeded: z.array(text).max(50),
        obligations: z.array(agentObligationSchema).max(300),
      }),
    )
    .max(100),
  /** More incidents or obligations qualified than one answer carries; the most urgent were kept. */
  truncated: z.boolean(),
  /** What the cap left out: open obligations not listed, and incidents with none listed. */
  omitted: z.object({ incidents: z.int().nonnegative(), obligations: z.int().nonnegative() }),
});
export type ObligationsAnswer = z.infer<typeof obligationsAnswerSchema>;

const verdictSchema = z.enum(['met', 'not_met', 'unknown', 'judgement']);

/** One regime's classification for one incident, as the Classify tab shows it. */
export const regimeStandingSchema = z.object({
  regimeId: id,
  name: text,
  shortName: text,
  decisionKind: decisionKindSchema,
  /** The roles that may confirm the decision. */
  whoDecides: z.array(text).max(6),
  decision: z
    .object({
      outcome: text,
      notifiable: z.boolean(),
      at: agentTimeSchema,
      by: text,
      entities: z.array(text).max(50),
    })
    .nullable(),
  /** Clockwork's reading where the law is ambiguous. */
  reading: text.nullable(),
  assessments: z
    .array(
      z.object({
        entity: text,
        /** `judgement`: the law names factors, not a rule; people weigh them (GDPR, SEC). */
        verdict: verdictSchema,
        suggestedOutcome: text.nullable(),
        tests: z
          .array(
            z.object({
              label: text,
              status: z.enum(['met', 'not_met', 'unknown', 'not_applicable']),
              citation: text,
            }),
          )
          .max(60),
        missingFacts: z.array(text).max(60),
      }),
    )
    .max(50),
  /** What confirming each outcome now would start. */
  outcomes: z
    .array(
      z.object({
        label: text,
        notifiable: z.boolean(),
        starts: z
          .array(z.object({ notice: text, counterpart: text, due: agentTimeSchema }))
          .max(50),
      }),
    )
    .max(20),
});
export type RegimeStanding = z.infer<typeof regimeStandingSchema>;

export const classificationAnswerSchema = z.object({
  ...answerBase,
  incident: agentIncidentSchema,
  regimes: z.array(regimeStandingSchema).max(50),
  facts: z.object({
    known: z.int().nonnegative(),
    unknown: z.array(text).max(100),
    /**
     * The facts an agent may propose a value for with cw-propose-facts
     * (ADR-49): every fact the checklists read that Clockwork does not fill.
     */
    proposable: z
      .array(
        z.object({
          factPath: z.string().max(200),
          entityId: z.string().max(64).nullable(),
          label: text,
          type: z.enum(['boolean', 'number', 'text', 'text_set']),
          unit: z.string().max(20).nullable(),
          /** The choice ids a text or text_set fact takes. */
          choices: z.array(z.string().max(64)).max(20).nullable(),
          /** A person already recorded a value. */
          recorded: z.boolean(),
        }),
      )
      .max(100)
      .optional(),
  }),
  disclaimer: text,
});
export type ClassificationAnswer = z.infer<typeof classificationAnswerSchema>;

export const regimeAnswerSchema = z.object({
  ...answerBase,
  regime: z.object({
    id,
    name: text,
    shortName: text,
    jurisdiction: text,
    version: text,
    inForceFrom: isoDateSchema,
    inForceTo: isoDateSchema.nullable(),
  }),
  here: z.object({
    profile: z.boolean(),
    appliesTo: z.array(text).max(50),
    upcoming: z.array(z.object({ entity: text, from: isoDateSchema })).max(50),
  }),
  decision: z.object({
    kind: decisionKindSchema,
    whoDecides: z.array(text).max(6),
    outcomes: z.array(z.object({ label: text, notifiable: z.boolean() })).max(20),
  }),
  tests: z.array(z.object({ label: text, citation: text })).max(60),
  notices: z
    .array(
      z.object({
        label: text,
        counterpart: text,
        owner: text,
        approvals: z.array(text).max(6),
        clocks: z.array(text).max(20),
      }),
    )
    .max(30),
  sources: z.array(z.object({ ref: text, url: z.url() })).max(60),
  /** Where the incident asked about stands against this regime; null when none was. */
  incident: z
    .object({ incident: agentIncidentSchema, standing: regimeStandingSchema.nullable() })
    .nullable(),
  disclaimer: text,
});
export type RegimeAnswer = z.infer<typeof regimeAnswerSchema>;

export const impactAnswerSchema = z.object({
  ...answerBase,
  incident: agentIncidentSchema,
  /** False before the site has an entity profile: entities and regulators need one. */
  profile: z.boolean(),
  recorded: z.object({ by: text, at: agentTimeSchema }).nullable(),
  services: z
    .array(z.object({ name: text, critical: z.boolean(), data: z.array(text).max(20) }))
    .max(100),
  customers: z.object({
    total: z.int().nonnegative(),
    countries: z.int().nonnegative(),
    euMemberStates: z.int().nonnegative(),
    countryUnknown: z.int().nonnegative(),
    names: z.array(text).max(50),
  }),
  contracts: z
    .array(
      z.object({
        customer: text,
        hours: z.int().positive(),
        trigger: text,
        channel: text,
        reference: text,
        /** Awareness plus the notice period: due if the clause's trigger is met. */
        dueIfTriggered: agentTimeSchema,
      }),
    )
    .max(100),
  dataCategories: z.array(text).max(20),
  entities: z.array(text).max(50),
  regulators: z.array(z.object({ regime: text, name: text })).max(50),
  gaps: z.array(text).max(50),
});
export type ImpactAnswer = z.infer<typeof impactAnswerSchema>;

const noticeRefSchema = z.object({ id, title: text, counterpart: text });

export const whatChangedAnswerSchema = z.object({
  ...answerBase,
  incident: agentIncidentSchema,
  obligation: noticeRefSchema,
  /** The filed version compared against; null when nothing has been filed to compare with. */
  since: z
    .object({
      notice: text,
      version: z.int().positive(),
      filed: agentTimeSchema,
    })
    .nullable(),
  /** The version compared; null when the notice is not saved yet and Clockwork's fill is used. */
  currentVersion: z.int().positive().nullable(),
  changes: z
    .array(z.object({ field: text, before: text.nullable(), after: text.nullable() }))
    .max(200),
  /** Fields whose facts say something else now than the saved version does. */
  factsMoved: z
    .array(z.object({ field: text, saved: text.nullable(), now: text.nullable() }))
    .max(200),
});
export type WhatChangedAnswer = z.infer<typeof whatChangedAnswerSchema>;

export const draftAnswerSchema = z.object({
  ...answerBase,
  incident: agentIncidentSchema,
  obligation: noticeRefSchema.extend({ due: agentTimeSchema.nullable() }),
  form: z.object({ name: text, report: text, citation: text }),
  /** The saved version shown; null when nothing is saved and this is Clockwork's fill. */
  saved: z.object({ version: z.int().positive(), at: agentTimeSchema, by: text }).nullable(),
  approval: z.object({
    status: z.enum(['not_required', 'awaiting', 'approved']),
    required: z.array(text).max(6),
    given: z.array(text).max(6),
  }),
  fields: z
    .array(
      z.object({
        label: text,
        required: z.enum(REQUIREMENTS),
        value: z.string().max(2100).nullable(),
        origin: z.enum(['filled', 'edited', 'person', 'missing']),
        sources: z.array(text).max(20),
        /** The field's id, to name it to cw-propose-text. Added after v1 shipped. */
        id: id.optional(),
        /** Whether an agent may propose its words (F5.3). Added after v1 shipped. */
        proposable: z.boolean().optional(),
      }),
    )
    .max(200),
  missingRequired: z.array(z.object({ field: text, supplyAt: z.array(text).max(10) })).max(200),
  /** Where to open, edit and save the notice; this answer saved nothing. */
  open: text,
});
export type DraftAnswer = z.infer<typeof draftAnswerSchema>;

/** A proposal recorded for a person to accept or dismiss in the Drafts tab (F5.3). */
export const proposalAnswerSchema = z.object({
  ...answerBase,
  incident: agentIncidentSchema,
  obligation: noticeRefSchema,
  field: z.object({ id, label: text }),
  proposal: z.object({ id, text: z.string().min(1).max(8_000) }),
  /** Times the words state, checked against the awareness the clocks count from. */
  times: z
    .array(z.object({ at: agentTimeSchema, quote: text, beforeAwareness: z.boolean() }))
    .max(50),
  /** Where the person accepts or dismisses it; nothing in the notice changed. */
  open: text,
});
export type ProposalAnswer = z.infer<typeof proposalAnswerSchema>;

/** What proposing fact values did (ADR-49): how many wait for a person, and each refusal. */
export const factProposalsAnswerSchema = z.object({
  recorded: z.int().nonnegative(),
  refused: z.array(z.object({ factPath: z.string().max(200), reason: text })).max(12),
  /** What happens next, and where a person accepts or dismisses them. */
  next: text,
});
export type FactProposalsAnswer = z.infer<typeof factProposalsAnswerSchema>;

/** What posting the regulatory brief did (ADR-46): posted, or why not, and what it said first. */
export const briefAnswerSchema = z.object({
  issueKey: issueKeySchema,
  posted: z.boolean(),
  /** The internal comment's id, when Jira gave one. */
  commentId: z.string().min(1).max(100).optional(),
  /** Why nothing was posted: the last brief already said the same. */
  reason: z.enum(['unchanged']).optional(),
  /** The brief's opening sentence, for the agent to repeat. */
  headline: text,
  nextAction: nextActionSchema,
  /** Read with the answer: a person still takes every legal action. */
  note: text,
});
export type BriefAnswer = z.infer<typeof briefAnswerSchema>;

export const evidenceAnswerSchema = z.object({
  ...answerBase,
  incident: agentIncidentSchema,
  chain: z.object({
    status: z.enum(['empty', 'valid', 'broken']),
    events: z.int().nonnegative(),
    brokenAt: z.int().positive().nullable(),
    reason: text.nullable(),
    headHash: z.string().max(200).nullable(),
    verifiedAt: agentTimeSchema,
  }),
  record: recordStatusSchema
    .pick({ status: true, url: true })
    .extend({ syncedAt: agentTimeSchema.nullable() })
    .nullable(),
  pack: z.object({ canDownload: z.boolean(), where: text }),
});
export type EvidenceAnswer = z.infer<typeof evidenceAnswerSchema>;
