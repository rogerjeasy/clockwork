import type { Board, InputOf } from '@clockwork/shared';
import type { EntityProfile, Regime } from '@clockwork/shared/rules';
import { canonicalJson, type Hasher } from '../../domain/evidence/chain';
import type { RecordChange } from '../../domain/evidence/changes';
import { evaluate, type Evaluation } from '../../domain/evaluate';
import { ConfigError, UpstreamUnavailable, ValidationError } from '../../platform/errors';
import type { BoardEventsPort } from '../../ports/boardEvents';
import type { AccessPort, ProjectAccess } from '../../ports/access';
import type { ChainHead, IncidentRecords, IncidentStorePort } from '../../ports/incidentStore';
import type { JiraIssue, JiraPort, JiraUser } from '../../ports/jira';
import type { ProfileStorePort } from '../../ports/profileStore';
import { toBoard } from './boardMapper';
import {
  decisionChange,
  extensionChange,
  manualChange,
  pauseChange,
  requireCapability,
  resumeChange,
  submissionChange,
} from './rules';

export interface ClockServiceDeps {
  readonly jira: JiraPort;
  readonly incidents: IncidentStorePort;
  readonly profiles: ProfileStorePort;
  readonly access: AccessPort;
  readonly regimes: readonly Regime[];
  readonly demoProfile: EntityProfile;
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
  useDemoProfile(issueKey: string, accountId: string): Promise<Board>;
}

/** Everything one evaluation of an incident is built from. */
export interface Context {
  readonly issue: JiraIssue;
  readonly profile: EntityProfile | null;
  readonly records: IncidentRecords;
  readonly head: ChainHead | null;
  readonly access: ProjectAccess;
  readonly evaluation: Evaluation;
  readonly regimes: readonly Regime[];
  readonly now: string;
}

// A collision means someone else changed the incident between our read and
// write; three fresh reads and re-validations are plenty for a human-paced board.
const MAX_ATTEMPTS = 3;
const NO_PROFILE = 'Set up the entity profile before recording decisions.';
const KEY_REUSED =
  'This request was already used for a different action. Reopen the dialog and try again.';
const BUSY = 'Several people are changing this incident at once. Try again.';

export function createClockService(deps: ClockServiceDeps): ClockService {
  async function load(issueKey: string, accountId: string): Promise<Context> {
    // Reading the issue as the user is also the view check: Jira hides what they cannot browse.
    const issue = await deps.jira.getIssue(issueKey);
    const [profile, loaded, access] = await Promise.all([
      deps.profiles.get(),
      deps.incidents.load(issue.id),
      deps.access.forProject({ accountId, projectKey: issue.projectKey }),
    ]);
    const now = deps.now();
    const evaluation: Evaluation = profile
      ? evaluate({
          profile,
          regimes: deps.regimes,
          incident: { awarenessAt: issue.createdAt, ...loaded.records },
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

  /**
   * One legal action: the idempotency key is checked before any rule, so a
   * retry of an action that succeeded answers with the board instead of a
   * stale-state error; the change is validated against the incident as loaded
   * and appended right after that state, or re-validated if it moved.
   */
  async function act(
    issueKey: string,
    accountId: string,
    idempotencyKey: string,
    request: Readonly<Record<string, unknown>>,
    change: (context: Context) => RecordChange,
  ): Promise<Board> {
    const requestHash = deps.sha256(canonicalJson(request));
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
      const context = await load(issueKey, accountId);
      const applied = await deps.incidents.findApplied(idempotencyKey);
      if (applied) {
        if (applied.issueId !== context.issue.id || applied.requestHash !== requestHash) {
          throw new ValidationError(KEY_REUSED);
        }
        return board(context);
      }
      const outcome = await deps.incidents.append({
        issueId: context.issue.id,
        issueKey: context.issue.key,
        expectedHead: context.head,
        idempotencyKey,
        requestHash,
        change: change(context),
        actor: accountId,
        at: context.now,
      });
      if (outcome === 'appended') {
        await deps.events.boardChanged(accountId);
        return board(await load(issueKey, accountId));
      }
    }
    throw new UpstreamUnavailable(BUSY);
  }

  /** What a request asks for, without its key: equal content hashes equal. */
  const withoutKey = (action: string, input: Readonly<Record<string, unknown>>) => ({
    action,
    ...Object.fromEntries(Object.entries(input).filter(([field]) => field !== 'idempotencyKey')),
  });

  return {
    async getBoard(issueKey, accountId) {
      return board(await load(issueKey, accountId));
    },

    recordDecision(issueKey, accountId, input) {
      return act(
        issueKey,
        accountId,
        input.idempotencyKey,
        withoutKey('decision', input),
        (context) => {
          if (!context.profile) throw new ConfigError(NO_PROFILE);
          return decisionChange(context, accountId, input, deps.newId());
        },
      );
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

    addManual(issueKey, accountId, input) {
      return act(
        issueKey,
        accountId,
        input.idempotencyKey,
        withoutKey('manual', input),
        (context) => manualChange(context, accountId, input, deps.newId()),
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

    async useDemoProfile(issueKey, accountId) {
      const context = await load(issueKey, accountId);
      requireCapability(context, 'profile.useDemo');
      // Never replaces a profile, which may already anchor live obligations; a
      // repeat, or a second admin, finding the demo profile in place is fine.
      const created = await deps.profiles.createIfMissing(deps.demoProfile);
      if (created) await deps.events.boardChanged(accountId);
      const current = created ? deps.demoProfile : await deps.profiles.get();
      if (canonicalJson(current) !== canonicalJson(deps.demoProfile)) {
        throw new ValidationError('This site already has its own entity profile.');
      }
      return board(await load(issueKey, accountId));
    },
  };
}
