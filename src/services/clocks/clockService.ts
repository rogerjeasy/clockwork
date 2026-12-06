import type { Board, InputOf } from '@clockwork/shared';
import type { EntityProfile, Regime } from '@clockwork/shared/rules';
import type { DraftApproval } from '../../domain/drafts/approvals';
import type { DraftVersion } from '../../domain/drafts/draft';
import type { Hasher } from '../../domain/evidence/chain';
import type { RecordChange } from '../../domain/evidence/changes';
import { incidentNow } from '../../domain/drill/drill';
import { evaluate, type Evaluation } from '../../domain/evaluate';
import { ConfigError } from '../../platform/errors';
import type { BoardEventsPort } from '../../ports/boardEvents';
import type { AccessPort, ProjectAccess } from '../../ports/access';
import type { ChainHead, IncidentRecords, IncidentStorePort } from '../../ports/incidentStore';
import type { JiraIssue, JiraPort, JiraUser } from '../../ports/jira';
import type { ImpactCataloguePort } from '../../ports/impactCatalogue';
import type { DecisionGrounds } from '../classify/classifyService';
import type { ProfileStorePort } from '../../ports/profileStore';
import { appendOnce, withoutKey } from '../incident/appendOnce';
import { toBoard } from './boardMapper';
import {
  decisionChange,
  extensionChange,
  manualChange,
  type ContractClause,
  submissionChange,
} from './rules';
import { pauseChange, resumeChange } from './pauseRules';
import { effectiveAwareness } from '../../domain/awareness/effective';

export interface ClockServiceDeps {
  readonly jira: JiraPort;
  readonly incidents: IncidentStorePort;
  readonly profiles: ProfileStorePort;
  readonly access: AccessPort;
  readonly regimes: readonly Regime[];
  /** The impact catalogue, where a contract notice's clause is checked (D16, D17). */
  readonly catalogue: ImpactCataloguePort;
  /** The current facts hash and what a decision would rest on (F2 D10). */
  readonly grounds: (
    issueKey: string,
    accountId: string,
    regimeId: string,
    entityIds: readonly string[],
  ) => Promise<DecisionGrounds>;
  /** The server clock, as a UTC instant. Legal anchors are never taken from the client. */
  readonly now: () => string;
  readonly newId: () => string;
  readonly sha256: Hasher;
  readonly events: BoardEventsPort;
}

/** Reading and acting on the Clock Board of one incident. Each method returns the new board. */
export interface ClockService {
  getBoard(issueKey: string, accountId: string): Promise<Board>;
  recordDecision(
    issueKey: string,
    accountId: string,
    input: InputOf<'v1.decisions.record'>,
  ): Promise<Board>;
  pause(issueKey: string, accountId: string, input: InputOf<'v1.clocks.pause'>): Promise<Board>;
  resume(issueKey: string, accountId: string, input: InputOf<'v1.clocks.resume'>): Promise<Board>;
  extend(issueKey: string, accountId: string, input: InputOf<'v1.clocks.extend'>): Promise<Board>;
  addManual(
    issueKey: string,
    accountId: string,
    input: InputOf<'v1.obligations.addManual'>,
  ): Promise<Board>;
  recordSubmission(
    issueKey: string,
    accountId: string,
    input: InputOf<'v1.obligations.recordSubmission'>,
  ): Promise<Board>;
}

/** Everything one evaluation of an incident is built from. */
export interface Context {
  readonly issue: JiraIssue;
  readonly profile: EntityProfile | null;
  readonly records: IncidentRecords;
  /** Saved notice versions, which a submission from the draft names (F5.2 E8). */
  readonly drafts: readonly DraftVersion[];
  /** Approvals of saved versions, which a submission's filed text is checked against (F6 A5). */
  readonly approvals: readonly DraftApproval[];
  readonly head: ChainHead | null;
  readonly access: ProjectAccess;
  readonly evaluation: Evaluation;
  readonly regimes: readonly Regime[];
  readonly now: string;
}

const NO_PROFILE = 'Set up the entity profile before recording decisions.';

