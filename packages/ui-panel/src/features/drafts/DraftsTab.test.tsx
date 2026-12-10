import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Board, DraftsView, InputOf } from '@clockwork/shared';
import { BOARDS, DRAFTS, type FakeHandlers } from '@clockwork/ui-shared/testing';
import { describe, expect, it, vi } from 'vitest';
import { DRAFTS_COPY, PANEL_COPY } from '../../copy';
import { showPanel } from '../../testing/showPanel';
import { DRAFTS_OPEN_STORAGE_KEY } from './DraftsTab';

const C = DRAFTS_COPY;
const DORA = 'northwind-payments:eu-dora:initial';

function drafts(selected: DraftsView, extra: FakeHandlers = {}) {
  return {
    'v1.drafts.get': (payload: unknown) => {
      const { obligationKey } = payload as InputOf<'v1.drafts.get'>;
      return { ok: true as const, data: obligationKey === null ? DRAFTS.list : selected };
    },
    ...extra,
  };
}

async function openDrafts(
  selected: DraftsView,
  extra: FakeHandlers = {},
  board = BOARDS.fresh,
  accountId?: string,
) {
  const shown = showPanel(board, drafts(selected, extra), accountId);
  await userEvent.click(await screen.findByRole('tab', { name: PANEL_COPY.tabs.drafts }));
  return shown;
}

async function openDora(
  selected: DraftsView,
  extra: FakeHandlers = {},
  board = BOARDS.fresh,
  accountId?: string,
) {
  const shown = await openDrafts(selected, extra, board, accountId);
  await userEvent.click(
    await screen.findByRole('button', {
      name: C.notice.open('DORA · Initial notification, Northwind Payments Ltd'),
    }),
  );
  return { ...shown, form: await screen.findByRole('region', { name: C.form.region }) };
}

/** The saved view as a later version, as the server would answer a save. */
function savedAs(number: number): DraftsView {
  const selected = DRAFTS.saved.selected;
  if (!selected?.version) throw new Error('the fixture is saved');
  return { ...DRAFTS.saved, selected: { ...selected, version: { ...selected.version, number } } };
}

const PDF = {
  filename: 'INC-412-eu-dora-initial-v1.pdf',
  mediaType: 'application/pdf' as const,
  base64: btoa('%PDF'),
  masked: 1,
  approximated: false,
};

/** Catches what the browser would download: jsdom has neither blob URLs nor downloads. */
function downloads() {
  const taken: { href: string; download: string }[] = [];
  URL.createObjectURL = vi.fn(() => 'blob:clockwork/1');
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    taken.push({ href: this.href, download: this.download });
  });
  return taken;
}

const row = (form: HTMLElement, label: RegExp) => {
  const found = within(form)
    .getAllByRole('listitem')
    .find((item) => label.test(item.textContent));
  if (!found) throw new Error(`no field ${String(label)}`);
  return found;
};

