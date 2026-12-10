import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { COPY, type PlatformContext } from '@clockwork/ui-shared';
import { createFakePlatform, renderWithPlatform, WALLS } from '@clockwork/ui-shared/testing';
import type { WallView } from '@clockwork/shared';
import { describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { PAGES_COPY } from './copy';

const C = PAGES_COPY;
// The fixtures were evaluated at 04:50 UTC on 14 Nov 2026.
const NOW = Date.UTC(2026, 10, 14, 4, 50);
const GLOBAL: Partial<PlatformContext> = { moduleType: 'jira:globalPage', accountId: 'acc-daniel' };
const PROJECT: Partial<PlatformContext> = { moduleType: 'jira:projectPage', projectKey: 'INC' };

function open(
  view: WallView | { code: 'NOT_FOUND' },
  context: Partial<PlatformContext> = GLOBAL,
  onNavigate = vi.fn(),
  onOpenPage = vi.fn(),
) {
  const platform = createFakePlatform({
    now: NOW,
    onNavigate,
    onOpenPage,
    handlers: {
      'v1.wall.get': () =>
        'code' in view
          ? {
              ok: false as const,
              error: { code: view.code, message: 'Not found', retryable: false, requestId: 'r' },
            }
          : { ok: true as const, data: view },
    },
  });
  renderWithPlatform(<App />, platform, {
    siteUrl: 'https://northwind.atlassian.net',
    ...context,
  });
  return { onNavigate };
}

const table = (name: string) => screen.findByRole('table', { name });
// The incidents in a table's rows, in order, by their links.
const incidentsIn = (grid: HTMLElement) =>
  within(grid)
    .getAllByRole('row')
    .slice(1)
    .map((row) => within(row).getByRole('link').textContent);

describe('the Obligations wall (DESIGN.md S10, F4.4)', () => {
  it('opens on what needs attention, most urgent first, with a count per view', async () => {
    open(WALLS.demo);
    const grid = await table(C.wall.views.attention);
    expect(screen.getByRole('heading', { name: C.wall.title })).toBeInTheDocument();
    expect(screen.getByText('just now')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Needs attention (4)' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(incidentsIn(grid)).toEqual(['INC-301', 'INC-398', 'INC-420', 'INC-412']);
    expect(within(grid).getByText('Card payments failing at checkout')).toBeInTheDocument();
    // INC-301 and INC-420 each wait on five decisions, collapsed into one row.
    expect(
      within(grid).getAllByText('Decision needed · DORA, GDPR, NIS2, SEC, UK GDPR'),
    ).toHaveLength(2);
    expect(within(grid).getByText('54m left')).toBeInTheDocument();
  });

  it('counts an undecided incident’s backstop down only if notifiable', async () => {
    open(WALLS.demo);
    const grid = await table(C.wall.views.attention);
    const undecided = within(grid).getByRole('link', { name: 'INC-301' }).closest('tr');
    if (!undecided) throw new Error('INC-301 has a row');
    expect(within(undecided).getByText(/^Overdue if notifiable: \d+d \d+h$/)).toBeVisible();
  });

  it('switches to the deadlines due within a day', async () => {
    open(WALLS.demo);
    await table(C.wall.views.attention);
    await userEvent.click(screen.getByRole('tab', { name: 'Due in 24 h (3)' }));
    const grid = await table(C.wall.views.due24h);
    expect(within(grid).getAllByRole('row')).toHaveLength(4);
  });

  it('offers the views as pressed buttons with their counts on compact widths, where five tabs do not fit', async () => {
    open(WALLS.demo);
    await table(C.wall.views.attention);
    // jsdom applies no media queries: the button group the phone shows is in the document too.
    const views = screen.getByRole('group', { name: C.wall.viewChoice });
    expect(within(views).getByRole('button', { name: 'Needs attention (4)' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await userEvent.click(within(views).getByRole('button', { name: 'Due in 24 h (3)' }));
    const grid = await table(C.wall.views.due24h);
    expect(within(grid).getAllByRole('row')).toHaveLength(4);
    expect(screen.getByRole('tab', { name: 'Due in 24 h (3)' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  it('lists the notices saved and still awaiting an approval (F6.2 R6)', async () => {
    open(WALLS.demo);
    await table(C.wall.views.attention);
    await userEvent.click(screen.getByRole('tab', { name: 'Awaiting approval (2)' }));
    const grid = await table(C.wall.views.approval);
    // INC-420 is still undecided, but its drafted notice waits for approval all the same.
    expect(incidentsIn(grid)).toEqual(['INC-420', 'INC-412']);
    expect(
      within(grid).getAllByText(COPY.approval.awaiting('Legal Approver', 2)).length,
    ).toBeGreaterThan(0);
  });

  it('filters by regime and to what I own or decided', async () => {
    open(WALLS.demo);
    await table(C.wall.views.attention);
    await userEvent.click(
      within(screen.getByRole('group', { name: C.filters.regime })).getByRole('button', {
        name: 'GDPR',
      }),
    );
    expect(screen.getByRole('tab', { name: 'Needs attention (2)' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: C.filters.mine }));
    expect(screen.getByRole('button', { name: C.filters.mine })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    // Daniel decided INC-412's GDPR risk, once per legal entity.
    await userEvent.click(screen.getByRole('tab', { name: 'All open (2)' }));
    const grid = await table(C.wall.views.all);
    expect(incidentsIn(grid)).toEqual(['INC-412', 'INC-412']);
    expect(within(grid).getAllByText(/^GDPR · /)).toHaveLength(2);
  });

  it('opens the incident in Jira, and keeps a real link for a new tab', async () => {
    const { onNavigate } = open(WALLS.demo);
    const grid = await table(C.wall.views.attention);
    const link = within(grid).getByRole('link', { name: 'INC-412' });
    expect(link).toHaveAttribute('href', 'https://northwind.atlassian.net/browse/INC-412');
    await userEvent.click(link);
    expect(onNavigate).toHaveBeenCalledWith('/browse/INC-412');
  });

  it('says nothing matches the filters, rather than that nothing is open', async () => {
    open(WALLS.demo);
    await table(C.wall.views.attention);
    await userEvent.click(screen.getByRole('button', { name: C.filters.mine }));
    // A decision row has no owner yet, so none of them is mine.
    await userEvent.click(screen.getByRole('tab', { name: 'Awaiting decision (0)' }));
    expect(screen.getAllByText(C.noMatch.title).length).toBeGreaterThan(0);
    expect(screen.queryByText(C.wall.empty.undecided.title)).not.toBeInTheDocument();
  });

  it('says what each empty view means', async () => {
    open(WALLS.empty);
    expect(await screen.findAllByText(C.wall.empty.attention.title)).not.toHaveLength(0);
  });

  it('says Clockwork is not set up before there is an entity profile, and links to Setup', async () => {
    const onOpenPage = vi.fn();
    open(WALLS.noProfile, GLOBAL, vi.fn(), onOpenPage);
    expect(await screen.findByText(C.notConfigured.title)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: C.openSetup }));
    expect(onOpenPage).toHaveBeenCalledWith('cw-global-page', 'setup');
  });

  it('says when names are unavailable, or the list was cut short', async () => {
    open({ ...WALLS.namesUnavailable, truncated: true });
    expect(await screen.findByText(C.namesUnavailable.title)).toBeInTheDocument();
    expect(screen.getByText(C.truncated.title)).toBeInTheDocument();
  });
});

describe('the project page (DESIGN.md S9, F4.4)', () => {
  it('lists the project’s incidents with their decisions, next deadline and worst state', async () => {
    open(WALLS.project, PROJECT);
    const grid = await table(C.project.title('Incidents'));
    expect(screen.getByRole('heading', { name: C.project.title('Incidents') })).toBeInTheDocument();
    const checkout = within(grid).getByRole('link', { name: 'INC-412' }).closest('tr');
    if (!checkout) throw new Error('INC-412 has a row');
    expect(within(checkout).getByText('DORA: Major ICT-related incident')).toBeInTheDocument();
    expect(within(checkout).getByText('9 obligations')).toBeInTheDocument();
    expect(within(checkout).getByText('54m left')).toBeInTheDocument();
  });

  it('filters incidents by their worst state', async () => {
    open(WALLS.project, PROJECT);
    const grid = await table(C.project.title('Incidents'));
    await userEvent.click(
      within(screen.getByRole('group', { name: C.project.worstFilter.label })).getByRole('button', {
        name: C.project.worstFilter.overdue,
      }),
    );
    expect(within(grid).getAllByRole('row')).toHaveLength(3);
  });

  it('shows what the project still needs to be ready', async () => {
    open(WALLS.projectNotReady, PROJECT);
    const card = await screen.findByRole('article', { name: C.readiness.title });
    expect(within(card).getByText(C.readiness.items.issue_types.missing)).toBeInTheDocument();
    expect(within(card).getByText(C.readiness.items.catalogue.missing)).toBeInTheDocument();
    expect(within(card).getByText(C.readiness.items.profile.ok)).toBeInTheDocument();
    expect(screen.getAllByText(C.project.empty.title).length).toBeGreaterThan(0);
  });

  it('links a project that is not ready to Setup', async () => {
    const onOpenPage = vi.fn();
    open(WALLS.projectNotReady, PROJECT, vi.fn(), onOpenPage);
    const card = await screen.findByRole('article', { name: C.readiness.title });
    await userEvent.click(within(card).getByRole('button', { name: C.openSetup }));
    expect(onOpenPage).toHaveBeenCalledWith('cw-global-page', 'setup');
  });

  it('says so when the caller cannot see the project', async () => {
    open({ code: 'NOT_FOUND' }, PROJECT);
    expect(await screen.findByText(/access/i)).toBeInTheDocument();
  });
});
