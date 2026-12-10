import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { OutputOf } from '@clockwork/shared';
import { COPY } from '@clockwork/ui-shared';
import {
  createFakePlatform,
  readsAs,
  renderWithPlatform,
  SETTINGS,
  type FakeHandlers,
} from '@clockwork/ui-shared/testing';
import { describe, expect, it, vi } from 'vitest';
import { App } from '../../App';
import { SETTINGS_COPY } from '../../copy';

const C = SETTINGS_COPY;
const ok = <T,>(data: T) => ({ ok: true as const, data });

function open(
  options: {
    setup?: OutputOf<'v2.setup.get'>;
    roles?: OutputOf<'v2.roles.get'>;
    handlers?: FakeHandlers;
    denied?: boolean;
    /** The admin page Manage apps opens, or the global page's Setup subpage. */
    where?: 'admin' | 'global';
  } = {},
) {
  const onOpenPage = vi.fn();
  const global = options.where === 'global';
  const denied = {
    ok: false as const,
    error: { code: 'PERMISSION' as const, message: 'No', retryable: false, requestId: 'r' },
  };
  const platform = createFakePlatform({
    onOpenPage,
    ...(global && { route: 'setup' }),
    handlers: {
      'v2.setup.get': () =>
        options.denied === true ? denied : ok(options.setup ?? SETTINGS.setup.fresh),
      'v2.roles.get': () =>
        options.denied === true ? denied : ok(options.roles ?? SETTINGS.roles.bootstrap),
      'v1.roles.searchPrincipals': () => ok(SETTINGS.principals),
      ...options.handlers,
    },
  });
  renderWithPlatform(<App />, platform, {
    moduleType: global ? 'jira:globalPage' : 'jira:adminPage',
    timezone: 'UTC',
  });
  return { onOpenPage };
}

// Jira no longer lists app admin pages in its settings, so Setup is also a
// subpage of the global page: Apps › Clockwork › Setup (F1.1 P1).
describe('Setup on the global page', () => {
  it('gives a Jira admin the same Setup and Roles tabs as the admin page', async () => {
    open({ where: 'global' });
    expect(await screen.findByText(C.setup.profile.missing)).toBeVisible();
    expect(screen.getByRole('heading', { name: C.admin.title, level: 1 })).toBeVisible();
    await userEvent.click(screen.getByRole('tab', { name: C.admin.tabs.roles }));
    expect(await screen.findByRole('article', { name: 'Legal Approver' })).toBeVisible();
  });

  it('tells everyone else that a Jira admin sets Clockwork up', async () => {
    open({ where: 'global', denied: true });
    expect(await screen.findByText(COPY.noAccess.title)).toBeVisible();
    expect(screen.getByText(C.admin.noAccess)).toBeVisible();
    await userEvent.click(screen.getByRole('tab', { name: C.admin.tabs.roles }));
    expect(await screen.findByText(C.admin.noAccess)).toBeVisible();
  });
});

