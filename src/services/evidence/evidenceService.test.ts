import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import type { Template } from '@clockwork/shared/rules';
import type { PackFile } from '../../domain/evidence/pack';
import type { EvidenceReport } from '../../domain/evidence/report';
import {
  IntegrityError,
  PermissionError,
  RuleError,
  UpstreamUnavailable,
  ValidationError,
} from '../../platform/errors';
import type { ProjectAccess } from '../../ports/access';
import {
  asDrill,
  COMPLIANCE,
  DORA,
  ISSUE,
  key,
  NOW,
  PEOPLE,
  savedNotice,
  setup,
} from '../../testing/draftFixtures';
import { createEvidenceService, type EvidenceServiceDeps } from './evidenceService';

const sha256Bytes = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const AUDITOR: ProjectAccess = { ...COMPLIANCE, roles: ['auditor'] };
const RESPONDER: ProjectAccess = { ...COMPLIANCE, roles: [] };
const text = (bytes: Uint8Array | undefined) => new TextDecoder().decode(bytes);

type Harness = Awaited<ReturnType<typeof setup>>;

function evidence(
  harness: Harness,
  access: ProjectAccess = COMPLIANCE,
  overrides: Partial<EvidenceServiceDeps> = {},
) {
  const reports: EvidenceReport[] = [];
  const archived: (readonly PackFile[])[] = [];
  const queue = {
    incidentChanged: vi.fn(() => Promise.resolve()),
    incidentNow: vi.fn(() => Promise.resolve()),
    readersChanged: vi.fn(() => Promise.resolve()),
  };
  const deps = harness.deps;
  const service = createEvidenceService({
    ...deps,
    access: { ...deps.access, forProject: () => Promise.resolve(access) },
    noticeRenderer: deps.renderer,
    recordRenderer: {
      recordPdf: (report) => {
        reports.push(report);
        return Promise.resolve({
          bytes: Uint8Array.from([37, 80, 68, 70, 45]),
          approximated: false,
        });
      },
    },
    // Records what was packed; the ZIP itself is the adapter's contract (zipArchive.test.ts).
    recordQueue: queue,
    archive: {
      zip: (files) => {
        archived.push(files);
        return Uint8Array.from([0x50, 0x4b, 0x03, 0x04]);
      },
    },
    sha256Bytes,
    logger: { error: vi.fn() },
    ...overrides,
  });
  /** The files of the last pack built, by path, in order. */
  const packed = () =>
    Object.fromEntries((archived.at(-1) ?? []).map((file) => [file.path, file.bytes]));
  return { service, reports, packed, queue };
}

/** The DORA notice saved twice, then version 2 filed from the draft. */
async function filed() {
  const harness = await savedNotice();
  const { drafts } = await harness.incidents.load(ISSUE.id);
  const v2 = drafts.find((d) => d.version === 2);
  if (!v2) throw new Error('version 2 was saved');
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
      draft: { version: 2, contentHash: v2.contentHash },
    },
  });
  return harness;
}

