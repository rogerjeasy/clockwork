import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BOARD_CHANNEL, type Board } from '@clockwork/shared';
import { formatDual } from '@clockwork/shared/time';
import { COPY } from '@clockwork/ui-shared';
import {
  BOARDS,
  CLASSIFY,
  IMPACTS,
  createFakeChannels,
  createFakePlatform,
  renderWithPlatform,
  type FakeHandlers,
} from '@clockwork/ui-shared/testing';
import { describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { PANEL_COPY } from './copy';
import { showPanel } from './testing/showPanel';

const show = showPanel;

/** Loading the demo answers with the impact; the board then reads as configured. */
function demoLoads(): FakeHandlers {
  let loaded = false;
  return {
    'v1.impact.loadDemo': () => {
      loaded = true;
      return { ok: true, data: { ...IMPACTS.demo, seed: { organizations: 'linked' } } };
    },
    'v1.clocks.getBoard': () => ({ ok: true, data: loaded ? BOARDS.fresh : BOARDS.missingProfile }),
  };
}

describe('issue panel: the Clock Board', () => {
  it('leads with the next deadline and how long is left', async () => {
    show(BOARDS.decided);
    expect(screen.getByRole('status', { name: COPY.loading })).toBeInTheDocument();
    expect(
      await screen.findByText('Next: DORA · Initial notification (CBI) · 54m left'),
    ).toBeInTheDocument();
    expect(screen.getByText(COPY.disclaimer)).toBeInTheDocument();
  });

  it('puts decisions needed before running clocks, and folds waiting and finished rows', async () => {
    show(BOARDS.decided);
    const list = await screen.findByRole('region', { name: PANEL_COPY.title });
    expect(within(list).queryByRole('article', { name: 'DORA · Intermediate report' })).toBeNull();
    await userEvent.click(within(list).getByRole('button', { name: PANEL_COPY.list.showLater(7) }));
    const titles = within(list)
      .getAllByRole('article')
      .map((row) => row.getAttribute('aria-label'));
    expect(titles[0]).toBe('SEC · Form 8-K Item 1.05');
    expect(titles[1]).toBe('DORA · Initial notification');
    expect(titles.at(-1)).toBe('FCA/PRA · UK FCA and PRA operational incident reporting');
  });

  it('explains a clock inline, step by step, with its source', async () => {
    show(BOARDS.decided);
    const row = await screen.findByRole('article', { name: 'DORA · Initial notification' });
    await userEvent.click(within(row).getByRole('button', { name: PANEL_COPY.actions.explain }));
    expect(within(row).getByText('4 h from classification: sets the deadline')).toBeInTheDocument();
    expect(
      within(row).getByRole('link', { name: /CDR \(EU\) 2025\/301 Art\. 5\(1\)\(a\)/ }),
    ).toBeInTheDocument();
  });

  it('records a decision through the legal-action dialog and shows the new board', async () => {
    const record = vi.fn(() => ({ ok: true as const, data: BOARDS.decided }));
    const { opened, closed } = show(BOARDS.fresh, { 'v1.decisions.record': record });
    const strip = await screen.findByRole('region', { name: PANEL_COPY.strip.region });
    // Before any decision the strip leads with the one thing to do (gap P1-1).
    await userEvent.click(
      within(strip).getByRole('button', { name: PANEL_COPY.actions.decideNow }),
    );
    // A Forge modal over the whole page, carrying the board the person saw.
    // Medium fits a small laptop screen; a long form scrolls above its buttons.
    expect(opened[0]).toMatchObject({
      size: 'medium',
      context: { v: 1, dialog: { kind: 'decision' }, board: BOARDS.fresh },
    });
    const dialog = await screen.findByRole('form', { name: PANEL_COPY.dialog.decision.title });
    await userEvent.click(within(dialog).getByLabelText('Major ICT-related incident'));
    await userEvent.type(
      within(dialog).getByLabelText(PANEL_COPY.dialog.decision.rationale),
      'Critical function affected',
    );
    await userEvent.click(
      within(dialog).getByRole('button', { name: PANEL_COPY.dialog.decision.confirm }),
    );
    // The moment the clocks start: how many, and the first one due.
    expect(
      await screen.findByText(/^Decision recorded\. \d+ clocks? started\. First: /),
    ).toBeInTheDocument();
    expect(closed).toEqual([
      { board: BOARDS.decided, notice: expect.stringMatching(/clocks? started/) },
    ]);
    expect(screen.queryByRole('form')).toBeNull();
    expect(record).toHaveBeenCalledWith({
      regimeId: 'eu-dora',
      outcome: 'major',
      entityIds: ['northwind-payments'],
      rationale: 'Critical function affected',
      idempotencyKey: expect.stringMatching(/^[0-9a-f-]{36}$/),
    });
  });

  it('reads the open tab again after an action of its own changes the incident', async () => {
    // A decision binds to the facts hash the Classify tab shows; after
    // correcting awareness here, a stale hash would make every decision fail.
    const classify = vi.fn(() => ({ ok: true as const, data: CLASSIFY.demo }));
    show(BOARDS.fresh, {
      'v1.classify.get': classify,
      'v1.decisions.record': () => ({ ok: true as const, data: BOARDS.decided }),
    });
    await userEvent.click(await screen.findByRole('tab', { name: PANEL_COPY.tabs.classify }));
    await vi.waitFor(() => {
      expect(classify).toHaveBeenCalledTimes(1);
    });
    const strip = screen.getByRole('region', { name: PANEL_COPY.strip.region });
    await userEvent.click(
      within(strip).getByRole('button', { name: PANEL_COPY.actions.decideNow }),
    );
    const dialog = await screen.findByRole('form', { name: PANEL_COPY.dialog.decision.title });
    await userEvent.click(within(dialog).getByLabelText('Major ICT-related incident'));
    await userEvent.type(
      within(dialog).getByLabelText(PANEL_COPY.dialog.decision.rationale),
      'Critical function affected',
    );
    await userEvent.click(
      within(dialog).getByRole('button', { name: PANEL_COPY.dialog.decision.confirm }),
    );
    await screen.findByText(/^Decision recorded\./);
    await vi.waitFor(() => {
      expect(classify).toHaveBeenCalledTimes(2);
    });
  });

  it('offers the demo profile on a site without one, then shows the board', async () => {
    show(BOARDS.missingProfile, demoLoads());
    await userEvent.click(await screen.findByRole('button', { name: PANEL_COPY.demo.load }));
    expect(await screen.findByText(PANEL_COPY.done.demo.linked)).toBeInTheDocument();
    expect(screen.getByRole('region', { name: PANEL_COPY.strip.region })).toBeInTheDocument();
  });

  it('shows a responder with no Clockwork role the same truth, without the actions', async () => {
    show(BOARDS.readOnly);
    await screen.findByRole('region', { name: PANEL_COPY.strip.region });
    expect(screen.queryByRole('button', { name: PANEL_COPY.actions.recordDecision })).toBeNull();
    expect(screen.queryByRole('button', { name: PANEL_COPY.actions.extend })).toBeNull();
    expect(screen.queryByRole('button', { name: PANEL_COPY.actions.decide })).toBeNull();
  });

  it('explains missing access when Jira hides the incident', async () => {
    const platform = createFakePlatform({
      handlers: {
        'v1.clocks.getBoard': () => ({
          ok: false,
          error: { code: 'NOT_FOUND', message: 'x', retryable: false, requestId: 'r1' },
        }),
      },
    });
    renderWithPlatform(<App />, platform);
    expect(await screen.findByText(COPY.noAccess.title)).toBeInTheDocument();
  });

  it('opens the extension dialog from a row and dismisses the notice afterwards', async () => {
    const extend = vi.fn(() => ({ ok: true as const, data: BOARDS.sec }));
    show(BOARDS.sec, { 'v1.clocks.extend': extend });
    const row = await screen.findByRole('article', { name: 'SEC · Form 8-K Item 1.05' });
    await userEvent.click(within(row).getByRole('button', { name: PANEL_COPY.actions.extend }));
    expect(
      await screen.findByRole('form', { name: PANEL_COPY.dialog.extend.title }),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('form')).toBeNull();
    expect(extend).not.toHaveBeenCalled();
  });

  it('says so when the demo loaded but the board could not be read again', async () => {
    let reads = 0;
    show(BOARDS.missingProfile, {
      'v1.impact.loadDemo': () => ({
        ok: true,
        data: { ...IMPACTS.demo, seed: { organizations: 'linked' } },
      }),
      'v1.clocks.getBoard': () =>
        (reads += 1) === 1
          ? { ok: true, data: BOARDS.missingProfile }
          : {
              ok: false,
              error: {
                code: 'UPSTREAM_UNAVAILABLE',
                message: 'x',
                retryable: true,
                requestId: 'r',
              },
            },
    });
    await userEvent.click(await screen.findByRole('button', { name: PANEL_COPY.demo.load }));
    expect(await screen.findByText(PANEL_COPY.setup.loadedRefreshFailed)).toBeInTheDocument();
  });

  it('dismisses the success notice', async () => {
    show(BOARDS.missingProfile, demoLoads());
    await userEvent.click(await screen.findByRole('button', { name: PANEL_COPY.demo.load }));
    await userEvent.click(await screen.findByRole('button', { name: PANEL_COPY.done.dismiss }));
    expect(screen.queryByText(PANEL_COPY.done.demo.linked)).toBeNull();
  });

  it('says when there are no obligations yet, and when every one is met', async () => {
    const empty: Board = { ...BOARDS.fresh, obligations: [], decisionsNeeded: [], upcoming: [] };
    const { unmount } = show(empty);
    expect(await screen.findByText(PANEL_COPY.strip.nothingYet)).toBeInTheDocument();
    expect(screen.getByText(PANEL_COPY.empty.title)).toBeInTheDocument();
    unmount();
    const met: Board = {
      ...BOARDS.decided,
      decisionsNeeded: [],
      obligations: BOARDS.decided.obligations.map((o) => ({
        ...o,
        state: 'submitted' as const,
        timing: null,
      })),
    };
    show(met);
    expect(await screen.findByText(PANEL_COPY.strip.allMet)).toBeInTheDocument();
  });

  it('sends a Jira admin to Apps › Clockwork › Setup for their own setup', async () => {
    const { pages } = show(BOARDS.missingProfile);
    expect(await screen.findByText(PANEL_COPY.setup.descriptionAdmin)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: PANEL_COPY.setup.openSetup }));
    expect(pages).toEqual([['cw-global-page', 'setup']]);
  });

  it('tells someone who cannot load the demo who can set Clockwork up', async () => {
    const board: Board = {
      ...BOARDS.missingProfile,
      access: {
        ...BOARDS.missingProfile.access,
        can: { ...BOARDS.missingProfile.access.can, useDemoProfile: false },
      },
    };
    show(board);
    expect(await screen.findByText(PANEL_COPY.setup.descriptionOther)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: PANEL_COPY.demo.load })).toBeNull();
  });

  it('shows why loading the demo profile failed', async () => {
    show(BOARDS.missingProfile, {
      'v1.impact.loadDemo': () => ({
        ok: false,
        error: {
          code: 'VALIDATION',
          message: 'This site already has an entity profile.',
          retryable: false,
          requestId: 'r',
        },
      }),
    });
    await userEvent.click(await screen.findByRole('button', { name: PANEL_COPY.demo.load }));
    expect(await screen.findByText('This site already has an entity profile.')).toBeInTheDocument();
  });

  it('keeps a deadline missed before a downgrade overdue, with no countdown to extend', async () => {
    show(BOARDS.missedThenDowngraded);
    await userEvent.click(
      await screen.findByRole('button', { name: /^Show \d+ waiting or closed$/ }),
    );
    const row = screen.getByRole('article', { name: 'DORA · Initial notification' });
    expect(within(row).getByText(COPY.state.overdue)).toBeInTheDocument();
    expect(within(row).getByText(PANEL_COPY.row.missed)).toBeInTheDocument();
    expect(within(row).queryByRole('button', { name: PANEL_COPY.actions.extend })).toBeNull();
  });

  it('lets a decided regime be decided again from its row', async () => {
    show(BOARDS.decided);
    const row = await screen.findByRole('article', { name: 'DORA · Initial notification' });
    await userEvent.click(
      within(row).getByRole('button', { name: PANEL_COPY.actions.changeDecision }),
    );
    const dialog = await screen.findByRole('form', { name: PANEL_COPY.dialog.decision.title });
    expect(
      within(dialog).getByLabelText('DORA major ICT-related incident reporting'),
    ).toBeChecked();
    expect(
      within(dialog).getByText(PANEL_COPY.dialog.decision.actingAs('Compliance Owner')),
    ).toBeInTheDocument();
  });

  it('names only the roles a project admin holds once another role is mapped', async () => {
    // Legal Approver mapped to a group: the admin keeps Compliance and DPO only.
    show({
      ...BOARDS.fresh,
      access: { ...BOARDS.fresh.access, roles: ['compliance', 'dpo'], source: 'project_admin' },
    });
    const strip = await screen.findByRole('region', { name: PANEL_COPY.strip.region });
    expect(
      within(strip).getByText(
        'You act as Compliance Owner and DPO (project admin). A Jira admin maps roles on Apps › Clockwork › Setup.',
      ),
    ).toBeInTheDocument();
  });

  it('offers a DPO only the data-risk regimes they may decide', async () => {
    const dpo: Board = {
      ...BOARDS.fresh,
      access: {
        ...BOARDS.fresh.access,
        roles: ['dpo'],
        source: 'mapped',
        decisionKinds: ['data_risk'],
      },
    };
    show(dpo);
    const strip = await screen.findByRole('region', { name: PANEL_COPY.strip.region });
    // Before any decision the strip leads with the one thing to do (gap P1-1).
    await userEvent.click(
      within(strip).getByRole('button', { name: PANEL_COPY.actions.decideNow }),
    );
    const dialog = await screen.findByRole('form');
    expect(within(dialog).queryByLabelText('DORA major ICT-related incident reporting')).toBeNull();
    expect(
      within(dialog).getByLabelText('Unlikely to result in a risk to individuals'),
    ).toBeInTheDocument();
  });

  it('warns when the incident was closed in Jira with obligations still open (F11)', async () => {
    show(BOARDS.resolvedOpen);
    expect(await screen.findByText(PANEL_COPY.closedWithOpen.title)).toBeInTheDocument();
    const open = BOARDS.resolvedOpen.closedWithOpen?.open ?? 0;
    expect(screen.getByText(PANEL_COPY.closedWithOpen.body(open))).toBeInTheDocument();
    expect(screen.getByRole('region', { name: PANEL_COPY.strip.region })).toBeInTheDocument();
  });

  it('says nothing of closing while the incident is open', async () => {
    show(BOARDS.submitted);
    await screen.findByRole('region', { name: PANEL_COPY.strip.region });
    expect(screen.queryByText(PANEL_COPY.closedWithOpen.title)).not.toBeInTheDocument();
  });

  it('says when names are unavailable and keeps the board', async () => {
    show(BOARDS.namesUnavailable);
    expect(await screen.findByText(PANEL_COPY.degraded.peopleTitle)).toBeInTheDocument();
    expect(screen.getByRole('region', { name: PANEL_COPY.strip.region })).toBeInTheDocument();
  });

  it('moves focus to the result of an action', async () => {
    show(BOARDS.missingProfile, demoLoads());
    await userEvent.click(await screen.findByRole('button', { name: PANEL_COPY.demo.load }));
    const message = await screen.findByText(PANEL_COPY.done.demo.linked);
    expect(message.closest('[role="status"]')).toHaveFocus();
  });
});