describe('the Setup tab (F1.1 P10, DESIGN.md S11)', () => {
  it('says what a fresh site lacks, each with where to fix it', async () => {
    const { onOpenPage } = open();
    expect(await screen.findByText(C.setup.profile.missing)).toBeVisible();
    expect(screen.getByRole('heading', { name: C.admin.title, level: 1 })).toBeVisible();
    expect(
      screen.getByText(C.setup.roles.bootstrap(['Compliance Owner', 'Legal Approver', 'DPO'])),
    ).toBeVisible();
    expect(screen.getByText(C.setup.catalogue.missing)).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: C.setup.profile.open }));
    expect(onOpenPage).toHaveBeenCalledWith('cw-global-page', 'profile');
    await userEvent.click(screen.getByRole('button', { name: C.setup.catalogue.open }));
    expect(onOpenPage).toHaveBeenLastCalledWith('cw-global-page', 'catalogue');
    await userEvent.click(screen.getByRole('button', { name: C.setup.rules.open }));
    expect(onOpenPage).toHaveBeenLastCalledWith('cw-global-page', 'regimes');
  });

  it('reads a catalogue a demo removal emptied as not described', async () => {
    const demo = SETTINGS.setup.demo;
    open({ setup: { ...demo, catalogue: { services: 0, customers: 0 } } });
    expect(await screen.findByText(C.setup.catalogue.missing)).toBeVisible();
    expect(screen.queryByText(C.setup.catalogue.ready(0, 0))).toBeNull();
  });

  it('reads the demo as ready, with the regimes it starts and the rule library', async () => {
    open({ setup: SETTINGS.setup.demo });
    expect(
      await screen.findByText(C.setup.profile.ready(3, ['DORA', 'GDPR', 'UK GDPR', 'NIS2', 'SEC'])),
    ).toBeVisible();
    const rules = screen.getByRole('table', { name: C.setup.rules.title });
    expect(within(rules).getByText('FCA/PRA')).toBeVisible();
    expect(within(rules).getByText(readsAs(C.setup.rules.since('2027-03-18')))).toBeVisible();
  });

  it('explains how to add the workflow guard to the incident workflow (F11)', async () => {
    open({ setup: SETTINGS.setup.demo });
    const steps = await screen.findByRole('list', { name: C.setup.guard.stepsLabel });
    expect(within(steps).getAllByRole('listitem')).toHaveLength(C.setup.guard.steps.length);
    expect(screen.getByRole('heading', { name: C.setup.guard.title })).toBeVisible();
    expect(screen.getByText(C.setup.guard.behaviour)).toBeVisible();
  });

  it('counts the regulators still to name', async () => {
    open({ setup: SETTINGS.setup.mapped });
    expect(await screen.findByText(C.setup.profile.incomplete(1))).toBeVisible();
    // DPO is still unmapped, so project administrators still act for it.
    expect(screen.getByText(C.setup.roles.bootstrap(['DPO']))).toBeVisible();
  });

  it('opens the Roles tab from the checklist', async () => {
    open();
    await userEvent.click(await screen.findByRole('button', { name: C.setup.roles.open }));
    expect(await screen.findByText(C.roles.intro)).toBeVisible();
  });

  it('tells someone who is not a Jira admin that the page is not theirs', async () => {
    open({ denied: true });
    expect(await screen.findByText(COPY.noAccess.title)).toBeVisible();
  });
});

describe('the Setup tab: the Confluence record (F7 C9)', () => {
  const record = (overrides: Partial<NonNullable<OutputOf<'v2.setup.get'>['record']>>) => ({
    ...SETTINGS.setup.demo,
    record: { status: 'ready' as const, space: null, projectRolesOnly: false, ...overrides },
  });
  const space = {
    key: 'CWRR',
    url: 'https://x.atlassian.net/wiki/spaces/CWRR',
    managedAccess: true,
  };

  it('says how to connect Confluence when Clockwork cannot reach it', async () => {
    open({ setup: record({ status: 'not_connected' }) });
    expect(await screen.findByText(C.setup.record.notConnected)).toBeVisible();
    expect(screen.queryByRole('button', { name: C.setup.record.grant })).not.toBeInTheDocument();
  });

  it('creates the space on request and makes the admin its admin', async () => {
    const asked: unknown[] = [];
    open({
      setup: record({ status: 'not_created' }),
      handlers: {
        'v1.record.grantAccess': (payload) => {
          asked.push(payload);
          return ok(record({ space: { ...space, readerGroups: 0 } }));
        },
      },
    });
    expect(await screen.findByText(C.setup.record.notCreated)).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: C.setup.record.grant }));
    expect(await screen.findByText(C.setup.record.granted)).toBeVisible();
    expect(screen.getByText(C.setup.record.ready('CWRR', 0))).toBeVisible();
    expect(asked).toEqual([{ idempotencyKey: expect.any(String) }]);
  });

  it('says who reads the space, links it, and flags roles Confluence cannot grant', async () => {
    open({ setup: record({ space: { ...space, readerGroups: 2 }, projectRolesOnly: true }) });
    expect(await screen.findByText(C.setup.record.ready('CWRR', 2))).toBeVisible();
    expect(screen.getByText(C.setup.record.projectRoles)).toBeVisible();
    expect(
      screen.getByRole('link', { name: new RegExp(`^${C.setup.record.open}`) }),
    ).toHaveAttribute('href', space.url);
  });

  it('leaves a space Confluence manages alone, and says why a grant was refused', async () => {
    open({
      setup: record({ space: { ...space, managedAccess: false, readerGroups: 0 } }),
      handlers: {
        'v1.record.grantAccess': () => ({
          ok: false,
          error: {
            code: 'RULE',
            message: 'Give access in Confluence.',
            retryable: false,
            requestId: 'r',
          },
        }),
      },
    });
    expect(await screen.findByText(C.setup.record.unmanaged('CWRR'))).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: C.setup.record.grant }));
    expect(await screen.findByText('Give access in Confluence.')).toBeVisible();
  });

  it('shows no record card where the server sends none', async () => {
    open({ setup: SETTINGS.setup.demo });
    await screen.findByText(C.setup.catalogue.title);
    expect(screen.queryByText(C.setup.record.title)).not.toBeInTheDocument();
  });
});

