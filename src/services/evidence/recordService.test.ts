import { createHash } from 'node:crypto';
import type { RoleMapping } from '@clockwork/shared';
import { describe, expect, it, vi } from 'vitest';
import { PermissionError, UpstreamUnavailable } from '../../platform/errors';
import type { ConfluenceReach } from '../../ports/confluence';
import type { CommentBody } from '../../ports/comments';
import { segmentText } from '../../testing/comments';
import { asDrill, DORA, ISSUE, NOW, savedNotice, setup } from '../../testing/draftFixtures';
import { createFakeConfluence, createMemoryRecordState } from '../../testing/recordFakes';
import { createRecordService } from './recordService';
import { RECORD_SPACE } from './recordSpace';

const sha256Bytes = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const MAPPING: RoleMapping = {
  schemaVersion: 1,
  roles: {
    compliance: [{ kind: 'group', groupId: 'g-compliance', name: 'compliance' }],
    auditor: [
      { kind: 'group', groupId: 'g-audit', name: 'auditors' },
      // Confluence knows groups, not Jira project roles (F7 C2).
      { kind: 'project_role', roleId: 10300, name: 'Auditors' },
    ],
    // Not an evidence role: the Account Owner keeps the customer notices.
    account: [{ kind: 'group', groupId: 'g-accounts', name: 'accounts' }],
  },
};

type Harness = Awaited<ReturnType<typeof setup>>;

function record(
  harness: Harness,
  options: {
    reach?: ConfluenceReach;
    mapping?: RoleMapping | null;
    /** How Jira answers the link comment; it records it by default. */
    addInternal?: (issueId: string, body: CommentBody) => Promise<string | null>;
  } = {},
) {
  const confluence = createFakeConfluence(options.reach);
  const state = createMemoryRecordState();
  const comments: { issueId: string; body: CommentBody }[] = [];
  let mapping = options.mapping === undefined ? MAPPING : options.mapping;
  const service = createRecordService({
    ...harness.deps,
    confluence: confluence.port,
    state,
    comments: {
      addInternal: (issueId, body) => {
        comments.push({ issueId, body });
        return options.addInternal?.(issueId, body) ?? Promise.resolve(null);
      },
    },
    roleMapping: () => Promise.resolve(mapping),
    noticeRenderer: harness.deps.renderer,
    recordRenderer: {
      recordPdf: () =>
        Promise.resolve({ bytes: Uint8Array.from([37, 80, 68, 70]), approximated: false }),
    },
    archive: { zip: (files) => Uint8Array.from([files.length]) },
    sha256Bytes,
  });
  return {
    service,
    confluence,
    state,
    comments,
    remap: (next: RoleMapping | null) => {
      mapping = next;
    },
  };
}

/** The DORA notice saved twice and version 2 filed from the draft: six events. */
async function filed() {
  const harness = await savedNotice();
  const v2 = (await harness.incidents.load(ISSUE.id)).drafts.find((d) => d.version === 2);
  await harness.record({
    kind: 'submission',
    submission: {
      id: 's1',
      obligationKey: DORA,
      submittedAt: '2026-11-14T04:40:00.000Z',
      recordedAt: '2026-11-14T04:41:00.000Z',
      recordedBy: 'acc-tomasz',
      channel: 'portal',
      reference: 'CBI-2026-00412',
      draft: { version: 2, contentHash: v2?.contentHash ?? '' },
    },
  });
  return harness;
}

