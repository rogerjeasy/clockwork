import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DRILL_COPY, type DrillsView, type ErrorCode } from '@clockwork/shared';
import {
  createFakePlatform,
  DRILLS,
  renderWithPlatform,
  type FakeHandlers,
} from '@clockwork/ui-shared/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../App';
import { DRILLS_COPY } from '../../copy';

const C = DRILLS_COPY;
const ok = <T,>(data: T) => ({ ok: true as const, data });
const failure = (code: ErrorCode, message: string) => ({
  ok: false as const,
  error: { code, message, retryable: code === 'UPSTREAM_UNAVAILABLE', requestId: 'req-1' },
});

function open(view: DrillsView = DRILLS.list, handlers: FakeHandlers = {}) {
  const list = vi.fn(() => ok(view));
  const platform = createFakePlatform({
    route: 'drills',
    now: Date.parse(view.generatedAt),
    handlers: { 'v1.drills.list': list, ...handlers },
  });
  renderWithPlatform(<App />, platform, {
    moduleType: 'jira:globalPage',
    accountId: 'acc-maya',
    timezone: 'UTC',
  });
  return { list };
}

const ended = () => {
  const drill = DRILLS.list.drills.find((d) => d.status === 'ended');
  if (!drill) throw new Error('the list fixture has an ended drill');
  return drill;
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the Drills page (F10)', () => {
  it('lists running and past drills, each marked DRILL', async () => {
    open();
    const running = await screen.findByRole('table', { name: C.running.heading });
    expect(within(running).getByText('INC-901')).toBeVisible();
    expect(within(running).getByRole('button', { name: C.end.label('INC-901') })).toBeVisible();
    const past = screen.getByRole('table', { name: C.past.heading });
    expect(within(past).getByText('INC-900')).toBeVisible();
    expect(within(past).getByText(C.endReason.ended)).toBeVisible();
    expect(within(past).getAllByText(C.startedBy('Maya Chen')).length).toBeGreaterThan(0);
    expect(screen.getAllByText(DRILL_COPY.marker).length).toBeGreaterThanOrEqual(2);
  });

  it('starts a drill with the chosen scenario, speed and project, under one idempotency key', async () => {
    const start = vi.fn<(payload: unknown) => ReturnType<typeof ok<typeof DRILLS.started>>>(() =>
      ok(DRILLS.started),
    );
    const { list } = open(DRILLS.empty, { 'v1.drills.start': start });
    await userEvent.click(await screen.findByRole('button', { name: C.start.button }));
    expect(start).toHaveBeenCalledTimes(1);
    const payload = start.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(payload).toMatchObject({
      scenario: DRILLS.empty.scenarios[0]?.id,
      compression: DRILLS.empty.defaultCompression,
      projectKey: 'INC',
    });
    expect(payload).not.toHaveProperty('entityId');
    expect(typeof payload['idempotencyKey']).toBe('string');
    expect(await screen.findByText(C.start.started(DRILLS.started.issueKey))).toBeVisible();
    expect(list).toHaveBeenCalledTimes(2);
  });

  it('says why a drill did not start', async () => {
    open(DRILLS.empty, {
      'v1.drills.start': () => failure('VALIDATION', 'That scenario is not available.'),
    });
    await userEvent.click(await screen.findByRole('button', { name: C.start.button }));
    expect(await screen.findByText('That scenario is not available.')).toBeVisible();
  });

  it('ends a running drill only once it is confirmed', async () => {
    const end = vi.fn(() => ok(ended()));
    open(DRILLS.list, { 'v1.drills.end': end });
    // The table and its compact cards both render; the table is the one in view here.
    const running = await screen.findByRole('table', { name: C.running.heading });
    await userEvent.click(within(running).getByRole('button', { name: C.end.label('INC-901') }));
    expect(end).not.toHaveBeenCalled();
    await userEvent.click(within(running).getByRole('button', { name: C.end.no }));
    await userEvent.click(within(running).getByRole('button', { name: C.end.label('INC-901') }));
    await userEvent.click(within(running).getByRole('button', { name: C.end.yes }));
    expect(end).toHaveBeenCalledWith(
      expect.objectContaining({ drillId: DRILLS.list.drills[0]?.id }),
    );
  });

  it('opens a past drill’s report and downloads it as PDF', async () => {
    const createObjectURL = vi.fn(() => 'blob:report');
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() }));
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);
    const exportReport = vi.fn(() =>
      ok({
        filename: 'drill-report-INC-900.pdf',
        mediaType: 'application/pdf' as const,
        base64: btoa('%PDF-1.7\n%%EOF\n'),
      }),
    );
    open(DRILLS.list, { 'v1.drills.exportReport': exportReport });
    const past = await screen.findByRole('table', { name: C.past.heading });
    await userEvent.click(
      within(past).getByRole('button', { name: C.report.openLabel('INC-900') }),
    );
    expect(screen.getByText(DRILL_COPY.report.virtualNote)).toBeVisible();
    expect(screen.getByRole('table', { name: DRILL_COPY.report.obligations })).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: C.report.pdf }));
    expect(exportReport).toHaveBeenCalledWith({ drillId: ended().id, format: 'pdf' });
    expect(await screen.findByText(C.report.downloaded('drill-report-INC-900.pdf'))).toBeVisible();
    expect(click).toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: C.report.close }));
    expect(await screen.findByRole('table', { name: C.past.heading })).toBeVisible();
  });

  it('lets anyone follow drills, and says who can start one', async () => {
    open({ ...DRILLS.list, canRun: false });
    expect(await screen.findByText(C.start.noAccess.title)).toBeVisible();
    expect(screen.queryByRole('button', { name: C.start.button })).toBeNull();
    expect(screen.queryByRole('button', { name: C.end.label('INC-901') })).toBeNull();
  });

  it('asks for the entity profile first', async () => {
    open(DRILLS.noProfile);
    expect(await screen.findByText(C.notConfigured.title)).toBeVisible();
  });

  it('says when there are no drills yet', async () => {
    open(DRILLS.empty);
    expect(await screen.findByText(C.past.empty.title)).toBeVisible();
    expect(screen.getByText(C.running.none)).toBeVisible();
  });

  it('keeps showing drills when names are unavailable', async () => {
    open({ ...DRILLS.list, people: [] });
    expect(await screen.findByText(C.namesUnavailable.title)).toBeVisible();
    expect(screen.getAllByText(C.startedBy(C.someone)).length).toBeGreaterThan(0);
  });

  it('offers a retry when the list fails', async () => {
    const platform = createFakePlatform({
      route: 'drills',
      handlers: {
        'v1.drills.list': () => failure('UPSTREAM_UNAVAILABLE', 'Jira did not respond.'),
      },
    });
    renderWithPlatform(<App />, platform, { moduleType: 'jira:globalPage', timezone: 'UTC' });
    expect(await screen.findByText('Jira did not respond.')).toBeVisible();
  });
});