describe('issue panel: recording a submission', () => {
  const DORA = 'northwind-payments:eu-dora:initial';

  it('records a submission from its row, at the stated time, and shows the board after it', async () => {
    const record = vi.fn(() => ({ ok: true as const, data: BOARDS.submitted }));
    const { opened } = show(BOARDS.decided, { 'v1.obligations.recordSubmission': record });
    const row = await screen.findByRole('article', { name: 'DORA · Initial notification' });
    await userEvent.click(
      within(row).getByRole('button', { name: PANEL_COPY.actions.recordSubmission }),
    );
    expect(opened[0]).toMatchObject({
      context: { dialog: { kind: 'submit', obligationKey: DORA } },
    });
    const dialog = await screen.findByRole('form', { name: PANEL_COPY.dialog.submission.title });
    // What confirming will close and start, before it is done.
    expect(within(dialog).getByText('DORA · Intermediate report')).toBeInTheDocument();
    await userEvent.click(
      within(dialog).getByLabelText(PANEL_COPY.dialog.submission.channels.portal),
    );
    await userEvent.type(
      within(dialog).getByLabelText(PANEL_COPY.dialog.submission.reference),
      'CBI-2026-0412',
    );
    // Filed from the board, so no approved version is named (F6 A5).
    await userEvent.type(
      within(dialog).getByLabelText(PANEL_COPY.dialog.submission.reason),
      'Filed before approval.',
    );
    await userEvent.click(
      within(dialog).getByRole('button', { name: PANEL_COPY.dialog.submission.confirm }),
    );
    expect(await screen.findByText(PANEL_COPY.done.submission)).toBeInTheDocument();
    // The time defaults to now: the board was generated at 04:50 UTC.
    expect(record).toHaveBeenCalledWith({
      obligationKey: DORA,
      submittedAt: '2026-11-14T04:50:00.000Z',
      channel: 'portal',
      reference: 'CBI-2026-0412',
      withoutApproval: { reason: 'Filed before approval.' },
      idempotencyKey: expect.stringMatching(/^[0-9a-f-]{36}$/),
    });
  });

  it('shows who must approve a notice, and who approved the version filed (F6 A9)', async () => {
    show(BOARDS.decided);
    const row = await screen.findByRole('article', { name: 'DORA · Initial notification' });
    expect(within(row).getByText(/ · Needs approval: Legal Approver$/)).toBeInTheDocument();
    const filed = BOARDS.submitted.obligations.find((o) => o.key === DORA);
    expect(filed?.approval).toMatchObject({ version: 1, approved: [{ by: 'acc-priya' }] });
  });

  it('says when a notice was filed without its approvals, and why (F6 A5)', async () => {
    show(BOARDS.submittedUnapproved);
    await userEvent.click(
      await screen.findByRole('button', { name: /^Show \d+ waiting or closed$/ }),
    );
    const row = screen.getByRole('article', { name: 'DORA · Initial notification' });
    expect(
      within(row).getByText(
        PANEL_COPY.row.filedUnapproved(
          'Legal Approver',
          'Legal could not be reached before the 4-hour deadline.',
        ),
      ),
    ).toBeInTheDocument();
  });

  it('shows how and when a filed obligation was submitted', async () => {
    show(BOARDS.submitted);
    await userEvent.click(
      await screen.findByRole('button', { name: /^Show \d+ waiting or closed$/ }),
    );
    const row = screen.getByRole('article', { name: 'DORA · Initial notification' });
    expect(
      within(row).getByText(
        PANEL_COPY.row.submitted(
          '2026-11-14 06:40 CET (05:40 UTC)',
          PANEL_COPY.dialog.submission.channels.portal,
          'CBI-2026-0412',
          'Tomasz Nowak',
        ),
      ),
    ).toBeInTheDocument();
    expect(
      within(row).queryByRole('button', { name: PANEL_COPY.actions.recordSubmission }),
    ).toBeNull();
    // The report that depends on it now runs, and can be filed in turn.
    const next = screen.getByRole('article', { name: 'DORA · Intermediate report' });
    expect(
      within(next).getByRole('button', { name: PANEL_COPY.actions.recordSubmission }),
    ).toBeInTheDocument();
  });

  it('drops closed-day relief from a filed obligation, and keeps it in the explanation', async () => {
    const relief = BOARDS.submitted.obligations.find((o) => o.key === DORA)?.relief;
    // The filed DORA deadline fell on a Saturday, so relief applied while it was open.
    expect(relief).toBeTruthy();
    show(BOARDS.submitted);
    await userEvent.click(
      await screen.findByRole('button', { name: /^Show \d+ waiting or closed$/ }),
    );
    const row = screen.getByRole('article', { name: 'DORA · Initial notification' });
    expect(within(row).queryByText(/closed-day relief/)).toBeNull();
    // The explanation is the deadline's history, relief included.
    await userEvent.click(within(row).getByRole('button', { name: PANEL_COPY.actions.explain }));
    expect(
      within(row).getByText(
        COPY.explain.relief(
          formatDual(relief?.latestAt ?? '', 'Europe/Paris'),
          relief?.citation.ref ?? '',
        ),
      ),
    ).toBeInTheDocument();
  });

  it('shows closed-day relief while the obligation is open', async () => {
    show(BOARDS.overdue);
    const row = await screen.findByRole('article', { name: 'DORA · Initial notification' });
    expect(within(row).getByText(/\(closed-day relief\)$/)).toBeInTheDocument();
  });

  it('offers no submission to someone who may not file it', async () => {
    show(BOARDS.readOnly);
    const row = await screen.findByRole('article', { name: 'DORA · Initial notification' });
    expect(
      within(row).queryByRole('button', { name: PANEL_COPY.actions.recordSubmission }),
    ).toBeNull();
  });
});

