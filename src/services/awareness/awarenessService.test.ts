import { createHash } from 'node:crypto';
import type { AwarenessSignal, InputOf, SignalSource } from '@clockwork/shared';
import { describe, expect, it } from 'vitest';
import type { RecordChange } from '../../domain/evidence/changes';
import type { ObligationView } from '../../domain/obligations/view';
import { BUILTIN_REGIMES, DEMO_CATALOGUE, DEMO_PROFILE } from '../../domain/rules/builtin';
import { PermissionError, ValidationError } from '../../platform/errors';
import type { ProjectAccess } from '../../ports/access';
import type { SignalReader, SourceRead } from '../../ports/awarenessSignals';
import { asDrill, decision, ISSUE } from '../../testing/draftFixtures';
import {
  createMemoryIncidentStore,
  createMemoryProfileStore,
  createRecordingEvents,
  fakeJira,
  fixedAccess,
} from '../../testing/fakes';
import { createMemoryCatalogueStore, fakeOrganizations } from '../../testing/impactFakes';
import type { IncidentSnapshot } from '../incident/incidentReader';
import { createAwarenessService } from './awarenessService';
import { awarenessRules } from './rules';

const NOW = '2026-11-14T02:30:00.000Z';
const PAGED = '2026-11-14T00:58:00.000Z';
const SITE = { cloudId: 'cloud-1', siteUrl: 'https://northwind.atlassian.net' };
const OWNER: ProjectAccess = {
  roles: ['compliance'],
  source: 'project_admin',
  jiraAdmin: false,
  canEditIssues: true,
};
const RESPONDER: ProjectAccess = { ...OWNER, roles: [], canEditIssues: true };
const VIEWER: ProjectAccess = { ...OWNER, roles: [], canEditIssues: false };

const paged: AwarenessSignal = {
  id: 'comment:20031:0',
  source: 'comment',
  kind: 'stated.time',
  strength: 'person',
  at: PAGED,
  who: 'Maya Chen',
  summary: 'Written in a comment',
  quote: 'Maya was paged at 00:58 UTC',
  link: null,
};

const reader = (reads: readonly SourceRead[]): SignalReader => ({
  sources: reads.map((read) => read.source),
  read: () => Promise.resolve(reads),
});
const comments = (signals: readonly AwarenessSignal[]) =>
  reader([{ source: 'comment', status: 'ok', signals }]);
const hanging: SignalReader = {
  sources: ['alert' satisfies SignalSource],
  read: () => new Promise(() => undefined),
};

let keys = 0;
const key = () => `00000000-0000-4000-8000-${String((keys += 1)).padStart(12, '0')}`;

function setup(
  options: {
    access?: ProjectAccess;
    readers?: readonly SignalReader[];
    profile?: typeof DEMO_PROFILE | null;
    users?: 'forbidden';
  } = {},
) {
  const incidents = createMemoryIncidentStore();
  const events = createRecordingEvents();
  let ids = 0;
  const service = createAwarenessService({
    jira: fakeJira(
      ISSUE,
      options.users ?? [{ accountId: 'acc-tomasz', displayName: 'Tomasz Nowak' }],
    ),
    incidents,
    profiles: createMemoryProfileStore(
      options.profile === undefined ? DEMO_PROFILE : options.profile,
    ),
    catalogue: createMemoryCatalogueStore(DEMO_CATALOGUE),
    organizations: fakeOrganizations([]),
    access: fixedAccess(options.access ?? OWNER),
    regimes: BUILTIN_REGIMES,
    now: () => NOW,
    sha256: (input: string) => createHash('sha256').update(input).digest('hex'),
    readers: options.readers ?? [comments([paged])],
    budgetMs: 20,
    thresholdMinutes: 5,
    newId: () => `aw-${String((ids += 1))}`,
    events,
  });
  const record = async (change: RecordChange) =>
    incidents.append({
      issueId: ISSUE.id,
      issueKey: ISSUE.key,
      expectedHead: (await incidents.load(ISSUE.id)).head,
      idempotencyKey: key(),
      requestHash: 'r',
      change,
      actor: 'acc-tomasz',
      at: '2026-11-14T01:44:00.000Z',
    });
  return { service, incidents, events, record };
}

const correct = (
  signalsHash: string,
  over: Partial<InputOf<'v1.awareness.record'>> = {},
): InputOf<'v1.awareness.record'> => ({
  outcome: 'corrected',
  at: PAGED,
  signalIds: [paged.id],
  signalsHash,
  reason: 'Maya was paged before the ticket was raised.',
  idempotencyKey: key(),
  ...over,
});

