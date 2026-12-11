import { createHash } from 'node:crypto';
import type { InputOf } from '@clockwork/shared';
import { describe, expect, it } from 'vitest';
import { BUILTIN_REGIMES, DEMO_CATALOGUE, DEMO_PROFILE } from '../../domain/rules/builtin';
import { PermissionError, ValidationError } from '../../platform/errors';
import type { ProjectAccess } from '../../ports/access';
import {
  createMemoryIncidentStore,
  createMemoryProfileStore,
  createRecordingEvents,
  fakeIncidentText,
  fakeJira,
  fixedAccess,
} from '../../testing/fakes';
import { createMemoryCatalogueStore, fakeOrganizations } from '../../testing/impactFakes';
import { factsHash } from '../../domain/classify/facts';
import { createClassifyService } from './classifyService';

const ISSUE = {
  id: '10042',
  key: 'INC-412',
  projectKey: 'INC',
  createdAt: '2026-11-14T01:12:00.000Z',
};
const NOW = '2026-11-14T01:44:00.000Z';
const RESPONDER: ProjectAccess = {
  roles: [],
  source: 'none',
  jiraAdmin: false,
  canEditIssues: true,
};
const COMPLIANCE: ProjectAccess = {
  ...RESPONDER,
  roles: ['compliance', 'legal', 'dpo'],
  source: 'project_admin',
};
const VIEWER: ProjectAccess = { ...RESPONDER, canEditIssues: false };
let keys = 0;
const key = () => `00000000-0000-4000-8000-${String((keys += 1)).padStart(12, '0')}`;

function setup(options: { access?: ProjectAccess; profile?: boolean; resolvedAt?: string } = {}) {
  const incidents = createMemoryIncidentStore();
  // The demo incident: auth-gateway and card-vault affected.
  incidents.applied.push({
    issueId: ISSUE.id,
    issueKey: ISSUE.key,
    expectedHead: null,
    idempotencyKey: 'seed',
    requestHash: 'seed',
    change: {
      kind: 'impact_services',
      services: [
        { id: 'auth-gateway', name: 'auth-gateway' },
        { id: 'card-vault', name: 'card-vault' },
      ],
      reason: null,
      by: 'acc-tomasz',
      at: '2026-11-14T01:20:00.000Z',
    },
    actor: 'acc-tomasz',
    at: '2026-11-14T01:20:00.000Z',
  });
  const events = createRecordingEvents();
  const service = createClassifyService({
    jira: fakeJira({ ...ISSUE, resolvedAt: options.resolvedAt ?? null }, [
      { accountId: 'acc-tomasz', displayName: 'Tomasz Nowak' },
    ]),
    incidents,
    profiles: createMemoryProfileStore(options.profile === false ? null : DEMO_PROFILE),
    catalogue: createMemoryCatalogueStore(DEMO_CATALOGUE),
    organizations: fakeOrganizations([]),
    access: fixedAccess(options.access ?? COMPLIANCE),
    regimes: BUILTIN_REGIMES,
    now: () => NOW,
    sha256: (input: string) => createHash('sha256').update(input).digest('hex'),
    events,
    incidentText: fakeIncidentText(''),
    newId: () => 'p-1',
  });
  return { service, incidents, events };
}

const fact = (
  path: InputOf<'v1.facts.record'>['path'],
  entityId: string | null,
  entry: InputOf<'v1.facts.record'>['entry'],
): InputOf<'v1.facts.record'> => ({ path, entityId, entry, note: null, idempotencyKey: key() });

const dora = (view: Awaited<ReturnType<ReturnType<typeof setup>['service']['get']>>) =>
  view.regimes.find((regime) => regime.regimeId === 'eu-dora');

