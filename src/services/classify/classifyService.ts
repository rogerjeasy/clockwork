import type { AgentFactProposal, ClassifyView, InputOf } from '@clockwork/shared';
import { canonicalJson, type Hasher } from '../../domain/evidence/chain';
import type { Regime } from '@clockwork/shared/rules';
import { allows } from '../../domain/access/policy';
import { decisionBasis, type DecisionBasis } from '../../domain/classify/basis';
import type { RecordChange } from '../../domain/evidence/changes';
import { PermissionError, ValidationError } from '../../platform/errors';
import type { AccessPort } from '../../ports/access';
import type { BoardEventsPort } from '../../ports/boardEvents';
import type { ImpactCataloguePort } from '../../ports/impactCatalogue';
import type { IncidentTextPort } from '../../ports/incidentText';
import type { IncidentStorePort } from '../../ports/incidentStore';
import type { JiraPort, JiraUser } from '../../ports/jira';
import type { OrganizationsPort } from '../../ports/organizations';
import type { ProfileStorePort } from '../../ports/profileStore';
import { appendOnce, withoutKey } from '../incident/appendOnce';
import { createIncidentReader, type IncidentSnapshot } from '../incident/incidentReader';
import { toClassifyView } from './classifyView';
import { validateFact } from './factRules';
import {
  alreadyWaiting,
  checkAcceptance,
  checkProposals,
  factDismissalChange,
  readQuoted,
  waitingFactProposals,
  type CheckedProposals,
} from './factProposals';
import { effectiveAwareness } from '../../domain/awareness/effective';

export interface ClassifyServiceDeps {
  readonly jira: JiraPort;
  readonly incidents: IncidentStorePort;
  readonly profiles: ProfileStorePort;
  readonly catalogue: ImpactCataloguePort;
  readonly organizations: OrganizationsPort;
  readonly access: AccessPort;
  readonly regimes: readonly Regime[];
  readonly now: () => string;
  readonly sha256: Hasher;
  readonly events: BoardEventsPort;
  /** The incident's description and comments, read as the user (ADR-49). */
  readonly incidentText: IncidentTextPort;
  readonly newId: () => string;
}

/** What proposing fact values did: how many now wait for a person, and each refusal. */
export interface ProposedFacts {
  readonly recorded: number;
  readonly refused: CheckedProposals['refused'];
}

/** What a decision binds to: the current facts hash and, for a regime with a checklist, its basis. */
export interface DecisionGrounds {
  readonly factsHash: string;
  readonly record: DecisionBasis | null;
}

/** The Classify tab of one incident (PRODUCT.md F2). */
export interface ClassifyService {
  get(issueKey: string, accountId: string): Promise<ClassifyView>;
  recordFact(
    issueKey: string,
    accountId: string,
    input: InputOf<'v1.facts.record'>,
  ): Promise<ClassifyView>;
  /**
   * Records fact values an agent read in the incident, each quote checked
   * against its words (ADR-49); a proposal, never a fact, until a person accepts it.
   */
  proposeFacts(
    issueKey: string,
    accountId: string,
    proposals: readonly AgentFactProposal[],
  ): Promise<ProposedFacts>;
  /** Turns a waiting fact proposal down, as evidence (ADR-49). */
  dismissProposal(
    issueKey: string,
    accountId: string,
    input: InputOf<'v1.facts.dismissProposal'>,
  ): Promise<ClassifyView>;
  /** The grounds of a decision being recorded now (F2 D10). */
  basis(
    issueKey: string,
    accountId: string,
    regimeId: string,
    entityIds: readonly string[],
  ): Promise<DecisionGrounds>;
}

const NO_PROFILE = 'Set up the entity profile before entering facts.';

