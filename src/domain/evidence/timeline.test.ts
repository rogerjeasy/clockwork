import { describe, expect, it } from 'vitest';
import { BUILTIN_REGIMES } from '../rules/builtin';
import type { RecordChange } from './changes';
import { recordedData } from './recordedData';
import { timelineEntry, type StoredEvent, type TimelineContext } from './timeline';

const CONTEXT: TimelineContext = {
  regimes: BUILTIN_REGIMES,
  obligationTitle: (key) => (key === 'np:eu-dora:initial' ? 'DORA · Initial notification' : key),
  entityName: (id) => (id === 'np' ? 'Northwind Payments Ltd' : id),
};
const AT = '2026-11-14T01:44:00.000Z';
const DORA = 'np:eu-dora:initial';

function stored(
  change: RecordChange | null,
  type = 'decision.recorded',
  actor = 'acc-t',
): StoredEvent {
  return {
    seq: 3,
    issueKey: 'INC-412',
    type,
    payload: change ?? { anything: true },
    actor,
    at: AT,
    prevHash: 'b'.repeat(64),
    hash: 'a'.repeat(64),
    change,
  };
}

const describe1 = (change: RecordChange | null, type?: string, actor?: string) =>
  timelineEntry(stored(change, type, actor), CONTEXT);