describe('AwarenessService.get (F13)', () => {
  it('finds the earlier sign, its gap and the deadlines it would move', async () => {
    const { service } = setup();
    const view = await service.get(ISSUE.key, 'acc-tomasz', SITE);
    expect(view).toMatchObject({
      awarenessAt: ISSUE.createdAt,
      basis: 'created',
      statement: null,
      verdict: 'earlier_sign',
      earliest: paged,
      gapMinutes: 14,
      canRecord: true,
      canMoveLater: true,
      latestAllowed: NOW,
      earliestAllowed: '2026-11-13T00:58:00.000Z',
    });
    expect(view.signals.map((signal) => signal.id)).toEqual([paged.id, `incident:${ISSUE.id}`]);
    expect(view.signals[1]?.link).toBe(`${SITE.siteUrl}/browse/${ISSUE.key}`);
    expect(view.effects.length).toBeGreaterThan(0);
    for (const effect of view.effects) {
      expect(Date.parse(effect.dueAfter ?? '')).toBeLessThan(Date.parse(effect.dueBefore ?? ''));
    }
  });

  it('reports a slow source as failed and a refused one as not on this site, never as no sign', async () => {
    const refused = reader([
      { source: 'confluence', status: 'unavailable', reason: 'No access', cause: 'not_on_site' },
    ]);
    const { service } = setup({ readers: [hanging, refused], profile: null });
    const view = await service.get(ISSUE.key, 'acc-tomasz', { cloudId: null, siteUrl: null });
    expect(view.verdict).toBe('consistent');
    expect(view.effects).toEqual([]);
    expect(view.signals[0]?.link).toBeNull();
    expect(view.sources).toEqual([
      { source: 'incident', status: 'ok' },
      {
        source: 'alert',
        status: 'unavailable',
        reason: 'The source took too long to answer.',
        cause: 'failed',
      },
      { source: 'confluence', status: 'unavailable', reason: 'No access', cause: 'not_on_site' },
    ]);
  });

  it('lets a responder record before a decision, and only the Compliance Owner after one', async () => {
    const responder = setup({ access: RESPONDER });
    expect(await responder.service.get(ISSUE.key, 'a', SITE)).toMatchObject({
      canRecord: true,
      canMoveLater: false,
    });
    await responder.record(decision('eu-dora', 'major', ['northwind-payments'], 'classification'));
    const view = await responder.service.get(ISSUE.key, 'a', SITE);
    expect(view.canRecord).toBe(false);
    expect(view.latestAllowed).toBe('2026-11-14T01:44:00.000Z');
  });

  it('keeps a drill on its own timeline', async () => {
    const { service, incidents } = setup();
    await asDrill(incidents);
    const view = await service.get(ISSUE.key, 'a', SITE);
    expect(view).toMatchObject({ verdict: 'drill', signals: [], canRecord: false });
    await expect(
      service.record(ISSUE.key, 'a', SITE, correct(view.signalsHash)),
    ).rejects.toBeInstanceOf(ValidationError);
  });
});

