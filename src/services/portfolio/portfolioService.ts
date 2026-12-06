import {
  CLOCKWORK_LABELS,
  type PortfolioIncident,
  type PortfolioPeriod,
  type PortfolioView,
} from '@clockwork/shared';
import type { EntityProfile, Regime } from '@clockwork/shared/rules';
import { allows } from '../../domain/access/policy';
import { isDrill } from '../../domain/drill/drill';
import { evaluate } from '../../domain/evaluate';
import { periodOf } from '../../domain/portfolio/period';
import { portfolioFigures } from '../../domain/portfolio/figures';
import { incidentMetrics } from '../../domain/portfolio/incidentMetrics';
import { PermissionError } from '../../platform/errors';
import type { AccessPort } from '../../ports/access';
import type { IncidentStorePort, ReportedIncident } from '../../ports/incidentStore';
import type { IncidentHistoryPort, TrackedIncident } from '../../ports/jira';
import type { ProfileStorePort } from '../../ports/profileStore';
import { effectiveAwareness } from '../../domain/awareness/effective';

export interface PortfolioDeps {
  /** Acts as the user: Jira returns only the incidents the caller may open. */
  readonly history: IncidentHistoryPort;
  /** Read without saved notice text, so a chunk stays far below the 4 MiB limit. */
  readonly incidents: Pick<IncidentStorePort, 'loadReports'>;
  readonly profiles: Pick<ProfileStorePort, 'get'>;
  readonly access: Pick<AccessPort, 'forSite' | 'forProject'>;
  readonly regimes: readonly Regime[];
  readonly now: () => string;
}

export interface PortfolioRequest {
  readonly period: PortfolioPeriod;
  /** The caller's zone, for calendar periods. */
  readonly zone?: string | undefined;
}

export interface PortfolioService {
  get(accountId: string, request: PortfolioRequest): Promise<PortfolioView>;
}

// ARCHITECTURE.md §16: one report reads at most this many incidents, the
// newest first, within a resolver's time budget (ten evidence SELECTs).
const LIMIT = 500;

const NO_ROLE =
  'The portfolio is for Compliance Owners, Executives, Auditors and Jira admins. Ask your Jira admin to map you to one of these roles in Clockwork’s settings.';

const hasLabel = (incident: TrackedIncident, label: string) =>
  incident.labels?.includes(label) === true;

/**
 * Portfolio and Metrics (PRODUCT.md F11, ADR-40): figures for a period across
 * the incidents the caller can open, from their evidence logs, evaluated with
 * the same `evaluate()` as each board. Drill incidents (by their evidence,
 * ADR-39) are left out and counted; demo incidents are counted and marked.
 */
export function createPortfolioService(deps: PortfolioDeps): PortfolioService {
  /**
   * Where the caller may read: everywhere for a Jira admin or a role held
   * through a group; otherwise the projects where a project role grants one,
   * found before searching so the limit counts only incidents they may read.
   * Someone who holds such a role nowhere is refused.
   */
  async function readable(
    accountId: string,
  ): Promise<{ scope: 'site' } | { scope: 'projects'; projectKeys: readonly string[] }> {
    const site = await deps.access.forSite({ accountId });
    if (allows('portfolio.view', { ...site, canEditIssues: false })) return { scope: 'site' };
    const projects = await deps.history.incidentProjects();
    const granted = await Promise.all(
      projects.map(async (projectKey) =>
        allows('portfolio.view', await deps.access.forProject({ accountId, projectKey })),
      ),
    );
    const projectKeys = projects.filter((_, index) => granted[index] === true);
    if (projectKeys.length === 0) throw new PermissionError(NO_ROLE);
    return { scope: 'projects', projectKeys };
  }

  function row(
    incident: TrackedIncident,
    loaded: ReportedIncident,
    profile: EntityProfile,
    now: string,
  ): PortfolioIncident {
    const { obligations } = evaluate({
      profile,
      regimes: deps.regimes,
      incident: {
        awarenessAt: effectiveAwareness(incident.createdAt, loaded.records),
        ...loaded.records,
      },
      now,
    });
    return {
      issueKey: incident.key,
      summary: incident.summary,
      project: { key: incident.projectKey, name: incident.projectName },
      awarenessAt: effectiveAwareness(incident.createdAt, loaded.records),
      demo: hasLabel(incident, CLOCKWORK_LABELS.demo),
      ...incidentMetrics({
        awarenessAt: effectiveAwareness(incident.createdAt, loaded.records),
        records: loaded.records,
        approvals: loaded.approvals,
        requests: loaded.requests,
        obligations,
        regimes: deps.regimes,
      }),
    };
  }

  return {
    async get(accountId, request) {
      const now = deps.now();
      const period = periodOf(request.period, now, request.zone ?? 'UTC');
      const [profile, where] = await Promise.all([deps.profiles.get(), readable(accountId)]);
      const search = profile
        ? await deps.history.createdBetween(
            period.start,
            period.end,
            LIMIT,
            ...(where.scope === 'projects' ? [where.projectKeys] : []),
          )
        : { incidents: [], capped: false };
      // Every incident is evaluated, events or none, exactly as its board is:
      // provisional clocks run from awareness before anyone decides (ADR-17).
      const loaded = await deps.incidents.loadReports(
        search.incidents.map((incident) => incident.id),
      );
      // A drill by its own chain's record, never by the label anyone can add (ADR-39).
      const found = search.incidents.flatMap((incident, index) => {
        const records = loaded[index];
        return records ? [{ incident, records }] : [];
      });
      const drills = found.filter(({ records }) => isDrill(records.records)).length;
      const rows = profile
        ? found
            .filter(({ records }) => !isDrill(records.records))
            .map(({ incident, records }) => row(incident, records, profile, now))
        : [];
      return {
        generatedAt: now,
        period,
        profile: profile ? 'ready' : 'missing',
        scope: where.scope,
        limit: LIMIT,
        truncated: search.capped,
        excluded: { drill: drills },
        figures: portfolioFigures(rows),
        incidents: rows,
      };
    },
  };
}
