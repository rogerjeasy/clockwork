import { describe, expect, it } from 'vitest';
import { EVENT_TYPE, foldChanges, type RecordChange } from './changes';

const decision = {
  id: 'd1',
  regimeId: 'eu-dora',
  entityIds: ['northwind-payments'],
  kind: 'classification' as const,
  outcome: 'major',
  decidedAt: '2026-11-14T01:44:00.000Z',
  decidedBy: 'acc-tomasz',
};
const pause = {
  id: 'p1',
  obligationKey: 'northwind-holdings:us-sec-8k:item_1_05',
  pausedAt: '2026-11-26T15:00:00.000Z',
  resumedAt: null,
  reason: 'Law-enforcement request',
};
const extension = {
  id: 'x1',
  obligationKey: pause.obligationKey,
  clockId: null,
  dueAt: '2027-01-01T22:30:00.000Z',
  grantedAt: '2026-11-30T15:00:00.000Z',
  grantedBy: 'U.S. Attorney General',
  reason: 'Item 1.05(c)',
};
const manual = {
  id: 'm1',
  label: 'Notify Acme Ltd',
  counterpart: 'Acme Ltd',
  dueAt: '2026-11-15T01:12:00.000Z',
  ownerAccount: null,
  createdAt: '2026-11-14T01:30:00.000Z',
  createdBy: 'acc-tomasz',
};

describe('foldChanges', () => {
  it('starts from no records', () => {
    expect(foldChanges([])).toEqual({
      entityIds: null,
      decisions: [],
      submissions: [],
      pauses: [],
      extensions: [],
      manualObligations: [],
    });
  });

  it('rebuilds the records from the changes in order', () => {
    const changes: RecordChange[] = [
      { kind: 'decision', decision, rationale: 'Critical function affected' },
      { kind: 'pause', pause },
      {
        kind: 'resume',
        pauseId: 'p1',
        obligationKey: pause.obligationKey,
        resumedAt: '2026-11-27T15:00:00.000Z',
      },
      { kind: 'extension', extension },
      { kind: 'manual', manual },
    ];
    expect(foldChanges(changes)).toEqual({
      entityIds: null,
      decisions: [decision],
      submissions: [],
      pauses: [{ ...pause, resumedAt: '2026-11-27T15:00:00.000Z' }],
      extensions: [extension],
      manualObligations: [manual],
    });
  });

  it('keeps the first resume of a pause, so a repeated resume cannot move it', () => {
    const records = foldChanges([
      { kind: 'pause', pause },
      {
        kind: 'resume',
        pauseId: 'p1',
        obligationKey: pause.obligationKey,
        resumedAt: '2026-11-27T15:00:00.000Z',
      },
      {
        kind: 'resume',
        pauseId: 'p1',
        obligationKey: pause.obligationKey,
        resumedAt: '2026-11-28T15:00:00.000Z',
      },
    ]);
    expect(records.pauses[0]?.resumedAt).toBe('2026-11-27T15:00:00.000Z');
  });

  it('records a submission, which closes its obligation and anchors dependants', () => {
    const submission = {
      id: 's1',
      obligationKey: 'northwind-payments:eu-dora:initial',
      submittedAt: '2026-11-14T05:40:00.000Z',
      recordedAt: '2026-11-14T05:52:00.000Z',
      recordedBy: 'acc-tomasz',
      channel: 'portal' as const,
      reference: 'CBI-2026-0412',
    };
    expect(foldChanges([{ kind: 'submission', submission }]).submissions).toEqual([submission]);
  });

  it('keeps escalations as evidence only: they change no record', () => {
    const records = foldChanges([
      {
        kind: 'escalation',
        obligationKey: 'northwind-payments:eu-dora:initial',
        threshold: 0.75,
        clockId: 'from_classification',
        startedAt: '2026-11-14T01:44:00.000Z',
        dueAt: '2026-11-14T05:44:00.000Z',
        extensionId: null,
        mentioned: ['acc-tomasz'],
      },
    ]);
    expect(records).toEqual(foldChanges([]));
  });

  it('keeps affected services out of the records the engine evaluates', () => {
    const records = foldChanges([
      {
        kind: 'impact_services',
        services: [{ id: 'auth-gateway', name: 'auth-gateway' }],
        reason: null,
        by: 'acc-tomasz',
        at: '2026-11-14T01:20:00.000Z',
      },
    ]);
    expect(records).toEqual(foldChanges([]));
  });

  it('keeps saved and exported notices out of the records the engine evaluates', () => {
    const records = foldChanges([
      {
        kind: 'draft',
        draft: {
          id: 'v1',
          obligationKey: 'northwind-payments:eu-dora:initial',
          version: 1,
          template: { id: 'eu-dora', version: '2026.10', report: 'initial' },
          fields: {},
          contentHash: 'a'.repeat(64),
          savedBy: 'acc-tomasz',
          savedAt: '2026-11-14T03:20:00.000Z',
        },
      },
      {
        kind: 'draft_exported',
        exported: {
          id: 'e1',
          obligationKey: 'northwind-payments:eu-dora:initial',
          version: 1,
          contentHash: 'a'.repeat(64),
          format: 'pdf',
          masked: 0,
          by: 'acc-tomasz',
          at: '2026-11-14T03:25:00.000Z',
        },
      },
    ]);
    expect(records).toEqual(foldChanges([]));
  });

  it('keeps the demo mark out of the records: it says what the incident is, not what happened', () => {
    const records = foldChanges([
      {
        kind: 'demo_marked',
        demo: {
          story: 'northwind',
          role: 'live',
          requestedBy: 'acc-admin',
          at: '2026-12-05T10:00:00.000Z',
        },
      },
    ]);
    expect(records).toEqual(foldChanges([]));
  });

  it('pauses and resumes every HIPAA notice together in one event each (164.412, ADR-41)', () => {
    const individuals = {
      ...pause,
      obligationKey: 'h:us-hipaa:individuals',
      statement: 'oral' as const,
    };
    const hhs = { ...individuals, id: 'p2', obligationKey: 'h:us-hipaa:hhs' };
    const records = foldChanges([
      { kind: 'pause', pause: individuals, also: [hhs] },
      {
        kind: 'resume',
        pauseId: 'p1',
        obligationKey: individuals.obligationKey,
        resumedAt: '2026-11-27T15:00:00.000Z',
        also: [{ pauseId: 'p2', obligationKey: hhs.obligationKey }],
      },
    ]);
    expect(records.pauses).toEqual([
      { ...individuals, resumedAt: '2026-11-27T15:00:00.000Z' },
      { ...hhs, resumedAt: '2026-11-27T15:00:00.000Z' },
    ]);
  });

  it('ignores a resume for a pause it has not seen', () => {
    const records = foldChanges([
      { kind: 'resume', pauseId: 'p9', obligationKey: 'x', resumedAt: '2026-11-27T15:00:00.000Z' },
    ]);
    expect(records.pauses).toEqual([]);
  });
});

