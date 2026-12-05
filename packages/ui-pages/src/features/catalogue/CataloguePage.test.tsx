import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { OutputOf } from '@clockwork/shared';
import {
  createFakePlatform,
  renderWithPlatform,
  SETTINGS,
  type FakeHandlers,
} from '@clockwork/ui-shared/testing';
import { describe, expect, it, vi } from 'vitest';
import { App } from '../../App';
import { CATALOGUE_COPY } from '../../copy';

const C = CATALOGUE_COPY;
const ok = <T,>(data: T) => ({ ok: true as const, data });

function open(view: OutputOf<'v1.catalogue.get'>, handlers: FakeHandlers = {}) {
  const platform = createFakePlatform({
    route: 'catalogue',
    handlers: {
      'v1.catalogue.get': () => ok(view),
      'v1.catalogue.organizations': () => ok(SETTINGS.catalogue.organizations),
      'v1.catalogue.history': () => ok(SETTINGS.catalogue.history),
      ...handlers,
    },
  });
  renderWithPlatform(<App />, platform, { moduleType: 'jira:globalPage', timezone: 'UTC' });
}

/** An item's Edit button in the table; below 480 px the same rows also render as cards. */
async function editIn(table: string, name: string) {
  const grid = await screen.findByRole('table', { name: table });
  await userEvent.click(within(grid).getByRole('button', { name: C.editLabel(name) }));
}

async function choose(label: string, text: string) {
  const input = screen.getByLabelText(label);
  await userEvent.click(input);
  await userEvent.type(input, text);
  await userEvent.keyboard('{Enter}');
}