describe('issue panel: the dialog in its Forge modal', () => {
  function modal(context: unknown, handlers: FakeHandlers = {}) {
    const onCloseModal = vi.fn();
    renderWithPlatform(
      <App />,
      createFakePlatform({ now: Date.parse(BOARDS.sec.generatedAt), handlers, onCloseModal }),
      { modal: context },
    );
    return { onCloseModal };
  }

  it('opens the dialog it was asked for, and closes with nothing on cancel', async () => {
    const { onCloseModal } = modal({
      v: 1,
      dialog: { kind: 'extend', obligationKey: 'northwind-holdings:us-sec-8k:item_1_05' },
      board: BOARDS.sec,
    });
    await screen.findByRole('form', { name: PANEL_COPY.dialog.extend.title });
    // The modal is not the panel: no board behind the dialog.
    expect(screen.queryByRole('region', { name: PANEL_COPY.strip.region })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCloseModal).toHaveBeenCalledWith(undefined);
  });

  it('says it cannot open a dialog it does not understand', async () => {
    const { onCloseModal } = modal({ v: 1, dialog: { kind: 'delete' } });
    expect(await screen.findByText(PANEL_COPY.modal.unreadable)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: COPY.legal.cancel }));
    expect(onCloseModal).toHaveBeenCalledWith(undefined);
  });

  it('ignores a modal that closes with something other than a result', async () => {
    const { opened } = show(BOARDS.fresh);
    const strip = await screen.findByRole('region', { name: PANEL_COPY.strip.region });
    await userEvent.click(
      within(strip).getByRole('button', { name: PANEL_COPY.actions.addObligation }),
    );
    expect(opened[0]).toMatchObject({ size: 'medium', context: { dialog: { kind: 'manual' } } });
    act(() => {
      opened[0]?.onClose({ board: 'nope' });
    });
    expect(screen.queryByText(PANEL_COPY.done.manual)).toBeNull();
  });
});

