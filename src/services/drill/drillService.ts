import type { EntityProfile } from '@clockwork/shared/rules';
import {
  DRILL_COMPRESSIONS,
  DEFAULT_DRILL_COMPRESSION,
  virtualInstant,
} from '@clockwork/shared/clock';
import type { DrillsView, DrillSummary, InputOf, OutputOf } from '@clockwork/shared';
import { allows } from '../../domain/access/policy';
import { drillReportDocument } from '../../domain/drill/reportDocument';
import { DRILL_SCENARIOS, drillScenarioTitle } from '../../domain/drill/scenarios';
import { NotFoundError, PermissionError, ValidationError } from '../../platform/errors';
import type { DrillReportRendererPort } from '../../ports/drillReportRenderer';
import type { IncidentSearchPort, JiraPort } from '../../ports/jira';
import {
  createDrillStarter,
  type DrillCaller,
  type DrillStartDeps,
  type DrillStartInput,
} from './drillStart';
import { concludeDrill, drillSummary, isLive, type LiveDrill } from './ledger';

export interface DrillServiceDeps extends DrillStartDeps {
  /** Acts as the caller: a drill is listed only to people who can open its incident. */
  readonly search: Pick<IncidentSearchPort, 'incidentsByIds'>;
  readonly jira: Pick<JiraPort, 'getIssue' | 'getUsers'>;
  readonly renderer: DrillReportRendererPort;
}

export interface DrillService {
  view(caller: DrillCaller): Promise<DrillsView>;
  /** The entry point for the Drills page and for Rovo's `cw-simulate` (F10). */
  start(input: DrillStartInput, caller: DrillCaller): Promise<DrillSummary>;
  end(input: InputOf<'v1.drills.end'>, caller: DrillCaller): Promise<DrillSummary>;
  exportReport(
    input: InputOf<'v1.drills.exportReport'>,
    caller: DrillCaller,
  ): Promise<OutputOf<'v1.drills.exportReport'>>;
}

// The page lists the latest drills; older ones stay in the register.
const LISTED = 100;
// Access is asked per project: a site with more incident projects offers the first 50.
const PROJECTS = 50;
const NOT_ENDED = 'This drill has not ended yet, so it has no report.';

/** The report's zone: the exercised entity's, else the first entity's (ADR-39). */
function reportZone(profile: EntityProfile | null, entityId: string | null): string {
  const entities = profile?.entities ?? [];
  return (entities.find((entity) => entity.id === entityId) ?? entities[0])?.zone ?? 'UTC';
}

/** Drill Mode (F10, ADR-39): the Drills page's reads and actions. */
export function createDrillService(deps: DrillServiceDeps): DrillService {
  const starter = createDrillStarter(deps);

  /** The drills whose incident the caller can open. */
  async function visible(drills: readonly LiveDrill[]): Promise<readonly LiveDrill[]> {
    if (drills.length === 0) return [];
    const open = await deps.search.incidentsByIds(drills.map((drill) => drill.issue.id));
    const ids = new Set(open.map((issue) => issue.id));
    return drills.filter((drill) => ids.has(drill.issue.id));
  }

  async function visibleDrill(drillId: string): Promise<LiveDrill> {
    const drill = await deps.drills.get(drillId);
    const [found] = drill && isLive(drill) ? await visible([drill]) : [];
    if (!found) throw new NotFoundError();
    return found;
  }

  async function runnable(accountId: string) {
    const projects = (await deps.creator.incidentProjects()).slice(0, PROJECTS);
    const access = await Promise.all(
      projects.map((project) => deps.access.forProject({ accountId, projectKey: project.key })),
    );
    return projects.filter((_, index) => {
      const facts = access[index];
      return facts !== undefined && allows('drill.run', facts);
    });
  }

  return {
    async view(caller) {
      const [profile, projects, stored] = await Promise.all([
        deps.profiles.get(),
        runnable(caller.accountId),
        deps.drills.list(LISTED),
      ]);
      const drills = (await visible(stored.filter(isLive))).toSorted(
        (a, b) =>
          Number(a.status === 'ended') - Number(b.status === 'ended') ||
          b.createdAt.localeCompare(a.createdAt),
      );
      const starters = [...new Set(drills.map((drill) => drill.startedBy))];
      // Names are a courtesy: the list still shows without "Browse users".
      const people =
        starters.length === 0 ? [] : await deps.jira.getUsers(starters).catch(() => []);
      return {
        generatedAt: deps.now(),
        profile: profile ? 'ready' : 'missing',
        canRun: projects.length > 0,
        scenarios: DRILL_SCENARIOS.map(({ id, title, brief }) => ({ id, title, brief })),
        compressions: [...DRILL_COMPRESSIONS],
        defaultCompression: DEFAULT_DRILL_COMPRESSION,
        entities: (profile?.entities ?? []).map(({ id, name }) => ({ id, name })),
        projects: projects.map(({ key, name }) => ({ key, name })),
        drills: drills.map(drillSummary),
        people: people.map(({ accountId, displayName }) => ({ accountId, displayName })),
      };
    },

    start: (input, caller) => starter.start(input, caller),

    async end(input, caller) {
      const drill = await visibleDrill(input.drillId);
      // Ending twice answers with the drill as it ended.
      if (drill.status === 'ended') return drillSummary(drill);
      const access = await deps.access.forProject({
        accountId: caller.accountId,
        projectKey: drill.projectKey,
      });
      if (!allows('drill.run', access)) throw new PermissionError();
      const ended = await concludeDrill(
        deps,
        drill,
        { reason: 'ended', endedAt: deps.now() },
        caller.accountId,
      );
      return drillSummary(ended as LiveDrill);
    },

    async exportReport(input) {
      const drill = await visibleDrill(input.drillId);
      if (!drill.report || !drill.end) throw new ValidationError(NOT_ENDED);
      const { report, end, issue, run } = drill;
      const timeline = { ...run, compression: drill.compression, stopsAt: run.stopsBy };
      const base = `drill-report-${issue.key}`;
      if (input.format === 'json') {
        const json = {
          drill: true,
          scenario: { id: drill.scenario, title: drillScenarioTitle(drill.scenario) },
          issueKey: issue.key,
          summary: issue.summary,
          compression: drill.compression,
          startedBy: drill.startedBy,
          startedAt: run.startedAt,
          endReason: end.reason,
          report,
        };
        return {
          filename: `${base}.json`,
          mediaType: 'application/json',
          base64: Buffer.from(JSON.stringify(json, null, 2)).toString('base64'),
        };
      }
      const [profile, people] = await Promise.all([
        deps.profiles.get(),
        deps.jira.getUsers([drill.startedBy]).catch(() => []),
      ]);
      const document = drillReportDocument({
        issueKey: issue.key,
        summary: issue.summary,
        scenarioTitle: drillScenarioTitle(drill.scenario),
        compression: drill.compression,
        startedByName: people[0]?.displayName ?? drill.startedBy,
        startedAt: run.startedAt,
        endedAt: virtualInstant(timeline, end.endedAt),
        endReason: end.reason,
        report,
        zone: reportZone(profile, drill.entityId),
      });
      const { bytes } = await deps.renderer.reportPdf(document);
      return {
        filename: `${base}.pdf`,
        mediaType: 'application/pdf',
        base64: Buffer.from(bytes).toString('base64'),
      };
    },
  };
}
