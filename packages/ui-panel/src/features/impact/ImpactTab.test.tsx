import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ImpactView, InputOf } from '@clockwork/shared';
import { COPY } from '@clockwork/ui-shared';
import { BOARDS, IMPACTS, type FakeHandlers } from '@clockwork/ui-shared/testing';
import { describe, expect, it, vi } from 'vitest';
import { IMPACT_COPY, PANEL_COPY } from '../../copy';
import { showPanel } from '../../testing/showPanel';

const C = IMPACT_COPY;

async function openImpact(view: ImpactView, handlers: FakeHandlers = {}) {
  const shown = showPanel(BOARDS.decided, {
    'v1.impact.get': () => ({ ok: true, data: view }),
    ...handlers,
  });
  await userEvent.click(await screen.findByRole('tab', { name: PANEL_COPY.tabs.impact }));
  return shown;
}

describe('issue panel: tabs', () => {
  it('opens on the Clocks tab and keeps the summary strip above both tabs', async () => {
    showPanel(BOARDS.decided);
    expect(await screen.findByRole('tab', { name: PANEL_COPY.tabs.clocks })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await userEvent.click(screen.getByRole('tab', { name: PANEL_COPY.tabs.impact }));
    expect(screen.getByRole('region', { name: PANEL_COPY.strip.region })).toBeInTheDocument();
  });
});

describe('issue panel: the Impact tab (DESIGN.md S4)', () => {
  it('summarises whom the incident may oblige us to notify, each statement with its source', async () => {
    await openImpact(IMPACTS.demo);
    const summary = await screen.findByRole('region', { name: C.summary });
    expect(
      within(summary).getByText(
        '12 customer organisations in 6 countries, 5 of them EU member states',
      ),
    ).toBeInTheDocument();
    expect(
      within(summary).getByText(
        C.source.label('recorded by Tomasz Nowak, 2026-11-14 02:20 CET (01:20 UTC)'),
      ),
    ).toBeInTheDocument();
    expect(
      within(summary).getByText(
        'Regulators in scope: CBI (DORA), DPC (GDPR), ICO (UK GDPR), NCSC-IE (NIS2), SEC',
      ),
    ).toBeInTheDocument();
  });

  it('maps each service to its customers, with their countries and notice clauses', async () => {
    await openImpact(IMPACTS.gaps);
    const map = await screen.findByRole('region', { name: C.map.label });
    await userEvent.click(
      within(map).getByRole('button', { name: C.map.customersOf(11, 'auth-gateway') }),
    );
    expect(
      within(map).getByRole('button', { name: C.map.customersOf(11, 'auth-gateway') }),
    ).toHaveAttribute('aria-expanded', 'true');
    expect(within(map).getByText('Acme Ltd')).toBeInTheDocument();
    expect(within(map).getAllByText('Germany').length).toBeGreaterThan(0);
    expect(within(map).getAllByText(C.map.notice(24)).length).toBeGreaterThan(0);
    // A customer named on the incident but using no affected service has its own branch.
    expect(within(map).getByText(C.map.named)).toBeInTheDocument();
    expect(within(map).getByText('Initech Ireland Ltd')).toBeInTheDocument();
    // The listed parent is in scope through its subsidiaries.
    expect(within(map).getByText('Northwind Holdings Inc.')).toBeInTheDocument();
  });

  it('shows what is missing and what to do about it', async () => {
    await openImpact(IMPACTS.gaps);
    expect(await screen.findByText(C.gaps.title)).toBeInTheDocument();
    expect(
      screen.getByText(
        'Initech Ireland Ltd is named on the incident but not in Clockwork’s catalogue: its country and contracts are unknown.',
      ),
    ).toBeInTheDocument();
  });

  it('keeps the services path when the Organizations field cannot be read, in a degraded banner', async () => {
    await openImpact(IMPACTS.organizationsUnavailable);
    expect(await screen.findByText(C.degraded.organizationsTitle)).toBeInTheDocument();
    expect(screen.getByText(C.gaps.organizations_unreadable)).toBeInTheDocument();
    expect(screen.queryByText(C.gaps.title)).toBeNull();
    expect(screen.getByRole('region', { name: C.map.label })).toBeInTheDocument();
  });

  it('asks why when the record holds a service the catalogue no longer has', async () => {
    const impact = IMPACTS.demo.impact;
    if (!impact) throw new Error('the demo has an impact');
    const view = {
      ...IMPACTS.demo,
      impact: {
        ...impact,
        gaps: [{ kind: 'unknown_service' as const, serviceId: 'legacy-api', name: 'Legacy API' }],
      },
    };
    await openImpact(view);
    await userEvent.click(await screen.findByRole('button', { name: C.edit }));
    const dialog = await screen.findByRole('form', { name: C.dialog.title });
    expect(within(dialog).getByLabelText(C.dialog.reason)).toBeInTheDocument();
    expect(within(dialog).getByText('Legacy API')).toBeInTheDocument();
  });

  it('says when a refresh failed and keeps the impact shown', async () => {
    let calls = 0;
    await openImpact(IMPACTS.demo, {
      'v1.impact.get': () =>
        (calls += 1) === 1
          ? { ok: true, data: IMPACTS.demo }
          : {
              ok: false,
              error: {
                code: 'RATE_LIMITED',
                message: 'Jira is busy.',
                retryable: true,
                requestId: 'r2',
              },
            },
    });
    await userEvent.click(await screen.findByRole('button', { name: C.refresh }));
    expect(await screen.findByText('Jira is busy.')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: C.summary })).toBeInTheDocument();
  });

  it('records the affected services in a dialog, asking why when one is removed', async () => {
    const setServices = vi.fn((payload: unknown) => {
      const { serviceIds } = payload as InputOf<'v1.impact.setServices'>;
      expect(serviceIds).toEqual(['auth-gateway']);
      return { ok: true as const, data: IMPACTS.demo };
    });
    const { opened } = await openImpact(IMPACTS.demo, { 'v1.impact.setServices': setServices });
    await userEvent.click(await screen.findByRole('button', { name: C.edit }));
    expect(opened.at(-1)?.size).toBe('medium');
    const dialog = await screen.findByRole('form', { name: C.dialog.title });
    await userEvent.click(within(dialog).getByRole('checkbox', { name: /card-vault/ }));
    const confirm = within(dialog).getByRole('button', { name: C.dialog.confirm });
    expect(confirm).toBeDisabled();
    await userEvent.type(within(dialog).getByLabelText(C.dialog.reason), 'Vault was healthy');
    await userEvent.click(confirm);
    expect(setServices).toHaveBeenCalledOnce();
    expect(await screen.findByText(PANEL_COPY.done.services)).toBeInTheDocument();
  });

  it('filters the services in the dialog', async () => {
    await openImpact(IMPACTS.nothingRecorded);
    await userEvent.click(await screen.findByRole('button', { name: C.edit }));
    const dialog = await screen.findByRole('form', { name: C.dialog.title });
    await userEvent.type(within(dialog).getByLabelText(C.dialog.filter), 'vault');
    expect(within(dialog).getAllByRole('checkbox')).toHaveLength(1);
    await userEvent.type(within(dialog).getByLabelText(C.dialog.filter), 'zzz');
    expect(within(dialog).getByText(C.dialog.none)).toBeInTheDocument();
  });

  it('tracks a contract clause as an obligation, pre-filled from the clause', async () => {
    const addManual = vi.fn((payload: unknown) => {
      expect(payload).toMatchObject({
        label: 'Customer notice · SLA §4.2',
        counterpart: 'Grachten Fietsen BV',
        dueAt: '2026-11-15T01:12:00.000Z',
        contractId: 'grachten-sla',
      });
      return { ok: true as const, data: BOARDS.decided };
    });
    await openImpact(IMPACTS.demo, { 'v1.obligations.addManual': addManual });
    await userEvent.click(await screen.findByRole('tab', { name: C.details.contracts }));
    const grachten = screen.getByRole('article', { name: /Grachten Fietsen BV/ });
    await userEvent.click(within(grachten).getByRole('button', { name: C.contract.track }));
    const dialog = await screen.findByRole('form', { name: PANEL_COPY.dialog.manual.title });
    await userEvent.click(
      within(dialog).getByRole('button', { name: PANEL_COPY.dialog.manual.confirm }),
    );
    expect(addManual).toHaveBeenCalledOnce();
  });

  it('says a clause is already tracked instead of offering it twice', async () => {
    await openImpact(IMPACTS.demo);
    await userEvent.click(await screen.findByRole('tab', { name: C.details.contracts }));
    const acme = screen.getByRole('article', { name: /Acme Ltd/ });
    expect(within(acme).getByText(C.contract.tracked)).toBeInTheDocument();
    expect(within(acme).queryByRole('button', { name: C.contract.track })).toBeNull();
  });

  it('offers no edits to someone who cannot edit the incident', async () => {
    await openImpact(IMPACTS.readOnly);
    await screen.findByRole('region', { name: C.summary });
    expect(screen.queryByRole('button', { name: C.edit })).toBeNull();
    await userEvent.click(screen.getByRole('tab', { name: C.details.contracts }));
    expect(screen.queryByRole('button', { name: C.contract.track })).toBeNull();
  });

  it('offers a Jira admin the demo when the site has not described its services', async () => {
    const loadDemo = vi.fn(() => ({
      ok: true as const,
      data: { ...IMPACTS.demo, seed: { organizations: 'linked' as const } },
    }));
    await openImpact(IMPACTS.emptyCatalogueAdmin, { 'v1.impact.loadDemo': loadDemo });
    await userEvent.click(await screen.findByRole('button', { name: PANEL_COPY.demo.load }));
    expect(await screen.findByText(PANEL_COPY.done.demo.linked)).toBeInTheDocument();
    expect(screen.getByRole('region', { name: C.summary })).toBeInTheDocument();
  });

  it('says when demo customers could not become JSM organisations', async () => {
    await openImpact(IMPACTS.emptyCatalogueAdmin, {
      'v1.impact.loadDemo': () => ({
        ok: true,
        data: { ...IMPACTS.demo, seed: { organizations: 'not_permitted' } },
      }),
    });
    await userEvent.click(await screen.findByRole('button', { name: PANEL_COPY.demo.load }));
    expect(await screen.findByText(PANEL_COPY.done.demo.not_permitted)).toBeInTheDocument();
  });

  it('tells everyone else who can describe the services', async () => {
    await openImpact(IMPACTS.emptyCatalogueViewer);
    expect(await screen.findByText(C.empty.catalogueOther)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: PANEL_COPY.demo.load })).toBeNull();
  });

  it('shows an error with a retry, then the impact', async () => {
    let calls = 0;
    await openImpact(IMPACTS.demo, {
      'v1.impact.get': () =>
        (calls += 1) === 1
          ? {
              ok: false,
              error: {
                // Not an upstream outage, which the tab would wait out on its own first.
                code: 'INTERNAL',
                message: 'Jira did not answer.',
                retryable: true,
                requestId: 'r1',
              },
            }
          : { ok: true, data: IMPACTS.demo },
    });
    await userEvent.click(await screen.findByRole('button', { name: COPY.retry }));
    expect(await screen.findByRole('region', { name: C.summary })).toBeInTheDocument();
  });

  it('refreshes on request', async () => {
    const get = vi.fn(() => ({ ok: true as const, data: IMPACTS.demo }));
    await openImpact(IMPACTS.demo, { 'v1.impact.get': get });
    await userEvent.click(await screen.findByRole('button', { name: C.refresh }));
    await screen.findByRole('region', { name: C.summary });
    expect(get).toHaveBeenCalledTimes(2);
  });
});
