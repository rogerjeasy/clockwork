import type { AgentFactProposal, ClassifyView, FactProposalView, InputOf } from '@clockwork/shared';
import { INCIDENT_FACTS, isIncidentFactPath, type EntityProfile } from '@clockwork/shared/rules';
import {
  fillsItself,
  openFactProposals,
  quoteFound,
  quoteSupports,
  type FactProposal,
} from '../../domain/classify/factProposals';
import type { ResolvedFact } from '../../domain/classify/facts';
import { canonicalJson } from '../../domain/evidence/chain';
import type { RecordChange } from '../../domain/evidence/changes';
import { NotFoundError, ValidationError } from '../../platform/errors';
import type { IncidentComment, IncidentTextPort } from '../../ports/incidentText';
import type { IncidentSnapshot } from '../incident/incidentReader';
import { scopeProblem, valueFits } from './factRules';

// The rules of fact proposals (ADR-49), apart from the classify service: what
// an agent may propose, checked in order (the fact, its value, whether
// Clockwork fills it, the quote), and what a person may accept or dismiss.
// Each refusal is written for the agent, which says it to the person.

const label = (path: keyof typeof INCIDENT_FACTS) => INCIDENT_FACTS[path].label;

function expected(path: keyof typeof INCIDENT_FACTS): string {
  const fact = INCIDENT_FACTS[path];
  const ids = 'options' in fact ? fact.options.map((option) => option.id).join(', ') : '';
  switch (fact.type) {
    case 'boolean':
      return 'true or false';
    case 'number':
      return 'unit' in fact && fact.unit === 'percent' ? 'a number from 0 to 100' : 'a number';
    case 'text':
      return 'freeText' in fact ? 'a short text of at most 64 characters' : `one of ${ids}`;
    case 'text_set':
      return `a list of distinct choices from ${ids}`;
  }
}

const REFUSED = {
  unknownFact: (path: string) =>
    `Clockwork has no fact "${path}": use a factPath that cw-classification-status lists in facts.proposable.`,
  wrongValue: (path: keyof typeof INCIDENT_FACTS) =>
    `This value does not fit "${label(path)}": give ${expected(path)}.`,
  notAsked: (path: keyof typeof INCIDENT_FACTS) =>
    `None of this incident's checklists asks for "${label(path)}" for this entity, so it is not proposed.`,
  fillsItself: (path: keyof typeof INCIDENT_FACTS) =>
    `Clockwork fills "${label(path)}" itself, from awareness, the Impact tab or the entity profile; a person can override it in the Classify tab.`,
  noComment: 'Say which comment the quote is from: give its commentId.',
  commentNotFound: (id: string) => `Comment ${id} is not on this incident, or you cannot see it.`,
  // Everyone who sees the incident reads its record; a role- or group-only comment's words would leak.
  commentRestricted: (id: string) =>
    `Comment ${id} is visible only to some people, so its words cannot go on the record. Quote the description or an unrestricted comment.`,
  // ADR-49: the quote must state what is proposed, so a value is never invented around a stray word.
  unsupported: (path: keyof typeof INCIDENT_FACTS) =>
    `The quote does not state this value for "${label(path)}": quote the phrase that says it, number included as written.`,
  superseded: 'A later proposal in this call is for the same fact; only the last one is kept.',
  quoteNotFound: (where: string) =>
    `The quote is not in the ${where} word for word. Copy the incident's words exactly; never reword, translate or compute a value.`,
} as const;

const GONE =
  'This proposal is no longer waiting: someone accepted or dismissed it, or a newer one replaced it.';
const NOT_AS_PROPOSED =
  'Accepting a proposal records the proposed value for its fact. To record another value, dismiss the proposal and enter the fact.';

/** The incident text the quotes are checked against, read once per call. */
export interface QuotedTexts {
  /** Null when no proposal quotes the description. */
  readonly description: string | null;
  /** Each quoted comment; null for one the user cannot see. */
  readonly comments: ReadonlyMap<string, IncidentComment | null>;
}

/** Reads, as the user, the description and each comment the proposals quote. */
export async function readQuoted(
  text: IncidentTextPort,
  issueKey: string,
  proposals: readonly AgentFactProposal[],
): Promise<QuotedTexts> {
  const ids = [
    ...new Set(
      proposals.flatMap((p) =>
        p.source === 'comment' && p.commentId !== undefined ? [p.commentId] : [],
      ),
    ),
  ];
  const [description, comments] = await Promise.all([
    proposals.some((p) => p.source === 'description')
      ? text.description(issueKey)
      : Promise.resolve(null),
    Promise.all(ids.map(async (id) => [id, await text.comment(issueKey, id)] as const)),
  ]);
  return { description, comments: new Map(comments) };
}

/** A checked proposal, before it is given its id, author and time. */
export type CheckedProposal = Omit<FactProposal, 'id' | 'via' | 'by' | 'at'>;

export interface CheckedProposals {
  readonly accepted: readonly CheckedProposal[];
  readonly refused: readonly { readonly factPath: string; readonly reason: string }[];
}

function quoteRefusal(p: AgentFactProposal, texts: QuotedTexts): string | null {
  if (p.source === 'description') {
    return quoteFound(texts.description ?? '', p.quote)
      ? null
      : REFUSED.quoteNotFound('description');
  }
  if (p.commentId === undefined) return REFUSED.noComment;
  const comment = texts.comments.get(p.commentId) ?? null;
  if (comment === null) return REFUSED.commentNotFound(p.commentId);
  if (comment.restricted) return REFUSED.commentRestricted(p.commentId);
  return quoteFound(comment.text, p.quote) ? null : REFUSED.quoteNotFound(`comment ${p.commentId}`);
}

