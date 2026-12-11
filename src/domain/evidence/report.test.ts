import { formatDual } from '@clockwork/shared/time';
import { describe, expect, it } from 'vitest';
import { evaluate } from '../evaluate';
import { BUILTIN_REGIMES, DEMO_PROFILE } from '../rules/builtin';
import type { Decision } from '../obligations/decisions';
import type { Submission } from '../obligations/records';
import type { RecordChange } from './changes';
import { evidenceReport, type ReportInput } from './report';
import { timelineEntry, type StoredEvent, type TimelineContext } from './timeline';

const AWARE = '2026-11-14T01:12:00.000Z';
const DECIDED = '2026-11-14T01:44:00.000Z';
const FILED = '2026-11-14T05:40:00.000Z';
const NOW = '2026-11-14T06:00:00.000Z';
const ZONE = 'Europe/Dublin';
const DORA = 'northwind-payments:eu-dora:initial';
const decision: Decision = {
  id: 'd1',
  regimeId: 'eu-dora',
  entityIds: ['northwind-payments'],
  kind: 'classification',
  outcome: 'major',
  decidedAt: DECIDED,
  decidedBy: 'acc-tomasz',
  basis: {
    factsHash: 'f'.repeat(64),
    awarenessAt: AWARE,
    regimeVersion: '2026.10',
    reviewed: true,
    facts: [
      {
        path: 'incident.memberStatesAffected',
        entityId: 'northwind-payments',
        value: 5,
        bound: 'at_least',
        source: { kind: 'derived', from: 'impact' },
      },
    ],
    assessments: [],
  },
};
const submission: Submission = {
  id: 's1',
  obligationKey: DORA,
  submittedAt: FILED,
  recordedAt: FILED,
  recordedBy: 'acc-tomasz',
  channel: 'portal',
  reference: 'CBI-2026-00412',
};
const NIS2_DECISION: Decision = {
  ...decision,
  id: 'd2',
  regimeId: 'eu-nis2',
  entityIds: ['northwind-digital'],
  outcome: 'not_significant',
  basis: undefined,
};

const changes: RecordChange[] = [
  { kind: 'decision', decision, rationale: 'Two thresholds met.' },
  { kind: 'decision', decision: NIS2_DECISION, rationale: '' },
  { kind: 'submission', submission },
];

const names: Readonly<Record<string, string>> = { 'acc-tomasz': 'Tomasz Nowak' };
const nameOf = (id: string) => names[id] ?? id;

function input(overrides: Partial<ReportInput> = {}): ReportInput {
  const records = {
    entityIds: null,
    decisions: [decision, NIS2_DECISION],
    submissions: [submission],
    pauses: [],
    extensions: [],
    manualObligations: [],
  };
  const obligations = evaluate({
    profile: DEMO_PROFILE,
    regimes: BUILTIN_REGIMES,
    incident: { awarenessAt: AWARE, ...records },
    now: NOW,
  }).obligations;
  const entityName = (id: string) => DEMO_PROFILE.entities.find((e) => e.id === id)?.name ?? id;
  const context: TimelineContext = {
    regimes: BUILTIN_REGIMES,
    // As the service names them: title, then entity.
    obligationTitle: (key) => {
      const o = obligations.find((candidate) => candidate.key === key);
      return o ? `${o.regime.shortName} · ${o.label}, ${entityName(o.entityId ?? '')}` : key;
    },
    entityName,
  };
  const events: StoredEvent[] = changes.map((change, index) => ({
    seq: index + 1,
    issueKey: 'INC-412',
    type: 'x',
    payload: change,
    actor: 'acc-tomasz',
    at: DECIDED,
    prevHash: String(index).repeat(64),
    hash: String(index + 1).repeat(64),
    change,
  }));
  return {
    issue: { key: 'INC-412', summary: 'Card payments failing at checkout', createdAt: AWARE },
    awarenessAt: AWARE,
    obligations,
    submissions: records.submissions,
    decisions: changes.flatMap((c) => (c.kind === 'decision' ? [c] : [])),
    entries: events.map((event) => timelineEntry(event, context)),
    chain: { status: 'valid', events: 3, headHash: '3'.repeat(64) },
    generatedAt: NOW,
    generatedBy: 'acc-tomasz',
    zone: ZONE,
    nameOf,
    context,
    ...overrides,
  };
}

