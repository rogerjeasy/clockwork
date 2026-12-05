import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { EVIDENCE_COPY, shortHash, type EvidenceView } from '@clockwork/shared';
import { formatDual } from '@clockwork/shared/time';
import { COPY } from '@clockwork/ui-shared';
import { BOARDS, EVIDENCE, type FakeHandlers } from '@clockwork/ui-shared/testing';
import { describe, expect, it, vi } from 'vitest';
import { EVIDENCE_TAB_COPY, PANEL_COPY } from '../../copy';
import { showPanel } from '../../testing/showPanel';

const C = EVIDENCE_TAB_COPY;
// The zone renderWithPlatform gives the signed-in person.
const ZONE = 'Europe/Paris';

async function openEvidence(view: EvidenceView = EVIDENCE.full, extra: FakeHandlers = {}) {
  const calls: { key: string; payload: unknown }[] = [];
  const record =
    <T,>(key: string, answer: () => T) =>
    (payload: unknown) => {
      calls.push({ key, payload });
      return answer();
    };
  showPanel(BOARDS.decided, {
    'v1.evidence.get': record('v1.evidence.get', () => ({ ok: true as const, data: view })),
    ...extra,
  });
  await userEvent.click(await screen.findByRole('tab', { name: PANEL_COPY.tabs.evidence }));
  const region = await screen.findByRole('region', { name: C.region });
  return { region, calls };
}

const entries = (region: HTMLElement) =>
  within(within(region).getByRole('list', { name: C.region })).getAllByRole('listitem');