describe('issue panel: live updates', () => {
  function live(accountId = 'acc-me') {
    const channels = createFakeChannels();
    let current: Board = BOARDS.fresh;
    const getBoard = vi.fn(() => ({ ok: true as const, data: current }));
    const platform = createFakePlatform({
      now: Date.parse(BOARDS.fresh.generatedAt),
      channels,
      handlers: { 'v1.clocks.getBoard': getBoard },
    });
    renderWithPlatform(<App />, platform, { accountId });
    return {
      getBoard,
      change: (board: Board) => {
        current = board;
      },
      publish: (payload: unknown) => {
        act(() => {
          channels.publish(BOARD_CHANNEL, payload);
        });
      },
    };
  }

  it('updates in place when a teammate changes the incident, and says so', async () => {
    const { change, publish } = live();
    await screen.findByRole('region', { name: PANEL_COPY.strip.region });
    change(BOARDS.decided);
    publish({ type: 'board.changed', by: 'acc-teammate' });
    expect(await screen.findByText(PANEL_COPY.done.teammate)).toBeInTheDocument();
    expect(
      await screen.findByText('Next: DORA · Initial notification (CBI) · 54m left'),
    ).toBeInTheDocument();
  });

  it('ignores the echo of its own action and anything that is not a board signal', async () => {
    const { getBoard, publish } = live('acc-me');
    await screen.findByRole('region', { name: PANEL_COPY.strip.region });
    publish({ type: 'board.changed', by: 'acc-me' });
    publish({ type: 'something.else' });
    publish('not json');
    await act(() => Promise.resolve());
    expect(getBoard).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(PANEL_COPY.done.teammate)).toBeNull();
  });

  it('applies the later of two overlapping refreshes, whichever answers first', async () => {
    const channels = createFakeChannels();
    const answers: ((board: Board) => void)[] = [];
    let first = true;
    const platform = createFakePlatform({
      now: Date.parse(BOARDS.fresh.generatedAt),
      channels,
      handlers: {
        'v1.clocks.getBoard': () => {
          if (first) {
            first = false;
            return { ok: true as const, data: BOARDS.fresh };
          }
          return new Promise((resolve) => {
            answers.push((board) => {
              resolve({ ok: true as const, data: board });
            });
          });
        },
      },
    });
    renderWithPlatform(<App />, platform, { accountId: 'acc-me' });
    await screen.findByRole('region', { name: PANEL_COPY.strip.region });
    act(() => {
      channels.publish(BOARD_CHANNEL, { type: 'board.changed', by: 'acc-a' });
      channels.publish(BOARD_CHANNEL, { type: 'board.changed', by: 'acc-b' });
    });
    await act(() => Promise.resolve());
    expect(answers).toHaveLength(2);
    // The earlier refresh answers first; the later one, with the newer board, must still apply.
    await act(async () => {
      answers[0]?.(BOARDS.fresh);
      await Promise.resolve();
      answers[1]?.(BOARDS.decided);
      await Promise.resolve();
    });
    expect(
      await screen.findByText('Next: DORA · Initial notification (CBI) · 54m left'),
    ).toBeInTheDocument();
  });
});