describe('ClassifyService.get (F2)', () => {
  it('assesses each applicable regime per affected entity, with its tests cited', async () => {
    const view = await setup().service.get('INC-412', 'acc-tomasz');
    expect(view.regimes.map((regime) => regime.shortName)).toEqual([
      'DORA',
      'NIS2',
      'GDPR',
      'UK GDPR',
      'SEC',
    ]);
    const doraView = dora(view);
    expect(doraView?.version).toBe('2026.12');
    expect(doraView?.assessments.map((a) => [a.entityId, a.verdict])).toEqual([
      ['northwind-payments', 'unknown'],
    ]);
    expect(doraView?.tests[0]?.citation.ref).toBe(
      'CDR (EU) 2024/1772 Art. 6 (critical services affected)',
    );
    expect(view.factsHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('names whoever recorded a decision, even when they entered no fact', async () => {
    const { service, incidents } = setup();
    incidents.applied.push({
      issueId: ISSUE.id,
      issueKey: ISSUE.key,
      expectedHead: null,
      idempotencyKey: 'decided',
      requestHash: 'decided',
      change: {
        kind: 'decision',
        rationale: 'Assessed on the bridge',
        decision: {
          id: 'd-dora',
          regimeId: 'eu-dora',
          entityIds: ['northwind-payments'],
          kind: 'classification',
          outcome: 'major',
          decidedAt: NOW,
          decidedBy: 'acc-tomasz',
        },
      },
      actor: 'acc-tomasz',
      at: NOW,
    });
    const view = await service.get('INC-412', 'acc-tomasz');
    expect(dora(view)?.decision?.decidedBy).toBe('acc-tomasz');
    expect(view.people).toEqual([{ accountId: 'acc-tomasz', displayName: 'Tomasz Nowak' }]);
  });

  it('previews the clocks each outcome would start (F2 D11)', async () => {
    const view = await setup().service.get('INC-412', 'acc-tomasz');
    expect(
      dora(view)?.outcomes.map((outcome) => [outcome.id, outcome.starts.map((s) => s.dueAt)]),
    ).toEqual([
      ['major', ['2026-11-14T05:44:00.000Z']],
      ['not_major', []],
    ]);
  });

  it('shows the derived facts with their source', async () => {
    const view = await setup().service.get('INC-412', 'acc-tomasz');
    expect(
      view.facts.find(
        (f) => f.path === 'incident.memberStatesAffected' && f.entityId === 'northwind-payments',
      ),
    ).toMatchObject({ value: 5, bound: 'at_least', source: { kind: 'derived', from: 'impact' } });
  });

  it('measures a resolved drill’s duration on its virtual clock, a real one’s on real time (F10)', async () => {
    const duration = async (drill: boolean) => {
      // Resolved 30 real minutes after it was created.
      const { service, incidents } = setup({ resolvedAt: '2026-11-14T01:42:00.000Z' });
      if (drill) {
        incidents.applied.unshift({
          issueId: ISSUE.id,
          issueKey: ISSUE.key,
          expectedHead: null,
          idempotencyKey: 'drill',
          requestHash: 'drill',
          change: {
            kind: 'drill_started',
            drill: {
              id: 'drill-1',
              scenario: 'dora-payments-outage',
              compression: 60,
              startedAt: ISSUE.createdAt,
              stopsBy: '2026-11-14T02:42:00.000Z',
              entityIds: null,
              by: 'acc-tomasz',
            },
          },
          actor: 'acc-tomasz',
          at: ISSUE.createdAt,
        });
      }
      const view = await service.get('INC-412', 'acc-tomasz');
      return view.facts.find((f) => f.path === 'incident.durationHours');
    };
    expect(await duration(false)).toMatchObject({ value: 0.5, bound: 'exact' });
    expect(await duration(true)).toMatchObject({ value: 30, bound: 'exact' });
  });

  it('says what the caller may do', async () => {
    expect((await setup({ access: VIEWER }).service.get('INC-412', 'a')).access).toEqual({
      canEnterFacts: false,
      decisionKinds: [],
    });
    expect((await setup().service.get('INC-412', 'a')).access.decisionKinds).toEqual([
      'classification',
      'materiality',
      'data_risk',
    ]);
  });

  it('has nothing to assess without an entity profile', async () => {
    const view = await setup({ profile: false }).service.get('INC-412', 'a');
    expect(view.regimes).toEqual([]);
    expect(view.facts).toEqual([]);
  });
});

describe('ClassifyService.recordFact (F2 D9, D19)', () => {
  it('records the fact as evidence and reassesses: DORA now meets the major criteria', async () => {
    const { service, incidents, events } = setup({ access: RESPONDER });
    const view = await service.recordFact(
      'INC-412',
      'acc-tomasz',
      fact('incident.downtimeHours', 'northwind-payments', { kind: 'value', value: 3 }),
    );
    expect(dora(view)?.assessments[0]).toMatchObject({ verdict: 'met', suggestedOutcome: 'major' });
    expect(incidents.applied.at(-1)?.change).toEqual({
      kind: 'fact',
      fact: {
        path: 'incident.downtimeHours',
        entityId: 'northwind-payments',
        entry: { kind: 'value', value: 3 },
        note: null,
        by: 'acc-tomasz',
        at: NOW,
      },
    });
    expect(view.people).toEqual([{ accountId: 'acc-tomasz', displayName: 'Tomasz Nowak' }]);
    expect(events.sent).toEqual(['acc-tomasz']);
  });

  it('records "unknown" over a value Clockwork derived, and says who set it (D19)', async () => {
    const view = await setup().service.recordFact(
      'INC-412',
      'acc-tomasz',
      fact('incident.criticalServicesAffected', 'northwind-payments', { kind: 'unknown' }),
    );
    expect(
      view.facts.find(
        (f) =>
          f.path === 'incident.criticalServicesAffected' && f.entityId === 'northwind-payments',
      ),
    ).toMatchObject({ value: null, source: { kind: 'unknown', forced: { by: 'acc-tomasz' } } });
  });

  it('records a set of choices as a list', async () => {
    const view = await setup().service.recordFact(
      'INC-412',
      'a',
      fact('incident.reputationalImpact', 'northwind-payments', {
        kind: 'value',
        value: ['media', 'complaints'],
      }),
    );
    expect(
      view.facts.find(
        (f) => f.path === 'incident.reputationalImpact' && f.entityId === 'northwind-payments',
      )?.value,
    ).toEqual(['media', 'complaints']);
  });

  it('records nothing when the fact already says this', async () => {
    const { service, incidents } = setup();
    await service.recordFact(
      'INC-412',
      'a',
      fact('incident.unauthorisedAccess', null, { kind: 'value', value: 'none' }),
    );
    await service.recordFact(
      'INC-412',
      'a',
      fact('incident.unauthorisedAccess', null, { kind: 'value', value: 'none' }),
    );
    expect(incidents.applied.filter((r) => r.change.kind === 'fact')).toHaveLength(1);
  });

  it.each([
    [
      'a number fact given text',
      fact('incident.downtimeHours', 'northwind-payments', { kind: 'value', value: 'three' }),
    ],
    [
      'a percentage above 100',
      fact('incident.clientsAffectedPercent', 'northwind-payments', { kind: 'value', value: 120 }),
    ],
    [
      'a choice it does not offer',
      fact('incident.unauthorisedAccess', null, { kind: 'value', value: 'maybe' }),
    ],
    [
      'a set with an unknown choice',
      fact('incident.reputationalImpact', 'northwind-payments', {
        kind: 'value',
        value: ['media', 'gossip'],
      }),
    ],
    [
      'a written root cause of only spaces',
      fact('incident.apparentRootCause', null, { kind: 'value', value: '   ' }),
    ],
    [
      'a written root cause given a list',
      fact('incident.apparentRootCause', null, { kind: 'value', value: ['PRB-12'] }),
    ],
    [
      'a yes/no fact given a number',
      fact('incident.dataEncrypted', null, { kind: 'value', value: 1 }),
    ],
    [
      'an entity fact without its entity',
      fact('incident.downtimeHours', null, { kind: 'value', value: 3 }),
    ],
    [
      'an incident fact with an entity',
      fact('incident.durationHours', 'northwind-payments', { kind: 'value', value: 3 }),
    ],
    [
      'an entity the profile does not have',
      fact('incident.downtimeHours', 'acme', { kind: 'value', value: 3 }),
    ],
  ])('refuses %s', async (_label, input) => {
    await expect(setup().service.recordFact('INC-412', 'a', input)).rejects.toBeInstanceOf(
      ValidationError,
    );
  });

  it('takes a root cause in a person’s own words, trimmed (ADR-54)', async () => {
    const { service, incidents } = setup();
    await service.recordFact(
      'INC-412',
      'a',
      fact('incident.apparentRootCause', null, { kind: 'value', value: '  PRB-12 ' }),
    );
    const recorded = incidents.applied.find((r) => r.change.kind === 'fact')?.change;
    expect(recorded).toMatchObject({ fact: { entry: { kind: 'value', value: 'PRB-12' } } });
  });

  it('needs Jira’s permission to edit the incident', async () => {
    await expect(
      setup({ access: VIEWER }).service.recordFact(
        'INC-412',
        'a',
        fact('incident.unauthorisedAccess', null, { kind: 'unknown' }),
      ),
    ).rejects.toBeInstanceOf(PermissionError);
  });

  it('needs an entity profile', async () => {
    await expect(
      setup({ profile: false }).service.recordFact(
        'INC-412',
        'a',
        fact('incident.unauthorisedAccess', null, { kind: 'unknown' }),
      ),
    ).rejects.toBeInstanceOf(ValidationError);
  });
});

describe('ClassifyService.basis (F2 D10, D16)', () => {
  it('gives the facts hash and what a decision rests on', async () => {
    const { service } = setup();
    const view = await service.get('INC-412', 'a');
    const basis = await service.basis('INC-412', 'a', 'eu-dora', ['northwind-payments']);
    expect(basis.factsHash).toBe(view.factsHash);
    expect(basis.record).toMatchObject({
      factsHash: view.factsHash,
      regimeVersion: '2026.12',
      assessments: [{ entityId: 'northwind-payments', verdict: 'unknown', suggestedOutcome: null }],
    });
    expect(basis.record?.facts).toContainEqual({
      path: 'incident.criticalServicesAffected',
      entityId: 'northwind-payments',
      value: true,
      bound: 'exact',
      source: { kind: 'derived', from: 'impact' },
    });
  });

  it('keeps enough to recompute the hash from the record alone (ADR-27)', async () => {
    const basis = await setup().service.basis('INC-412', 'a', 'eu-dora', ['northwind-payments']);
    const record = basis.record;
    if (!record) throw new Error('DORA has a checklist');
    expect(record.awarenessAt).toBe(ISSUE.createdAt);
    expect(
      factsHash(record.facts, record.awarenessAt, (input: string) =>
        createHash('sha256').update(input).digest('hex'),
      ),
    ).toBe(record.factsHash);
  });

  it('has no record for a regime without a checklist', async () => {
    const basis = await setup().service.basis('INC-412', 'a', 'uk-fca-pra', ['northwind-payments']);
    expect(basis.record).toBeNull();
  });
});