describe('issue panel: the Drafts tab (DESIGN.md S5)', () => {
  it('shows the tab only to those who may draft (F5 D6)', async () => {
    showPanel(BOARDS.readOnly);
    await screen.findByRole('tab', { name: PANEL_COPY.tabs.clocks });
    expect(screen.queryByRole('tab', { name: PANEL_COPY.tabs.drafts })).not.toBeInTheDocument();
  });

  it('lists the incident’s notices with their deadlines and draft status', async () => {
    await openDrafts(DRAFTS.fresh);
    const notices = await screen.findByRole('list', { name: C.notices });
    expect(within(notices).getAllByRole('listitem').length).toBe(DRAFTS.list.obligations.length);
    expect(within(notices).getAllByText(/Not started/).length).toBeGreaterThan(0);
  });

  it('opens the regulator’s form filled from the facts, each value with its source', async () => {
    const { form } = await openDora(DRAFTS.fresh);
    expect(within(row(form, /^2\.1 /)).getByText('INC-412')).toBeInTheDocument();
    expect(within(row(form, /^2\.1 /)).getByText(/From Incident key/)).toBeInTheDocument();
    expect(within(row(form, /^2\.4 /)).getByText(/To be written/)).toBeInTheDocument();
    expect(within(form).getByText(C.form.notSaved)).toBeInTheDocument();
    // Nothing saved yet, so nothing to refill.
    expect(within(form).queryByRole('button', { name: C.form.refill })).not.toBeInTheDocument();
    expect(within(form).getByText(/required fields still to complete/)).toBeInTheDocument();
  });

  it('folds optional fields away until asked', async () => {
    const { form } = await openDora(DRAFTS.fresh);
    expect(within(form).queryByText(/^4\.6 /)).not.toBeInTheDocument();
    await userEvent.click(within(form).getByRole('button', { name: /^Show \d+ optional fields$/ }));
    expect(within(form).getByText(/^4\.6 /)).toBeInTheDocument();
  });

  it('flags a card number in free text, and a filled value the facts have changed', async () => {
    const { form } = await openDora(DRAFTS.saved);
    expect(within(row(form, /^2\.10 /)).getByText(/Looks like a card number/)).toBeInTheDocument();
    expect(within(form).getByText(/Version 2 saved by Tomasz Nowak/)).toBeInTheDocument();
    expect(within(form).getByText(C.form.changed(1))).toBeInTheDocument();
  });

  it('refills from the facts after saying what stays, and shows the new version', async () => {
    const save = vi.fn((payload: unknown) => {
      expect(payload).toMatchObject({ obligationKey: DORA, basedOn: 2, edits: {}, refill: true });
      return { ok: true as const, data: savedAs(3) };
    });
    const { form } = await openDora(DRAFTS.saved, { 'v1.drafts.save': save });
    await userEvent.click(within(form).getByRole('button', { name: C.form.refill }));
    expect(
      within(form).getByText(/Text people wrote or edited stays as it is/),
    ).toBeInTheDocument();
    expect(within(form).getByText(/^Stays as written: 2\.4, 2\.7, 2\.10\.$/)).toBeInTheDocument();
    await userEvent.click(within(form).getByRole('button', { name: C.form.refillConfirm }));
    expect(save).toHaveBeenCalledOnce();
    expect(await screen.findByText(C.done.refilled(3))).toBeInTheDocument();
  });

  it('says so when a refill finds nothing to change', async () => {
    const { form } = await openDora(DRAFTS.saved, {
      'v1.drafts.save': () => ({ ok: true as const, data: DRAFTS.saved }),
    });
    await userEvent.click(within(form).getByRole('button', { name: C.form.refill }));
    await userEvent.click(within(form).getByRole('button', { name: C.form.refillConfirm }));
    expect(await screen.findByText(C.done.nothingToRefill)).toBeInTheDocument();
  });

  it('removes flagged details from a field as a new version (F5 D7)', async () => {
    const save = vi.fn((payload: unknown) => {
      expect(payload).toMatchObject({ basedOn: 2, edits: {}, mask: ['2.10'] });
      return { ok: true as const, data: savedAs(3) };
    });
    const { form } = await openDora(DRAFTS.saved, { 'v1.drafts.save': save });
    await userEvent.click(
      within(row(form, /^2\.10 /)).getByRole('button', {
        name: /^Remove it: the flagged details in 2\.10 /,
      }),
    );
    expect(save).toHaveBeenCalledOnce();
    expect(await screen.findByText(C.done.masked(3))).toBeInTheDocument();
  });

  it('remembers the open notice per incident only', async () => {
    localStorage.setItem(DRAFTS_OPEN_STORAGE_KEY, `INC-999|${DORA}`);
    await openDrafts(DRAFTS.fresh);
    expect(await screen.findByRole('list', { name: C.notices })).toBeInTheDocument();
  });

  it('edits a field in a dialog over the page and saves a new version', async () => {
    const save = vi.fn((payload: unknown) => {
      expect(payload).toMatchObject({
        obligationKey: DORA,
        basedOn: null,
        edits: { '2.4': 'Cards failing' },
      });
      return { ok: true as const, data: DRAFTS.saved };
    });
    const { form, opened } = await openDora(DRAFTS.fresh, { 'v1.drafts.save': save });
    await userEvent.click(within(row(form, /^2\.4 /)).getByRole('button', { name: /^Edit 2\.4 / }));
    expect(opened.at(-1)?.size).toBe('medium');
    const dialog = await screen.findByRole('form', { name: /^2\.4 / });
    expect(within(dialog).getByText(C.dialog.lookAt)).toBeInTheDocument();
    await userEvent.type(within(dialog).getByLabelText(C.dialog.value), 'Cards failing');
    await userEvent.click(within(dialog).getByRole('button', { name: C.dialog.confirm }));
    expect(save).toHaveBeenCalledOnce();
    expect(await screen.findByText(C.done.saved(2))).toBeInTheDocument();
  });

  it('saves nothing until the value changes', async () => {
    const { form } = await openDora(DRAFTS.fresh);
    await userEvent.click(within(row(form, /^2\.4 /)).getByRole('button', { name: /^Edit 2\.4 / }));
    const dialog = await screen.findByRole('form', { name: /^2\.4 / });
    expect(within(dialog).getByRole('button', { name: C.dialog.confirm })).toBeDisabled();
  });

  it('will not save country codes that are not codes', async () => {
    const { form } = await openDora(DRAFTS.fresh);
    await userEvent.click(within(row(form, /^2\.6 /)).getByRole('button', { name: /^Edit 2\.6 / }));
    const dialog = await screen.findByRole('form', { name: /^2\.6 / });
    const input = within(dialog).getByLabelText(C.dialog.countries);
    await userEvent.clear(input);
    await userEvent.type(input, 'Ireland');
    expect(within(dialog).getByRole('button', { name: C.dialog.confirm })).toBeDisabled();
    await userEvent.clear(input);
    await userEvent.type(input, 'ie, de');
    expect(within(dialog).getByRole('button', { name: C.dialog.confirm })).toBeEnabled();
  });

  it('compares two versions field by field', async () => {
    const compare = vi.fn(() => ({
      ok: true as const,
      data: {
        changes: [
          {
            fieldId: '2.10',
            label: 'Other relevant information',
            before: null,
            after: 'A customer reported a decline.',
          },
        ],
      },
    }));
    const { form } = await openDora(DRAFTS.saved, { 'v1.drafts.compare': compare });
    await userEvent.click(within(form).getByRole('button', { name: C.form.compare }));
    const dialog = await screen.findByRole('heading', { name: C.compare.title });
    expect(dialog).toBeInTheDocument();
    expect(
      await screen.findByText(`${C.compare.after}: A customer reported a decline.`),
    ).toBeInTheDocument();
    expect(compare).toHaveBeenCalledWith(expect.objectContaining({ from: 1, to: 2 }));
  });
});

