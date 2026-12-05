import {
  agentObligationId,
  ROLE_LABELS,
  type AgentObligation,
  type Board,
  type BoardObligation,
  type NextAction,
  type WallObligation,
} from '@clockwork/shared';
import { approvalNeeds, boardOrder } from '@clockwork/shared/clock';
import type { Regime } from '@clockwork/shared/rules';
import { allows } from '../../domain/access/policy';
import { counterpartName, obligationTitle } from '../../domain/obligations/view';
import { AGENT_COPY } from './copy';
import { namesOf, rolesAdmittedBy, roleLabels, type Presenter } from './present';

/** An obligation as the board or the wall carries it; only the board knows a filing. */
export type ListedObligation = WallObligation & Pick<Partial<BoardObligation>, 'submission'>;

// Filed and finished obligations stay listed for one incident, but nothing is left to do.
const CLOSED: ReadonlySet<string> = new Set(['submitted', 'amended', 'not_required']);

export interface Naming {
  readonly person: (accountId: string | null) => string | null;
  readonly entity: (entityId: string | null) => string | null;
}

type Entities = readonly { readonly id: string; readonly name: string }[];

/** An entity's name from the profile; an id the profile no longer has reads as itself. */
export const entityName =
  (from: { readonly entities: Entities }) =>
  (id: string): string =>
    from.entities.find((e) => e.id === id)?.name ?? id;

/** Names entities, and nothing for an obligation that belongs to no entity. */
export function entityNaming(entities: Entities): Naming['entity'] {
  const name = entityName({ entities });
  return (id) => (id === null ? null : name(id));
}

/** Names people and entities from a board. */
export function boardNaming(board: Board): Naming {
  return { person: namesOf(board.people), entity: entityNaming(board.entities) };
}

/** The regulator's zone, for a notice to a regulator. */
export const regulatorZone = (o: Pick<ListedObligation, 'counterpart'>) =>
  o.counterpart.kind === 'regulator' ? o.counterpart.zone : null;

/** Who acts on an obligation: its owner role (the Compliance Owner when it has none), and the person. */
export const ownerOf = (o: ListedObligation, naming: Naming) =>
  AGENT_COPY.owner.named(ROLE_LABELS[o.ownerRole ?? 'compliance'], naming.person(o.ownerAccount));

/** One obligation as the agent lists it, with times in the caller's and the regulator's zone. */
export function agentObligation(
  p: Presenter,
  issueKey: string,
  o: ListedObligation,
  naming: Naming,
): AgentObligation {
  const role = o.ownerRole && ROLE_LABELS[o.ownerRole];
  const person = naming.person(o.ownerAccount);
  return {
    id: agentObligationId(issueKey, o.key),
    title: obligationTitle(o),
    regimeId: o.regime.id,
    entity: naming.entity(o.entityId),
    counterpart: counterpartName(o),
    state: o.state,
    awaitingDecision: o.awaitingDecision,
    mode: o.mode,
    due: o.dueAt === null ? null : p.time(o.dueAt, regulatorZone(o)),
    owner: role ? AGENT_COPY.owner.named(role, person) : person,
    approvals: {
      required: roleLabels(o.approvals),
      given: roleLabels(o.approval?.approved.map((a) => a.role) ?? []),
    },
    filed: o.submission ? p.time(o.submission.submittedAt, regulatorZone(o)) : null,
  };
}

/** The obligations still to act on, most urgent first, as the board orders them. */
export function openObligations<T extends ListedObligation>(obligations: readonly T[]): T[] {
  return obligations.filter((o) => !CLOSED.has(o.state)).toSorted(boardOrder);
}

/**
 * The next step on an incident's most urgent open obligation, and who takes
 * it: confirm the decision, draft, have it approved, or file it (DESIGN.md S13).
 */
export function obligationsNextAction(
  p: Presenter,
  issueKey: string,
  obligations: readonly ListedObligation[],
  regimes: readonly Regime[],
  naming: Naming,
): NextAction {
  const [first] = openObligations(obligations);
  if (!first) {
    return { action: AGENT_COPY.next.nothingOpen, owner: ROLE_LABELS.compliance, where: null };
  }
  const title = obligationTitle(first);
  const owner = ownerOf(first, naming);
  if (first.awaitingDecision) {
    const kind = regimes.find((r) => r.id === first.regime.id)?.trigger.decision_kind;
    return {
      action: AGENT_COPY.next.decide(first.regime.shortName, naming.entity(first.entityId) ?? ''),
      owner: AGENT_COPY.owner.anyOf(
        rolesAdmittedBy((facts) => allows('decision.record', facts, kind)),
      ),
      where: AGENT_COPY.where.classify(issueKey),
    };
  }
  const version = first.approval?.version ?? null;
  if (version === null) {
    return {
      action: AGENT_COPY.next.draft(title),
      owner,
      where: AGENT_COPY.where.drafts(issueKey, title),
    };
  }
  const missing = approvalNeeds(first)?.missing ?? [];
  if (missing.length > 0) {
    return {
      action: AGENT_COPY.next.approve(title, roleLabels(missing)),
      owner: AGENT_COPY.owner.anyOf(roleLabels(missing)),
      where: AGENT_COPY.where.drafts(issueKey, title),
    };
  }
  const due = first.dueAt === null ? null : p.time(first.dueAt, regulatorZone(first)).local;
  return {
    action: AGENT_COPY.next.file(title, counterpartName(first), due),
    owner,
    where: AGENT_COPY.where.clocks(issueKey),
  };
}