describe('AwarenessService.record (F13)', () => {
  it('corrects awareness to the sign, bound to what was seen, and every clock follows', async () => {
    const { service, incidents, events } = setup();
    const before = await service.get(ISSUE.key, 'acc-tomasz', SITE);
    const after = await service.record(ISSUE.key, 'acc-tomasz', SITE, correct(before.signalsHash));
    expect(after).toMatchObject({
      awarenessAt: PAGED,
      basis: 'corrected',
      verdict: 'reviewed',
      statement: {
        outcome: 'corrected',
        at: PAGED,
        previousAt: ISSUE.createdAt,
        by: 'acc-tomasz',
        byName: 'Tomasz Nowak',
        citedCount: 1,
      },
    });
    const { records } = await incidents.load(ISSUE.id);
    expect(records.awareness).toMatchObject({
      signals: [{ id: paged.id, kind: 'stated.time', source: 'comment', at: PAGED, link: null }],
      seenSignalIds: [paged.id],
      unavailableSources: [],
    });
    expect(events.sent).toEqual(['acc-tomasz']);
  });

  it('keeps awareness after review, naming who did when Jira will not', async () => {
    const { service } = setup({ users: 'forbidden', readers: [comments([paged]), hanging] });
    const { signalsHash } = await service.get(ISSUE.key, 'a', SITE);
    const kept = await service.record(ISSUE.key, 'a', SITE, {
      outcome: 'kept',
      signalIds: [],
      signalsHash,
      reason: 'The alert was a known false positive.',
      idempotencyKey: key(),
    });
    expect(kept).toMatchObject({
      basis: 'kept',
      verdict: 'reviewed',
      awarenessAt: ISSUE.createdAt,
    });
    expect(kept.statement?.byName).toBeNull();
  });

  it('refuses when the signs changed since the person looked', async () => {
    const { service } = setup();
    await expect(service.record(ISSUE.key, 'a', SITE, correct('stale'))).rejects.toThrow(
      /signs changed/,
    );
  });

  it('refuses a time out of bounds, the same time, or a sign that is gone', async () => {
    const { service } = setup();
    const { signalsHash } = await service.get(ISSUE.key, 'a', SITE);
    const attempt = (over: Partial<InputOf<'v1.awareness.record'>>) =>
      service.record(ISSUE.key, 'a', SITE, correct(signalsHash, over));
    await expect(attempt({ at: '2026-11-14T03:00:00.000Z' })).rejects.toThrow(/future/);
    await expect(attempt({ at: '2026-11-12T00:00:00.000Z' })).rejects.toThrow(/day before/);
    await expect(attempt({ at: ISSUE.createdAt })).rejects.toThrow(/already the awareness/);
    await expect(attempt({ signalIds: ['comment:gone'] })).rejects.toThrow(/no longer there/);
  });

  it('refuses awareness after the first decision, and a change by anyone but the owner', async () => {
    const owner = setup();
    await owner.record(decision('eu-dora', 'major', ['northwind-payments'], 'classification'));
    const { signalsHash } = await owner.service.get(ISSUE.key, 'a', SITE);
    await expect(
      owner.service.record(
        ISSUE.key,
        'a',
        SITE,
        correct(signalsHash, { at: '2026-11-14T02:00:00.000Z' }),
      ),
    ).rejects.toThrow(/first decision or filing/);

    const responder = setup({ access: RESPONDER });
    await responder.record(decision('eu-dora', 'major', ['northwind-payments'], 'classification'));
    const seen = await responder.service.get(ISSUE.key, 'a', SITE);
    await expect(
      responder.service.record(ISSUE.key, 'a', SITE, correct(seen.signalsHash)),
    ).rejects.toThrow(/Only a Compliance Owner can change it now/);
  });

  it('leaves moving awareness later than the ticket to the owner, and refuses a viewer', async () => {
    const responder = setup({ access: RESPONDER, readers: [] });
    const { signalsHash } = await responder.service.get(ISSUE.key, 'a', SITE);
    await expect(
      responder.service.record(
        ISSUE.key,
        'a',
        SITE,
        correct(signalsHash, { at: '2026-11-14T01:30:00.000Z', signalIds: [] }),
      ),
    ).rejects.toThrow(/later than the ticket/);
    const viewer = setup({ access: VIEWER });
    const seen = await viewer.service.get(ISSUE.key, 'a', SITE);
    await expect(
      viewer.service.record(ISSUE.key, 'a', SITE, correct(seen.signalsHash)),
    ).rejects.toBeInstanceOf(PermissionError);
  });
});

describe('awarenessRules.checkScope', () => {
  const obligation = (regimeId: string) =>
    ({
      key: `np:${regimeId}:initial`,
      regime: { id: regimeId, shortName: regimeId },
    }) as unknown as ObligationView;
  const snapshot = (over: Partial<IncidentSnapshot['records']> = {}, drafts: unknown[] = []) =>
    ({
      issue: ISSUE,
      now: NOW,
      drafts,
      records: {
        entityIds: null,
        decisions: [],
        submissions: [],
        pauses: [],
        extensions: [],
        manualObligations: [],
        ...over,
      },
    }) as unknown as IncidentSnapshot;

  it('refuses taking a regime out of scope while a decision, notice or filing rests on it', () => {
    const before = [obligation('eu-dora'), obligation('eu-nis2')];
    const after = [obligation('eu-nis2')];
    expect(() => {
      awarenessRules(snapshot()).checkScope(before, after);
    }).not.toThrow();
    const drafted = snapshot({}, [
      { obligationKey: 'np:eu-dora:initial' },
      { obligationKey: 'manual:x' },
    ]);
    expect(() => {
      awarenessRules(drafted).checkScope(before, after);
    }).toThrow(/DORA|eu-dora/);
    const filed = snapshot({
      submissions: [{ obligationKey: 'np:eu-dora:initial', submittedAt: NOW }] as never,
    });
    expect(() => {
      awarenessRules(filed).checkScope(before, after);
    }).toThrow(/would no longer apply/);
    expect(awarenessRules(filed).latestAllowed).toBe(NOW);
  });

  it('counts a stated event time as a limit', () => {
    const stated = snapshot({
      decisions: [
        { decidedAt: '2026-11-14T02:00:00.000Z', occurredAt: '2026-11-14T01:50:00.000Z' },
        { decidedAt: '2026-11-14T02:10:00.000Z' },
      ] as never,
    });
    expect(awarenessRules(stated).latestAllowed).toBe('2026-11-14T01:50:00.000Z');
  });
});
