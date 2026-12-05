import {
  CLOCKWORK_LABELS,
  type PortfolioIncident,
  type PortfolioPeriod,
  type PortfolioView,
} from '@clockwork/shared';
import type { EntityProfile, Regime } from '@clockwork/shared/rules';
import { allows } from '../../domain/access/policy';
import { evaluate } from '../../domain/evaluate';
import { periodOf } from '../../domain/portfolio/period';
import { portfolioFigures } from '../../domain/portfolio/figures';
import { incidentMetrics } from '../../domain/portfolio/incidentMetrics';
import { PermissionError } from '../../platform/errors';
import type { AccessPort } from '../../ports/access';
import type { IncidentStorePort, LoadedIncident } from '../../ports/incidentStore';
import type { IncidentHistoryPort, TrackedIncident } from '../../ports/jira';
import type { ProfileStorePort } from '../../ports/profileStore';

export interface PortfolioDeps {
  /** Acts as the user: Jira returns only the incidents the caller may open. */
  readonly history: IncidentHistoryPort;
  readonly incidents: Pick<IncidentStorePort, 'loadMany'>;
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
 * the same `evaluate()` as each board. Drill incidents are left out and counted;
 * demo incidents are counted and marked.
 */
export function createPortfolioService(deps: PortfolioDeps): PortfolioService {
  /**
   * Who may read which incidents: everything for a Jira admin or a role held
   * through a group; otherwise only projects where a project role grants one.
   */
  async function readable(accountId: string, found: readonly TrackedIncident[]) {
    const site = await deps.access.forSite({ accountId });
    if (allows('portfolio.view', { ...site, canEditIssues: false })) {
      return { scope: 'site' as const, incidents: found };
    }
    const projects = [...new Set(found.map((incident) => incident.projectKey))];
    const granted = new Set<string>();
    for (const projectKey of projects) {
      const access = await deps.access.forProject({ accountId, projectKey });
      if (allows('portfolio.view', access)) granted.add(projectKey);
    }
    // Nothing found reveals nothing; something found that none of it may be read is a refusal.
    if (projects.length > 0 && granted.size === 0) throw new PermissionError(NO_ROLE);
    return {
      scope: 'projects' as const,
      incidents: found.filter((incident) => granted.has(incident.projectKey)),
    };
  }

  function row(
    incident: TrackedIncident,
    loaded: LoadedIncident,
    profile: EntityProfile,
    now: string,
  ): PortfolioIncident {
    const { obligations } = evaluate({
      profile,
      regimes: deps.regimes,
      incident: { awarenessAt: incident.createdAt, ...loaded.records },
      now,
    });
    return {
      issueKey: incident.key,
      summary: incident.summary,
      project: { key: incident.projectKey, name: incident.projectName },
      awarenessAt: incident.createdAt,
      demo: hasLabel(incident, CLOCKWORK_LABELS.demo),
      ...incidentMetrics({
        awarenessAt: incident.createdAt,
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
      const profile = await deps.profiles.get();
      const search = profile
        ? await deps.history.createdBetween(period.start, period.end, LIMIT)
        : { incidents: [], capped: false };
      const { scope, incidents: visible } = await readable(accountId, search.incidents);
      const drills = visible.filter((incident) => hasLabel(incident, CLOCKWORK_LABELS.drill));
      const counted = visible.filter((incident) => !drills.includes(incident));
      const loaded = await deps.incidents.loadMany(counted.map((incident) => incident.id));
      const rows = profile
        ? counted.flatMap((incident, index) => {
            const records = loaded[index];
            return records ? [row(incident, records, profile, now)] : [];
          })
        : [];
      return {
        generatedAt: now,
        period,
        profile: profile ? 'ready' : 'missing',
        scope,
        limit: LIMIT,
        truncated: search.capped,
        excluded: { drill: drills.length },
        figures: portfolioFigures(rows),
        incidents: rows,
      };
    },
  };
}