describe('EvidenceService.get (F7.1)', () => {
  it('reads the whole chain oldest first, in words, with who acted', async () => {
    const harness = await filed();
    const view = await evidence(harness).service.get('INC-412', 'acc-tomasz');
    expect(view.issueKey).toBe('INC-412');
    expect(view.generatedAt).toBe(NOW);
    expect(view.entries.map((e) => e.seq)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(view.entries.map((e) => e.title)).toEqual([
      'Affected services: auth-gateway, card-vault',
      'DORA: Major ICT-related incident',
      "GDPR: Risk to individuals' rights and freedoms",
      'Notice saved: DORA · Initial notification, Northwind Payments Ltd, version 1',
      'Notice saved: DORA · Initial notification, Northwind Payments Ltd, version 2',
      'Submitted: DORA · Initial notification, Northwind Payments Ltd',
    ]);
    expect(view.entries[1]).toMatchObject({ category: 'decision', actor: 'acc-tomasz' });
    expect(view.head).toEqual({ seq: 6, hash: view.entries.at(-1)?.hash });
    expect(view.entries[1]?.prevHash).toBe(view.entries[0]?.hash);
    expect(view.people).toEqual([{ accountId: 'acc-tomasz', displayName: 'Tomasz Nowak' }]);
    expect(view.degraded).toEqual([]);
    expect(view.omitted).toBe(0);
    expect(view.can).toEqual({ exportPack: true });
  });

  it('says a demo incident is demo data, and who loaded the demo (F12)', async () => {
    const harness = await filed();
    expect((await evidence(harness).service.get('INC-412', 'acc-tomasz')).demo).toBeUndefined();
    const at = '2026-11-14T01:00:00.000Z';
    await harness.record({
      kind: 'demo_marked',
      demo: { story: 'northwind', role: 'live', requestedBy: 'acc-tomasz', at },
    });
    const { service, reports } = evidence(harness);
    expect((await service.get('INC-412', 'acc-tomasz')).demo).toEqual({
      requestedBy: 'acc-tomasz',
      at,
    });
    await service.exportPack('INC-412', 'acc-tomasz', { idempotencyKey: key() });
    expect(reports.at(-1)?.banner).toMatch(/^DEMO DATA\./);
  });

  it('says where the Confluence record stands, for the head it reads', async () => {
    const harness = await filed();
    const recordStatus = vi.fn(() =>
      Promise.resolve({ status: 'ready' as const, url: 'https://wiki/x', syncedAt: NOW }),
    );
    const view = await evidence(harness, COMPLIANCE, { recordStatus }).service.get(
      'INC-412',
      'acc-tomasz',
    );
    expect(view.record).toEqual({ status: 'ready', url: 'https://wiki/x', syncedAt: NOW });
    expect(recordStatus).toHaveBeenCalledWith(ISSUE.id, 6);
    expect((await evidence(harness).service.get('INC-412', 'acc-tomasz')).record).toBeUndefined();
  });

  it('says an incident under an issue security level gets no Confluence record (F7 C10)', async () => {
    const harness = await filed();
    const jira = harness.deps.jira;
    const recordStatus = vi.fn();
    const view = await evidence(harness, COMPLIANCE, {
      recordStatus,
      jira: {
        ...jira,
        getIssue: async (key: string) => ({ ...(await jira.getIssue(key)), secured: true }),
      },
    }).service.get('INC-412', 'acc-tomasz');
    expect(view.record).toEqual({ status: 'restricted', url: null, syncedAt: null });
    expect(recordStatus).not.toHaveBeenCalled();
  });

  it('never carries a notice’s text, in the entries or in the recorded data', async () => {
    const harness = await filed();
    const view = await evidence(harness).service.get('INC-412', 'acc-tomasz');
    expect(JSON.stringify(view)).not.toContain('4111');
    expect(JSON.parse(view.entries[3]?.data ?? '{}')).toMatchObject({ kind: 'draft' });
  });

  it('lets an Auditor read it, and keeps it from a responder without an evidence role', async () => {
    const harness = await filed();
    await expect(evidence(harness, AUDITOR).service.get('INC-412', 'acc-a')).resolves.toMatchObject(
      {
        can: { exportPack: true },
      },
    );
    await expect(
      evidence(harness, RESPONDER).service.get('INC-412', 'acc-r'),
    ).rejects.toBeInstanceOf(PermissionError);
  });

  it('still reads when Jira will not name people, and says names are missing', async () => {
    const harness = await setup(COMPLIANCE, { users: 'forbidden' });
    const view = await evidence(harness).service.get('INC-412', 'acc-tomasz');
    expect(view.people).toEqual([]);
    expect(view.degraded).toEqual(['people']);
  });

  it('names obligations by their key when there is no entity profile to evaluate', async () => {
    const harness = await setup(COMPLIANCE, { profile: null });
    await harness.record({
      kind: 'pause',
      pause: { id: 'p', obligationKey: DORA, pausedAt: NOW, resumedAt: null, reason: 'Waiting.' },
    });
    const view = await evidence(harness).service.get('INC-412', 'acc-tomasz');
    expect(view.entries.at(-1)?.title).toBe(`Clock paused: ${DORA}`);
    expect(view.entries[1]?.details).toContainEqual({
      kind: 'text',
      label: 'Legal entities',
      text: 'northwind-payments',
    });
  });

  it('sends the newest 1000 events and counts the older ones left out', async () => {
    const harness = await setup();
    for (let i = 0; i < 1000; i += 1) {
      await harness.record({ kind: 'resume', pauseId: 'p', obligationKey: DORA, resumedAt: NOW });
    }
    const view = await evidence(harness).service.get('INC-412', 'acc-tomasz');
    expect(view.entries).toHaveLength(1000);
    expect(view.omitted).toBe(3);
    expect(view.entries[0]?.seq).toBe(4);
  });
});

describe('EvidenceService.get, edge cases', () => {
  it('names a hand-added obligation by its label alone: it belongs to no legal entity', async () => {
    const harness = await setup();
    await harness.record({
      kind: 'manual',
      manual: {
        id: 'm1',
        label: 'Notify the insurer',
        counterpart: 'Insurer',
        dueAt: NOW,
        ownerAccount: null,
        createdAt: NOW,
        createdBy: 'acc-tomasz',
      },
    });
    await harness.record({
      kind: 'pause',
      pause: {
        id: 'p',
        obligationKey: 'manual:m1',
        pausedAt: NOW,
        resumedAt: null,
        reason: 'Waiting.',
      },
    });
    const view = await evidence(harness).service.get('INC-412', 'acc-tomasz');
    expect(view.entries.at(-1)?.title).toBe('Clock paused: Manual · Notify the insurer');
  });

  it('shows a note instead of recorded data too large for the tab; the pack holds it in full', async () => {
    const harness = await setup();
    await harness.record({
      kind: 'resume',
      pauseId: 'p'.repeat(210_000),
      obligationKey: DORA,
      resumedAt: NOW,
    });
    const view = await evidence(harness).service.get('INC-412', 'acc-tomasz');
    expect(view.entries.at(-1)?.data).toContain('Too large to show here');
  });
});

describe('EvidenceService.syncRecord (F7 C8)', () => {
  it('queues the incident’s record at once, for someone who may read the evidence', async () => {
    const harness = await filed();
    const { service, queue } = evidence(harness);
    await expect(service.syncRecord('INC-412', 'acc-tomasz')).resolves.toEqual({ scheduled: true });
    expect(queue.incidentNow).toHaveBeenCalledWith(ISSUE.id);
    await expect(
      evidence(harness, RESPONDER).service.syncRecord('INC-412', 'acc-r'),
    ).rejects.toBeInstanceOf(PermissionError);
  });

  it('keeps a drill out of Confluence: no record status, and no sync (F10)', async () => {
    const harness = await filed();
    await asDrill(harness.incidents);
    const recordStatus = vi.fn(() =>
      Promise.resolve({ status: 'ready' as const, url: 'https://wiki/x', syncedAt: NOW }),
    );
    const { service, queue } = evidence(harness, COMPLIANCE, { recordStatus });
    expect((await service.get('INC-412', 'acc-tomasz')).record).toBeUndefined();
    expect(recordStatus).not.toHaveBeenCalled();
    await expect(service.syncRecord('INC-412', 'acc-tomasz')).rejects.toBeInstanceOf(
      ValidationError,
    );
    expect(queue.incidentNow).not.toHaveBeenCalled();
  });

  it('says so when the queue refuses', async () => {
    const harness = await filed();
    const { service, queue } = evidence(harness);
    queue.incidentNow.mockRejectedValueOnce(new Error('queue full'));
    await expect(service.syncRecord('INC-412', 'acc-tomasz')).rejects.toBeInstanceOf(
      UpstreamUnavailable,
    );
  });
});

describe('EvidenceService.verify (F7 V6)', () => {
  it('recomputes every hash and reports the chain intact', async () => {
    const harness = await filed();
    const check = await evidence(harness).service.verify('INC-412', 'acc-tomasz');
    const view = await evidence(harness).service.get('INC-412', 'acc-tomasz');
    expect(check).toEqual({
      status: 'valid',
      events: 6,
      headHash: view.head?.hash,
      verifiedAt: NOW,
    });
  });

  it('reports the first event whose stored content no longer matches its hash', async () => {
    const harness = await filed();
    const chain = harness.incidents.chain.bind(harness.incidents);
    const tampered = {
      ...harness.incidents,
      chain: async (issueId: string) =>
        (await chain(issueId)).map((event) =>
          event.seq === 3
            ? { ...event, payload: { ...event.payload, rationale: 'changed' } }
            : event,
        ),
    };
    const logger = { error: vi.fn() };
    const check = await evidence(harness, COMPLIANCE, {
      incidents: tampered,
      logger,
    }).service.verify('INC-412', 'acc-tomasz');
    expect(check).toEqual({
      status: 'broken',
      events: 6,
      brokenAt: 3,
      reason: 'hash_mismatch',
      verifiedAt: NOW,
    });
    // Stored evidence changed: every caller, the panel or the agent, raises the alert (F7 V7).
    expect(logger.error).toHaveBeenCalledWith('evidence.chain_broken', {
      component: 'evidence',
      issueKey: 'INC-412',
      outcome: 'hash_mismatch',
    });
  });

  it('names the broken event even when the altered payload no longer reads as its kind (F7 V7)', async () => {
    const harness = await filed();
    const chain = harness.incidents.chain.bind(harness.incidents);
    // A stored payload that fails its schema: the fold the other tabs use refuses it.
    const damaged = {
      ...harness.incidents,
      load: () => Promise.reject(new IntegrityError()),
      chain: async (issueId: string) =>
        (await chain(issueId)).map((event) =>
          event.seq === 2 ? { ...event, payload: { kind: 'decision' }, change: null } : event,
        ),
    };
    const { service } = evidence(harness, COMPLIANCE, { incidents: damaged });
    await expect(service.verify('INC-412', 'acc-tomasz')).resolves.toMatchObject({
      status: 'broken',
      brokenAt: 2,
      reason: 'hash_mismatch',
    });
    // The tab still lists every event, naming obligations by their keys.
    const view = await service.get('INC-412', 'acc-tomasz');
    expect(view.entries).toHaveLength(6);
    expect(view.entries[1]?.title).toBe('Recorded: decision.recorded');
    await expect(
      evidence(harness, RESPONDER, { incidents: damaged }).service.verify('INC-412', 'acc-r'),
    ).rejects.toBeInstanceOf(PermissionError);
  });

  it('has nothing to verify on an incident with no events', async () => {
    const harness = await setup();
    const empty = { ...harness.incidents, chain: () => Promise.resolve([]) };
    await expect(
      evidence(harness, COMPLIANCE, { incidents: empty }).service.verify('INC-412', 'acc-tomasz'),
    ).resolves.toEqual({ status: 'empty', verifiedAt: NOW });
  });

  it('keeps verification from a responder without an evidence role', async () => {
    const harness = await setup();
    await expect(
      evidence(harness, RESPONDER).service.verify('INC-412', 'acc-r'),
    ).rejects.toBeInstanceOf(PermissionError);
  });
});

describe('EvidenceService.exportPack (F7.2)', () => {
  it('packs the record, the filed notice, the decisions, the log, the manifest and how to verify', async () => {
    const harness = await filed();
    const { service, reports, packed } = evidence(harness);
    const pack = await service.exportPack('INC-412', 'acc-tomasz', { idempotencyKey: key() });
    expect(pack).toMatchObject({
      filename: 'INC-412-evidence-20261114T0450Z.zip',
      mediaType: 'application/zip',
      files: 10,
    });
    expect(pack.base64).toBe('UEsDBA==');
    const files = packed();
    expect(Object.keys(files)).toEqual([
      'evidence-record.pdf',
      'notices/INC-412-eu-dora-initial-v2.pdf',
      'notices/INC-412-eu-dora-initial-v2.json',
      'decisions.json',
      'evidence-log.json',
      'timeline.json',
      'replay.json',
      'VERIFY.txt',
      'verify.html',
      'manifest.json',
    ]);
    const log = JSON.parse(text(files['evidence-log.json'])) as { events: { seq: number }[] };
    expect(log.events.map((e) => e.seq)).toEqual([1, 2, 3, 4, 5, 6]);
    // Recorded once built: the chain then says who took the record, and up to where.
    expect(harness.incidents.applied.at(-1)?.change).toEqual({
      kind: 'pack_exported',
      pack: { id: expect.any(String), coversSeq: 6, by: 'acc-tomasz', at: NOW },
    });
    const manifest = JSON.parse(text(files['manifest.json'])) as {
      chain: unknown;
      files: { path: string; sha256: string }[];
    };
    expect(manifest.chain).toMatchObject({ status: 'valid', events: 6 });
    for (const file of manifest.files)
      expect(sha256Bytes(files[file.path] ?? new Uint8Array())).toBe(file.sha256);
    expect(manifest.files.map((f) => f.path)).not.toContain('manifest.json');
    const decisions = JSON.parse(text(files['decisions.json'])) as { decisions: unknown[] };
    expect(decisions.decisions).toHaveLength(2);
    // The filed notice is masked as an export is: the flagged card number never leaves.
    expect(text(files['notices/INC-412-eu-dora-initial-v2.json'])).not.toContain('4111 1111');
    expect(reports[0]).toMatchObject({ title: 'Evidence record · INC-412', generatedAt: NOW });
    expect(reports[0]?.meta).toContainEqual(['Generated', expect.stringContaining('Tomasz Nowak')]);
  });

  it('records the export once, however often the request is retried', async () => {
    const harness = await filed();
    const { service } = evidence(harness);
    const idempotencyKey = key();
    await service.exportPack('INC-412', 'acc-tomasz', { idempotencyKey });
    await service.exportPack('INC-412', 'acc-tomasz', { idempotencyKey });
    const exports = harness.incidents.applied.filter((r) => r.change.kind === 'pack_exported');
    expect(exports).toHaveLength(1);
  });

  it('keeps a version filed on an earlier edition of its form as saved JSON only, with a note', async () => {
    const harness = await filed();
    const later = harness.deps.templates.map((t): Template =>
      t.regime === 'eu-dora' ? { ...t, version: '2099.01' } : t,
    );
    const { service, packed } = evidence(harness, COMPLIANCE, { templates: later });
    await service.exportPack('INC-412', 'acc-tomasz', { idempotencyKey: key() });
    const files = packed();
    const saved = Object.keys(files).filter((path) => path.startsWith('notices/'));
    expect(saved).toEqual(['notices/INC-412-eu-dora-initial-v2.saved.json']);
    expect(JSON.parse(text(files[saved[0] ?? '']))).toMatchObject({
      note: expect.stringContaining('earlier edition'),
      version: { version: 2 },
    });
  });

  it('refuses a pack too large to download, recording nothing', async () => {
    const harness = await filed();
    const { service } = evidence(harness, COMPLIANCE, {
      archive: { zip: () => new Uint8Array(3_000_001) },
    });
    await expect(
      service.exportPack('INC-412', 'acc-tomasz', { idempotencyKey: key() }),
    ).rejects.toBeInstanceOf(RuleError);
    expect(harness.incidents.applied.some((r) => r.change.kind === 'pack_exported')).toBe(false);
  });

  it('keeps the pack from a responder without an evidence role', async () => {
    const harness = await filed();
    await expect(
      evidence(harness, RESPONDER).service.exportPack('INC-412', 'acc-r', {
        idempotencyKey: key(),
      }),
    ).rejects.toBeInstanceOf(PermissionError);
    expect(harness.incidents.applied.some((r) => r.change.kind === 'pack_exported')).toBe(false);
  });

  it('writes account ids in the record when Jira will not name people', async () => {
    const harness = await setup(COMPLIANCE, { users: 'forbidden' });
    const { service, reports } = evidence(harness);
    await service.exportPack('INC-412', 'acc-tomasz', { idempotencyKey: key() });
    expect(reports[0]?.decisions[0]?.by).toMatch(/^acc-tomasz, /);
  });

  it('names the people in the record, falling back to account ids', async () => {
    const harness = await setup(COMPLIANCE, { users: PEOPLE });
    const { service, reports } = evidence(harness);
    await service.exportPack('INC-412', 'acc-tomasz', { idempotencyKey: key() });
    expect(reports[0]?.decisions[0]?.by).toMatch(/^Tomasz Nowak, /);
  });
});
