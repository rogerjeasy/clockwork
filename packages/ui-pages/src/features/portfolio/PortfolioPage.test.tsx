import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ErrorCode, PortfolioView } from '@clockwork/shared';
import { COPY } from '@clockwork/ui-shared';
import { createFakePlatform, PORTFOLIO, renderWithPlatform } from '@clockwork/ui-shared/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../App';
import { PORTFOLIO_COPY } from '../../copy';

const C = PORTFOLIO_COPY;
const NOW = Date.UTC(2026, 10, 14, 10, 0);

function open(answer: PortfolioView | ErrorCode, timezone = 'Europe/Dublin') {
  const get = vi.fn(() =>
    typeof answer === 'string'
      ? {
          ok: false as const,
          error: { code: answer, message: 'Jira is unavailable.', retryable: true, requestId: 'r' },
        }
      : { ok: true as const, data: answer },
  );
  const platform = createFakePlatform({
    now: NOW,
    route: 'portfolio',
    handlers: { 'v1.portfolio.get': get },
  });
  renderWithPlatform(<App />, platform, {
    moduleType: 'jira:globalPage',
    timezone,
    siteUrl: 'https://northwind.atlassian.net',
  });
  return { get };
}

const table = () => screen.findByRole('table');
const keysIn = (grid: HTMLElement) =>
  within(grid)
    .getAllByRole('row')
    .slice(1)
    .map((row) => within(row).getAllByRole('link')[0]?.textContent);

describe('the Portfolio (F11)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('reports the last 90 days in the caller’s zone, saying what it left out and what is demo', async () => {
    const { get } = open(PORTFOLIO.demo);
    expect(await table()).toBeInTheDocument();
    expect(get).toHaveBeenCalledWith({ period: 'last_90_days', zone: 'Europe/Dublin' });
    expect(screen.getByRole('heading', { name: C.title, level: 1 })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Last 90 days' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(
      screen.getByText(C.covers(4, '2026-08-16', '2026-11-14', 'Europe/Dublin')),
    ).toBeInTheDocument();
    expect(screen.getByText(C.drills(1))).toBeInTheDocument();
    expect(screen.getByText(C.demo(1))).toBeInTheDocument();
    expect(screen.getByText('3 of 4')).toBeInTheDocument();
    expect(screen.getByText('1 of 2 on time')).toBeInTheDocument();
    expect(screen.getByText(C.regimes.meter('DORA', 2, 4))).toBeInTheDocument();
    expect(screen.getAllByText(C.table.demo).length).toBeGreaterThan(0);
    expect(screen.getByText(COPY.disclaimer)).toBeInTheDocument();
  });

  it('drills from a figure down to the incidents behind it, and back', async () => {
    open(PORTFOLIO.demo);
    expect(keysIn(await table())).toEqual(['INC-412', 'INC-398', 'INC-301', 'INC-288']);
    const late = screen.getByRole('button', {
      name: C.show(1),
      description: C.tiles.unapproved.label,
    });
    await userEvent.click(late);
    expect(late).toHaveAttribute('aria-pressed', 'true');
    expect(
      screen.getByRole('heading', { name: C.showing(C.tiles.unapproved.label) }),
    ).toBeInTheDocument();
    expect(keysIn(screen.getByRole('table'))).toEqual(['INC-398']);
    await userEvent.click(screen.getByRole('button', { name: C.show(2), description: 'DORA' }));
    expect(keysIn(screen.getByRole('table'))).toEqual(['INC-412', 'INC-398']);
    await userEvent.click(screen.getByRole('button', { name: C.showAll }));
    expect(keysIn(screen.getByRole('table'))).toHaveLength(4);
  });

  it('asks again for another period', async () => {
    const { get } = open(PORTFOLIO.demo, 'Not/AZone');
    await table();
    expect(get).toHaveBeenLastCalledWith({ period: 'last_90_days' });
    await userEvent.click(screen.getByRole('button', { name: 'Last quarter' }));
    expect(get).toHaveBeenLastCalledWith({ period: 'previous_quarter' });
  });

  it('exports the report as CSV and JSON for the board pack', async () => {
    const names: string[] = [];
    const types: string[] = [];
    URL.createObjectURL = vi.fn((blob: Blob) => {
      types.push(blob.type);
      return 'blob:portfolio';
    });
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      names.push(this.download);
    });
    open(PORTFOLIO.demo);
    await table();
    await userEvent.click(screen.getByRole('button', { name: C.export.csv }));
    await userEvent.click(screen.getByRole('button', { name: C.export.json }));
    expect(names).toEqual([
      'clockwork-portfolio-2026-08-16-to-2026-11-14.csv',
      'clockwork-portfolio-2026-08-16-to-2026-11-14.json',
    ]);
    expect(types).toEqual(['text/csv;charset=utf-8', 'application/json']);
  });

  it('narrows to the caller’s projects and warns when the period holds more than it counts', async () => {
    open({ ...PORTFOLIO.projects, truncated: true });
    await table();
    expect(screen.getByText(C.scopeProjects)).toBeInTheDocument();
    expect(screen.getByText(C.truncated.title)).toBeInTheDocument();
  });

  it('says plainly when a period has nothing to report', async () => {
    open(PORTFOLIO.empty);
    expect(await screen.findByText(C.empty.title)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: C.export.csv })).not.toBeInTheDocument();
  });

  it('shows an incident that was never notifiable without inventing figures', async () => {
    open(PORTFOLIO.quiet);
    await table();
    expect(screen.getByText(C.tiles.firstNotice.none)).toBeInTheDocument();
    expect(screen.getByText(C.tiles.approval.none)).toBeInTheDocument();
    expect(screen.getByText(C.regimes.none)).toBeInTheDocument();
  });

  it('explains a site that is not set up', async () => {
    open(PORTFOLIO.noProfile);
    expect(await screen.findByText(C.notConfigured.title)).toBeInTheDocument();
  });

  it('names the roles that may see the portfolio', async () => {
    open('PERMISSION');
    expect(await screen.findByText(C.noAccess)).toBeInTheDocument();
  });

  it('waits calmly while Jira cannot be read, trying again on its own', async () => {
    open('UPSTREAM_UNAVAILABLE');
    expect(await screen.findByText('Jira is unavailable.')).toBeInTheDocument();
    expect(screen.getByText(COPY.retrying)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: COPY.retry })).toBeNull();
  });

  it('offers a retry when the report fails in a way waiting will not mend', async () => {
    open('INTERNAL');
    expect(await screen.findByText('Jira is unavailable.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: COPY.retry })).toBeInTheDocument();
  });
});
