import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Board } from '@clockwork/shared';
import {
  BOARDS,
  CLASSIFY,
  createFakePlatform,
  renderWithPlatform,
  type FakeHandlers,
} from '@clockwork/ui-shared/testing';
import { formatDual } from '@clockwork/shared/time';
import { describe, expect, it, vi } from 'vitest';
import { CLASSIFY_COPY, DRAFTS_COPY, PANEL_COPY } from '../../../copy';
import AddObligationDialog from './AddObligationDialog';
import { toUtc } from './DueTimeFields';
import ExtendDialog from './ExtendDialog';
import PauseDialog from './PauseDialog';
import RecordDecisionDialog from './RecordDecisionDialog';
import SubmissionDialog from './SubmissionDialog';

const SEC = 'northwind-holdings:us-sec-8k:item_1_05';
const ok = (data: Board) => ({ ok: true as const, data });
/** Matches an element whose own text contains the given text. */
const containing = (text: string) => (content: string) => content.includes(text);

function render(ui: React.ReactElement, handlers: FakeHandlers) {
  return renderWithPlatform(ui, createFakePlatform({ handlers }));
}

describe('toUtc', () => {
  it('reads a local date and time in the viewer’s zone, and waits for both', () => {
    expect(toUtc('2026-12-20', '17:30', 'America/New_York')).toBe('2026-12-20T22:30:00.000Z');
    expect(toUtc('', '17:30', 'America/New_York')).toBeNull();
    expect(toUtc('2026-12-20', '', 'America/New_York')).toBeNull();
  });
});