export function createClockService(deps: ClockServiceDeps): ClockService {
  async function load(issueKey: string, accountId: string): Promise<Context> {
    // Reading the issue as the user is also the view check: Jira hides what they cannot browse.
    const issue = await deps.jira.getIssue(issueKey);
    const [profile, loaded, access] = await Promise.all([
      deps.profiles.get(),
      deps.incidents.load(issue.id),
      deps.access.forProject({ accountId, projectKey: issue.projectKey }),
    ]);
    // A drill's incident runs on its virtual timeline; a real one on real time (ADR-39).
    const now = incidentNow(loaded.records, deps.now());
    const evaluation: Evaluation = profile
      ? evaluate({
          profile,
          regimes: deps.regimes,
          incident: {
            awarenessAt: effectiveAwareness(issue.createdAt, loaded.records),
            ...loaded.records,
          },
          now,
        })
      : { obligations: [], upcoming: [] };
    return { issue, profile, ...loaded, access, evaluation, regimes: deps.regimes, now };
  }

  async function board(context: Context): Promise<Board> {
    const accountIds = [
      ...context.records.decisions.map((decision) => decision.decidedBy),
      ...context.records.manualObligations.flatMap((manual) => [
        manual.createdBy,
        ...(manual.ownerAccount === null ? [] : [manual.ownerAccount]),
      ]),
      ...context.records.submissions.map((submission) => submission.recordedBy),
      ...context.approvals.map((approval) => approval.by),
    ];
    // Names are a courtesy: a caller without "Browse users" still gets the board.
    let people: readonly JiraUser[] = [];
    let degraded: 'people'[] = [];
    try {
      people = await deps.jira.getUsers(accountIds);
    } catch {
      degraded = ['people'];
    }
    return toBoard({ ...context, people, degraded });
  }

  /** A contract clause and the customer it protects, or undefined if the catalogue lacks it. */
  async function contractClause(contractId: string): Promise<ContractClause | undefined> {
    const catalogue = (await deps.catalogue.get())?.catalogue;
    const contract = catalogue?.contracts.find((candidate) => candidate.id === contractId);
    const customer = catalogue?.customers.find((c) => c.id === contract?.customerId);
    return contract && customer && { contractId, customerName: customer.name };
  }

  /** One legal action, recorded once (see `appendOnce`). */
  function act(
    issueKey: string,
    accountId: string,
    idempotencyKey: string,
    request: Readonly<Record<string, unknown>>,
    change: (context: Context) => RecordChange,
  ): Promise<Board> {
    return appendOnce(deps, {
      load: () => load(issueKey, accountId),
      idempotencyKey,
      request,
      actor: accountId,
      change,
      answer: board,
    });
  }

  return {
    async getBoard(issueKey, accountId) {
      return board(await load(issueKey, accountId));
    },

    recordDecision(issueKey, accountId, input) {
      // The facts are read with the incident on every attempt, so a retry after
      // a conflicting write re-checks the hash against the facts as they now stand.
      return appendOnce(deps, {
        load: async () => {
          const [context, grounds] = await Promise.all([
            load(issueKey, accountId),
            deps.grounds(issueKey, accountId, input.regimeId, input.entityIds),
          ]);
          return { ...context, grounds };
        },
        idempotencyKey: input.idempotencyKey,
        request: withoutKey('decision', input),
        actor: accountId,
        change: (context) => {
          if (!context.profile) throw new ConfigError(NO_PROFILE);
          return decisionChange(context, accountId, input, deps.newId(), context.grounds);
        },
        answer: board,
      });
    },

    pause(issueKey, accountId, input) {
      return act(issueKey, accountId, input.idempotencyKey, withoutKey('pause', input), (context) =>
        pauseChange(context, input, deps.newId()),
      );
    },

    resume(issueKey, accountId, input) {
      return act(
        issueKey,
        accountId,
        input.idempotencyKey,
        withoutKey('resume', input),
        (context) => resumeChange(context, input),
      );
    },

    extend(issueKey, accountId, input) {
      return act(
        issueKey,
        accountId,
        input.idempotencyKey,
        withoutKey('extension', input),
        (context) => extensionChange(context, input, deps.newId()),
      );
    },

    async addManual(issueKey, accountId, input) {
      // A contract notice names its clause; the clause is looked up, never taken on trust.
      const clause = input.contractId === undefined ? null : await contractClause(input.contractId);
      return act(
        issueKey,
        accountId,
        input.idempotencyKey,
        withoutKey('manual', input),
        (context) => manualChange(context, accountId, input, deps.newId(), clause),
      );
    },

    recordSubmission(issueKey, accountId, input) {
      return act(
        issueKey,
        accountId,
        input.idempotencyKey,
        withoutKey('submission', input),
        (context) => submissionChange(context, accountId, input, deps.newId()),
      );
    },
  };
}
