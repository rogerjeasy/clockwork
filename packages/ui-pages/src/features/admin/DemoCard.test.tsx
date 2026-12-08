import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { OutputOf } from '@clockwork/shared';
import type { ModalRequest } from '@clockwork/ui-shared';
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

/**
 * The Setup page. A dialog it opens renders as the real modal surface, a
 * second copy of the app with the modal context, as Forge loads it.
 */
function open(
  job: OutputOf<'v1.seed.get'>,
  setup: OutputOf<'v2.setup.get'> = SEED.setup.project,
  handlers: FakeHandlers = {},
) {
  const all: FakeHandlers = {
    'v2.setup.get': () => ok(setup),
    'v2.roles.get': () => ok(SETTINGS.roles.bootstrap),
    'v1.seed.get': () => ok(job),
    ...handlers,
  };
  const opened: ModalRequest[] = [];
  const openModal = (request: ModalRequest) => {
    opened.push(request);
    const modal = renderWithPlatform(
      <App />,
      createFakePlatform({
        handlers: all,
        onCloseModal: (payload) => {
          modal.unmount();
          request.onClose(payload);
        },
      }),
      { moduleType: 'jira:adminPage', timezone: 'UTC', modal: request.context },
    );
  };
  renderWithPlatform(<App />, createFakePlatform({ handlers: all, onOpenModal: openModal }), {
    moduleType: 'jira:adminPage',
    timezone: 'UTC',
  });
  return { opened };
}

describe('the site and the Northwind demo on the Setup tab (F12)', () => {
  it('finds the incident project and starts the demo in it', async () => {
    const start = vi.fn(() => ok(SEED.queued));
    open(SEED.none, SEED.setup.project, { 'v1.seed.start': start });
    expect(await screen.findByText(C.site.found(['Incidents (INC)']))).toBeVisible();
    // Rovo cannot be detected from inside Jira: the item informs, with no ready or missing mark.
    const rovo = screen.getByRole('article', { name: C.rovo.title });
    expect(within(rovo).getByText(C.rovo.body)).toBeVisible();
    expect(within(rovo).queryByRole('img')).toBeNull();
    // Nor can a rule be read (ADR-46): the Automation recipe informs the same way.
    const automation = screen.getByRole('article', { name: C.automation.title });
    expect(within(automation).getByText(C.automation.body)).toBeVisible();
    expect(within(automation).queryByRole('img')).toBeNull();
    await userEvent.click(await screen.findByRole('button', { name: C.demo.start }));
    expect(start).toHaveBeenCalledWith(expect.objectContaining({ projectKey: 'INC' }));
    expect(await screen.findByText(C.demo.status.queued)).toBeVisible();
    expect(screen.getByText(C.demo.steps.live)).toBeVisible();
  });

  it('says up front, with no button to press, when the site’s own profile keeps the demo out', async () => {
    const start = vi.fn(() => ok(SEED.queued));
    open(SEED.ownProfile, SEED.setup.project, { 'v1.seed.start': start });
    expect(await screen.findByText(C.demo.ownData.profile)).toBeVisible();
    expect(screen.queryByRole('button', { name: C.demo.start })).toBeNull();
    expect(screen.queryByLabelText(C.demo.project)).toBeNull();
    expect(start).not.toHaveBeenCalled();
  });

  it('says up front when the site’s own services and customers keep the demo out', async () => {
    open({ ...SEED.none, ownData: 'catalogue' });
    expect(await screen.findByText(C.demo.ownData.catalogue)).toBeVisible();
    expect(screen.queryByRole('button', { name: C.demo.start })).toBeNull();
  });

  it('refreshes every Setup card once the demo finishes loading, so they agree with it', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const jobs = [SEED.running, SEED.done];
      const seed = vi.fn(() => ok(jobs.shift() ?? SEED.done));
      const setups = [
        SEED.setup.project,
        { ...SETTINGS.setup.demo, site: SEED.setup.project.site },
      ];
      const setup = vi.fn(() => ok(setups.shift() ?? SETTINGS.setup.demo));
      open(SEED.running, SEED.setup.project, { 'v1.seed.get': seed, 'v2.setup.get': setup });
      expect(await screen.findByText(C.catalogue.missing)).toBeVisible();
      await vi.advanceTimersByTimeAsync(3000);
      expect(await screen.findByText(C.demo.status.done)).toBeVisible();
      const demo = SETTINGS.setup.demo.catalogue;
      expect(
        await screen.findByText(C.catalogue.ready(demo?.services ?? 0, demo?.customers ?? 0)),
      ).toBeVisible();
      expect(screen.queryByText(C.catalogue.missing)).toBeNull();
      // One refetch when the job settles, never a second poll of the Setup status.
      expect(setup).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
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

  it('shows a loaded demo, and removes it after confirming in a Forge modal that lists what goes and stays', async () => {
    const remove = vi.fn(() => ok({ ...SEED.done, status: 'removing' as const }));
    const { opened } = open(SEED.done, SEED.setup.project, { 'v1.seed.remove': remove });
    expect(await screen.findByText(C.demo.status.done)).toBeVisible();
    expect(screen.getByRole('link', { name: SEED.done.incidents[0]?.key ?? '' })).toBeVisible();
    expect(screen.getByText(C.demo.fourEyes)).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: C.demo.remove }));
    expect(opened[0]?.size).toBe('medium');
    const keys = SEED.done.incidents.map((i) => i.key);
    expect(await screen.findByText(C.demo.removed.incidents(keys))).toBeVisible();
    expect(screen.getByRole('heading', { name: C.demo.confirmTitle })).toBeVisible();
    for (const kept of C.demo.kept) expect(screen.getByText(kept)).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: C.demo.cancel }));
    expect(screen.queryByText(C.demo.removeIntro)).toBeNull();
    expect(remove).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: C.demo.remove }));
    await userEvent.click(await screen.findByRole('button', { name: C.demo.confirm }));
    expect(remove).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(C.demo.status.removing)).toBeVisible();
  });

  it('says so when the remove dialog opens without the demo it needs', async () => {
    renderWithPlatform(<App />, createFakePlatform(), {
      moduleType: 'jira:adminPage',
      modal: { v: 1, dialog: { kind: 'removeDemo' } },
    });
    expect(await screen.findByText(C.demo.unreadable)).toBeVisible();
  });

  it('says what needs a person, and offers to resume a failed run', async () => {
    open(SEED.attention);
    expect(await screen.findByText(C.demo.notes.no_service_desk)).toBeVisible();
    expect(screen.getByText(C.demo.notes.not_connected)).toBeVisible();
  });

  it('names the fields Jira required when it would not create a demo incident', async () => {
    open(SEED.failed);
    expect(await screen.findByText(C.demo.notes.required_field)).toBeVisible();
    expect(screen.getByText('Impact is required. Urgency is required.')).toBeVisible();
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