describe('the Roles tab (F1.1 P3)', () => {
  const tab = async () => {
    await userEvent.click(await screen.findByRole('tab', { name: C.admin.tabs.roles }));
  };

  it('says who holds each role while nothing is mapped', async () => {
    open();
    await tab();
    const legal = await screen.findByRole('article', { name: 'Legal Approver' });
    expect(within(legal).getByText(C.roles.projectAdmins)).toBeVisible();
    const account = screen.getByRole('article', { name: 'Account Owner' });
    expect(within(account).getByText(C.roles.nobody.account)).toBeVisible();
  });

  it('shows mapped groups and project roles, and flags one Jira no longer has', async () => {
    open({ roles: SETTINGS.roles.stale });
    await tab();
    const legal = await screen.findByRole('article', { name: 'Legal Approver' });
    expect(within(legal).getByText(C.roles.group('company-legal'))).toBeVisible();
    expect(within(legal).getByText(C.roles.gone)).toBeVisible();
    const account = screen.getByRole('article', { name: 'Account Owner' });
    expect(within(account).getByText(C.roles.projectRole('Compliance'))).toBeVisible();
  });

  it('says who changed the roles last', async () => {
    open({ roles: SETTINGS.roles.mapped });
    await tab();
    expect(
      await screen.findByText(/^Last changed by Ana Ferreira, 2026-11-14 04:50/),
    ).toBeVisible();
  });

  it('maps a role to a group, keeping the others, and says when it applies', async () => {
    const save = vi.fn(() => ok(SETTINGS.roles.mapped));
    open({ handlers: { 'v2.roles.save': save } });
    await tab();
    await userEvent.click(
      await screen.findByRole('button', { name: C.roles.editLabel('Legal Approver') }),
    );
    const picker = screen.getByLabelText(C.roles.picker.label('Legal Approver'));
    await userEvent.click(picker);
    await userEvent.click(await screen.findByText(C.roles.group('company-legal')));
    await userEvent.click(screen.getByRole('button', { name: C.roles.save }));
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({
        roles: {
          compliance: [],
          legal: [{ kind: 'group', groupId: 'g-legal' }],
          dpo: [],
          account: [],
          executive: [],
          auditor: [],
        },
        expectedVersion: 0,
      }),
    );
    expect(await screen.findByText(C.roles.saved)).toBeVisible();
  });

  it('shows why a save was refused, and keeps the editor open', async () => {
    open({
      handlers: {
        'v2.roles.save': () => ({
          ok: false as const,
          error: {
            code: 'VALIDATION',
            message: 'One of the groups no longer exists in Jira. Remove it and save again.',
            retryable: false,
            requestId: 'r',
          },
        }),
      },
    });
    await tab();
    await userEvent.click(await screen.findByRole('button', { name: C.roles.editLabel('DPO') }));
    await userEvent.click(screen.getByRole('button', { name: C.roles.save }));
    expect(await screen.findByText(/no longer exists in Jira/)).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: C.roles.cancel }));
    expect(screen.getByRole('button', { name: C.roles.editLabel('DPO') })).toBeVisible();
  });
});