describe('RecordService.syncIncident (F7.3)', () => {
  it('on a fresh site, creates the restricted space, the incident’s page and its files, and links it once', async () => {
    const harness = await filed();
    const { service, confluence, state, comments } = record(harness);
    await expect(service.syncIncident(ISSUE.id)).resolves.toBe('synced');

    expect(confluence.spaces).toHaveLength(1);
    expect(confluence.spaces[0]).toMatchObject({
      key: RECORD_SPACE.key,
      readers: ['g-compliance', 'g-audit'],
      created: { name: 'Regulatory Records' },
    });
    const [page] = confluence.pages;
    expect(page?.title).toBe('INC-412 · Regulatory Record');
    expect(page?.report.obligations.map((o) => o.outcome)).toContainEqual(
      expect.stringContaining('Submitted'),
    );
    expect(page?.attachments.map((a) => a.filename)).toEqual([
      'INC-412-evidence-pack.zip',
      'INC-412-eu-dora-initial-v2.pdf',
    ]);
    expect(page?.attachments[0]).toMatchObject({ mediaType: 'application/zip' });

    expect(comments).toHaveLength(1);
    expect(comments[0]?.issueId).toBe(ISSUE.id);
    const text = comments[0]?.body.flat().map(segmentText).join('') ?? '';
    expect(text).toContain('Regulatory Record');
    // A link only: draft content never reaches the incident (ADR-7).
    expect(JSON.stringify(comments[0]?.body)).toContain(
      `"href":"https://wiki/pages/${page?.id ?? ''}"`,
    );

    await expect(state.incident(ISSUE.id)).resolves.toMatchObject({
      issueKey: 'INC-412',
      pageId: page?.id,
      pageVersion: 1,
      syncedSeq: 6,
      syncedAt: NOW,
      attached: ['INC-412-eu-dora-initial-v2.pdf'],
    });
    await expect(state.reach()).resolves.toEqual({ status: 'available', at: NOW });
  });

  it('does nothing when the page already shows the latest event', async () => {
    const harness = await filed();
    const { service, confluence } = record(harness);
    await service.syncIncident(ISSUE.id);
    await expect(service.syncIncident(ISSUE.id)).resolves.toBe('unchanged');
    expect(confluence.pages[0]?.version).toBe(1);
  });

  it('updates the page and the pack on new evidence, without re-uploading notices or commenting again', async () => {
    const harness = await filed();
    const { service, confluence, comments, state } = record(harness);
    await service.syncIncident(ISSUE.id);
    await harness.record({ kind: 'resume', pauseId: 'p', obligationKey: DORA, resumedAt: NOW });
    await expect(service.syncIncident(ISSUE.id)).resolves.toBe('synced');
    const [page] = confluence.pages;
    expect(page?.version).toBe(2);
    expect(page?.attachments.map((a) => a.filename)).toEqual([
      'INC-412-evidence-pack.zip',
      'INC-412-eu-dora-initial-v2.pdf',
      'INC-412-evidence-pack.zip',
    ]);
    expect(comments).toHaveLength(1);
    await expect(state.incident(ISSUE.id)).resolves.toMatchObject({ pageVersion: 2, syncedSeq: 7 });
  });

  it('writes over a page someone edited in Confluence: the record is Clockwork’s', async () => {
    const harness = await filed();
    const { service, confluence } = record(harness);
    await service.syncIncident(ISSUE.id);
    confluence.editElsewhere(confluence.pages[0]?.id ?? '');
    await harness.record({ kind: 'resume', pauseId: 'p', obligationKey: DORA, resumedAt: NOW });
    await expect(service.syncIncident(ISSUE.id)).resolves.toBe('synced');
    expect(confluence.pages[0]?.version).toBe(3);
  });

  it('creates the page again when someone deleted it, finding the space by its key', async () => {
    const harness = await filed();
    const { service, confluence } = record(harness);
    await service.syncIncident(ISSUE.id);
    confluence.pages.splice(0, 1);
    await harness.record({ kind: 'resume', pauseId: 'p', obligationKey: DORA, resumedAt: NOW });
    await expect(service.syncIncident(ISSUE.id)).resolves.toBe('synced');
    expect(confluence.pages).toHaveLength(1);
    expect(confluence.spaces).toHaveLength(1);
  });

  it('starts a fresh space when its own bookkeeping is lost, never trusting one it cannot prove it made', async () => {
    const harness = await filed();
    const first = record(harness);
    await first.service.syncIncident(ISSUE.id);
    const again = createRecordService({
      ...harness.deps,
      confluence: first.confluence.port,
      state: createMemoryRecordState(),
      comments: { addInternal: vi.fn(() => Promise.resolve(null)) },
      roleMapping: () => Promise.resolve(MAPPING),
      noticeRenderer: harness.deps.renderer,
      recordRenderer: {
        recordPdf: () => Promise.resolve({ bytes: new Uint8Array(), approximated: false }),
      },
      archive: { zip: () => new Uint8Array() },
      sha256Bytes,
    });
    await expect(again.syncIncident(ISSUE.id)).resolves.toBe('synced');
    expect(first.confluence.spaces.map((space) => space.key)).toEqual(['CWRR', 'CWRR2']);
    // The earlier record stays where it was, untouched.
    expect(first.confluence.pages).toHaveLength(2);
  });

  it('keeps no Confluence record of an incident under an issue security level (F7 C10)', async () => {
    const harness = await filed();
    const jira = harness.deps.jira;
    const secured = {
      ...harness,
      deps: {
        ...harness.deps,
        jira: {
          ...jira,
          getIssue: async (key: string) => ({ ...(await jira.getIssue(key)), secured: true }),
        },
      },
    };
    const { service, confluence } = record(secured);
    await expect(service.syncIncident(ISSUE.id)).resolves.toBe('restricted');
    expect(confluence.spaces).toEqual([]);
    expect(confluence.pages).toEqual([]);
  });

  it('keeps no Confluence record of a drill (F10, ADR-39)', async () => {
    const harness = await filed();
    await asDrill(harness.incidents);
    const { service, confluence } = record(harness);
    await expect(service.syncIncident(ISSUE.id)).resolves.toBe('drill');
    expect(confluence.pages).toEqual([]);
  });

  it('keeps no record of an incident stamped as a drill before its drill has started', async () => {
    const harness = await filed();
    const jira = harness.deps.jira;
    const { service, confluence } = record({
      ...harness,
      deps: {
        ...harness.deps,
        jira: {
          ...jira,
          getIssue: async (key: string) => ({ ...(await jira.getIssue(key)), drillId: 'drill-1' }),
        },
      },
    });
    await expect(service.syncIncident(ISSUE.id)).resolves.toBe('drill');
    expect(confluence.pages).toEqual([]);
  });

  it('withdraws a page written before the incident got a security level, even when it is current', async () => {
    const harness = await filed();
    const { service, confluence, state } = record(harness);
    await service.syncIncident(ISSUE.id);
    expect(confluence.pages).toHaveLength(1);
    const jira = harness.deps.jira;
    // The same Confluence and bookkeeping, after someone set a security level.
    const withdrawn = createRecordService({
      ...harness.deps,
      jira: {
        ...jira,
        getIssue: async (key: string) => ({ ...(await jira.getIssue(key)), secured: true }),
      },
      confluence: confluence.port,
      state,
      comments: { addInternal: () => Promise.resolve(null) },
      roleMapping: () => Promise.resolve(MAPPING),
      noticeRenderer: harness.deps.renderer,
      recordRenderer: {
        recordPdf: () => Promise.resolve({ bytes: new Uint8Array(), approximated: false }),
      },
      archive: { zip: () => new Uint8Array() },
      sha256Bytes,
    });
    await expect(withdrawn.syncIncident(ISSUE.id)).resolves.toBe('restricted');
    expect(confluence.pages).toEqual([]);
    await expect(state.incident(ISSUE.id)).resolves.toBeNull();
  });

  it('degrades when Confluence is not connected: the evidence stays in Jira, the state says why', async () => {
    const harness = await filed();
    const { service, confluence, state } = record(harness, { reach: { status: 'unavailable' } });
    await expect(service.syncIncident(ISSUE.id)).resolves.toBe('unavailable');
    expect(confluence.spaces).toEqual([]);
    await expect(state.reach()).resolves.toEqual({ status: 'unavailable', at: NOW });
  });

  it('creates a private space where the site has no space roles yet, and leaves its access to an admin', async () => {
    const harness = await filed();
    const { service, state } = record(harness, {
      reach: { status: 'available', mode: 'legacy', appAccountId: 'app' },
    });
    await service.syncIncident(ISSUE.id);
    await expect(state.space()).resolves.toMatchObject({ mode: 'legacy', managedAccess: false });
  });

  it('has nothing to write for an incident with no evidence', async () => {
    const harness = await setup();
    const confluence = createFakeConfluence();
    const empty = createRecordService({
      ...harness.deps,
      incidents: { ...harness.incidents, chain: () => Promise.resolve([]) },
      confluence: confluence.port,
      state: createMemoryRecordState(),
      comments: { addInternal: vi.fn(() => Promise.resolve(null)) },
      roleMapping: () => Promise.resolve(null),
      noticeRenderer: harness.deps.renderer,
      recordRenderer: {
        recordPdf: () => Promise.resolve({ bytes: new Uint8Array(), approximated: false }),
      },
      archive: { zip: () => new Uint8Array() },
      sha256Bytes,
    });
    await expect(empty.syncIncident(ISSUE.id)).resolves.toBe('unchanged');
    expect(confluence.pages).toEqual([]);
  });
});

