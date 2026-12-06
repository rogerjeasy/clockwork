import type { TemplateField } from '@clockwork/shared/rules';
import { toEpochMs } from '@clockwork/shared/time';
import { statedTimes } from '../awareness/statedTime';
import type { RecordChange } from '../evidence/changes';
import type { DraftVersion } from './draft';

// Text proposals (F5.3, ADR-45): an agent the person runs (Rovo, or an MCP
// client acting for them) may propose the words of a narrative field. A
// proposal is evidence, never a value: only a person's save puts it in a
// notice, and that save names it. The engine stays deterministic (ADR-4,
// ADR-29): a proposal can never reach a time, a number, a choice, a field
// Clockwork fills, or any record a clock reads.

/**
 * Where the words came from. Rovo actions and MCP tools reach the same
 * function, and the invocation does not say which client called, so the record
 * claims only what is known: an AI agent, run by `by`.
 */
export type ProposalVia = 'agent';

/** Proposed words for one narrative field of one notice, stored as `draft.proposed`. */
export interface TextProposal {
  readonly id: string;
  readonly obligationKey: string;
  readonly fieldId: string;
  readonly text: string;
  /** What the agent says it wrote from, in its words; shown beside the text. */
  readonly basis: string | null;
  readonly via: ProposalVia;
  /** The person who ran the agent. */
  readonly by: string;
  readonly at: string;
}

/** A proposal turned down, stored as `draft.proposal_dismissed`. */
export interface ProposalDismissal {
  readonly proposalId: string;
  readonly by: string;
  readonly at: string;
}

/**
 * Whether an agent may propose a field's words: free text a person writes
 * whole, with nothing Clockwork fills or prefills. Times, numbers, choices and
 * every filled field stay Clockwork's or the person's alone.
 */
export function isProposable(field: Pick<TemplateField, 'type' | 'fill'>): boolean {
  return field.type === 'long_text' && field.fill.kind === 'person' && !field.fill.prefill;
}

/** The proposals still waiting: neither dismissed nor taken into a saved version; the latest per field. */
export function openProposals(
  proposals: readonly TextProposal[],
  dismissals: readonly ProposalDismissal[],
  drafts: readonly DraftVersion[],
): readonly TextProposal[] {
  const closed = new Set([
    ...dismissals.map((d) => d.proposalId),
    ...drafts.flatMap((d) => d.accepted ?? []),
  ]);
  const latest = new Map<string, TextProposal>();
  for (const proposal of proposals) {
    if (closed.has(proposal.id)) continue;
    latest.set(`${proposal.obligationKey}\u0000${proposal.fieldId}`, proposal);
  }
  return [...latest.values()];
}

/** A time the proposed words state, and whether it is before the awareness the clocks count from. */
export interface TimeClaim {
  readonly at: string;
  readonly quote: string;
  readonly beforeAwareness: boolean;
}

/**
 * The explicit times the words state (the same reading as F13), so a person
 * sees them checked against the clocks before taking the text.
 */
export function timeClaims(text: string, writtenAt: string, awarenessAt: string): TimeClaim[] {
  const awareness = toEpochMs(awarenessAt);
  return statedTimes(text, writtenAt).map((stated) => ({
    at: stated.at,
    quote: stated.quote,
    beforeAwareness: toEpochMs(stated.at) < awareness,
  }));
}

/** Every proposal and dismissal on an incident, oldest first. */
export function proposalsOf(changes: readonly RecordChange[]): {
  readonly proposals: readonly TextProposal[];
  readonly dismissals: readonly ProposalDismissal[];
} {
  return {
    proposals: changes.flatMap((c) => (c.kind === 'draft_proposed' ? [c.proposal] : [])),
    dismissals: changes.flatMap((c) =>
      c.kind === 'draft_proposal_dismissed' ? [c.dismissal] : [],
    ),
  };
}