describe('RecordDecisionDialog', () => {
  it('lets the decider narrow the entities for a regime that covers several', async () => {
    const record = vi.fn(() => ok(BOARDS.decided));
    const onDone = vi.fn();
    render(
      <RecordDecisionDialog
        board={BOARDS.fresh}
        regimeId="eu-gdpr"
        onClose={vi.fn()}
        onDone={onDone}
      />,
      { 'v1.decisions.record': record },
    );
    const dialog = await screen.findByRole('form');
    await userEvent.click(within(dialog).getByLabelText('High risk to individuals'));
    await userEvent.click(within(dialog).getByLabelText('Northwind Digital Services Ltd'));
    await userEvent.type(
      within(dialog).getByLabelText(PANEL_COPY.dialog.decision.rationale),
      'Card data exposed',
    );
    await userEvent.click(
      within(dialog).getByRole('button', { name: PANEL_COPY.dialog.decision.confirm }),
    );
    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({
        regimeId: 'eu-gdpr',
        outcome: 'high_risk',
        entityIds: ['northwind-payments'],
      }),
    );
    // The notice names the clocks the decision started, soonest first.
    expect(onDone).toHaveBeenCalledWith(
      BOARDS.decided,
      expect.stringMatching(/^Decision recorded\./),
    );
  });

  it('previews only the ticked entities’ clocks, naming each entity (F2 D11)', async () => {
    render(
      <RecordDecisionDialog
        board={BOARDS.fresh}
        regimeId="eu-gdpr"
        outcome="risk"
        classify={CLASSIFY.demo}
        onClose={vi.fn()}
        onDone={vi.fn()}
      />,
      {},
    );
    const dialog = await screen.findByRole('form');
    expect(within(dialog).getByText(CLASSIFY_COPY.starts)).toBeInTheDocument();
    expect(
      within(dialog).getByText(
        CLASSIFY_COPY.forEntity('Northwind Payments Ltd', CLASSIFY_COPY.verdict.judgement),
      ),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText(/^Northwind Digital Services Ltd: Supervisory authority/),
    ).toBeInTheDocument();
    await userEvent.click(within(dialog).getByLabelText('Northwind Digital Services Ltd'));
    expect(
      within(dialog).queryByText(/^Northwind Digital Services Ltd: Supervisory authority/),
    ).not.toBeInTheDocument();
    expect(
      within(dialog).getByText(/^Northwind Payments Ltd: Supervisory authority/),
    ).toBeInTheDocument();
  });

  it('switches regime and resets the outcome and entities', async () => {
    render(
      <RecordDecisionDialog
        board={BOARDS.fresh}
        regimeId={undefined}
        onClose={vi.fn()}
        onDone={vi.fn()}
      />,
      {},
    );
    const dialog = await screen.findByRole('form');
    await userEvent.click(
      within(dialog).getByLabelText('SEC Form 8-K Item 1.05 material cybersecurity incident'),
    );
    expect(within(dialog).getByLabelText('Material cybersecurity incident')).not.toBeChecked();
    expect(within(dialog).getByText('Northwind Holdings Inc.')).toBeInTheDocument();
  });

  describe('for a regime that counts from a stated time (ADR-42)', () => {
    const D = PANEL_COPY.dialog.decision;
    const ransom = {
      regimeId: 'au-ransomware',
      regimeName: 'Ransomware payment report',
      regimeShortName: 'AU Ransom',
      decisionKind: 'classification' as const,
      entityIds: ['northwind-payments'],
      outcomes: [
        { id: 'payment_made', label: 'Ransomware payment made', notifiable: true },
        { id: 'no_payment', label: 'No ransomware payment', notifiable: false },
      ],
      eventTime: { label: 'When the payment was made', help: 'The 72 hours run from this moment.' },
    };
    // Owed nothing until a payment is stated, so decidable without being asked for.
    const board: Board = { ...BOARDS.fresh, decidable: [ransom], decisionsNeeded: [] };
    const zoneLabel = PANEL_COPY.dialog.time('CET, Europe/Paris');

    function open(record = vi.fn(() => ok(BOARDS.decided))) {
      renderWithPlatform(
        <RecordDecisionDialog
          board={board}
          regimeId="au-ransomware"
          onClose={vi.fn()}
          onDone={vi.fn()}
        />,
        createFakePlatform({
          now: Date.parse(BOARDS.fresh.generatedAt),
          handlers: { 'v1.decisions.record': record },
        }),
      );
      return record;
    }

    it('asks when it happened only for an outcome that starts the clock', async () => {
      open();
      const dialog = await screen.findByRole('form');
      await userEvent.click(within(dialog).getByLabelText('No ransomware payment'));
      expect(within(dialog).queryByText('When the payment was made')).toBeNull();
      await userEvent.click(within(dialog).getByLabelText('Ransomware payment made'));
      expect(
        within(dialog).getByRole('group', { name: 'When the payment was made' }),
      ).toBeVisible();
      expect(within(dialog).getByText('The 72 hours run from this moment.')).toBeVisible();
    });

    it('needs the time, refuses one in the future, and sends the one stated', async () => {
      // Awareness was 02:12 CET on 14 November; the dialog opens at 03:00 CET.
      const record = open();
      const dialog = await screen.findByRole('form');
      await userEvent.click(within(dialog).getByLabelText('Ransomware payment made'));
      await userEvent.type(within(dialog).getByLabelText(D.rationale), 'Paid by the board');
      const confirm = within(dialog).getByRole('button', { name: D.confirm });
      expect(confirm).toBeDisabled();
      await userEvent.type(
        within(dialog).getByLabelText(PANEL_COPY.dialog.date),
        '14/11/2026{Enter}',
      );
      const time = within(dialog).getByLabelText(zoneLabel);
      await userEvent.type(time, '23:00{Enter}');
      expect(time).toHaveAccessibleDescription(expect.stringContaining(D.eventFuture));
      expect(confirm).toBeDisabled();
      await userEvent.clear(time);
      await userEvent.type(time, '02:30{Enter}');
      expect(time).not.toBeInvalid();
      await userEvent.click(confirm);
      expect(record).toHaveBeenCalledWith(
        expect.objectContaining({
          outcome: 'payment_made',
          occurredAt: '2026-11-14T01:30:00.000Z',
        }),
      );
    });

    it('accepts a time before the incident was logged, saying the deadline is earlier', async () => {
      const record = open();
      const dialog = await screen.findByRole('form');
      await userEvent.click(within(dialog).getByLabelText('Ransomware payment made'));
      await userEvent.type(within(dialog).getByLabelText(D.rationale), 'Paid before we opened it');
      await userEvent.type(
        within(dialog).getByLabelText(PANEL_COPY.dialog.date),
        '13/11/2026{Enter}',
      );
      const time = within(dialog).getByLabelText(zoneLabel);
      await userEvent.type(time, '22:00{Enter}');
      expect(time).toHaveAccessibleDescription(expect.stringContaining(D.eventBeforeLogged));
      expect(time).not.toBeInvalid();
      await userEvent.click(within(dialog).getByRole('button', { name: D.confirm }));
      expect(record).toHaveBeenCalledWith(
        expect.objectContaining({ occurredAt: '2026-11-13T21:00:00.000Z' }),
      );
    });

    it('says a later time will not move clocks that already run from an earlier one', async () => {
      renderWithPlatform(
        <RecordDecisionDialog
          board={BOARDS.ransomPaid}
          regimeId="au-ransomware"
          onClose={vi.fn()}
          onDone={vi.fn()}
        />,
        createFakePlatform({ now: Date.parse(BOARDS.ransomPaid.generatedAt) }),
      );
      const dialog = await screen.findByRole('form');
      await userEvent.click(within(dialog).getByLabelText('Ransomware payment made'));
      await userEvent.type(
        within(dialog).getByLabelText(PANEL_COPY.dialog.date),
        '19/11/2026{Enter}',
      );
      const time = within(dialog).getByLabelText(zoneLabel);
      await userEvent.type(time, '10:00{Enter}');
      // The payment report already runs from 23:00 UTC on 18 November (00:00 CET).
      const earliest = D.eventLater(formatDual('2026-11-18T23:00:00.000Z', 'Europe/Paris'));
      expect(time).toHaveAccessibleDescription(expect.stringContaining(earliest));
      await userEvent.clear(time);
      await userEvent.type(
        within(dialog).getByLabelText(PANEL_COPY.dialog.date),
        '{Control>}a{/Control}18/11/2026{Enter}',
      );
      await userEvent.type(time, '20:00{Enter}');
      expect(within(dialog).queryByText(earliest)).toBeNull();
    });

    it('previews the deadline from the time entered, not from now', async () => {
      // The classify view was evaluated at 01:44 UTC on 14 November.
      renderWithPlatform(
        <RecordDecisionDialog
          board={BOARDS.international}
          regimeId="au-ransomware"
          outcome="payment_made"
          classify={CLASSIFY.international}
          onClose={vi.fn()}
          onDone={vi.fn()}
        />,
        createFakePlatform({ now: Date.parse(CLASSIFY.international.generatedAt) }),
      );
      const dialog = await screen.findByRole('form');
      const C = CLASSIFY_COPY;
      const asd = 'Australian Signals Directorate';
      const latest = formatDual('2026-11-17T01:44:00.000Z', 'Europe/Paris');
      expect(
        within(dialog).getAllByText(
          containing(C.startStated('Ransomware payment report', asd, 72, latest)),
        ),
      ).toHaveLength(2);
      await userEvent.type(
        within(dialog).getByLabelText(PANEL_COPY.dialog.date),
        '13/11/2026{Enter}',
      );
      const time = within(dialog).getByLabelText(zoneLabel);
      await userEvent.type(time, '20:00{Enter}');
      // 19:00 UTC on 13 November + 72 h: 19:00 UTC on the 16th, still ahead.
      expect(
        within(dialog).getAllByText(
          containing(
            C.startLine(
              'Ransomware payment report',
              asd,
              formatDual('2026-11-16T19:00:00.000Z', 'Europe/Paris'),
            ),
          ),
        ),
      ).toHaveLength(2);
      await userEvent.clear(time);
      await userEvent.type(
        within(dialog).getByLabelText(PANEL_COPY.dialog.date),
        '{Control>}a{/Control}10/11/2026{Enter}',
      );
      await userEvent.type(time, '20:00{Enter}');
      expect(
        within(dialog).getAllByText(
          containing(
            C.startPassed(
              'Ransomware payment report',
              asd,
              formatDual('2026-11-13T19:00:00.000Z', 'Europe/Paris'),
            ),
          ),
        ),
      ).toHaveLength(2);
    });

    it('sends no time with an outcome that starts no clock', async () => {
      const record = open();
      const dialog = await screen.findByRole('form');
      await userEvent.click(within(dialog).getByLabelText('No ransomware payment'));
      await userEvent.type(within(dialog).getByLabelText(D.rationale), 'Not paid');
      await userEvent.click(within(dialog).getByRole('button', { name: D.confirm }));
      expect(record).toHaveBeenCalledWith(
        expect.not.objectContaining({ occurredAt: expect.anything() as unknown }),
      );
    });
  });

  it('keeps the dialog open with the server’s message when recording fails', async () => {
    const record = vi.fn(() => ({
      ok: false as const,
      error: {
        code: 'PERMISSION' as const,
        message: 'You cannot record this decision.',
        retryable: false,
        requestId: 'r',
      },
    }));
    render(
      <RecordDecisionDialog
        board={BOARDS.fresh}
        regimeId="eu-dora"
        onClose={vi.fn()}
        onDone={vi.fn()}
      />,
      {
        'v1.decisions.record': record,
      },
    );
    const dialog = await screen.findByRole('form');
    await userEvent.click(within(dialog).getByLabelText('Major ICT-related incident'));
    await userEvent.type(within(dialog).getByLabelText(PANEL_COPY.dialog.decision.rationale), 'x');
    await userEvent.click(
      within(dialog).getByRole('button', { name: PANEL_COPY.dialog.decision.confirm }),
    );
    expect(await within(dialog).findByText('You cannot record this decision.')).toBeInTheDocument();
  });
});