describe('issue panel: filing a notice from the Drafts tab (F5.2)', () => {
  const F = C.file;

  it('exports the saved version as a PDF the browser downloads, and says what was masked', async () => {
    const taken = downloads();
    const exported = vi.fn((payload: unknown) => {
      expect(payload).toMatchObject({ obligationKey: DORA, version: 1, format: 'pdf' });
      return { ok: true as const, data: PDF };
    });
    const { form } = await openDora(DRAFTS.ready, { 'v1.drafts.export': exported });
    await userEvent.click(within(form).getByRole('button', { name: F.exportPdf }));
    expect(exported).toHaveBeenCalledOnce();
    expect(taken).toEqual([{ href: 'blob:clockwork/1', download: PDF.filename }]);
    expect(await within(form).findByText(F.exported(1, 'PDF', PDF.filename))).toBeInTheDocument();
    expect(within(form).getByText(F.masked(1))).toBeInTheDocument();
    await userEvent.click(within(form).getByRole('button', { name: F.downloadAgain }));
    expect(taken).toHaveLength(2);
    expect(exported).toHaveBeenCalledOnce();
  });

  it('says when the PDF could not write some characters exactly', async () => {
    downloads();
    const { form } = await openDora(DRAFTS.ready, {
      'v1.drafts.export': () => ({
        ok: true as const,
        data: { ...PDF, masked: 0, approximated: true },
      }),
    });
    await userEvent.click(within(form).getByRole('button', { name: F.exportPdf }));
    expect(await within(form).findByText(F.approximated)).toBeInTheDocument();
    expect(within(form).queryByText(F.masked(0))).not.toBeInTheDocument();
  });

  it('shows why an export was refused', async () => {
    downloads();
    const { form } = await openDora(DRAFTS.ready, {
      'v1.drafts.export': () => ({
        ok: false as const,
        error: {
          code: 'RULE',
          message: 'Complete the required fields to export: 1.3.',
          retryable: false,
          requestId: 'r1',
        },
      }),
    });
    await userEvent.click(within(form).getByRole('button', { name: F.exportJson }));
    expect(
      await within(form).findByText('Complete the required fields to export: 1.3.'),
    ).toBeInTheDocument();
  });

  it('waits for the required fields before it exports', async () => {
    const { form } = await openDora(DRAFTS.saved);
    expect(within(form).getByRole('button', { name: F.exportPdf })).toBeDisabled();
    expect(within(form).getByText(F.needsRequired)).toBeInTheDocument();
  });

  it('counts a required list left empty as still to complete', async () => {
    const selected = DRAFTS.ready.selected;
    if (!selected) throw new Error('the fixture is open');
    const cleared: DraftsView = {
      ...DRAFTS.ready,
      selected: {
        ...selected,
        fields: selected.fields.map((f) => (f.id === '1.4' ? { ...f, value: [] } : f)),
      },
    };
    const { form } = await openDora(cleared);
    expect(within(form).getByRole('button', { name: F.exportPdf })).toBeDisabled();
    expect(within(form).getByText(C.form.missingRequired(1))).toBeInTheDocument();
  });

  it('offers no export before a version is saved', async () => {
    const { form } = await openDora(DRAFTS.fresh);
    expect(within(form).queryByRole('button', { name: F.exportPdf })).not.toBeInTheDocument();
  });

  it('records the submission of the saved version over the page', async () => {
    const { form, opened } = await openDora(DRAFTS.ready, {}, BOARDS.decided);
    await userEvent.click(within(form).getByRole('button', { name: F.record }));
    const version = DRAFTS.ready.selected?.version;
    expect(opened.at(-1)?.context).toMatchObject({
      dialog: {
        kind: 'submit',
        obligationKey: DORA,
        draft: { version: 1, contentHash: version?.contentHash },
      },
    });
    const dialog = await screen.findByRole('form', { name: PANEL_COPY.dialog.submission.title });
    expect(within(dialog).getByText(F.filedVersion(1))).toBeInTheDocument();
  });

  it('offers no submission where the board does not', async () => {
    const { form } = await openDora(DRAFTS.ready);
    expect(within(form).queryByRole('button', { name: F.record })).not.toBeInTheDocument();
  });

  it('says when the notice was filed from the board', async () => {
    const { form } = await openDora(DRAFTS.ready, {}, BOARDS.submitted);
    expect(within(form).queryByRole('button', { name: F.record })).not.toBeInTheDocument();
    expect(within(form).getByText(/^Recorded as submitted 2026-11-14 .*\.$/)).toBeInTheDocument();
  });

  it('says which version was filed when it was recorded from the draft', async () => {
    const filed = {
      ...BOARDS.submitted,
      obligations: BOARDS.submitted.obligations.map((o) =>
        o.key === DORA && o.submission
          ? {
              ...o,
              submission: { ...o.submission, draft: { version: 2, contentHash: 'a'.repeat(64) } },
            }
          : o,
      ),
    } satisfies Board;
    const { form } = await openDora(DRAFTS.ready, {}, filed);
    expect(within(form).getByText(/, version 2 of this draft\.$/)).toBeInTheDocument();
  });
});