describe('foldChanges for a drill (ADR-39)', () => {
  const drill = {
    id: 'drill-1',
    scenario: 'dora-payments-outage',
    compression: 60,
    startedAt: '2026-11-14T01:00:00.000Z',
    stopsBy: '2026-11-14T02:30:00.000Z',
    entityIds: ['northwind-payments'],
    by: 'acc-maya',
  };
  const end = (drillId: string, endedAt: string) => ({
    kind: 'drill_ended' as const,
    end: { drillId, reason: 'ended' as const, endedAt, by: 'acc-maya' },
  });

  it('records the drill and narrows the incident to its entities', () => {
    const records = foldChanges([{ kind: 'drill_started', drill }]);
    expect(records.drill).toEqual({ start: drill, end: null });
    expect(records.entityIds).toEqual(['northwind-payments']);
  });

  it('keeps the first start and the first end of that drill only', () => {
    const records = foldChanges([
      { kind: 'drill_started', drill },
      { kind: 'drill_started', drill: { ...drill, id: 'drill-2', compression: 720 } },
      end('drill-2', '2026-11-14T01:05:00.000Z'),
      end('drill-1', '2026-11-14T01:10:00.000Z'),
      end('drill-1', '2026-11-14T01:20:00.000Z'),
    ]);
    expect(records.drill?.start.compression).toBe(60);
    expect(records.drill?.end?.endedAt).toBe('2026-11-14T01:10:00.000Z');
  });

  it('ignores an end without a start, and a drill for every entity leaves them all', () => {
    expect(foldChanges([end('drill-1', '2026-11-14T01:10:00.000Z')]).drill).toBeUndefined();
    const all = foldChanges([{ kind: 'drill_started', drill: { ...drill, entityIds: null } }]);
    expect(all.entityIds).toBeNull();
  });
});

describe('EVENT_TYPE', () => {
  it('names one evidence event type per kind of change', () => {
    expect(EVENT_TYPE).toEqual({
      decision: 'decision.recorded',
      pause: 'clock.paused',
      resume: 'clock.resumed',
      extension: 'clock.extended',
      manual: 'obligation.added',
      escalation: 'clock.escalated',
      escalation_unposted: 'clock.escalation_unposted',
      submission: 'obligation.submitted',
      impact_services: 'impact.services_set',
      fact: 'fact.recorded',
      fact_proposed: 'fact.proposed',
      fact_proposal_dismissed: 'fact.proposal_dismissed',
      draft: 'draft.saved',
      draft_proposed: 'draft.proposed',
      draft_proposal_dismissed: 'draft.proposal_dismissed',
      draft_exported: 'draft.exported',
      draft_approved: 'draft.approved',
      draft_approval_withdrawn: 'draft.approval_withdrawn',
      approval_requested: 'approval.requested',
      approval_request_unposted: 'approval.request_unposted',
      pack_exported: 'evidence.pack_exported',
      drill_started: 'drill.started',
      drill_ended: 'drill.ended',
      demo_marked: 'demo.marked',
      awareness: 'awareness.stated',
      brief_posted: 'brief.posted',
    });
  });
});