describe('the Services and customers page (F1.2)', () => {
  it('lists the services, customers and contracts, with counts', async () => {
    open(SETTINGS.catalogue.demo);
    const services = await screen.findByRole('table', { name: C.columns.service });
    expect(within(services).getByText('auth-gateway')).toBeVisible();
    expect(screen.getByRole('tab', { name: C.tabs.services(4) })).toBeVisible();
    await userEvent.click(screen.getByRole('tab', { name: C.tabs.contracts(3) }));
    const contracts = await screen.findByRole('table', { name: C.columns.contract });
    expect(within(contracts).getByText('Acme Ltd · MSA §12.3')).toBeVisible();
    expect(within(contracts).getAllByText(C.hours(24)).length).toBeGreaterThan(0);
    expect(screen.getByText(C.neverChanged)).toBeVisible();
  });

  it('lets responders read it, but not change it', async () => {
    open(SETTINGS.catalogue.readOnly);
    expect(await screen.findByText(C.readOnly)).toBeVisible();
    expect(screen.queryByRole('button', { name: C.add.service })).toBeNull();
    expect(screen.queryByRole('button', { name: C.editLabel('auth-gateway') })).toBeNull();
  });

  it('adds a customer linked to its JSM organisation', async () => {
    const change = vi.fn(() => ok(SETTINGS.catalogue.changed));
    open(SETTINGS.catalogue.none, { 'v1.catalogue.change': change });
    await userEvent.click(await screen.findByRole('tab', { name: C.tabs.customers(0) }));
    await userEvent.click(screen.getByRole('button', { name: C.add.customer }));
    await userEvent.click(await screen.findByRole('button', { name: C.form.save }));
    expect(screen.getByText(C.form.required)).toBeVisible();
    expect(change).not.toHaveBeenCalled();
    await userEvent.type(screen.getByLabelText(C.form.name), 'Initech Ireland Ltd');
    await choose(C.form.country, 'Irel');
    await choose(C.form.organization, 'Initech');
    await userEvent.click(screen.getByRole('button', { name: C.form.save }));
    expect(change).toHaveBeenCalledWith(
      expect.objectContaining({
        expectedVersion: 0,
        change: {
          kind: 'customer.upsert',
          customer: {
            id: 'initech-ireland-ltd',
            name: 'Initech Ireland Ltd',
            country: 'IE',
            orgId: '11',
          },
        },
      }),
    );
    expect(await screen.findByText(C.saved)).toBeVisible();
  });

  it('offers no contract to add before there is a customer', async () => {
    open(SETTINGS.catalogue.none);
    await userEvent.click(await screen.findByRole('tab', { name: C.tabs.contracts(0) }));
    expect(screen.getByText(C.empties.contracts)).toBeVisible();
    expect(screen.queryByRole('button', { name: C.add.contract })).toBeNull();
  });

  it('changes a service in place', async () => {
    const change = vi.fn(() => ok(SETTINGS.catalogue.changed));
    open(SETTINGS.catalogue.demo, { 'v1.catalogue.change': change });
    await editIn(C.columns.service, 'card-vault');
    await userEvent.click(
      await screen.findByRole('checkbox', { name: 'Authentication credentials' }),
    );
    await userEvent.click(screen.getByRole('button', { name: C.form.save }));
    expect(change).toHaveBeenCalledWith(
      expect.objectContaining({
        change: {
          kind: 'service.upsert',
          service: expect.objectContaining({
            id: 'card-vault',
            dataCategories: expect.arrayContaining(['authentication']) as unknown,
          }) as unknown,
        },
      }),
    );
    // The list comes back with the saved view.
    expect(await screen.findByText(C.saved)).toBeVisible();
    expect(await screen.findByRole('table', { name: C.columns.service })).toBeVisible();
  });

  it('says what removing a customer does, and refuses while a contract names it', async () => {
    const change = vi.fn(() => ok(SETTINGS.catalogue.changed));
    open(SETTINGS.catalogue.demo, { 'v1.catalogue.change': change });
    await userEvent.click(await screen.findByRole('tab', { name: C.tabs.customers(12) }));
    await editIn(C.columns.customer, 'Acme Ltd');
    await userEvent.click(await screen.findByRole('button', { name: C.form.remove.customer }));
    expect(screen.getByText(C.form.customerHasContracts(1))).toBeVisible();
    expect(screen.queryByRole('button', { name: C.form.confirm })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: C.form.cancel }));
    await editIn(C.columns.customer, 'Liffey Outfitters Ltd');
    await userEvent.click(await screen.findByRole('button', { name: C.form.remove.customer }));
    expect(screen.getByText(/also leaves the/)).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: C.form.confirm }));
    expect(change).toHaveBeenCalledWith(
      expect.objectContaining({ change: { kind: 'customer.remove', id: 'liffey' } }),
    );
    expect(await screen.findByText(C.removed)).toBeVisible();
  });

  it('shows why the server refused a change, and keeps the form', async () => {
    open(SETTINGS.catalogue.demo, {
      'v1.catalogue.change': () => ({
        ok: false as const,
        error: {
          code: 'VALIDATION',
          message: 'Nothing changed.',
          retryable: false,
          requestId: 'r',
        },
      }),
    });
    await editIn(C.columns.service, 'card-vault');
    await userEvent.click(await screen.findByRole('button', { name: C.form.save }));
    expect(await screen.findByText('Nothing changed.')).toBeVisible();
    expect(screen.getByLabelText(C.form.name)).toBeVisible();
  });

  it('shows who changed it and what changed', async () => {
    open(SETTINGS.catalogue.changed);
    expect(await screen.findByText(/^Last changed by Ana Ferreira/)).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: C.history }));
    expect(await screen.findByText(C.historyList.version(1))).toBeVisible();
    expect(
      screen.getByText(C.historyList.change.added('Customer', 'Initech Ireland Ltd')),
    ).toBeVisible();
    expect(screen.getByText(C.historyList.legacy)).toBeVisible();
  });

  it('says who can describe services when nothing is described yet', async () => {
    open({ ...SETTINGS.catalogue.none, canEdit: false });
    expect(await screen.findByText(C.empty.title)).toBeVisible();
  });

  it('offers to reload after a refusal, closing the form', async () => {
    const get = vi.fn(() => ok(SETTINGS.catalogue.demo));
    open(SETTINGS.catalogue.demo, {
      'v1.catalogue.get': get,
      'v1.catalogue.change': () => ({
        ok: false as const,
        error: {
          code: 'RULE',
          message: 'Someone changed this setting.',
          retryable: false,
          requestId: 'r',
        },
      }),
    });
    await editIn(C.columns.service, 'card-vault');
    await userEvent.click(await screen.findByRole('button', { name: C.form.save }));
    await userEvent.click(await screen.findByRole('button', { name: C.form.reload }));
    expect(get).toHaveBeenCalledTimes(2);
    expect(screen.queryByLabelText(C.form.name)).toBeNull();
  });

  it('moves focus to the form it opens, and closes it when another tab is chosen', async () => {
    open(SETTINGS.catalogue.demo);
    await editIn(C.columns.service, 'card-vault');
    const heading = await screen.findByRole('heading', { name: C.form.titleEdit('card-vault') });
    expect(heading.parentElement).toHaveFocus();
    await userEvent.click(screen.getByRole('tab', { name: C.tabs.customers(12) }));
    await userEvent.click(screen.getByRole('tab', { name: C.tabs.services(4) }));
    expect(screen.queryByLabelText(C.form.name)).toBeNull();
    expect(screen.getByRole('button', { name: C.add.service })).toBeVisible();
  });

  it('keeps showing a customer’s linked organisation when Jira does not list it', async () => {
    open(SETTINGS.catalogue.changed, {
      'v1.catalogue.organizations': () => ({
        ok: false as const,
        error: { code: 'UPSTREAM_UNAVAILABLE', message: 'No', retryable: false, requestId: 'r' },
      }),
    });
    await userEvent.click(await screen.findByRole('tab', { name: C.tabs.customers(13) }));
    await editIn(C.columns.customer, 'Initech Ireland Ltd');
    const form = await screen.findByRole('article', {
      name: C.form.titleEdit('Initech Ireland Ltd'),
    });
    expect(within(form).getByText('#11')).toBeVisible();
    expect(screen.getByText(C.form.organizationsUnavailable)).toBeVisible();
  });

  it('keeps a saved clause with its customer', async () => {
    open(SETTINGS.catalogue.demo);
    await userEvent.click(await screen.findByRole('tab', { name: C.tabs.contracts(3) }));
    await editIn(C.columns.contract, 'Acme Ltd · MSA §12.3');
    expect(await screen.findByText(C.form.customerFixed)).toBeVisible();
  });
});