describe('issue panel: the Evidence tab (DESIGN.md S8)', () => {
  it('shows the tab only to the evidence roles (F7 V1)', async () => {
    showPanel(BOARDS.readOnly);
    await screen.findByRole('tab', { name: PANEL_COPY.tabs.clocks });
    expect(screen.queryByRole('tab', { name: PANEL_COPY.tabs.evidence })).not.toBeInTheDocument();
  });

  it('lists every event oldest first, with when, what, who and its hash', async () => {
    const { region } = await openEvidence();
    // The region is there while the record loads; the list follows it.
    await within(region).findByRole('list', { name: C.region });
    const items = entries(region);
    expect(items).toHaveLength(EVIDENCE.full.entries.length);
    const decision = items[2];
    if (!decision) throw new Error('the record has a decision');
    expect(within(decision).getByText('DORA: Major ICT-related incident')).toBeInTheDocument();
    expect(within(decision).getByText(EVIDENCE_COPY.category.decision)).toBeInTheDocument();
    expect(within(decision).getByText('by Tomasz Nowak')).toBeInTheDocument();
    expect(
      within(decision).getByText(formatDual('2026-11-14T01:44:00.000Z', ZONE)),
    ).toBeInTheDocument();
    const hash = EVIDENCE.full.entries[2]?.hash ?? '';
    expect(
      within(decision).getByRole('button', { name: C.hash.label(shortHash(hash)) }),
    ).toHaveTextContent(shortHash(hash));
    // The owner was chased by Clockwork itself.
    expect(within(items[4] ?? region).getByText(`by ${C.system}`)).toBeInTheDocument();
  });

  it('expands an event to its details and the data recorded with it', async () => {
    const { region } = await openEvidence();
    const submission = entries(region).at(-1);
    if (!submission) throw new Error('the record ends with the submission');
    await userEvent.click(within(submission).getByRole('button', { name: C.showDetails }));
    const details = within(submission).getByRole('group', {
      name: C.detailsLabel('Submitted: DORA · Initial notification, Northwind Payments Ltd'),
    });
    expect(within(details).getByText('Reference')).toBeInTheDocument();
    expect(within(details).getByText('CBI-2026-00412')).toBeInTheDocument();
    expect(
      within(details).getByText(formatDual('2026-11-14T05:40:00.000Z', ZONE)),
    ).toBeInTheDocument();
    expect(within(details).getByText(C.recordedData)).toBeInTheDocument();
    expect(within(details).getByText(/"reference": "CBI-2026-00412"/)).toBeInTheDocument();
    await userEvent.click(within(submission).getByRole('button', { name: C.hideDetails }));
    expect(within(submission).queryByRole('group')).not.toBeInTheDocument();
  });

  it('names the people an event asked', async () => {
    const { region } = await openEvidence();
    const request = entries(region)[5];
    if (!request) throw new Error('the record has a request');
    await userEvent.click(within(request).getByRole('button', { name: C.showDetails }));
    expect(within(request).getByText('Priya Varga')).toBeInTheDocument();
  });

  it('copies the full hash on click and says so', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const { region } = await openEvidence();
    const hash = EVIDENCE.full.entries[0]?.hash ?? '';
    await userEvent.click(
      within(region).getByRole('button', { name: C.hash.label(shortHash(hash)) }),
    );
    expect(writeText).toHaveBeenCalledWith(hash);
    expect(await within(region).findByText(C.hash.copied)).toBeInTheDocument();
  });

  it('says how to copy by hand when the browser refuses', async () => {
    const writeText = vi.fn(() => Promise.reject(new Error('denied')));
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const { region } = await openEvidence();
    const hash = EVIDENCE.full.entries[0]?.hash ?? '';
    await userEvent.click(
      within(region).getByRole('button', { name: C.hash.label(shortHash(hash)) }),
    );
    expect(await within(region).findByText(C.hash.failed)).toBeInTheDocument();
  });

  it('says how to copy by hand in a browser without a clipboard', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
    const { region } = await openEvidence();
    const hash = EVIDENCE.full.entries[0]?.hash ?? '';
    await userEvent.click(
      within(region).getByRole('button', { name: C.hash.label(shortHash(hash)) }),
    );
    expect(await within(region).findByText(C.hash.failed)).toBeInTheDocument();
  });

  it('verifies the chain on the server and shows the result', async () => {
    const { region, calls } = await openEvidence(EVIDENCE.full, {
      'v1.evidence.verify': () => ({ ok: true, data: EVIDENCE.verified }),
    });
    await userEvent.click(within(region).getByRole('button', { name: C.verify.button }));
    const verified = EVIDENCE.verified;
    if (verified.status !== 'valid') throw new Error('the fixture verifies');
    expect(
      await within(region).findByText(
        C.verify.valid(verified.events, shortHash(verified.headHash)),
      ),
    ).toBeInTheDocument();
    expect(calls.map((c) => c.key)).toContain('v1.evidence.get');
  });

  it('shows a broken chain plainly, with the first event that breaks it', async () => {
    const { region } = await openEvidence(EVIDENCE.full, {
      'v1.evidence.verify': () => ({ ok: true, data: EVIDENCE.broken }),
    });
    await userEvent.click(within(region).getByRole('button', { name: C.verify.button }));
    expect(await within(region).findByText(C.verify.brokenTitle)).toBeInTheDocument();
    expect(within(region).getByText(C.verify.broken.hash_mismatch(3))).toBeInTheDocument();
  });

  it('says when verification could not run', async () => {
    const { region } = await openEvidence(EVIDENCE.full, {
      'v1.evidence.verify': () => ({
        ok: false,
        error: {
          code: 'UPSTREAM_UNAVAILABLE',
          message: 'Try again.',
          retryable: true,
          requestId: 'r',
        },
      }),
    });
    await userEvent.click(within(region).getByRole('button', { name: C.verify.button }));
    expect(await within(region).findByText('Try again.')).toBeInTheDocument();
  });

  it('exports the evidence pack as a download, and offers it again', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:clockwork/pack');
    URL.revokeObjectURL = vi.fn();
    const taken: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      taken.push(this.download);
    });
    const pack = {
      filename: 'INC-412-evidence-20261114T0610Z.zip',
      mediaType: 'application/zip' as const,
      base64: btoa('PK'),
      files: 7,
    };
    const asked: unknown[] = [];
    const { region } = await openEvidence(EVIDENCE.full, {
      'v1.evidence.exportPack': (payload) => {
        asked.push(payload);
        return { ok: true, data: pack };
      },
    });
    await userEvent.click(within(region).getByRole('button', { name: C.pack.button }));
    expect(await within(region).findByText(C.pack.done(pack.filename, 7))).toBeInTheDocument();
    expect(taken).toEqual([pack.filename]);
    expect(asked).toEqual([{ idempotencyKey: expect.any(String) }]);
    await userEvent.click(within(region).getByRole('button', { name: C.pack.again }));
    expect(taken).toEqual([pack.filename, pack.filename]);
  });

  it('says why a pack could not be exported', async () => {
    const { region } = await openEvidence(EVIDENCE.full, {
      'v1.evidence.exportPack': () => ({
        ok: false,
        error: {
          code: 'RULE',
          message: 'This evidence pack is too large.',
          retryable: false,
          requestId: 'r',
        },
      }),
    });
    await userEvent.click(within(region).getByRole('button', { name: C.pack.button }));
    expect(await within(region).findByText('This evidence pack is too large.')).toBeInTheDocument();
  });

  it('offers no export to someone who may only read the record', async () => {
    const { region } = await openEvidence({ ...EVIDENCE.full, can: { exportPack: false } });
    expect(within(region).queryByRole('button', { name: C.pack.button })).not.toBeInTheDocument();
  });

  it('says a Northwind demo incident is demo data, not a legal record (F12)', async () => {
    const { region } = await openEvidence({
      ...EVIDENCE.full,
      demo: { requestedBy: 'acc-ana', at: EVIDENCE.full.generatedAt },
    });
    expect(within(region).getByText(C.demo.body)).toBeVisible();
  });

  it('links the Confluence record once it is up to date (F7 C7)', async () => {
    const url = 'https://northwind.atlassian.net/wiki/spaces/CWRR/pages/131073';
    const { region } = await openEvidence({
      ...EVIDENCE.full,
      record: { status: 'ready', url, syncedAt: '2026-11-14T06:05:00.000Z' },
    });
    // Atlaskit adds that the link opens a new window to its accessible name.
    expect(
      within(region).getByRole('link', { name: new RegExp(`^${C.record.open}`) }),
    ).toHaveAttribute('href', url);
    expect(
      within(region).getByText(C.record.ready(formatDual('2026-11-14T06:05:00.000Z', ZONE))),
    ).toBeInTheDocument();
  });

  it('says the record is on its way, still linking the page it has', async () => {
    const { region } = await openEvidence({
      ...EVIDENCE.full,
      record: { status: 'pending', url: null, syncedAt: null },
    });
    expect(within(region).getByText(C.record.pending)).toBeInTheDocument();
    expect(
      within(region).queryByRole('link', { name: new RegExp(`^${C.record.open}`) }),
    ).not.toBeInTheDocument();
  });

  it('brings the record up to date on request (F7 C8)', async () => {
    const asked: unknown[] = [];
    const { region } = await openEvidence(
      { ...EVIDENCE.full, record: { status: 'pending', url: null, syncedAt: null } },
      {
        'v1.evidence.syncRecord': (payload) => {
          asked.push(payload);
          return { ok: true, data: { scheduled: true } };
        },
      },
    );
    await userEvent.click(within(region).getByRole('button', { name: C.record.update }));
    expect(await within(region).findByText(C.record.queued)).toBeInTheDocument();
    expect(asked).toEqual([{}]);
  });

  it('says why an update could not be queued', async () => {
    const { region } = await openEvidence(
      {
        ...EVIDENCE.full,
        record: { status: 'ready', url: null, syncedAt: '2026-11-14T06:05:00.000Z' },
      },
      {
        'v1.evidence.syncRecord': () => ({
          ok: false,
          error: {
            code: 'UPSTREAM_UNAVAILABLE',
            message: 'Try later.',
            retryable: true,
            requestId: 'r',
          },
        }),
      },
    );
    await userEvent.click(within(region).getByRole('button', { name: C.record.update }));
    expect(await within(region).findByText('Try later.')).toBeInTheDocument();
  });

  it('says why an incident under a security level has no Confluence record (F7 C10)', async () => {
    const { region } = await openEvidence({
      ...EVIDENCE.full,
      record: { status: 'restricted', url: null, syncedAt: null },
    });
    expect(within(region).getByText(C.record.restricted)).toBeInTheDocument();
    expect(within(region).queryByRole('button', { name: C.record.update })).not.toBeInTheDocument();
  });

  it('says what to do when Confluence is not connected (F7 C6)', async () => {
    const { region } = await openEvidence({
      ...EVIDENCE.full,
      record: { status: 'not_connected', url: null, syncedAt: null },
    });
    expect(within(region).getByText(C.record.notConnectedTitle)).toBeInTheDocument();
    expect(within(region).getByText(C.record.notConnected)).toBeInTheDocument();
    expect(within(region).queryByRole('button', { name: C.record.update })).not.toBeInTheDocument();
  });

  it('says when nothing is recorded yet', async () => {
    showPanel(BOARDS.decided, {
      'v1.evidence.get': () => ({ ok: true, data: EVIDENCE.empty }),
    });
    await userEvent.click(await screen.findByRole('tab', { name: PANEL_COPY.tabs.evidence }));
    expect(await screen.findByText(C.empty.title)).toBeInTheDocument();
  });

  it('keeps the record when names are unavailable, showing account ids', async () => {
    const { region } = await openEvidence(EVIDENCE.namesUnavailable);
    expect(within(region).getByText(C.degraded.peopleTitle)).toBeInTheDocument();
    expect(within(region).getAllByText('by acc-tomasz').length).toBeGreaterThan(0);
  });

  it('says how many older events are left out', async () => {
    const { region } = await openEvidence({ ...EVIDENCE.full, omitted: 12 });
    expect(within(region).getByText(C.omitted(12))).toBeInTheDocument();
  });

  it('shows who can grant access when the server refuses', async () => {
    showPanel(BOARDS.decided, {
      'v1.evidence.get': () => ({
        ok: false,
        error: { code: 'PERMISSION', message: 'No.', retryable: false, requestId: 'r' },
      }),
    });
    await userEvent.click(await screen.findByRole('tab', { name: PANEL_COPY.tabs.evidence }));
    expect(await screen.findByText(COPY.noAccess.title)).toBeInTheDocument();
  });
});
