import type { EntityProfile } from '@clockwork/shared/rules';
import { describe, expect, it } from 'vitest';
import { escalationsDue, type Escalation } from '../../domain/escalation/escalations';
import { evaluate } from '../../domain/evaluate';
import type { IncidentRecord } from '../../domain/obligations/records';
import { BUILTIN_REGIMES, DEMO_PROFILE } from '../../domain/rules/builtin';
import { escalationComment, formatRemaining, mentionFor } from './escalationComment';
import { segmentText } from '../../testing/comments';

const AWARE = '2026-11-14T01:12:00.000Z';
const DORA = 'northwind-payments:eu-dora:initial';
const GDPR = 'northwind-payments:eu-gdpr:supervisory_authority';
const major = {
  id: 'd1',
  regimeId: 'eu-dora',
  entityIds: ['northwind-payments'],
  kind: 'classification' as const,
  outcome: 'major',
  decidedAt: '2026-11-14T01:44:00.000Z',
  decidedBy: 'acc-tomasz',
};
const empty: IncidentRecord = {
  awarenessAt: AWARE,
  entityIds: null,
  decisions: [],
  submissions: [],
  pauses: [],
  extensions: [],
  manualObligations: [],
};

function escalation(
  key: string,
  now: string,
  incident: Partial<IncidentRecord> = {},
  profile: EntityProfile = DEMO_PROFILE,
): Escalation {
  const evaluation = evaluate({
    profile,
    regimes: BUILTIN_REGIMES,
    now,
    incident: { ...empty, ...incident },
  });
  const found = escalationsDue(evaluation, new Map(), '2026-01-01T00:00:00.000Z').find(
    (due) => due.obligation.key === key,
  );
  if (!found) throw new Error(`no escalation for ${key}`);
  return found;
}

const text = (body: ReturnType<typeof escalationComment>) =>
  body.map((paragraph) => paragraph.map(segmentText).join('')).join('\n');

describe('mentionFor', () => {
  it('chases the named owner, else whoever made the decision, else the assignee', () => {
    const decided = escalation(DORA, '2026-11-14T04:50:00.000Z', { decisions: [major] });
    expect(mentionFor(decided.obligation, 'acc-priya')).toBe('acc-tomasz');
    const pending = escalation(GDPR, '2026-11-16T14:00:00.000Z');
    expect(mentionFor(pending.obligation, 'acc-priya')).toBe('acc-priya');
    expect(mentionFor(pending.obligation, null)).toBeNull();
    const manual = escalation('manual:m1', '2026-11-14T20:00:00.000Z', {
      manualObligations: [
        {
          id: 'm1',
          label: 'Notify Acme Ltd',
          counterpart: 'Acme Ltd',
          dueAt: '2026-11-14T21:00:00.000Z',
          ownerAccount: 'acc-sam',
          createdAt: '2026-11-14T02:00:00.000Z',
          createdBy: 'acc-tomasz',
        },
      ],
      decisions: [major],
    });
    expect(mentionFor(manual.obligation, 'acc-priya')).toBe('acc-sam');
  });
});

describe('formatRemaining', () => {
  it.each([
    [0, 'under a minute'],
    [59_000, 'under a minute'],
    [54 * 60_000, '54 min'],
    [(2 * 60 + 5) * 60_000, '2 h 05 min'],
    [(49 * 60 + 30) * 60_000, '2 d 1 h'],
  ])('%i ms reads as %s', (ms, expected) => {
    expect(formatRemaining(ms)).toBe(expected);
  });
});