describe('ExtendDialog', () => {
  it('cannot be confirmed until the new deadline, grantor and reason are given', async () => {
    render(
      <ExtendDialog board={BOARDS.sec} obligationKey={SEC} onClose={vi.fn()} onDone={vi.fn()} />,
      {},
    );
    const dialog = await screen.findByRole('form', { name: PANEL_COPY.dialog.extend.title });
    await userEvent.type(
      within(dialog).getByLabelText(PANEL_COPY.dialog.extend.grantedBy),
      'U.S. Attorney General',
    );
    await userEvent.type(
      within(dialog).getByLabelText(PANEL_COPY.dialog.extend.reason),
      'Item 1.05(c)',
    );
    expect(
      within(dialog).getByRole('button', { name: PANEL_COPY.dialog.extend.confirm }),
    ).toBeDisabled();
    expect(within(dialog).getByText('U.S. Attorney General')).toBeInTheDocument();
  });

  it('renders nothing for an obligation with no deadline', () => {
    const { container } = render(
      <ExtendDialog
        board={BOARDS.fresh}
        obligationKey="northwind-payments:eu-dora:final"
        onClose={vi.fn()}
        onDone={vi.fn()}
      />,
      {},
    );
    expect(container).toBeEmptyDOMElement();
  });
});

describe('PauseDialog', () => {
  const paused: Board = {
    ...BOARDS.sec,
    obligations: BOARDS.sec.obligations.map((o) => (o.key === SEC ? { ...o, pausable: true } : o)),
  };

  it('pauses with a reason, bound to the deadline the person saw', async () => {
    const pause = vi.fn(() => ok(paused));
    const onDone = vi.fn();
    render(
      <PauseDialog
        board={paused}
        obligationKey={SEC}
        resume={false}
        onClose={vi.fn()}
        onDone={onDone}
      />,
      {
        'v1.clocks.pause': pause,
      },
    );
    const dialog = await screen.findByRole('form', { name: PANEL_COPY.dialog.pause.title });
    await userEvent.type(
      within(dialog).getByLabelText(PANEL_COPY.dialog.pause.reason),
      'Law-enforcement request',
    );
    await userEvent.click(
      within(dialog).getByRole('button', { name: PANEL_COPY.dialog.pause.confirm }),
    );
    const dueAt = paused.obligations.find((o) => o.key === SEC)?.dueAt;
    expect(pause).toHaveBeenCalledWith(
      expect.objectContaining({
        obligationKey: SEC,
        expectedDueAt: dueAt,
        reason: 'Law-enforcement request',
      }),
    );
    expect(onDone).toHaveBeenCalledWith(paused, PANEL_COPY.done.pause);
  });

  it('resumes without a form', async () => {
    const resume = vi.fn(() => ok(paused));
    const onDone = vi.fn();
    render(
      <PauseDialog board={paused} obligationKey={SEC} resume onClose={vi.fn()} onDone={onDone} />,
      {
        'v1.clocks.resume': resume,
      },
    );
    const dialog = await screen.findByRole('form', { name: PANEL_COPY.dialog.pause.resumeTitle });
    await userEvent.click(
      within(dialog).getByRole('button', { name: PANEL_COPY.dialog.pause.resumeConfirm }),
    );
    expect(onDone).toHaveBeenCalledWith(paused, PANEL_COPY.done.resume);
  });

  it('shows a refusal without closing', async () => {
    const pause = vi.fn(() => ({
      ok: false as const,
      error: {
        code: 'RULE' as const,
        message: 'This clock cannot be paused.',
        retryable: false,
        requestId: 'r',
      },
    }));
    render(
      <PauseDialog
        board={paused}
        obligationKey={SEC}
        resume={false}
        onClose={vi.fn()}
        onDone={vi.fn()}
      />,
      {
        'v1.clocks.pause': pause,
      },
    );
    const dialog = await screen.findByRole('form');
    await userEvent.type(within(dialog).getByLabelText(PANEL_COPY.dialog.pause.reason), 'x');
    await userEvent.click(
      within(dialog).getByRole('button', { name: PANEL_COPY.dialog.pause.confirm }),
    );
    expect(await within(dialog).findByText('This clock cannot be paused.')).toBeInTheDocument();
  });

  it('renders nothing for an obligation with no deadline', () => {
    const { container } = render(
      <PauseDialog
        board={BOARDS.fresh}
        obligationKey="nope"
        resume
        onClose={vi.fn()}
        onDone={vi.fn()}
      />,
      {},
    );
    expect(container).toBeEmptyDOMElement();
  });
});

