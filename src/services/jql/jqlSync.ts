import type { EntityProfile, Regime } from '@clockwork/shared/rules';
import { effectiveAwareness } from '../../domain/awareness/effective';
import { evaluate } from '../../domain/evaluate';
import { canonicalJson, type Hasher } from '../../domain/evidence/chain';
import { jqlDocument } from '../../domain/obligations/jql';
import { errorFields, type Logger } from '../../platform/logger';
import type { IncidentStorePort, LoadedIncident } from '../../ports/incidentStore';
import type { IssuePropertyWriter, JqlWriteLog } from '../../ports/issueProperty';
import type { JiraIssue, JiraPort } from '../../ports/jira';
import type { ProfileStorePort } from '../../ports/profileStore';

export interface JqlSyncDeps {
  readonly incidents: Pick<IncidentStorePort, 'load'>;
  readonly profiles: Pick<ProfileStorePort, 'get'>;
  /** Read for the incident's Created time and drill stamp, as the app. */
  readonly jira: Pick<JiraPort, 'getIssue'>;
  readonly writer: IssuePropertyWriter;
  readonly log: JqlWriteLog;
  readonly regimes: readonly Regime[];
  readonly now: () => string;
  readonly sha256: Hasher;
  readonly logger: Logger;
}

/** `skipped`: a drill, or no profile yet. `failed`: logged; the next change or tick tries again. */
export type JqlOutcome = 'written' | 'unchanged' | 'skipped' | 'failed';

export interface JqlSync {
  /** After a change to the incident's evidence lands. */
  incidentChanged(issueId: string, issueKey: string): Promise<JqlOutcome>;
  /** From the tick, which has read the issue and the profile already. */
  tracked(issue: JiraIssue, profile: EntityProfile): Promise<JqlOutcome>;
}

type Issue = Pick<JiraIssue, 'id' | 'createdAt' | 'drillId'>;

/**
 * Keeps each incident's `clockwork.state` property, which JQL searches, in step
 * with its board (ADR-46). It never fails its caller: the property is a copy
 * for searching, and a legal action or a tick run matters more than the copy.
 */
export function createJqlSync(deps: JqlSyncDeps): JqlSync {
  async function write(
    issue: Issue,
    profile: EntityProfile | null,
    loaded: LoadedIncident,
    lastHash: string | null,
  ): Promise<JqlOutcome> {
    // A drill's due times are virtual (ADR-39): a search for real deadlines must not find them.
    if (!profile || issue.drillId !== undefined || loaded.records.drill !== undefined)
      return 'skipped';
    const { obligations } = evaluate({
      profile,
      regimes: deps.regimes,
      incident: {
        awarenessAt: effectiveAwareness(issue.createdAt, loaded.records),
        ...loaded.records,
      },
      now: deps.now(),
    });
    const document = jqlDocument(obligations);
    const hash = deps.sha256(canonicalJson(document));
    if (hash === lastHash) return 'unchanged';
    await deps.writer.writeState(issue.id, document);
    await deps.log.remember(issue.id, hash);
    return 'written';
  }

  async function guarded(issueKey: string, run: () => Promise<JqlOutcome>): Promise<JqlOutcome> {
    try {
      return await run();
    } catch (error) {
      deps.logger.warn('jql.write_failed', {
        component: 'jql',
        issueKey,
        outcome: 'unwritten',
        ...errorFields(error),
      });
      return 'failed';
    }
  }

  return {
    incidentChanged: (issueId, issueKey) =>
      guarded(issueKey, async () => {
        const [issue, profile, loaded, lastHash] = await Promise.all([
          deps.jira.getIssue(issueId),
          deps.profiles.get(),
          deps.incidents.load(issueId),
          deps.log.lastHash(issueId),
        ]);
        return write(issue, profile, loaded, lastHash);
      }),
    tracked: (issue, profile) =>
      guarded(issue.key, async () => {
        if (issue.drillId !== undefined) return 'skipped';
        const [loaded, lastHash] = await Promise.all([
          deps.incidents.load(issue.id),
          deps.log.lastHash(issue.id),
        ]);
        return write(issue, profile, loaded, lastHash);
      }),
  };
}