describe('RecordService.syncIncident, Confluence refusing', () => {
  it('stops on a refusal, keeping the page where it was and saying Confluence refused', async () => {
    const harness = await filed();
    const { service, confluence, state } = record(harness);
    await service.syncIncident(ISSUE.id);
    confluence.port.updatePage = () => Promise.reject(new PermissionError());
    await harness.record({ kind: 'resume', pauseId: 'p', obligationKey: DORA, resumedAt: NOW });
    await expect(service.syncIncident(ISSUE.id)).resolves.toBe('unavailable');
    await expect(state.incident(ISSUE.id)).resolves.toMatchObject({ syncedSeq: 6 });
    await expect(state.reach()).resolves.toMatchObject({ status: 'unavailable' });
  });

  it('keeps the page and its one comment when an upload is refused, and finishes on the next run', async () => {
    const harness = await filed();
    const { service, confluence, comments, state } = record(harness);
    const attach = confluence.port.attach.bind(confluence.port);
    confluence.port.attach = () =>
      Promise.reject(new UpstreamUnavailable(undefined, { retryable: false, status: 400 }));
    await expect(service.syncIncident(ISSUE.id)).rejects.toBeInstanceOf(UpstreamUnavailable);
    expect(comments).toHaveLength(1);
    const kept = await state.incident(ISSUE.id);
    expect(kept).toMatchObject({ pageId: confluence.pages[0]?.id, syncedSeq: 0, attached: [] });

    confluence.port.attach = attach;
    await expect(service.syncIncident(ISSUE.id)).resolves.toBe('synced');
    expect(comments).toHaveLength(1);
    expect(confluence.pages).toHaveLength(1);
    await expect(state.incident(ISSUE.id)).resolves.toMatchObject({ syncedSeq: 6 });
  });

  it('posts the link comment on a later run when it failed the first time', async () => {
    const harness = await filed();
    const fail = new UpstreamUnavailable(undefined, { retryable: true, status: 503 });
    const addInternal = vi.fn().mockRejectedValueOnce(fail).mockResolvedValue(undefined);
    const { service, comments } = record(harness, { addInternal });
    await expect(service.syncIncident(ISSUE.id)).rejects.toBe(fail);
    await expect(service.syncIncident(ISSUE.id)).resolves.toBe('synced');
    await expect(service.syncIncident(ISSUE.id)).resolves.toBe('unchanged');
    // Asked twice, posted once.
    expect(comments).toHaveLength(2);
    expect(addInternal).toHaveBeenCalledTimes(2);
  });

  it('records that Confluence refused it mid-sync, so the tab says so instead of waiting', async () => {
    const harness = await filed();
    const { service, confluence, state } = record(harness);
    confluence.port.createPage = () => Promise.reject(new PermissionError());
    await expect(service.syncIncident(ISSUE.id)).resolves.toBe('unavailable');
    await expect(state.reach()).resolves.toEqual({ status: 'unavailable', at: NOW });
  });

  it('rewrites the page on request even when the bookkeeping says it is current', async () => {
    const harness = await filed();
    const { service, confluence } = record(harness);
    await service.syncIncident(ISSUE.id);
    confluence.pages.splice(0, 1);
    await expect(service.syncIncident(ISSUE.id)).resolves.toBe('unchanged');
    await expect(service.syncIncident(ISSUE.id, { force: true })).resolves.toBe('synced');
    expect(confluence.pages).toHaveLength(1);
  });

  it('names the page in the comment without a link when Confluence gives no address', async () => {
    const harness = await filed();
    const { service, confluence, comments } = record(harness);
    const create = confluence.port.createPage.bind(confluence.port);
    confluence.port.createPage = async (...args) => ({ ...(await create(...args)), url: null });
    await service.syncIncident(ISSUE.id);
    expect(JSON.stringify(comments[0]?.body)).not.toContain('href');
  });
});