describe('issue panel: approving a notice (F6)', () => {
  const A = C.approval;

  it('offers the approver a review of the saved version, over the page', async () => {
    const { form, opened } = await openDora(DRAFTS.reviewable, {}, BOARDS.decided);
    const section = within(form).getByRole('region', { name: A.region });
    expect(within(section).getByText(A.awaiting('Legal Approver', 1))).toBeInTheDocument();
    await userEvent.click(within(section).getByRole('button', { name: A.review }));
    expect(opened.at(-1)?.context).toMatchObject({
      dialog: { kind: 'draftApprove', obligationKey: DORA },
      drafts: { selected: { obligationKey: DORA } },
    });
    expect(await screen.findByRole('form', { name: C.approve.title })).toBeInTheDocument();
  });

  it('tells whoever saved the version that someone else must approve it', async () => {
    const { form } = await openDora(DRAFTS.ready);
    const section = within(form).getByRole('region', { name: A.region });
    expect(within(section).getByText(A.blocked.four_eyes)).toBeInTheDocument();
    expect(within(section).queryByRole('button', { name: A.review })).toBeNull();
  });

  it('offers the author on the demo to approve with four-eyes waived, over the page (ADR-52)', async () => {
    const { form, opened } = await openDora(DRAFTS.waivable);
    const section = within(form).getByRole('region', { name: A.region });
    expect(within(section).getByText(A.blocked.four_eyes)).toBeInTheDocument();
    expect(within(section).getByText(A.demoWaiver)).toBeInTheDocument();
    await userEvent.click(within(section).getByRole('button', { name: A.approveWaived }));
    expect(opened.at(-1)?.context).toMatchObject({
      dialog: { kind: 'draftApprove', obligationKey: DORA, waiveFourEyes: true },
    });
  });

  it('offers no waiver on a real incident', async () => {
    const { form } = await openDora(DRAFTS.ready);
    const section = within(form).getByRole('region', { name: A.region });
    expect(within(section).queryByRole('button', { name: A.approveWaived })).toBeNull();
  });

  it('says an approval was given with four-eyes waived on the demo', async () => {
    const { form } = await openDora(DRAFTS.waived);
    const section = within(form).getByRole('region', { name: A.region });
    expect(
      within(section).getByText(/approved by Tomasz Nowak, .*four-eyes waived \(demo\)$/),
    ).toBeInTheDocument();
  });

  it('names who approved the version, as what and when', async () => {
    const { form } = await openDora(DRAFTS.approved);
    const section = within(form).getByRole('region', { name: A.region });
    expect(
      within(section).getByText(/^Legal Approver: approved by Priya Varga, 2026-11-14 /),
    ).toBeInTheDocument();
  });

  it('says when a newer version replaced an approval, so it needs approval again (A1)', async () => {
    const { form } = await openDora(DRAFTS.replaced);
    const section = within(form).getByRole('region', { name: A.region });
    expect(
      within(section).getByText(A.earlier('Priya Varga', 'Legal Approver', 1, 2)),
    ).toBeInTheDocument();
    expect(within(section).getByText(A.awaiting('Legal Approver', 2))).toBeInTheDocument();
  });

  it('marks each notice approved or awaiting approval in the list', async () => {
    const list = {
      ...DRAFTS.list,
      obligations: DRAFTS.list.obligations.map((o, i) => ({
        ...o,
        latestVersion: 1,
        approval: i === 0 ? ('approved' as const) : ('awaiting' as const),
      })),
    };
    showPanel(BOARDS.fresh, {
      'v1.drafts.get': () => ({ ok: true as const, data: list }),
    });
    await userEvent.click(await screen.findByRole('tab', { name: PANEL_COPY.tabs.drafts }));
    const notices = await screen.findByRole('list', { name: C.notices });
    expect(within(notices).getAllByText(/ · Approved$/)).toHaveLength(1);
    expect(within(notices).getAllByText(/ · Awaiting approval$/).length).toBeGreaterThan(0);
  });

  it('files the version with the roles still to approve it, so the dialog asks why', async () => {
    const { form, opened } = await openDora(DRAFTS.ready, {}, BOARDS.decided);
    await userEvent.click(within(form).getByRole('button', { name: C.file.record }));
    expect(opened.at(-1)?.context).toMatchObject({
      dialog: { kind: 'submit', obligationKey: DORA, unapproved: ['legal'] },
    });
  });

  it('offers the approved version too when a newer one awaits approval, so the record names what was sent', async () => {
    const { form, opened } = await openDora(DRAFTS.replaced, {}, BOARDS.decided);
    await userEvent.click(within(form).getByRole('button', { name: C.file.record }));
    const versions = DRAFTS.replaced.selected?.versions ?? [];
    expect(opened.at(-1)?.context).toMatchObject({
      dialog: {
        kind: 'submit',
        draft: { version: 2, contentHash: versions[1]?.contentHash },
        unapproved: ['legal'],
        approvedDraft: { version: 1, contentHash: versions[0]?.contentHash },
      },
    });
  });
});