describe('escalationComment', () => {
  it('says what is due, to whom, when in the regulator’s zone and UTC, and mentions the owner', () => {
    const now = '2026-11-14T04:50:00.000Z';
    const due = escalation(DORA, now, { decisions: [major] });
    expect(
      text(escalationComment([{ escalation: due, mention: 'acc-tomasz' }], now, DEMO_PROFILE)),
    ).toBe(
      [
        '⏱ DORA · Initial notification (Northwind Payments Ltd) to CBI: due 2026-11-14 05:44 GMT (05:44 UTC), in 54 min. 75% of the time has passed. Owner: Compliance Owner, @acc-tomasz',
        'The Clockwork panel on this incident has the full board.',
      ].join('\n'),
    );
  });

  it('names the notice’s approval status after the owner (F6.2 R7)', () => {
    const now = '2026-11-14T04:50:00.000Z';
    const due = escalation(DORA, now, { decisions: [major] });
    const line = (notice: { version: number | null; missing: ('legal' | 'compliance')[] }) =>
      text(
        escalationComment([{ escalation: due, mention: 'acc-tomasz', notice }], now, DEMO_PROFILE),
      ).split('\n')[0];
    expect(line({ version: 3, missing: ['legal', 'compliance'] })).toMatch(
      /Owner: Compliance Owner, @acc-tomasz\. Notice: version 3, awaiting approval by Legal Approver and Compliance Owner\.$/,
    );
    expect(line({ version: 3, missing: [] })).toMatch(
      /@acc-tomasz\. Notice: version 3, approved\.$/,
    );
    expect(line({ version: null, missing: ['legal'] })).toMatch(
      /@acc-tomasz\. Notice: not drafted yet\.$/,
    );
  });

  it('says when a deadline has passed, and names the role when no one can be mentioned', () => {
    const now = '2026-11-14T06:00:00.000Z';
    const due = escalation(DORA, now, { decisions: [major] });
    expect(
      text(escalationComment([{ escalation: due, mention: null }], now, DEMO_PROFILE)),
    ).toContain(
      '⏱ DORA · Initial notification (Northwind Payments Ltd) to CBI: overdue since 2026-11-14 05:44 GMT (05:44 UTC). Owner: Compliance Owner\n',
    );
  });

  it('asks for the decision on a clock that runs before it', () => {
    const now = '2026-11-16T14:00:00.000Z';
    const due = escalation(GDPR, now);
    expect(
      text(escalationComment([{ escalation: due, mention: 'acc-priya' }], now, DEMO_PROFILE)),
    ).toContain(
      '⏱ GDPR · Supervisory authority notification (Northwind Payments Ltd) to DPC: a decision is needed. If notifiable, it is due 2026-11-17 01:12 GMT (01:12 UTC), in 11 h 12 min. Owner: DPO, @acc-priya',
    );
    const late = '2026-11-17T02:00:00.000Z';
    const overdue = escalation(GDPR, late);
    expect(
      text(escalationComment([{ escalation: overdue, mention: null }], late, DEMO_PROFILE)),
    ).toContain(
      '⏱ GDPR · Supervisory authority notification (Northwind Payments Ltd) to DPC: overdue since 2026-11-17 01:12 GMT (01:12 UTC) if notifiable, and the decision is still needed. Owner: DPO',
    );
  });

  it('leaves out the owner when an obligation has none, and shows the deadline in the entity’s zone', () => {
    const now = '2026-11-14T20:00:00.000Z';
    const due = escalation('manual:m1', now, {
      manualObligations: [
        {
          id: 'm1',
          label: 'Notify Acme Ltd',
          counterpart: 'Acme Ltd',
          dueAt: '2026-11-14T21:00:00.000Z',
          ownerAccount: null,
          createdAt: '2026-11-14T02:00:00.000Z',
          createdBy: 'acc-tomasz',
        },
      ],
    });
    // A hand-added deadline belongs to no entity, so it reads in the first entity's zone.
    expect(
      text(escalationComment([{ escalation: due, mention: null }], now, DEMO_PROFILE)),
    ).toContain(
      '⏱ Manual · Notify Acme Ltd to Acme Ltd: due 2026-11-14 21:00 GMT (21:00 UTC), in 1 h 00 min. 90% of the time has passed.\n',
    );
    expect(
      text(escalationComment([{ escalation: due, mention: 'acc-sam' }], now, DEMO_PROFILE)),
    ).toContain('passed. Owner: @acc-sam\n');
  });

  it('reads a deadline whose regulator is not set in the entity’s own zone, without a recipient', () => {
    const now = '2026-11-14T04:50:00.000Z';
    // Northwind Payments with its DORA regulator removed from the profile.
    const profile: EntityProfile = {
      ...DEMO_PROFILE,
      entities: DEMO_PROFILE.entities.map((entity) =>
        entity.id === 'northwind-payments'
          ? {
              ...entity,
              regulators: Object.fromEntries(
                Object.entries(entity.regulators).filter(([regime]) => regime !== 'dora'),
              ),
            }
          : entity,
      ),
    };
    const due = escalation(DORA, now, { decisions: [major] }, profile);
    expect(text(escalationComment([{ escalation: due, mention: null }], now, profile))).toContain(
      '⏱ DORA · Initial notification (Northwind Payments Ltd): due 2026-11-14 05:44 GMT (05:44 UTC), in 54 min.',
    );
    // A profile without entities has no home zone, so the deadline reads in UTC.
    expect(
      text(
        escalationComment([{ escalation: due, mention: null }], now, { ...profile, entities: [] }),
      ),
    ).toContain('due 2026-11-14 05:44 UTC, in 54 min.');
  });
});