export function createClassifyService(deps: ClassifyServiceDeps): ClassifyService {
  const reader = createIncidentReader(deps);
  const load = (issueKey: string, accountId: string) => reader.read(issueKey, accountId);

  const classificationOf = (snapshot: IncidentSnapshot) => reader.classificationOf(snapshot);

  async function view(snapshot: IncidentSnapshot): Promise<ClassifyView> {
    const accounts = [
      ...new Set([
        ...snapshot.facts.map((fact) => fact.by),
        ...snapshot.records.decisions.map((decision) => decision.decidedBy),
        ...snapshot.factProposals.map((proposal) => proposal.by),
      ]),
    ];
    // Names are a courtesy: a caller without "Browse users" still gets the checklist.
    const people: readonly JiraUser[] =
      accounts.length === 0 ? [] : await deps.jira.getUsers(accounts).catch(() => []);
    return toClassifyView({
      snapshot,
      classification: classificationOf(snapshot),
      evaluateInput: snapshot.profile && {
        profile: snapshot.profile,
        regimes: deps.regimes,
        incident: {
          awarenessAt: effectiveAwareness(snapshot.issue.createdAt, snapshot.records),
          ...snapshot.records,
        },
        now: snapshot.now,
      },
      people,
    });
  }

  function factChange(
    snapshot: IncidentSnapshot,
    accountId: string,
    input: InputOf<'v1.facts.record'>,
  ): RecordChange | null {
    if (!allows('facts.enter', snapshot.access)) throw new PermissionError();
    if (!snapshot.profile) throw new ValidationError(NO_PROFILE);
    const entry = validateFact(input, snapshot.profile);
    const { proposalId } = input;
    if (proposalId !== undefined) checkAcceptance(snapshot, input);
    const current = snapshot.facts
      .filter((fact) => fact.path === input.path && fact.entityId === input.entityId)
      .at(-1);
    // The same value with the same note is already the record, unless it takes in a proposal.
    if (
      proposalId === undefined &&
      current &&
      canonicalJson([current.entry, current.note]) === canonicalJson([entry, input.note])
    )
      return null;
    return {
      kind: 'fact',
      fact: {
        path: input.path,
        entityId: input.entityId,
        entry,
        note: input.note,
        by: accountId,
        at: snapshot.now,
        ...(proposalId !== undefined && { proposalId }),
      },
    };
  }

  return {
    async get(issueKey, accountId) {
      return view(await load(issueKey, accountId));
    },

    recordFact(issueKey, accountId, input) {
      return appendOnce(deps, {
        load: () => load(issueKey, accountId),
        idempotencyKey: input.idempotencyKey,
        request: withoutKey('fact', input),
        actor: accountId,
        change: (snapshot) => factChange(snapshot, accountId, input),
        answer: view,
      });
    },

    async proposeFacts(issueKey, accountId, proposals) {
      const texts = await readQuoted(deps.incidentText, issueKey, proposals);
      let checked: CheckedProposals | null = null;
      const checkAll = (snapshot: IncidentSnapshot): CheckedProposals => {
        if (!allows('facts.enter', snapshot.access)) throw new PermissionError();
        if (!snapshot.profile) throw new ValidationError(NO_PROFILE);
        const { facts } = classificationOf(snapshot);
        return checkProposals(proposals, { profile: snapshot.profile, facts }, texts);
      };
      // Scoped to the head the call starts from: a delivery repeated at once
      // answers once, while asking again after a dismissal records again.
      const head = (await load(issueKey, accountId)).head;
      const key = deps
        .sha256(canonicalJson({ issueKey, accountId, proposals, head: head?.hash ?? null }))
        .slice(0, 32);
      return appendOnce(deps, {
        load: () => load(issueKey, accountId),
        idempotencyKey: `fact-proposal-${key}`,
        request: { issueKey, kind: 'fact_proposed', proposals },
        actor: accountId,
        change: (snapshot) => {
          checked = checkAll(snapshot);
          // A retry finds its proposals waiting already: they count, and are not recorded twice.
          const waiting = waitingFactProposals(snapshot);
          const fresh = checked.accepted.filter((p) => !alreadyWaiting(p, waiting));
          if (fresh.length === 0) return null;
          return {
            kind: 'fact_proposed',
            proposals: fresh.map((p) => ({
              ...p,
              id: deps.newId(),
              via: 'agent' as const,
              by: accountId,
              at: snapshot.now,
            })),
          };
        },
        answer: (snapshot) => {
          const { accepted, refused } = checked ?? checkAll(snapshot);
          return Promise.resolve({ recorded: accepted.length, refused });
        },
      });
    },

    dismissProposal(issueKey, accountId, input) {
      return appendOnce(deps, {
        load: () => load(issueKey, accountId),
        idempotencyKey: input.idempotencyKey,
        request: { issueKey, ...withoutKey('fact_proposal_dismissed', input) },
        actor: accountId,
        change: (snapshot) => {
          if (!allows('facts.enter', snapshot.access)) throw new PermissionError();
          return factDismissalChange(snapshot, input.proposalId, accountId);
        },
        answer: view,
      });
    },

    async basis(issueKey, accountId, regimeId, entityIds) {
      const snapshot = await load(issueKey, accountId);
      const classification = classificationOf(snapshot);
      return {
        factsHash: classification.factsHash,
        record: decisionBasis(
          classification,
          effectiveAwareness(snapshot.issue.createdAt, snapshot.records),
          regimeId,
          entityIds,
        ),
      };
    },
  };
}
