import type { ClassifyView, InputOf } from '@clockwork/shared';
import { canonicalJson, type Hasher } from '../../domain/evidence/chain';
import type { Regime } from '@clockwork/shared/rules';
import { allows } from '../../domain/access/policy';
import { decisionBasis, type DecisionBasis } from '../../domain/classify/basis';
import { classify, type Classification } from '../../domain/classify/classification';
import type { RecordChange } from '../../domain/evidence/changes';
import { PermissionError, ValidationError } from '../../platform/errors';
import type { AccessPort } from '../../ports/access';
import type { BoardEventsPort } from '../../ports/boardEvents';
import type { ImpactCataloguePort } from '../../ports/impactCatalogue';
import type { IncidentStorePort } from '../../ports/incidentStore';
import type { JiraPort, JiraUser } from '../../ports/jira';
import type { OrganizationsPort } from '../../ports/organizations';
import type { ProfileStorePort } from '../../ports/profileStore';
import { appendOnce, withoutKey } from '../incident/appendOnce';
import { createIncidentReader, type IncidentSnapshot } from '../incident/incidentReader';
import { toClassifyView } from './classifyView';
import { validateFact } from './factRules';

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

  function classificationOf(snapshot: IncidentSnapshot): Classification {
    if (!snapshot.profile) {
      return { facts: [], factsHash: deps.sha256(canonicalJson({ facts: [] })), regimes: [] };
    }
    return classify({
      profile: snapshot.profile,
      regimes: deps.regimes,
      impact: reader.impactOf(snapshot),
      awarenessAt: snapshot.issue.createdAt,
      resolvedAt: snapshot.issue.resolvedAt ?? null,
      now: snapshot.now,
      entered: snapshot.facts,
      sha256: deps.sha256,
    });
  }

  async function view(snapshot: IncidentSnapshot): Promise<ClassifyView> {
    const accounts = [...new Set(snapshot.facts.map((fact) => fact.by))];
    // Names are a courtesy: a caller without "Browse users" still gets the checklist.
    const people: readonly JiraUser[] =
      accounts.length === 0 ? [] : await deps.jira.getUsers(accounts).catch(() => []);
    return toClassifyView({
      snapshot,
      classification: classificationOf(snapshot),
      evaluateInput: snapshot.profile && {
        profile: snapshot.profile,
        regimes: deps.regimes,
        incident: { awarenessAt: snapshot.issue.createdAt, ...snapshot.records },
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
    const current = snapshot.facts
      .filter((fact) => fact.path === input.path && fact.entityId === input.entityId)
      .at(-1);
    // The same value with the same note is already the record.
    if (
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

    async basis(issueKey, accountId, regimeId, entityIds) {
      const snapshot = await load(issueKey, accountId);
      const classification = classificationOf(snapshot);
      return {
        factsHash: classification.factsHash,
        record: decisionBasis(classification, snapshot.issue.createdAt, regimeId, entityIds),
      };
    },
  };
}
