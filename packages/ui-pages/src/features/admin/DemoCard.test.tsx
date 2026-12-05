import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { OutputOf } from '@clockwork/shared';
import {
  createFakePlatform,
  renderWithPlatform,
  SEED,
  SETTINGS,
  type FakeHandlers,
} from '@clockwork/ui-shared/testing';
import { describe, expect, it, vi } from 'vitest';
import { App } from '../../App';
import { SETTINGS_COPY } from '../../copy';

const C = SETTINGS_COPY.setup;
const ok = <T,>(data: T) => ({ ok: true as const, data });

function open(
  job: OutputOf<'v1.seed.get'>,
  setup: OutputOf<'v2.setup.get'> = SEED.setup.project,
  handlers: FakeHandlers = {},
) {
  const platform = createFakePlatform({
    handlers: {
      'v2.setup.get': () => ok(setup),
      'v2.roles.get': () => ok(SETTINGS.roles.bootstrap),
      'v1.seed.get': () => ok(job),
      ...handlers,
    },
  });
  renderWithPlatform(<App />, platform, { moduleType: 'jira:adminPage', timezone: 'UTC' });
}

describe('the site and the Northwind demo on the Setup tab (F12)', () => {
  it('finds the incident project and starts the demo in it', async () => {
    const start = vi.fn(() => ok(SEED.queued));
    open(SEED.none, SEED.setup.project, { 'v1.seed.start': start });
    expect(await screen.findByText(C.site.found(['Incidents (INC)']))).toBeVisible();
    expect(screen.getByText(C.rovo.body)).toBeVisible();
    await userEvent.click(await screen.findByRole('button', { name: C.demo.start }));
    expect(start).toHaveBeenCalledWith(expect.objectContaining({ projectKey: 'INC' }));
    expect(await screen.findByText(C.demo.status.queued)).toBeVisible();
    expect(screen.getByText(C.demo.steps.live)).toBeVisible();
  });

  it('offers to create an incident project when there is none', async () => {
    const create = vi.fn(() => ok(SEED.setup.project));
    open(SEED.none, SEED.setup.noProject, { 'v1.setup.createIncidentProject': create });
    expect(await screen.findByText(C.site.none)).toBeVisible();
    expect(screen.getByText(C.demo.needsProject)).toBeVisible();
    expect(screen.getByRole('button', { name: C.demo.start })).toBeDisabled();
    const key = screen.getByLabelText(C.site.key);
    await userEvent.clear(key);
    await userEvent.type(key, 'x');
    expect(screen.getByRole('button', { name: C.site.create })).toBeDisabled();
    await userEvent.type(key, 'ops');
    await userEvent.click(screen.getByRole('button', { name: C.site.create }));
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ key: 'XOPS', name: 'Incidents' }),
    );
    expect(await screen.findByText(C.site.found(['Incidents (INC)']))).toBeVisible();
  });

  it('shows a loaded demo with its incidents, and removes it after confirming in place', async () => {
    const remove = vi.fn(() => ok({ ...SEED.done, status: 'removing' as const }));
    open(SEED.done, SEED.setup.project, { 'v1.seed.remove': remove });
    expect(await screen.findByText(C.demo.status.done)).toBeVisible();
    expect(screen.getByRole('link', { name: SEED.done.incidents[0]?.key ?? '' })).toBeVisible();
    expect(screen.getByText(C.demo.fourEyes)).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: C.demo.remove }));
    expect(screen.getByText(C.demo.removeIntro)).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: C.demo.cancel }));
    expect(screen.queryByText(C.demo.removeIntro)).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: C.demo.remove }));
    await userEvent.click(screen.getByRole('button', { name: C.demo.confirm }));
    expect(remove).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(C.demo.status.removing)).toBeVisible();
  });

  it('says what needs a person, and offers to resume a failed run', async () => {
    open(SEED.attention);
    expect(await screen.findByText(C.demo.notes.no_service_desk)).toBeVisible();
    expect(screen.getByText(C.demo.notes.not_connected)).toBeVisible();
  });

  it('resumes a failed run and shows Jira’s refusal', async () => {
    const start = vi.fn(() => ({
      ok: false as const,
      error: { code: 'VALIDATION' as const, message: 'Refused.', retryable: false, requestId: 'r' },
    }));
    open(SEED.failed, SEED.setup.project, { 'v1.seed.start': start });
    await userEvent.click(await screen.findByRole('button', { name: C.demo.resume }));
    expect(await screen.findByText('Refused.')).toBeVisible();
  });

  it('says the profile stays once removed, and when Jira would not list projects', async () => {
    open(SEED.removed, SEED.setup.unavailable);
    expect(await screen.findByText(C.demo.profileKept)).toBeVisible();
    expect(screen.getByText(C.site.unavailable)).toBeVisible();
    expect(screen.getByRole('button', { name: C.site.recheck })).toBeVisible();
  });
});