describe('timelineEntry', () => {
  it('keeps the chain fields and who acted, with Clockwork itself as the system actor', () => {
    const entry = describe1(null, 'later.kind', 'system');
    expect(entry).toMatchObject({
      seq: 3,
      at: AT,
      type: 'later.kind',
      actor: null,
      hash: 'a'.repeat(64),
      prevHash: 'b'.repeat(64),
      category: 'other',
      title: 'Recorded: later.kind',
      details: [],
    });
  });

  it('describes a decision with its outcome, entities, rationale and basis', () => {
    const entry = describe1({
      kind: 'decision',
      rationale: 'Two thresholds met.',
      decision: {
        id: 'd1',
        regimeId: 'eu-dora',
        entityIds: ['np'],
        kind: 'classification',
        outcome: 'major',
        decidedAt: AT,
        decidedBy: 'acc-t',
        basis: {
          factsHash: 'f'.repeat(64),
          awarenessAt: AT,
          regimeVersion: '2026.10',
          reviewed: false,
          facts: [
            {
              path: 'incident.downtimeHours',
              entityId: null,
              value: 3,
              bound: 'exact',
              source: { kind: 'derived', from: 'incident' },
            },
          ],
          assessments: [],
        },
      },
    });
    expect(entry.category).toBe('decision');
    expect(entry.actor).toBe('acc-t');
    expect(entry.title).toBe('DORA: Major ICT-related incident');
    expect(entry.details).toEqual([
      { kind: 'text', label: 'Decision', text: 'Classification' },
      { kind: 'text', label: 'Legal entities', text: 'Northwind Payments Ltd' },
      { kind: 'text', label: 'Rationale', text: 'Two thresholds met.' },
      { kind: 'text', label: 'Rule version', text: '2026.10' },
      { kind: 'hash', label: 'Facts hash', hash: 'f'.repeat(64) },
      {
        kind: 'text',
        label: 'Facts reviewed',
        text: 'No: recorded from the Clocks tab, without the Classify tab',
      },
      { kind: 'text', label: 'Facts on record', text: '1 fact' },
    ]);
  });

  it('shows the event time a decision states, which its clocks run from (ADR-42)', () => {
    const entry = describe1({
      kind: 'decision',
      rationale: '',
      decision: {
        id: 'd1',
        regimeId: 'au-ransomware',
        entityIds: [],
        kind: 'classification',
        outcome: 'payment_made',
        decidedAt: AT,
        occurredAt: '2026-11-13T22:00:00.000Z',
        decidedBy: 'acc-t',
      },
    });
    expect(entry.title).toBe('AU Ransom: Ransomware payment made');
    expect(entry.details).toEqual([
      { kind: 'text', label: 'Decision', text: 'Classification' },
      { kind: 'instant', label: 'Event time stated', at: '2026-11-13T22:00:00.000Z' },
    ]);
  });

  it('names a decision on a regime this version no longer has by its ids, without basis or rationale', () => {
    const entry = describe1({
      kind: 'decision',
      rationale: '',
      decision: {
        id: 'd1',
        regimeId: 'retired',
        entityIds: [],
        kind: 'materiality',
        outcome: 'material',
        decidedAt: AT,
        decidedBy: 'acc-t',
      },
    });
    expect(entry.title).toBe('retired: material');
    expect(entry.details).toEqual([{ kind: 'text', label: 'Decision', text: 'Materiality' }]);
  });

  it('describes a law-enforcement pause with its statement, its period and the notices paused with it', () => {
    const entry = describe1(
      {
        kind: 'pause',
        pause: {
          id: 'p1',
          obligationKey: DORA,
          pausedAt: AT,
          resumedAt: null,
          reason: 'FBI request',
          statement: 'written',
          until: '2026-12-14T01:44:00.000Z',
        },
        also: [
          {
            id: 'p2',
            obligationKey: 'np:us-hipaa:hhs',
            pausedAt: AT,
            resumedAt: null,
            reason: 'FBI request',
          },
        ],
      },
      'clock.paused',
    );
    expect(entry.details).toEqual([
      { kind: 'instant', label: 'Paused at', at: AT },
      { kind: 'text', label: 'Reason', text: 'FBI request' },
      { kind: 'text', label: 'Law-enforcement statement', text: 'Written' },
      { kind: 'instant', label: 'Until', at: '2026-12-14T01:44:00.000Z' },
      { kind: 'text', label: 'Also paused', text: 'np:us-hipaa:hhs' },
    ]);
    const resumed = describe1(
      {
        kind: 'resume',
        pauseId: 'p1',
        obligationKey: DORA,
        resumedAt: AT,
        also: [{ pauseId: 'p2', obligationKey: 'np:us-hipaa:hhs' }],
      },
      'clock.resumed',
    );
    expect(resumed.details).toContainEqual({
      kind: 'text',
      label: 'Also resumed',
      text: 'np:us-hipaa:hhs',
    });
  });

  it('marks a reviewed basis as reviewed, and an outcome the regime does not name by its id', () => {
    const entry = describe1({
      kind: 'decision',
      rationale: '',
      decision: {
        id: 'd1',
        regimeId: 'eu-dora',
        entityIds: ['np'],
        kind: 'classification',
        outcome: 'renamed',
        decidedAt: AT,
        decidedBy: 'acc-t',
        basis: {
          factsHash: 'f'.repeat(64),
          awarenessAt: AT,
          regimeVersion: '2026.10',
          reviewed: true,
          facts: [],
          assessments: [],
        },
      },
    });
    expect(entry.title).toBe('DORA: renamed');
    expect(entry.details).toContainEqual({ kind: 'text', label: 'Facts reviewed', text: 'Yes' });
  });

  it('describes pauses, resumes and extensions of a clock', () => {
    const paused = describe1({
      kind: 'pause',
      pause: { id: 'p', obligationKey: DORA, pausedAt: AT, resumedAt: null, reason: 'Waiting.' },
    });
    expect(paused).toMatchObject({
      category: 'clock',
      title: 'Clock paused: DORA · Initial notification',
    });
    expect(paused.details).toEqual([
      { kind: 'instant', label: 'Paused at', at: AT },
      { kind: 'text', label: 'Reason', text: 'Waiting.' },
    ]);
    const resumed = describe1({ kind: 'resume', pauseId: 'p', obligationKey: DORA, resumedAt: AT });
    expect(resumed.title).toBe('Clock resumed: DORA · Initial notification');
    expect(resumed.details).toEqual([{ kind: 'instant', label: 'Resumed at', at: AT }]);
    const extended = describe1({
      kind: 'extension',
      extension: {
        id: 'e',
        obligationKey: DORA,
        clockId: null,
        dueAt: AT,
        grantedAt: AT,
        grantedBy: 'acc-t',
        reason: 'Granted by CBI.',
      },
    });
    expect(extended.title).toBe('Deadline extended: DORA · Initial notification');
    expect(extended.details).toEqual([
      { kind: 'instant', label: 'New deadline', at: AT },
      { kind: 'text', label: 'Reason', text: 'Granted by CBI.' },
    ]);
  });

  it('describes a hand-added obligation, with its owner and contract clause when it has them', () => {
    const manual = {
      id: 'm',
      label: 'Notify the insurer',
      counterpart: 'Insurer',
      dueAt: AT,
      ownerAccount: null,
      createdAt: AT,
      createdBy: 'acc-t',
    };
    expect(describe1({ kind: 'manual', manual })).toMatchObject({
      category: 'obligation',
      title: 'Obligation added: Notify the insurer',
      details: [
        { kind: 'text', label: 'Recipient', text: 'Insurer' },
        { kind: 'instant', label: 'Due', at: AT },
      ],
    });
    expect(
      describe1({ kind: 'manual', manual: { ...manual, ownerAccount: 'acc-j', contractId: 'c-1' } })
        .details,
    ).toEqual([
      { kind: 'text', label: 'Recipient', text: 'Insurer' },
      { kind: 'instant', label: 'Due', at: AT },
      { kind: 'people', label: 'Owner', accountIds: ['acc-j'] },
      { kind: 'text', label: 'Contract clause', text: 'c-1' },
    ]);
  });

  it('describes an escalation at a threshold and at the deadline itself', () => {
    const escalation = {
      kind: 'escalation' as const,
      obligationKey: DORA,
      threshold: 0.75,
      clockId: 'c',
      startedAt: AT,
      dueAt: AT,
      extensionId: null,
      mentioned: ['acc-t'],
    };
    expect(describe1(escalation)).toMatchObject({
      category: 'clock',
      title: 'Owner chased: DORA · Initial notification, 75 % of the time used',
      details: [
        { kind: 'instant', label: 'Due', at: AT },
        { kind: 'people', label: 'Asked', accountIds: ['acc-t'] },
      ],
    });
    expect(describe1({ ...escalation, threshold: 1 }).title).toBe(
      'Owner chased: DORA · Initial notification, deadline reached',
    );
  });

  it('describes a submission with the version filed and a filing without approval', () => {
    const submission = {
      id: 's',
      obligationKey: DORA,
      submittedAt: AT,
      recordedAt: AT,
      recordedBy: 'acc-t',
      channel: 'portal' as const,
      reference: null,
    };
    expect(describe1({ kind: 'submission', submission })).toMatchObject({
      category: 'submission',
      title: 'Submitted: DORA · Initial notification',
      details: [
        { kind: 'instant', label: 'Sent', at: AT },
        { kind: 'instant', label: 'Recorded', at: AT },
        { kind: 'text', label: 'Channel', text: 'Regulator portal' },
      ],
    });
    expect(
      describe1({
        kind: 'submission',
        submission: {
          ...submission,
          reference: 'CBI-2026-00412',
          draft: { version: 2, contentHash: 'c'.repeat(64) },
          unapproved: { roles: ['legal'], reason: 'Legal unreachable.' },
        },
      }).details.slice(3),
    ).toEqual([
      { kind: 'text', label: 'Reference', text: 'CBI-2026-00412' },
      { kind: 'text', label: 'Version filed', text: 'Version 2' },
      { kind: 'hash', label: 'Content hash', hash: 'c'.repeat(64) },
      { kind: 'text', label: 'Filed without the approval of', text: 'Legal Approver' },
      { kind: 'text', label: 'Reason', text: 'Legal unreachable.' },
    ]);
  });

  it('describes affected services set, cleared and changed with a reason', () => {
    const set = describe1({
      kind: 'impact_services',
      services: [{ id: 'a', name: 'Auth gateway' }],
      reason: null,
      by: 'acc-t',
      at: AT,
    });
    expect(set).toMatchObject({
      category: 'fact',
      title: 'Affected services: Auth gateway',
      details: [],
    });
    const cleared = describe1({
      kind: 'impact_services',
      services: [],
      reason: 'Not affected after all.',
      by: 'acc-t',
      at: AT,
    });
    expect(cleared.title).toBe('Affected services cleared');
    expect(cleared.details).toEqual([
      { kind: 'text', label: 'Reason', text: 'Not affected after all.' },
    ]);
  });

  it('describes a fact entered, marked unknown, or set back to derived', () => {
    const fact = (
      entry: { kind: 'value'; value: number } | { kind: 'unknown' } | { kind: 'derived' },
    ) =>
      describe1({
        kind: 'fact',
        fact: {
          path: 'incident.memberStatesAffected',
          entityId: 'np',
          entry,
          note: entry.kind === 'value' ? 'From the ops bridge.' : null,
          by: 'acc-t',
          at: AT,
        },
      });
    expect(fact({ kind: 'value', value: 5 })).toMatchObject({
      category: 'fact',
      title: 'Fact entered: EU Member States affected',
      details: [
        { kind: 'text', label: 'Value', text: '5' },
        { kind: 'text', label: 'Legal entity', text: 'Northwind Payments Ltd' },
        { kind: 'text', label: 'Note', text: 'From the ops bridge.' },
      ],
    });
    expect(fact({ kind: 'unknown' }).details[0]).toEqual({
      kind: 'text',
      label: 'Value',
      text: 'Marked unknown',
    });
    expect(fact({ kind: 'derived' }).details[0]).toEqual({
      kind: 'text',
      label: 'Value',
      text: 'Back to the derived value',
    });
    const incidentFact = describe1({
      kind: 'fact',
      fact: {
        path: 'incident.personalDataAffected',
        entityId: null,
        entry: { kind: 'value', value: true },
        note: null,
        by: 'acc-t',
        at: AT,
      },
    });
    expect(incidentFact.details).toEqual([{ kind: 'text', label: 'Value', text: 'Yes' }]);
  });

  it('names a fact this version no longer knows by its recorded path', () => {
    const entry = describe1({
      kind: 'fact',
      fact: {
        // Stored paths are plain text (ADR-27); a retired one still reads.
        path: 'incident.retiredFact' as 'incident.downtimeHours',
        entityId: null,
        entry: { kind: 'value', value: 'x' },
        note: null,
        by: 'acc-t',
        at: AT,
      },
    });
    expect(entry.title).toBe('Fact entered: incident.retiredFact');
  });

  it('describes a saved notice by its form and counts, never its text', () => {
    const entry = describe1({
      kind: 'draft',
      draft: {
        id: 'v',
        obligationKey: DORA,
        version: 2,
        template: { id: 'eu-dora', version: '2025.03', report: 'initial' },
        fields: {
          a: { value: 'x', origin: 'filled', sources: [] },
          b: { value: 'secret', origin: 'edited', sources: [] },
          c: { value: null, origin: 'missing', sources: [] },
          d: { value: 'y', origin: 'person', sources: [] },
        },
        contentHash: 'c'.repeat(64),
        savedBy: 'acc-t',
        savedAt: AT,
      },
    });
    expect(entry).toMatchObject({
      category: 'draft',
      title: 'Notice saved: DORA · Initial notification, version 2',
      details: [
        { kind: 'text', label: 'Form', text: 'eu-dora 2025.03 · initial' },
        {
          kind: 'text',
          label: 'Fields',
          text: '1 filled from facts, 1 edited, 1 written by a person, 1 empty',
        },
        { kind: 'hash', label: 'Content hash', hash: 'c'.repeat(64) },
      ],
    });
    expect(JSON.stringify(entry)).not.toContain('secret');
  });

  it('describes exports, approvals, withdrawals and requests of a notice', () => {
    const exported = describe1({
      kind: 'draft_exported',
      exported: {
        id: 'x',
        obligationKey: DORA,
        version: 2,
        contentHash: 'c'.repeat(64),
        format: 'pdf',
        masked: 1,
        by: 'acc-t',
        at: AT,
      },
    });
    expect(exported).toMatchObject({
      category: 'export',
      title: 'Notice exported: DORA · Initial notification, version 2 as PDF',
      details: [
        { kind: 'hash', label: 'Content hash', hash: 'c'.repeat(64) },
        { kind: 'text', label: 'Flagged details masked', text: '1' },
      ],
    });
    const approval = {
      id: 'a',
      obligationKey: DORA,
      version: 2,
      contentHash: 'c'.repeat(64),
      role: 'legal' as const,
      by: 'acc-p',
      at: AT,
      comment: null,
    };
    expect(describe1({ kind: 'draft_approved', approval })).toMatchObject({
      category: 'approval',
      title: 'Approved as Legal Approver: DORA · Initial notification, version 2',
      details: [{ kind: 'hash', label: 'Content hash', hash: 'c'.repeat(64) }],
    });
    expect(
      describe1({ kind: 'draft_approved', approval: { ...approval, comment: 'Fine.' } }).details[1],
    ).toEqual({ kind: 'text', label: 'Comment', text: 'Fine.' });
    expect(
      describe1({ kind: 'draft_approved', approval: { ...approval, fourEyesWaived: 'demo' } })
        .details[1],
    ).toEqual({
      kind: 'text',
      label: 'Four-eyes',
      text: 'Waived: demo data, approved by its author',
    });
    expect(
      describe1({
        kind: 'draft_approval_withdrawn',
        withdrawal: {
          id: 'w',
          approvalId: 'a',
          obligationKey: DORA,
          version: 2,
          role: 'legal',
          by: 'acc-p',
          at: AT,
          reason: 'Wrong figure.',
        },
      }),
    ).toMatchObject({
      category: 'approval',
      title: 'Approval withdrawn as Legal Approver: DORA · Initial notification, version 2',
      details: [{ kind: 'text', label: 'Reason', text: 'Wrong figure.' }],
    });
    expect(
      describe1({
        kind: 'approval_requested',
        request: {
          id: 'r',
          obligationKey: DORA,
          version: 2,
          roles: ['legal', 'compliance'],
          mentioned: ['acc-p'],
          by: 'acc-t',
          at: AT,
        },
      }),
    ).toMatchObject({
      category: 'approval',
      title: 'Approval requested: DORA · Initial notification, version 2',
      details: [
        { kind: 'text', label: 'Roles asked for', text: 'Legal Approver, Compliance Owner' },
        { kind: 'people', label: 'Asked', accountIds: ['acc-p'] },
      ],
    });
    expect(describe1({ kind: 'approval_request_unposted', requestId: 'r', at: AT })).toMatchObject({
      category: 'approval',
      title: 'Approval request not posted',
      details: [
        { kind: 'text', label: 'Reason', text: 'Jira refused the comment, so nobody was asked.' },
      ],
    });
  });

  it('says a reminder whose comment Jira refused reached nobody, naming each obligation', () => {
    expect(
      describe1({
        kind: 'escalation_unposted',
        escalations: [{ obligationKey: DORA, threshold: 0.75 }],
      }),
    ).toMatchObject({
      category: 'clock',
      title: 'Reminder not posted',
      details: [
        { kind: 'text', label: 'Reason', text: 'Jira refused the comment, so nobody was chased.' },
        { kind: 'text', label: 'Reminder for', text: 'DORA · Initial notification' },
      ],
    });
    expect(
      describe1({
        kind: 'escalation_unposted',
        escalations: [
          { obligationKey: DORA, threshold: 0.5 },
          { obligationKey: DORA, threshold: 1 },
        ],
      }).title,
    ).toBe('2 reminders not posted');
  });

  it('describes an evidence pack export by the events it covers', () => {
    expect(
      describe1({ kind: 'pack_exported', pack: { id: 'k', coversSeq: 12, by: 'acc-t', at: AT } }),
    ).toMatchObject({
      category: 'export',
      title: 'Evidence pack exported',
      details: [{ kind: 'text', label: 'Covers', text: 'Events 1 to 12' }],
    });
  });

  it('describes a posted brief by where it came from, its content hash and its comment (ADR-46)', () => {
    const brief = {
      id: 'b1',
      contentHash: 'c'.repeat(64),
      commentId: '10301',
      source: 'automation',
      by: 'acc-t',
      at: AT,
    } as const;
    expect(describe1({ kind: 'brief_posted', brief })).toMatchObject({
      category: 'obligation',
      title: 'Regulatory brief posted',
      details: [
        { kind: 'text', label: 'Posted from', text: 'Jira Automation' },
        { kind: 'hash', label: 'Content hash', hash: 'c'.repeat(64) },
        { kind: 'text', label: 'Jira comment', text: '10301' },
      ],
    });
    expect(
      describe1({ kind: 'brief_posted', brief: { ...brief, source: 'agent', commentId: null } })
        .details,
    ).toEqual([
      { kind: 'text', label: 'Posted from', text: 'Rovo agent' },
      { kind: 'hash', label: 'Content hash', hash: 'c'.repeat(64) },
    ]);
  });

  it('describes a drill’s start and end as clock events marked DRILL (ADR-39)', () => {
    const drill = {
      id: 'drill-1',
      scenario: 'dora-payments-outage',
      compression: 60,
      startedAt: AT,
      stopsBy: '2026-11-14T03:14:00.000Z',
      entityIds: ['np'],
      by: 'acc-t',
    };
    expect(describe1({ kind: 'drill_started', drill }, 'drill.started')).toMatchObject({
      category: 'clock',
      title: 'DRILL started: DORA payments outage',
      details: [
        { kind: 'text', label: 'Clocks run at', text: '60× real time' },
        { kind: 'text', label: 'Legal entities exercised', text: 'Northwind Payments Ltd' },
        { kind: 'instant', label: 'Stops at the latest (real time)', at: drill.stopsBy },
      ],
    });
    expect(
      describe1({ kind: 'drill_started', drill: { ...drill, entityIds: null } }).details[1],
    ).toEqual({ kind: 'text', label: 'Legal entities exercised', text: 'Every legal entity' });
    expect(
      describe1({
        kind: 'drill_ended',
        end: { drillId: 'drill-1', reason: 'time_limit', endedAt: AT, by: 'system' },
      }),
    ).toMatchObject({
      category: 'clock',
      title: 'DRILL ended',
      details: [
        { kind: 'text', label: 'Reason', text: 'The time limit was reached' },
        { kind: 'instant', label: 'Ended (real time)', at: AT },
      ],
    });
  });
  it('says plainly that a demo incident is demo data, who loaded it and what it is (F12)', () => {
    const entry = describe1(
      {
        kind: 'demo_marked',
        demo: { story: 'northwind', role: 'history_major', requestedBy: 'acc-admin', at: AT },
      },
      'demo.marked',
      'acc-app',
    );
    expect(entry).toMatchObject({
      category: 'other',
      title: 'Demo data: this incident was created by the Northwind demo',
      details: [
        { kind: 'text', label: 'Demo incident', text: 'A past incident: DORA major, reported' },
        { kind: 'people', label: 'Demo loaded by', accountIds: ['acc-admin'] },
        { kind: 'text', label: 'Note' },
      ],
    });
  });
});

