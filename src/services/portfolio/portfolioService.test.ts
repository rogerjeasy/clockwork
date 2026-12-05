import type { Role } from '@clockwork/shared';
import { contracts } from '@clockwork/shared';
import { describe, expect, it, vi } from 'vitest';
import { BUILTIN_REGIMES, DEMO_PROFILE } from '../../domain/rules/builtin';
import { PermissionError } from '../../platform/errors';
import type { AccessPort, ProjectAccess } from '../../ports/access';
import type { TrackedIncident } from '../../ports/jira';
import { createMemoryProfileStore } from '../../testing/fakes';
import {
  BATCH,
  fakeHistory,
  PORTFOLIO_INCIDENTS,
  PORTFOLIO_NOW,
  portfolioStore,
  tracked,
} from '../../testing/portfolioFixtures';
import { createPortfolioService } from './portfolioService';

const HOUR = 3_600_000;
const MINUTE = 60_000;

const project = (roles: Role[], jiraAdmin = false): ProjectAccess => ({
  roles,
  source: 'mapped',
  jiraAdmin,
  canEditIssues: false,
});

function access(
  site: { roles: Role[]; jiraAdmin: boolean },
  perProject: Record<string, Role[]> = {},
) {
  const forProject = vi.fn<AccessPort['forProject']>(({ projectKey }) =>
    Promise.resolve(project(perProject[projectKey] ?? [])),
  );
  return { forSite: () => Promise.resolve(site), forProject };
}

async function service(
  options: {
    incidents?: readonly TrackedIncident[];
    capped?: boolean;
    profile?: boolean;
    site?: { roles: Role[]; jiraAdmin: boolean };
    perProject?: Record<string, Role[]>;
  } = {},
) {
  const history = fakeHistory(options.incidents, options.capped);
  const roles = access(options.site ?? { roles: [], jiraAdmin: true }, options.perProject);
  const portfolio = createPortfolioService({
    history,
    incidents: await portfolioStore(),
    profiles: createMemoryProfileStore(options.profile === false ? null : DEMO_PROFILE),
    access: roles,
    regimes: BUILTIN_REGIMES,
    now: () => PORTFOLIO_NOW,
  });
  return { portfolio, history, roles };
}

describe('the portfolio across incidents (F11)', () => {
  it('reports the last 90 days of incidents, leaving drills out and marking demo incidents', async () => {
    const { portfolio } = await service();
    const view = await portfolio.get('acc-ana', { period: 'last_90_days' });
    expect(contracts['v1.portfolio.get'].output.safeParse(view).success).toBe(true);
    expect(view.period).toEqual({
      id: 'last_90_days',
      start: '2026-08-16T10:00:00.000Z',
      end: PORTFOLIO_NOW,
      zone: 'UTC',
    });
    expect(view).toMatchObject({ profile: 'ready', scope: 'site', truncated: false });
    expect(view.excluded).toEqual({ drill: 1 });
    expect(view.incidents.map((i) => [i.issueKey, i.demo])).toEqual([
      ['INC-412', true],
      ['INC-398', false],
      ['INC-301', false],
      ['INC-288', false],
    ]);
  });

  it('derives every figure from the evidence, with the incidents behind it', async () => {
    const { portfolio } = await service();
    const { figures } = await portfolio.get('acc-ana', { period: 'last_90_days' });
    expect(figures.incidents).toEqual({ count: 4, demo: 1 });
    // INC-288 was found not notifiable everywhere; the others still owe something.
    expect(figures.withOpenObligations.issueKeys).toEqual(['INC-412', 'INC-398', 'INC-301']);
    expect(figures.timeToClassify).toMatchObject({
      issueKeys: ['INC-412', 'INC-398', 'INC-288'],
      longestMs: 3 * HOUR,
    });
    expect(figures.firstNotification).toMatchObject({
      issueKeys: ['INC-412', 'INC-398'],
      onTime: 1,
      late: 1,
    });
    expect(figures.deadlines.late.issueKeys).toEqual(['INC-398']);
    // INC-301 was never decided: its provisional DORA deadline passed long ago.
    expect(figures.deadlines.overdue.issueKeys).toContain('INC-301');
    expect(figures.approvalLatency).toMatchObject({ count: 1, medianMs: 35 * MINUTE, pending: 1 });
    expect(figures.unapprovedFilings).toEqual({ count: 1, issueKeys: ['INC-398'] });
    expect(figures.regimes.map((r) => [r.shortName, r.count])).toEqual([
      ['DORA', 2],
      ['GDPR', 1],
      ['NIS2', 1],
    ]);
  });

  it('follows the caller’s calendar for calendar periods', async () => {
    const { portfolio, history } = await service();
    const view = await portfolio.get('acc-ana', {
      period: 'previous_quarter',
      zone: 'Europe/Dublin',
    });
    expect(history.asked).toEqual([['2026-06-30T23:00:00.000Z', '2026-09-30T23:00:00.000Z']]);
    expect(view.incidents.map((i) => i.issueKey)).toEqual(['INC-288', 'INC-120']);
  });

  it('says when the cap cut the search short', async () => {
    const { portfolio } = await service({ capped: true });
    await expect(portfolio.get('acc-ana', { period: 'last_90_days' })).resolves.toMatchObject({
      truncated: true,
      limit: 500,
    });
  });

  it('reads nothing without an entity profile, since no clock can run', async () => {
    const { portfolio, history } = await service({ profile: false });
    const view = await portfolio.get('acc-ana', { period: 'last_90_days' });
    expect(view).toMatchObject({ profile: 'missing', incidents: [] });
    expect(history.asked).toEqual([]);
  });
});

describe('who reads the portfolio (F11, ADR-40)', () => {
  const OPS = tracked('20001', 'OPS-7', 'Payroll export failed', '2026-11-01T09:00:00.000Z', [], {
    key: 'OPS',
    name: 'Operations',
  });

  it('shows every incident to a role held through a group', async () => {
    const { portfolio, roles } = await service({
      incidents: [...PORTFOLIO_INCIDENTS, OPS],
      site: { roles: ['executive'], jiraAdmin: false },
    });
    const view = await portfolio.get('acc-erin', { period: 'last_90_days' });
    expect(view.scope).toBe('site');
    expect(view.incidents.map((i) => i.issueKey)).toContain('OPS-7');
    expect(roles.forProject).not.toHaveBeenCalled();
  });

  it('keeps to the projects where a project role grants one', async () => {
    const { portfolio } = await service({
      incidents: [...PORTFOLIO_INCIDENTS, OPS],
      site: { roles: [], jiraAdmin: false },
      perProject: { INC: ['auditor'] },
    });
    const view = await portfolio.get('acc-ari', { period: 'last_90_days' });
    expect(view.scope).toBe('projects');
    expect(view.incidents.map((i) => i.issueKey)).not.toContain('OPS-7');
    expect(view.incidents).toHaveLength(4);
  });

  it('refuses someone who holds no portfolio role where the incidents are', async () => {
    const { portfolio } = await service({
      site: { roles: ['legal'], jiraAdmin: false },
      perProject: { INC: ['legal', 'dpo'] },
    });
    await expect(portfolio.get('acc-lee', { period: 'last_90_days' })).rejects.toBeInstanceOf(
      PermissionError,
    );
  });

  it('answers an empty report when nothing was found, which reveals nothing', async () => {
    const { portfolio } = await service({
      incidents: [BATCH],
      site: { roles: [], jiraAdmin: false },
    });
    const view = await portfolio.get('acc-lee', { period: 'last_30_days' });
    expect(view.incidents.map((i) => i.issueKey)).toEqual([]);
  });
});
