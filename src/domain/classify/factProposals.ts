import type { IncidentFactPath } from '@clockwork/shared/rules';
import type { ProposalVia } from '../drafts/proposals';
import type { RecordChange } from '../evidence/changes';
import type { EnteredFact, FactValue, ResolvedFact } from './facts';

// Fact proposals (ADR-49): an agent the person runs (Rovo, or an MCP client
// acting for them) may propose a value for a Classify fact, quoting the words
// of the incident it read it from. The server checks the quote against the
// incident; a person accepts or dismisses each proposal. A proposal is
// evidence, never a fact: the checklists, the facts hash and every clock read
// only what a person recorded (ADR-4).

/** Where in the incident the quoted words are. */
export type QuoteSource = 'description' | 'comment';

/** A value proposed for one fact, stored in a `fact.proposed` event. */
export interface FactProposal {
  readonly id: string;
  readonly path: IncidentFactPath;
  /** The legal entity of an entity-scoped fact; null for an incident fact. */
  readonly entityId: string | null;
  readonly value: FactValue;
  /** The incident's words the value was read from, as the agent sent them. */
  readonly quote: string;
  readonly source: QuoteSource;
  /** The Jira comment quoted; null for the description. */
  readonly commentId: string | null;
  readonly via: ProposalVia;
  /** The person who ran the agent. */
  readonly by: string;
  readonly at: string;
}

/** A fact proposal turned down, stored as `fact.proposal_dismissed`. */
export interface FactProposalDismissal {
  readonly proposalId: string;
  readonly by: string;
  readonly at: string;
}

// Clockwork computes these from other records (awareness and resolution, the
// loss and the profile's turnover), so a value read from text would contradict
// its own arithmetic.
const COMPUTED: ReadonlySet<string> = new Set<IncidentFactPath>([
  'incident.durationHours',
  'incident.directFinancialLossPercentOfTurnover',
]);

/**
 * Whether Clockwork fills a fact itself: one it always computes, or one it
 * derives now from the Impact tab, the profile or awareness. An agent may not
 * propose those; a person can still override them in the Classify tab.
 */
export function fillsItself(fact: Pick<ResolvedFact, 'path' | 'source'>): boolean {
  return COMPUTED.has(fact.path) || fact.source.kind === 'derived';
}

const normalised = (text: string) => text.replace(/\s+/g, ' ').trim();

/**
 * Whether the quote is in the text word for word: runs of whitespace, line
 * breaks included, count as one space; letter case and every other character
 * must match.
 */
export function quoteFound(text: string, quote: string): boolean {
  const wanted = normalised(quote);
  return wanted !== '' && normalised(text).includes(wanted);
}

// A number as written: 1,200,000 with thousands separators, else 2.5 or 2,5.
const NUMBER = /\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:[.,]\d+)?/g;

function numbersIn(quote: string): number[] {
  return [...quote.matchAll(NUMBER)].map(([token]) =>
    Number(/^\d{1,3}(?:,\d{3})+/.test(token) ? token.replaceAll(',', '') : token.replace(',', '.')),
  );
}

/**
 * Whether a quote can carry the value: a phrase of two words or more, for a
 * number one that states that number as written, and for text a person
 * writes (`freeText`, ADR-54) one that contains it, ignoring case and spacing.
 * A value is never read from a lone token or computed from the words; a
 * choice or a yes or no is left to the person who accepts the proposal.
 */
export function quoteSupports(quote: string, value: FactValue, freeText = false): boolean {
  if (normalised(quote).split(' ').length < 2) return false;
  if (freeText && typeof value === 'string')
    return normalised(quote).toLowerCase().includes(normalised(value).toLowerCase());
  return typeof value !== 'number' || numbersIn(quote).includes(value);
}

const keyOf = (p: { readonly path: string; readonly entityId: string | null }) =>
  `${p.entityId ?? ''}|${p.path}`;

/**
 * The proposals still waiting: the latest per fact and entity (a newer one
 * replaces the older, which then never waits again), unless it was dismissed
 * or a recorded fact names it as accepted.
 */
export function openFactProposals(
  proposals: readonly FactProposal[],
  dismissals: readonly FactProposalDismissal[],
  facts: readonly EnteredFact[],
): readonly FactProposal[] {
  const closed = new Set([
    ...dismissals.map((d) => d.proposalId),
    ...facts.flatMap((f) => (f.proposalId === undefined ? [] : [f.proposalId])),
  ]);
  const latest = new Map<string, FactProposal>();
  for (const proposal of proposals) latest.set(keyOf(proposal), proposal);
  return [...latest.values()].filter((proposal) => !closed.has(proposal.id));
}

/** Every fact proposal and dismissal on an incident, oldest first. */
export function factProposalsOf(changes: readonly RecordChange[]): {
  readonly factProposals: readonly FactProposal[];
  readonly factDismissals: readonly FactProposalDismissal[];
} {
  return {
    factProposals: changes.flatMap((c) => (c.kind === 'fact_proposed' ? c.proposals : [])),
    factDismissals: changes.flatMap((c) =>
      c.kind === 'fact_proposal_dismissed' ? [c.dismissal] : [],
    ),
  };
}
