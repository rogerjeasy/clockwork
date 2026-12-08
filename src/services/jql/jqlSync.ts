import type { EntityProfile, Regime } from '@clockwork/shared/rules';
import { effectiveAwareness } from '../../domain/awareness/effective';
import { evaluate } from '../../domain/evaluate';
import { canonicalJson } from '../../domain/evidence/chain';
import { jqlDocument, type JqlDocument } from '../../domain/obligations/jql';
import { errorFields, type Logger } from '../../platform/logger';
import type { IncidentStorePort, LoadedIncident } from '../../ports/incidentStore';
import type { IssuePropertyWriter } from '../../ports/issueProperty';
import type { JiraIssue, JiraPort, TrackedIncident } from '../../ports/jira';
import type { ProfileStorePort } from '../../ports/profileStore';

export interface JqlSyncDeps {
  readonly incidents: Pick<IncidentStorePort, 'load'>;
  readonly profiles: Pick<ProfileStorePort, 'get'>;
  /** Read for the incident's Created time and drill stamp, as the app. */
  readonly jira: Pick<JiraPort, 'getIssue'>;
  readonly writer: IssuePropertyWriter;
  readonly regimes: readonly Regime[];
  readonly now: () => string;
  readonly logger: Logger;
}

/** `skipped`: a drill, or no profile yet. `failed`: logged; the next change or tick tries again. */
export type JqlOutcome = 'written' | 'unchanged' | 'skipped' | 'failed';

/** What the tick knows of an incident, including the property as Jira holds it. */
export type TickedIncident = Pick<
  TrackedIncident,
  'id' | 'key' | 'createdAt' | 'drillId' | 'jqlStateJson'
>;

export interface JqlSync {
  /** After a change to the incident's evidence lands: always written. */
  incidentChanged(issueId: string, issueKey: string): Promise<JqlOutcome>;
  /**
   * From the tick, which has read the issue, its property and the profile
   * already: written only where Jira's copy differs, so a copy someone
   * overwrote is repaired within one run.
   */
  tracked(issue: TickedIncident, profile: EntityProfile): Promise<JqlOutcome>;
}

type Issue = Pick<JiraIssue, 'id' | 'createdAt' | 'drillId'>;

/**
 * Keeps each incident's `clockwork.state` property, which JQL searches, in step
 * with its board (ADR-48). The property is a convenience index derived from
 * the evidence log, never the record, and anyone who may edit the issue can
 * overwrite it, so Clockwork never reads it for a decision and never trusts
 * its own memory of what it wrote: the tick compares with Jira's copy. It
 * never fails its caller: a legal action or a tick run matters more than the copy.
 */
export function createJqlSync(deps: JqlSyncDeps): JqlSync {
  /** The document to write, or null for an incident that gets none. */
  function documentFor(
    issue: Issue,
    profile: EntityProfile | null,
    loaded: LoadedIncident,
  ): JqlDocument | null {
    // A drill's due times are virtual (ADR-39): a search for real deadlines must not find them.
    if (!profile || issue.drillId !== undefined || loaded.records.drill !== undefined) return null;
    const { obligations } = evaluate({
      profile,
      regimes: deps.regimes,
      incident: {
        awarenessAt: effectiveAwareness(issue.createdAt, loaded.records),
        ...loaded.records,
      },
      now: deps.now(),
    });
    return jqlDocument(obligations);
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
        const [issue, profile, loaded] = await Promise.all([
          deps.jira.getIssue(issueId),
          deps.profiles.get(),
          deps.incidents.load(issueId),
        ]);
        const document = documentFor(issue, profile, loaded);
        if (!document) return 'skipped';
        await deps.writer.writeState(issue.id, document);
        return 'written';
      }),
    tracked: (issue, profile) =>
      guarded(issue.key, async () => {
        if (issue.drillId !== undefined) return 'skipped';
        const document = documentFor(issue, profile, await deps.incidents.load(issue.id));
        if (!document) return 'skipped';
        if (issue.jqlStateJson === canonicalJson(document)) return 'unchanged';
        await deps.writer.writeState(issue.id, document);
        return 'written';
      }),
  };
}