describe('RecordService.syncReaders (F7 C2)', () => {
  it('puts the readers right on the next incident sync when a readers job was lost', async () => {
    const harness = await filed();
    const { service, confluence, remap } = record(harness);
    await service.syncIncident(ISSUE.id);
    remap({
      schemaVersion: 1,
      roles: { auditor: [{ kind: 'group', groupId: 'g-new-audit', name: 'a' }] },
    });
    await harness.record({ kind: 'resume', pauseId: 'p', obligationKey: DORA, resumedAt: NOW });
    await service.syncIncident(ISSUE.id);
    expect(confluence.spaces[0]?.readers).toEqual(['g-new-audit']);
  });

  it('gives the space to exactly the groups holding an evidence role', async () => {
    const harness = await filed();
    const { service, confluence, state, remap } = record(harness);
    await service.syncIncident(ISSUE.id);
    remap({
      schemaVersion: 1,
      roles: { executive: [{ kind: 'group', groupId: 'g-board', name: 'board' }] },
    });
    await service.syncReaders();
    expect(confluence.spaces[0]?.readers).toEqual(['g-board']);
    await expect(state.space()).resolves.toMatchObject({ readerGroupIds: ['g-board'] });
  });

  it('waits for the first record before there is a space to give', async () => {
    const harness = await filed();
    const { service, confluence } = record(harness);
    await service.syncReaders();
    expect(confluence.spaces).toEqual([]);
  });
});

describe('RecordService.status (F7 C6, C7)', () => {
  it('says whether the incident’s record is up to date, behind, or cannot be written', async () => {
    const harness = await filed();
    const { service } = record(harness);
    await expect(service.status(ISSUE.id, 6)).resolves.toEqual({
      status: 'pending',
      url: null,
      syncedAt: null,
    });
    await service.syncIncident(ISSUE.id);
    await expect(service.status(ISSUE.id, 6)).resolves.toMatchObject({
      status: 'ready',
      syncedAt: NOW,
    });
    await expect(service.status(ISSUE.id, 7)).resolves.toMatchObject({ status: 'pending' });
    const off = record(harness, { reach: { status: 'unavailable' } });
    await off.service.syncIncident(ISSUE.id);
    await expect(off.service.status(ISSUE.id, 6)).resolves.toEqual({
      status: 'not_connected',
      url: null,
      syncedAt: null,
    });
  });
});