function check(
  p: AgentFactProposal,
  context: { readonly profile: EntityProfile; readonly facts: readonly ResolvedFact[] },
  texts: QuotedTexts,
): CheckedProposal | string {
  const path = p.factPath;
  if (!isIncidentFactPath(path)) return REFUSED.unknownFact(path);
  const scope = scopeProblem(path, p.entityId, context.profile);
  if (scope !== null) return scope;
  if (!valueFits(path, p.value)) return REFUSED.wrongValue(path);
  const resolved = context.facts.find((f) => f.path === path && f.entityId === p.entityId);
  if (!resolved) return REFUSED.notAsked(path);
  if (fillsItself(resolved)) return REFUSED.fillsItself(path);
  if (!quoteSupports(p.quote, p.value, 'freeText' in INCIDENT_FACTS[path])) {
    return REFUSED.unsupported(path);
  }
  const quote = quoteRefusal(p, texts);
  if (quote !== null) return quote;
  const fromComment = p.source === 'comment' ? (p.commentId ?? null) : null;
  return {
    path,
    entityId: p.entityId,
    value: p.value,
    quote: p.quote,
    source: p.source,
    commentId: fromComment,
  };
}

/**
 * Checks each proposal on its own, in order: the fact is in the vocabulary;
 * its scope and value fit; the checklists ask for it and Clockwork does not
 * fill it; the quote is in the incident word for word. One refusal never
 * stops the others.
 */
export function checkProposals(
  proposals: readonly AgentFactProposal[],
  context: { readonly profile: EntityProfile; readonly facts: readonly ResolvedFact[] },
  texts: QuotedTexts,
): CheckedProposals {
  const passed: CheckedProposal[] = [];
  const refused: { factPath: string; reason: string }[] = [];
  for (const proposal of proposals) {
    const result = check(proposal, context, texts);
    if (typeof result === 'string') refused.push({ factPath: proposal.factPath, reason: result });
    else passed.push(result);
  }
  // One proposal per fact and entity: of those that pass, a later one replaces an earlier.
  const keyOf = (p: CheckedProposal) => `${p.entityId ?? ''}|${p.path}`;
  const last = new Map(passed.map((p, index) => [keyOf(p), index]));
  const accepted = passed.filter((p, index) => last.get(keyOf(p)) === index);
  for (const p of passed) {
    if (!accepted.includes(p)) refused.push({ factPath: p.path, reason: REFUSED.superseded });
  }
  return { accepted, refused };
}

/** Whether a checked proposal says exactly what a waiting one says, quote and source included. */
export function alreadyWaiting(p: CheckedProposal, waiting: readonly FactProposal[]): boolean {
  return waiting.some(
    (w) =>
      w.path === p.path &&
      w.entityId === p.entityId &&
      canonicalJson(w.value) === canonicalJson(p.value) &&
      w.quote === p.quote &&
      w.source === p.source &&
      w.commentId === p.commentId,
  );
}

/** The fact proposals still waiting on this incident. */
export function waitingFactProposals(snapshot: IncidentSnapshot): readonly FactProposal[] {
  return openFactProposals(snapshot.factProposals, snapshot.factDismissals, snapshot.facts);
}

/** A waiting proposal turned down, as evidence. */
export function factDismissalChange(
  snapshot: IncidentSnapshot,
  proposalId: string,
  by: string,
): RecordChange {
  if (!waitingFactProposals(snapshot).some((p) => p.id === proposalId)) {
    throw new NotFoundError(GONE);
  }
  return { kind: 'fact_proposal_dismissed', dismissal: { proposalId, by, at: snapshot.now } };
}

/** Checks that a fact being recorded takes in its waiting proposal exactly as proposed. */
export function checkAcceptance(snapshot: IncidentSnapshot, input: InputOf<'v1.facts.record'>) {
  const proposal = waitingFactProposals(snapshot).find((p) => p.id === input.proposalId);
  if (!proposal) throw new NotFoundError(GONE);
  const same =
    proposal.path === input.path &&
    proposal.entityId === input.entityId &&
    input.entry.kind === 'value' &&
    canonicalJson(proposal.value) === canonicalJson(input.entry.value);
  if (!same) throw new ValidationError(NOT_AS_PROPOSED);
}

/** The waiting proposals as the Classify tab shows them, each marked when a person recorded another value. */
export function factProposalViews(
  snapshot: IncidentSnapshot,
  facts: readonly ResolvedFact[],
): FactProposalView[] {
  return waitingFactProposals(snapshot).map((p) => {
    const recorded = facts.find((f) => f.path === p.path && f.entityId === p.entityId);
    return {
      id: p.id,
      path: p.path,
      entityId: p.entityId,
      value: typeof p.value === 'object' ? [...p.value] : p.value,
      quote: p.quote,
      source: p.source,
      commentId: p.commentId,
      via: p.via,
      by: p.by,
      at: p.at,
      differs:
        recorded?.source.kind === 'entered' &&
        canonicalJson(recorded.value) !== canonicalJson(p.value),
    };
  });
}

/** The view's facts, each accepted from a proposal saying who ran the agent and when. */
export function withProposalSources(
  snapshot: IncidentSnapshot,
  facts: ClassifyView['facts'],
): ClassifyView['facts'] {
  return facts.map((fact) => {
    if (fact.source.kind !== 'entered') return fact;
    const entry = snapshot.facts.findLast(
      (f) => f.path === fact.path && f.entityId === fact.entityId,
    );
    const proposal = snapshot.factProposals.find((p) => p.id === entry?.proposalId);
    return proposal
      ? { ...fact, source: { ...fact.source, proposal: { by: proposal.by, at: proposal.at } } }
      : fact;
  });
}