describe('recordedData', () => {
  it('is the payload as recorded, with a notice’s field values withheld', () => {
    const draft = stored({
      kind: 'draft',
      draft: {
        id: 'v',
        obligationKey: DORA,
        version: 1,
        template: { id: 'eu-dora', version: '2025.03', report: 'initial' },
        fields: { a: { value: 'secret', origin: 'edited', sources: ['x'] } },
        contentHash: 'c'.repeat(64),
        savedBy: 'acc-t',
        savedAt: AT,
      },
    });
    const data = recordedData(draft);
    expect(JSON.stringify(data)).not.toContain('secret');
    expect(data).toMatchObject({
      kind: 'draft',
      draft: {
        version: 1,
        fields: {
          a: {
            value: 'Withheld here: the text is in the Drafts tab and the evidence pack.',
            origin: 'edited',
          },
        },
      },
    });
    expect(recordedData(stored(null))).toEqual({ anything: true });
    expect(recordedData(stored(null, 'draft.saved'))).toEqual({
      withheld: 'Withheld here: the text is in the Drafts tab and the evidence pack.',
    });
    const pause = stored({
      kind: 'pause',
      pause: { id: 'p', obligationKey: DORA, pausedAt: AT, resumedAt: null, reason: 'Waiting.' },
    });
    expect(recordedData(pause)).toBe(pause.payload);
  });
});
