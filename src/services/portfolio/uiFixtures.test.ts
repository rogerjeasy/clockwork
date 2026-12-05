import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { PortfolioView, Role } from '@clockwork/shared';
import { describe, expect, it } from 'vitest';
import { BUILTIN_REGIMES, DEMO_PROFILE } from '../../domain/rules/builtin';
import type { TrackedIncident } from '../../ports/jira';
import { createMemoryProfileStore } from '../../testing/fakes';
import { BATCH, fakeHistory, PORTFOLIO_NOW, portfolioStore } from '../../testing/portfolioFixtures';
import { createPortfolioService } from './portfolioService';

// The portfolios the pages' UI tests and the preview render, produced by the
// real service and engine. Regenerate with UPDATE_UI_FIXTURES=1 after an
// intentional change.

const FILE = fileURLToPath(
  new URL('../../../packages/ui-shared/src/testing/fixtures/portfolio.json', import.meta.url),
);

async function portfolio(
  options: {
    incidents?: readonly TrackedIncident[];
    capped?: boolean;
    profile?: boolean;
    site?: readonly Role[];
    perProject?: Readonly<Record<string, readonly Role[]>>;
  } = {},
): Promise<PortfolioView> {
  const service = createPortfolioService({
    history: fakeHistory(options.incidents, options.capped),
    incidents: await portfolioStore(),
    profiles: createMemoryProfileStore(options.profile === false ? null : DEMO_PROFILE),
    access: {
      forSite: () =>
        Promise.resolve({ roles: [...(options.site ?? ['executive'])], jiraAdmin: false }),
      forProject: ({ projectKey }) =>
        Promise.resolve({
          roles: [...(options.perProject?.[projectKey] ?? [])],
          source: 'mapped',
          jiraAdmin: false,
          canEditIssues: false,
        }),
    },
    regimes: BUILTIN_REGIMES,
    now: () => PORTFOLIO_NOW,
  });
  return service.get('acc-ana', { period: 'last_90_days', zone: 'Europe/Dublin' });
}

async function generate(): Promise<Record<string, PortfolioView>> {
  return {
    demo: await portfolio(),
    projects: await portfolio({ site: [], perProject: { INC: ['auditor'] } }),
    truncated: await portfolio({ capped: true }),
    quiet: await portfolio({ incidents: [BATCH] }),
    empty: await portfolio({ incidents: [] }),
    noProfile: await portfolio({ profile: false }),
  };
}

describe('UI portfolio fixtures', () => {
  it('match what the service produces', async () => {
    const generated = `${JSON.stringify(await generate(), null, 2)}\n`;
    if (process.env['UPDATE_UI_FIXTURES'] === '1') writeFileSync(FILE, generated);
    expect(readFileSync(FILE, 'utf8')).toBe(generated);
  });
});