describe('issue panel: asking for and withdrawing approval (F6.2)', () => {
  const A = C.approval;

  it('asks who could approve, and says whom it asked', async () => {
    const request = vi.fn(() => ({
      ok: true as const,
      data: { drafts: DRAFTS.requested, notified: true },
    }));
    const { form } = await openDora(DRAFTS.ready, { 'v1.drafts.requestApproval': request });
    await userEvent.click(within(form).getByRole('button', { name: A.request }));
    expect(request).toHaveBeenCalledWith({
      obligationKey: DORA,
      version: 1,
      idempotencyKey: expect.stringMatching(/^[0-9a-f-]{36}$/),
    });
    expect(await screen.findByText(A.askedFrom('Priya Varga'))).toBeInTheDocument();
    const section = screen.getByRole('region', { name: A.region });
    expect(
      within(section).getByText(
        /^Approval requested by Tomasz Nowak, 2026-11-14 .*, from Priya Varga\.$/,
      ),
    ).toBeInTheDocument();
    expect(within(section).queryByRole('button', { name: A.request })).toBeNull();
  });

  it('says so when Jira did not post the request', async () => {
    const { form } = await openDora(DRAFTS.ready, {
      'v1.drafts.requestApproval': () => ({
        ok: true as const,
        data: { drafts: DRAFTS.requested, notified: false },
      }),
    });
    await userEvent.click(within(form).getByRole('button', { name: A.request }));
    expect(await screen.findByText(A.notNotified)).toBeInTheDocument();
  });

  it('says nobody was asked when Jira did not post the request, and offers to ask again', async () => {
    const selected = DRAFTS.requested.selected;
    const approval = selected?.approval;
    if (!selected || !approval?.requested) throw new Error('the fixture has a request');
    const unposted = {
      ...DRAFTS.requested,
      selected: {
        ...selected,
        approval: {
          ...approval,
          requested: { ...approval.requested, notified: false },
          canRequest: true,
        },
      },
    };
    const { form } = await openDora(unposted);
    const section = within(form).getByRole('region', { name: A.region });
    expect(
      within(section).getByText(
        /^Tomasz Nowak asked for approval .*, but Jira did not post the comment, so nobody was notified\.$/,
      ),
    ).toBeInTheDocument();
    expect(within(section).getByRole('button', { name: A.request })).toBeInTheDocument();
  });

  it('lists an approval that was withdrawn, with the reason', async () => {
    const { form } = await openDora(DRAFTS.withdrawn);
    const section = within(form).getByRole('region', { name: A.region });
    expect(
      within(section).getByText(
        /^Priya Varga withdrew approval of version 1 as Legal Approver, 2026-11-14 .*: The member states in 2\.6 leave out Spain\.$/,
      ),
    ).toBeInTheDocument();
  });

  it('offers the approver, and only the approver, to withdraw their approval over the page', async () => {
    const { form, opened } = await openDora(DRAFTS.approved, {}, BOARDS.decided, 'acc-priya');
    await userEvent.click(
      within(form).getByRole('button', { name: A.withdrawRole('Legal Approver') }),
    );
    expect(opened.at(-1)?.context).toMatchObject({
      dialog: { kind: 'draftWithdraw', obligationKey: DORA, role: 'legal' },
    });
    expect(await screen.findByRole('form', { name: C.withdraw.title })).toBeInTheDocument();
  });

  it('offers no withdrawal to someone else', async () => {
    const { form } = await openDora(DRAFTS.approved, {}, BOARDS.decided, 'acc-tomasz');
    expect(within(form).queryByRole('button', { name: /^Withdraw my approval/ })).toBeNull();
  });
});