describe('evidenceReport', () => {
  it('heads and footers every page of a demo incident’s record as demo data (F12)', () => {
    const report = evidenceReport(input({ demo: true }));
    expect(report.banner).toMatch(/^DEMO DATA\./);
    expect(report.footer).toBe(`Demo data, not a legal record. ${evidenceReport(input()).footer}`);
    expect(evidenceReport(input()).banner).toBeNull();
  });

  it('heads the record with the incident, when it was generated, by whom, and the chain', () => {
    const report = evidenceReport(input());
    expect(report.title).toBe('Evidence record · INC-412');
    expect(report.meta).toEqual([
      ['Incident', 'INC-412 · Card payments failing at checkout'],
      ['Awareness', formatDual(AWARE, ZONE)],
      ['Generated', `${formatDual(NOW, ZONE)} by Tomasz Nowak`],
      ['Events', '3'],
      ['Chain head', '3'.repeat(64)],
      ['Verification', 'Every hash recomputed and matched.'],
    ]);
    expect(report.footer).toBe(`Evidence chain hash as of this record: ${'3'.repeat(64)}`);
  });

  it('marks a drill’s record as a drill (F10)', () => {
    expect(evidenceReport(input({ drill: true })).title).toBe('DRILL · Evidence record · INC-412');
  });

  it('states the awareness every clock ran from, a person’s correction included (F13)', () => {
    const corrected = '2026-11-14T00:58:00.000Z';
    const report = evidenceReport(input({ awarenessAt: corrected }));
    expect(report.meta).toContainEqual(['Awareness', formatDual(corrected, ZONE)]);
  });

  it('names the incident by its key alone when Jira gave no summary', () => {
    const report = evidenceReport(input({ issue: { key: 'INC-412', createdAt: AWARE } }));
    expect(report.meta[0]).toEqual(['Incident', 'INC-412']);
  });

  it('says plainly when the chain is broken or empty', () => {
    const broken = evidenceReport(
      input({ chain: { status: 'broken', events: 3, brokenAt: 2, reason: 'hash_mismatch' } }),
    );
    expect(broken.meta.at(-1)).toEqual([
      'Verification',
      'Broken at event 2: its content does not match its hash.',
    ]);
    expect(broken.meta).not.toContainEqual(['Chain head', expect.any(String)]);
    const gap = evidenceReport(
      input({ chain: { status: 'broken', events: 3, brokenAt: 2, reason: 'sequence_gap' } }),
    );
    expect(gap.meta.at(-1)?.[1]).toBe('Broken at event 2: an event is missing before it.');
    const link = evidenceReport(
      input({ chain: { status: 'broken', events: 3, brokenAt: 2, reason: 'broken_link' } }),
    );
    expect(link.meta.at(-1)?.[1]).toBe(
      'Broken at event 2: it does not follow the event before it.',
    );
    const empty = evidenceReport(input({ chain: { status: 'empty' }, entries: [] }));
    expect(empty.meta.at(-1)).toEqual(['Verification', 'Nothing recorded yet.']);
    expect(empty.footer).toBe('Nothing recorded yet.');
  });

  it('lists each obligation with its outcome: filed, not required, or still open', () => {
    const { obligations } = evidenceReport(input());
    expect(obligations).toContainEqual({
      title: 'DORA · Initial notification, Northwind Payments Ltd',
      counterpart: 'Central Bank of Ireland',
      outcome: `Submitted ${formatDual(FILED, ZONE)} via Regulator portal, reference CBI-2026-00412`,
    });
    const nis2 = obligations.find((o) => o.title.startsWith('NIS2'));
    expect(nis2?.outcome).toBe('Not required: Not a significant incident');
    const intermediate = obligations.find(
      (o) => o.title === 'DORA · Intermediate report, Northwind Payments Ltd',
    );
    expect(intermediate?.outcome).toMatch(/^Open, due /);
  });

  it('says when a deadline was missed before a downgrade, and since when one is overdue', () => {
    const base = input();
    const [first] = base.obligations;
    if (!first) throw new Error('the demo incident owes something');
    const DUE = '2026-11-14T05:44:00.000Z';
    const outcomes = evidenceReport({
      ...base,
      submissions: [],
      obligations: [
        { ...first, state: 'not_required', missedBeforeDowngrade: DUE },
        { ...first, state: 'overdue', dueAt: DUE },
        { ...first, state: 'overdue', dueAt: null },
        { ...first, state: 'needs_decision', dueAt: null },
      ],
    }).obligations.map((o) => o.outcome);
    expect(outcomes).toEqual([
      `Missed (due ${formatDual(DUE, ZONE)}), then not required`,
      `Overdue since ${formatDual(DUE, ZONE)}`,
      'Open',
      'Awaiting decision',
    ]);
  });

  it('reads a record whose regime, outcome or fact this version no longer knows by its ids', () => {
    const base = input();
    const [first] = base.obligations;
    if (!first) throw new Error('the demo incident owes something');
    const report = evidenceReport({
      ...base,
      submissions: [],
      obligations: [
        { ...first, state: 'not_required', decision: null },
        {
          ...first,
          regime: { ...first.regime, id: 'retired' },
          state: 'not_required',
          decision: { ...decision, outcome: 'gone' },
        },
      ],
      decisions: [
        {
          rationale: '',
          decision: {
            ...decision,
            basis: decision.basis && {
              ...decision.basis,
              facts: [
                {
                  path: 'incident.retired',
                  entityId: null,
                  value: 'x',
                  bound: 'exact',
                  source: { kind: 'derived', from: 'incident' },
                },
              ],
            },
          },
        },
      ],
    });
    expect(report.obligations.map((o) => o.outcome)).toEqual([
      'Not required: ',
      'Not required: gone',
    ]);
    expect(report.decisions[0]?.facts).toEqual(['incident.retired: x']);
  });

  it('keeps each decision record with its rationale, basis and the facts it rested on', () => {
    const [dora, nis2] = evidenceReport(input()).decisions;
    expect(dora).toEqual({
      title: 'DORA: Major ICT-related incident',
      by: `Tomasz Nowak, ${formatDual(DECIDED, ZONE)}`,
      lines: [
        'Decision: Classification',
        'Legal entities: Northwind Payments Ltd',
        'Rationale: Two thresholds met.',
        'Rule version: 2026.10',
        `Facts hash: ${'f'.repeat(64)}`,
        'Facts reviewed: Yes',
        'Facts on record: 1 fact',
      ],
      facts: ['EU Member States affected (Northwind Payments Ltd): at least 5'],
    });
    expect(nis2?.facts).toEqual([]);
  });

  it('writes the timeline in words: times in the zone, people by name, hashes in full', () => {
    const report = evidenceReport(input());
    const submitted = report.timeline.at(-1);
    expect(submitted).toEqual({
      heading: `#3 · ${formatDual(DECIDED, ZONE)} · Submission · Tomasz Nowak`,
      title: 'Submitted: DORA · Initial notification, Northwind Payments Ltd',
      lines: [
        `Sent: ${formatDual(FILED, ZONE)}`,
        `Recorded: ${formatDual(FILED, ZONE)}`,
        'Channel: Regulator portal',
        'Reference: CBI-2026-00412',
      ],
      hash: '3'.repeat(64),
    });
  });

  it('names Clockwork when it acted, and lists people asked by name', () => {
    const report = evidenceReport(
      input({
        entries: [
          {
            seq: 1,
            at: DECIDED,
            type: 'clock.escalated',
            category: 'clock',
            actor: null,
            title: 'Owner chased',
            details: [{ kind: 'people', label: 'Asked', accountIds: ['acc-tomasz', 'acc-x'] }],
            hash: '1'.repeat(64),
            prevHash: '0'.repeat(64),
          },
        ],
      }),
    );
    expect(report.timeline[0]?.heading).toBe(
      `#1 · ${formatDual(DECIDED, ZONE)} · Clock · Clockwork`,
    );
    expect(report.timeline[0]?.lines).toEqual(['Asked: Tomasz Nowak, acc-x']);
  });
});
