import { z } from 'zod';
import { issueKeySchema } from '../../schemas';
import { defineContract } from '../define';
import {
  briefAnswerSchema,
  classificationAnswerSchema,
  draftAnswerSchema,
  evidenceAnswerSchema,
  factProposalsAnswerSchema,
  proposalAnswerSchema,
  impactAnswerSchema,
  obligationsAnswerSchema,
  regimeAnswerSchema,
  whatChangedAnswerSchema,
} from './agentAnswers';
import { awarenessViewSchema } from './awareness';
import { factValueSchema, MAX_FACT_QUOTE, quoteSourceSchema } from './classify';
import { obligationKeySchema } from './mutations';

// The Rovo agent's actions and the MCP server's tools (F8, F9; ARCHITECTURE.md
// §14). A language model fills the inputs, so they are strict, normalised and
// never trusted for identity: who is asking comes from the invocation context.
// Each input's title and description are what the manifest's action `inputs`
// are generated from (src/handlers/agentManifest.test.ts), so they are written
// for the model that reads them.

/** Separates the incident key from the obligation key in an agent obligation id. */
const OBLIGATION_ID_SEPARATOR = '/';

/** A Jira issue key as a model may type it: `inc-412 ` is read as `INC-412`. */
const incidentKey = z.string().trim().toUpperCase().pipe(issueKeySchema);

const optionalIncidentKey = incidentKey
  .meta({
    title: 'Incident key',
    description:
      'Jira key of the incident, such as INC-412. Leave empty to use the incident the user is viewing.',
  })
  .optional();

/**
 * An obligation as the agent names it: `INC-412/northwind-payments:eu-dora:initial`.
 * Obligation keys are unique within an incident only, so the id carries both.
 */
export const agentObligationIdSchema = z
  .string()
  .trim()
  .max(560)
  .refine((value) => parseAgentObligationId(value) !== null, {
    message: 'Must be an obligation id such as INC-412/northwind-payments:eu-dora:initial',
  });

/** The incident and obligation an agent obligation id names, or null when it is not one. */
export function parseAgentObligationId(
  value: string,
): { readonly issueKey: string; readonly obligationKey: string } | null {
  const at = value.indexOf(OBLIGATION_ID_SEPARATOR);
  if (at < 0) return null;
  const issueKey = incidentKey.safeParse(value.slice(0, at));
  const obligationKey = obligationKeySchema.safeParse(value.slice(at + 1));
  return issueKey.success && obligationKey.success
    ? { issueKey: issueKey.data, obligationKey: obligationKey.data }
    : null;
}

/** The agent obligation id of one obligation of an incident. */
export function agentObligationId(issueKey: string, obligationKey: string): string {
  return `${issueKey}${OBLIGATION_ID_SEPARATOR}${obligationKey}`;
}

const regimeRef = z.string().trim().min(1).max(64);

/** Which notice an action is about: its id from a list, or the incident and kind of notice. */
const obligationTargetFields = {
  obligationId: agentObligationIdSchema
    .meta({
      title: 'Obligation id',
      description:
        'The id of an obligation as cw-list-obligations returns it, such as INC-412/northwind-payments:eu-dora:initial. Preferred over incidentKey and kind.',
    })
    .optional(),
  incidentKey: optionalIncidentKey,
  kind: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .meta({
      title: 'Kind of notice',
      description:
        'When there is no obligation id: the kind of notice, such as initial, intermediate, final or early_warning.',
    })
    .optional(),
  regimeId: regimeRef
    .meta({
      title: 'Regime',
      description:
        'When there is no obligation id and several regimes owe that kind of notice: the regime, such as eu-dora or NIS2.',
    })
    .optional(),
};

const namesANotice = (target: { obligationId?: string | undefined; kind?: string | undefined }) =>
  target.obligationId !== undefined || target.kind !== undefined;
const NAME_A_NOTICE = 'Give an obligationId, or the kind of notice for the incident.';

const obligationTargetSchema = z
  .strictObject(obligationTargetFields)
  .refine(namesANotice, { message: NAME_A_NOTICE });
export type ObligationTargetInput = z.output<typeof obligationTargetSchema>;

const incidentOnlySchema = z.strictObject({ incidentKey: optionalIncidentKey });

export const listAgentObligations = defineContract({
  version: 'v1',
  area: 'agent',
  action: 'listObligations',
  input: z.strictObject({
    incidentKey: incidentKey
      .meta({
        title: 'Incident key',
        description:
          'Jira key of one incident, such as INC-412. Leave empty to list open obligations across every incident the user can see.',
      })
      .optional(),
  }),
  output: obligationsAnswerSchema,
});

export const explainAgentRegime = defineContract({
  version: 'v1',
  area: 'agent',
  action: 'explainRegime',
  input: z.strictObject({
    regimeId: regimeRef.meta({
      title: 'Regime',
      description: 'The regime id or short name, such as eu-dora, DORA, NIS2, GDPR or SEC.',
    }),
    incidentKey: incidentKey
      .meta({
        title: 'Incident key',
        description:
          'Optional Jira key, such as INC-412, to also say where that incident stands against the regime.',
      })
      .optional(),
  }),
  output: regimeAnswerSchema,
});

