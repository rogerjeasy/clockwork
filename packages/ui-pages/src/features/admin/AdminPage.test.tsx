import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { OutputOf } from '@clockwork/shared';
import { COPY } from '@clockwork/ui-shared';
import {
  createFakePlatform,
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
    setup?: OutputOf<'v1.setup.get'>;
    roles?: OutputOf<'v1.roles.get'>;
    handlers?: FakeHandlers;
    denied?: boolean;
  } = {},
) {
  const onOpenPage = vi.fn();
  const platform = createFakePlatform({
    onOpenPage,
    handlers: {
      'v1.setup.get': () =>
        options.denied === true
          ? {
              ok: false as const,
              error: { code: 'PERMISSION', message: 'No', retryable: false, requestId: 'r' },
            }
          : ok(options.setup ?? SETTINGS.setup.fresh),
      'v1.roles.get': () => ok(options.roles ?? SETTINGS.roles.bootstrap),
      'v1.roles.searchPrincipals': () => ok(SETTINGS.principals),
      ...options.handlers,
    },
  });
  renderWithPlatform(<App />, platform, { moduleType: 'jira:adminPage', timezone: 'UTC' });
  return { onOpenPage };
}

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

  it('reads the demo as ready, with the regimes it starts and the rule library', async () => {
    open({ setup: SETTINGS.setup.demo });
    expect(
      await screen.findByText(C.setup.profile.ready(3, ['DORA', 'GDPR', 'NIS2', 'SEC'])),
    ).toBeVisible();
    const rules = screen.getByRole('table', { name: C.setup.rules.title });
    expect(within(rules).getByText('FCA/PRA')).toBeVisible();
    expect(within(rules).getByText(C.setup.rules.since('2027-03-18'))).toBeVisible();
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
    expect(within(account).getByText(C.roles.nobody)).toBeVisible();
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
    open({ handlers: { 'v1.roles.save': save } });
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
        },
        expectedVersion: 0,
      }),
    );
    expect(await screen.findByText(C.roles.saved)).toBeVisible();
  });

  it('shows why a save was refused, and keeps the editor open', async () => {
    open({
      handlers: {
        'v1.roles.save': () => ({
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