describe('AddObligationDialog', () => {
  it('needs what is owed, to whom and a deadline', async () => {
    render(<AddObligationDialog onClose={vi.fn()} onDone={vi.fn()} />, {});
    const dialog = await screen.findByRole('form', { name: PANEL_COPY.dialog.manual.title });
    await userEvent.type(
      within(dialog).getByLabelText(PANEL_COPY.dialog.manual.label),
      'Notify Acme Ltd',
    );
    await userEvent.type(
      within(dialog).getByLabelText(PANEL_COPY.dialog.manual.counterpart),
      'Acme Ltd',
    );
    expect(
      within(dialog).getByRole('button', { name: PANEL_COPY.dialog.manual.confirm }),
    ).toBeDisabled();
    expect(within(dialog).getAllByText('Acme Ltd').length).toBeGreaterThan(0);
    // The format to type, as persistent help the date field is described by.
    expect(within(dialog).getByLabelText(PANEL_COPY.dialog.date)).toHaveAccessibleDescription(
      expect.stringContaining(PANEL_COPY.dialog.dateFormat),
    );
  });
});

describe('SubmissionDialog', () => {
  const DORA = 'northwind-payments:eu-dora:initial';
  const S = PANEL_COPY.dialog.submission;

  it('cannot be confirmed for a time in the future, and says why', async () => {
    renderWithPlatform(
      <SubmissionDialog
        board={BOARDS.decided}
        obligationKey={DORA}
        onClose={vi.fn()}
        onDone={vi.fn()}
      />,
      createFakePlatform({ now: Date.parse(BOARDS.decided.generatedAt) }),
    );
    const dialog = await screen.findByRole('form', { name: S.title });
    await userEvent.click(within(dialog).getByLabelText(S.channels.email));
    const time = within(dialog).getByLabelText(PANEL_COPY.dialog.time('CET, Europe/Paris'));
    await userEvent.clear(time);
    await userEvent.type(time, '23:00{Enter}');
    // Tied to the field, so a screen reader says why Confirm is disabled.
    expect(time).toHaveAccessibleDescription(expect.stringContaining(S.future));
    expect(time).toBeInvalid();
    expect(within(dialog).getByRole('button', { name: S.confirm })).toBeDisabled();
  });

  it('accepts a time before the decision was entered, but not before awareness', async () => {
    renderWithPlatform(
      <SubmissionDialog
        board={BOARDS.decided}
        obligationKey={DORA}
        onClose={vi.fn()}
        onDone={vi.fn()}
      />,
      createFakePlatform({ now: Date.parse(BOARDS.decided.generatedAt) }),
    );
    const dialog = await screen.findByRole('form', { name: S.title });
    await userEvent.click(within(dialog).getByLabelText(S.channels.portal));
    await userEvent.type(within(dialog).getByLabelText(S.reason), 'Filed before approval.');
    const time = within(dialog).getByLabelText(PANEL_COPY.dialog.time('CET, Europe/Paris'));
    // DORA was classified at 01:44 UTC (02:44 CET); awareness was 01:12 UTC (02:12 CET).
    await userEvent.clear(time);
    await userEvent.type(time, '02:30{Enter}');
    expect(within(dialog).queryByText(S.beforeStart)).toBeNull();
    expect(within(dialog).getByRole('button', { name: S.confirm })).toBeEnabled();
    await userEvent.clear(time);
    await userEvent.type(time, '02:00{Enter}');
    expect(time).toHaveAccessibleDescription(expect.stringContaining(S.beforeStart));
    expect(within(dialog).getByRole('button', { name: S.confirm })).toBeDisabled();
  });

  it('needs the channel before it can be confirmed', async () => {
    renderWithPlatform(
      <SubmissionDialog
        board={BOARDS.decided}
        obligationKey={DORA}
        onClose={vi.fn()}
        onDone={vi.fn()}
      />,
      createFakePlatform({ now: Date.parse(BOARDS.decided.generatedAt) }),
    );
    const dialog = await screen.findByRole('form', { name: S.title });
    await userEvent.type(within(dialog).getByLabelText(S.reason), 'Filed before approval.');
    expect(within(dialog).getByRole('button', { name: S.confirm })).toBeDisabled();
    await userEvent.click(within(dialog).getByLabelText(S.channels.form));
    expect(within(dialog).getByRole('button', { name: S.confirm })).toBeEnabled();
  });

  it('names the saved version filed, and records it with the submission (F5.2 E8)', async () => {
    const draft = { version: 2, contentHash: 'a'.repeat(64) };
    const record = vi.fn((payload: unknown) => {
      expect(payload).toMatchObject({ obligationKey: DORA, draft });
      return { ok: true as const, data: BOARDS.submitted };
    });
    const onDone = vi.fn();
    renderWithPlatform(
      <SubmissionDialog
        board={BOARDS.decided}
        obligationKey={DORA}
        draft={draft}
        unapproved={[]}
        onClose={vi.fn()}
        onDone={onDone}
      />,
      createFakePlatform({
        now: Date.parse(BOARDS.decided.generatedAt),
        handlers: { 'v1.obligations.recordSubmission': record },
      }),
    );
    const dialog = await screen.findByRole('form', { name: S.title });
    expect(within(dialog).getByText(DRAFTS_COPY.file.filedVersion(2))).toBeInTheDocument();
    await userEvent.click(within(dialog).getByLabelText(S.channels.portal));
    await userEvent.click(within(dialog).getByRole('button', { name: S.confirm }));
    expect(record).toHaveBeenCalledOnce();
    expect(onDone).toHaveBeenCalledOnce();
  });

  it('asks why a notice was filed without its approvals, and records the reason (F6 A5)', async () => {
    const record = vi.fn(() => ({ ok: true as const, data: BOARDS.submittedUnapproved }));
    renderWithPlatform(
      <SubmissionDialog
        board={BOARDS.decided}
        obligationKey={DORA}
        onClose={vi.fn()}
        onDone={vi.fn()}
      />,
      createFakePlatform({
        now: Date.parse(BOARDS.decided.generatedAt),
        handlers: { 'v1.obligations.recordSubmission': record },
      }),
    );
    const dialog = await screen.findByRole('form', { name: S.title });
    expect(within(dialog).getByText(S.unapproved(['Legal Approver']))).toBeInTheDocument();
    await userEvent.click(within(dialog).getByLabelText(S.channels.portal));
    const confirm = within(dialog).getByRole('button', { name: S.confirm });
    expect(confirm).toBeDisabled();
    await userEvent.type(within(dialog).getByLabelText(S.reason), 'Legal unreachable.');
    // In the field and in the record shown before it is written.
    expect(within(dialog).getAllByText('Legal unreachable.')).toHaveLength(2);
    await userEvent.click(confirm);
    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({ withoutApproval: { reason: 'Legal unreachable.' } }),
    );
  });

  it('asks no reason for a version filed with every approval', async () => {
    const record = vi.fn(() => ({ ok: true as const, data: BOARDS.submitted }));
    renderWithPlatform(
      <SubmissionDialog
        board={BOARDS.decided}
        obligationKey={DORA}
        draft={{ version: 1, contentHash: 'a'.repeat(64) }}
        unapproved={[]}
        onClose={vi.fn()}
        onDone={vi.fn()}
      />,
      createFakePlatform({
        now: Date.parse(BOARDS.decided.generatedAt),
        handlers: { 'v1.obligations.recordSubmission': record },
      }),
    );
    const dialog = await screen.findByRole('form', { name: S.title });
    expect(within(dialog).queryByLabelText(S.reason)).toBeNull();
    await userEvent.click(within(dialog).getByLabelText(S.channels.portal));
    await userEvent.click(within(dialog).getByRole('button', { name: S.confirm }));
    expect(record).toHaveBeenCalledWith(
      expect.not.objectContaining({ withoutApproval: expect.anything() as unknown }),
    );
  });

  it('asks which version was filed when an approved one and a newer one exist (F6 A5)', async () => {
    const record = vi.fn(() => ({ ok: true as const, data: BOARDS.submitted }));
    const approved = { version: 1, contentHash: 'a'.repeat(64) };
    renderWithPlatform(
      <SubmissionDialog
        board={BOARDS.decided}
        obligationKey={DORA}
        draft={{ version: 2, contentHash: 'b'.repeat(64) }}
        unapproved={['legal']}
        approvedDraft={approved}
        onClose={vi.fn()}
        onDone={vi.fn()}
      />,
      createFakePlatform({
        now: Date.parse(BOARDS.decided.generatedAt),
        handlers: { 'v1.obligations.recordSubmission': record },
      }),
    );
    const dialog = await screen.findByRole('form', { name: S.title });
    await userEvent.click(within(dialog).getByLabelText(S.channels.portal));
    const confirm = within(dialog).getByRole('button', { name: S.confirm });
    expect(confirm).toBeDisabled();
    await userEvent.click(within(dialog).getByLabelText(S.filedApproved(1)));
    // The approved version needs no reason.
    expect(within(dialog).queryByLabelText(S.reason)).toBeNull();
    await userEvent.click(confirm);
    expect(record).toHaveBeenCalledWith(expect.objectContaining({ draft: approved }));
    expect(record).toHaveBeenCalledWith(
      expect.not.objectContaining({ withoutApproval: expect.anything() as unknown }),
    );
  });

  it('says that two roles have not approved, in the plural', () => {
    expect(S.unapproved(['Legal Approver', 'Compliance Owner'])).toBe(
      'Legal Approver and Compliance Owner have not approved the text filed',
    );
    expect(S.unapproved(['Legal Approver'])).toBe('Legal Approver has not approved the text filed');
  });

  it('renders nothing for an obligation not on the board', () => {
    const { container } = render(
      <SubmissionDialog
        board={BOARDS.decided}
        obligationKey="nope"
        onClose={vi.fn()}
        onDone={vi.fn()}
      />,
      {},
    );
    expect(container).toBeEmptyDOMElement();
  });
});