export const agentClassificationStatus = defineContract({
  version: 'v1',
  area: 'agent',
  action: 'classificationStatus',
  input: incidentOnlySchema,
  output: classificationAnswerSchema,
});

/** When the organisation became aware, how it is recorded, and any earlier sign (F13). */
export const agentAwarenessCheck = defineContract({
  version: 'v1',
  area: 'agent',
  action: 'awarenessCheck',
  input: incidentOnlySchema,
  output: awarenessViewSchema,
});

export const agentImpactSummary = defineContract({
  version: 'v1',
  area: 'agent',
  action: 'impactSummary',
  input: incidentOnlySchema,
  output: impactAnswerSchema,
});

export const agentWhatChanged = defineContract({
  version: 'v1',
  area: 'agent',
  action: 'whatChanged',
  input: obligationTargetSchema,
  output: whatChangedAnswerSchema,
});

export const agentDraftNotification = defineContract({
  version: 'v1',
  area: 'agent',
  action: 'draftNotification',
  input: obligationTargetSchema,
  output: draftAnswerSchema,
});

/** The most text one proposal carries: a narrative field, not a document. */
export const MAX_PROPOSAL_TEXT = 8_000;

/**
 * Words for one narrative field of a notice, proposed for a person to accept
 * (F5.3). It writes a proposal as evidence and changes nothing else: no value,
 * no time, no clock.
 */
export const agentProposeText = defineContract({
  version: 'v1',
  area: 'agent',
  action: 'proposeText',
  input: z
    .strictObject({
      ...obligationTargetFields,
      fieldId: z.string().trim().min(1).max(64).meta({
        title: 'Field id',
        description:
          'The id of a field cw-draft-notification lists with proposable: true, such as 2.4 or nature_of_breach.',
      }),
      text: z.string().trim().min(1).max(MAX_PROPOSAL_TEXT).meta({
        title: 'Proposed text',
        description:
          "The words for the field: facts from the incident only, in the regulator's register. State a time only as written in the incident, with its zone.",
      }),
      basis: z
        .string()
        .trim()
        .min(1)
        .max(1000)
        .meta({
          title: 'Written from',
          description:
            'What the text is based on, such as the incident description, comments and the impact on record.',
        })
        .optional(),
    })
    .refine(namesANotice, { message: NAME_A_NOTICE }),
  output: proposalAnswerSchema,
});

/** The most fact proposals one call carries. */
export const MAX_FACT_PROPOSALS = 12;

/**
 * One fact value an agent read in the incident, with the words it read it
 * from. The fact path is checked by the service, not here, so an unknown one
 * is refused alone while the others are recorded.
 */
export const agentFactProposalSchema = z.strictObject({
  factPath: z.string().trim().min(1).max(200),
  entityId: z.string().trim().min(1).max(64).nullable().default(null),
  value: factValueSchema,
  quote: z.string().min(1).max(MAX_FACT_QUOTE),
  source: quoteSourceSchema,
  commentId: z.string().trim().min(1).max(64).optional(),
});
export type AgentFactProposal = z.output<typeof agentFactProposalSchema>;

const proposalList = z.array(agentFactProposalSchema).min(1).max(MAX_FACT_PROPOSALS);

/** JSON text as a value; a string that is not JSON reads as null, which the list refuses. */
function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

/**
 * Values for Classify facts, each with the incident's own words (ADR-49). It
 * records proposals only: a person accepts or dismisses each in the Classify
 * tab, and no fact, decision or clock changes before that. Forge action
 * inputs are flat, so the list travels as JSON text.
 */
export const agentProposeFacts = defineContract({
  version: 'v1',
  area: 'agent',
  action: 'proposeFacts',
  input: z.strictObject({
    incidentKey: optionalIncidentKey,
    proposals: z
      .string()
      .min(2)
      .max(20_000)
      .meta({
        title: 'Proposals',
        description:
          'A JSON array of 1 to 12 objects, one per fact: {"factPath": a path from cw-classification-status facts.proposable, "entityId": its entityId or null, "value": true/false, a number, a choice id, or an array of choice ids, "quote": the words of the incident that state it, copied exactly (at most 500 characters), "source": "description" or "comment", "commentId": the Jira comment id when the source is a comment}. Never infer a number; times only as written, with their zone.',
      })
      .transform(parseJson)
      .pipe(proposalList),
  }),
  output: factProposalsAnswerSchema,
});

/**
 * Posts the regulatory brief on an incident as an internal comment (ADR-46),
 * for the Rovo agent and for Jira Automation rules. It changes no clock,
 * decision or notice; a brief that says nothing new is not posted again.
 */
export const agentPostBrief = defineContract({
  version: 'v1',
  area: 'agent',
  action: 'postBrief',
  input: incidentOnlySchema,
  output: briefAnswerSchema,
});

export const agentEvidencePack = defineContract({
  version: 'v1',
  area: 'agent',
  action: 'evidencePack',
  input: incidentOnlySchema,
  output: evidenceAnswerSchema,
});
