import type { ProposalView } from '@clockwork/shared';
import type { Template } from '@clockwork/shared/rules';
import {
  isProposable,
  openProposals,
  timeClaims,
  type TextProposal,
} from '../../domain/drafts/proposals';
import type { RecordChange } from '../../domain/evidence/changes';
import { NotFoundError, ValidationError } from '../../platform/errors';
import type { IncidentSnapshot } from '../incident/incidentReader';
import { effectiveAwareness } from '../../domain/awareness/effective';

// The rules of text proposals (F5.3, ADR-45), apart from the draft service:
// what an agent may propose, what a person may dismiss or accept, and how a
// waiting proposal reads beside its field.

const NOT_PROPOSABLE = (field: string) =>
  `Field ${field} is not one an agent may write: only free-text fields a person writes take a proposal. Times, numbers, choices and everything Clockwork fills stay with Clockwork and the person.`;
const NOT_IN_REPORT = (field: string) => `This notice has no field ${field}.`;
const GONE =
  'This proposal is no longer waiting: someone accepted or dismissed it, or a newer one replaced it.';

export interface ProposalInput {
  readonly fieldId: string;
  readonly text: string;
  readonly basis: string | null;
}

/** The proposals still waiting on one notice. */
export function waitingOn(
  snapshot: IncidentSnapshot,
  obligationKey: string,
): readonly TextProposal[] {
  return openProposals(snapshot.proposals, snapshot.dismissals, snapshot.drafts).filter(
    (p) => p.obligationKey === obligationKey,
  );
}

/** A proposal as evidence, refused for any field an agent may not write. */
export function proposalChange(args: {
  readonly template: Template;
  readonly reportFieldIds: readonly string[];
  readonly obligationKey: string;
  readonly input: ProposalInput;
  readonly id: string;
  readonly by: string;
  readonly at: string;
}): RecordChange {
  const { input } = args;
  const field = args.template.fields.find((f) => f.id === input.fieldId);
  if (!field || !args.reportFieldIds.includes(input.fieldId)) {
    throw new ValidationError(NOT_IN_REPORT(input.fieldId));
  }
  if (!isProposable(field)) throw new ValidationError(NOT_PROPOSABLE(input.fieldId));
  return {
    kind: 'draft_proposed',
    proposal: {
      id: args.id,
      obligationKey: args.obligationKey,
      fieldId: input.fieldId,
      text: input.text,
      basis: input.basis,
      via: 'agent',
      by: args.by,
      at: args.at,
    },
  };
}

/** A waiting proposal turned down, as evidence. */
export function dismissalChange(
  waiting: readonly TextProposal[],
  proposalId: string,
  by: string,
  at: string,
): RecordChange {
  if (!waiting.some((p) => p.id === proposalId)) throw new NotFoundError(GONE);
  return { kind: 'draft_proposal_dismissed', dismissal: { proposalId, by, at } };
}

/**
 * The proposals a save takes in: each still waiting on this notice, and its
 * field among the save's edits (the person may have changed the words first).
 */
export function acceptedBy(
  waiting: readonly TextProposal[],
  accepted: readonly string[],
  edits: Readonly<Record<string, unknown>>,
): readonly string[] {
  for (const id of accepted) {
    const proposal = waiting.find((p) => p.id === id);
    if (!proposal) throw new NotFoundError(GONE);
    if (typeof edits[proposal.fieldId] !== 'string') {
      throw new ValidationError(
        `Accepting a proposal saves its words into field ${proposal.fieldId}; that field is missing from the save.`,
      );
    }
  }
  return [...new Set(accepted)];
}

/** Each waiting proposal of the notice by field, with the times its words state checked. */
export function proposalViews(
  snapshot: IncidentSnapshot,
  obligationKey: string,
): ReadonlyMap<string, ProposalView> {
  const awarenessAt = effectiveAwareness(snapshot.issue.createdAt, snapshot.records);
  return new Map(
    waitingOn(snapshot, obligationKey).map((p) => [
      p.fieldId,
      {
        id: p.id,
        text: p.text,
        basis: p.basis,
        via: p.via,
        by: p.by,
        at: p.at,
        times: timeClaims(p.text, p.at, awarenessAt).slice(0, 50),
      },
    ]),
  );
}
