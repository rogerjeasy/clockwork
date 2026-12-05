import { describe, expect, it } from 'vitest';
import type { RecordChange } from '../../domain/evidence/changes';
import { recordChangeSchema } from './changeSchema';

// What ADR-41 added to stored changes must survive being read back: a field
// dropped here would silently change a deadline.

describe('recordChangeSchema (ADR-41)', () => {
  it('keeps a law-enforcement statement and the notices paused and resumed with it', () => {
    const pause = {
      id: 'p1',
      obligationKey: 'h:us-hipaa:individuals',
      pausedAt: '2026-07-01T14:00:00.000Z',
      resumedAt: null,
      reason: 'FBI request',
      statement: 'written' as const,
      until: '2026-09-14T14:00:00.000Z',
    };
    const changes: RecordChange[] = [
      { kind: 'pause', pause, also: [{ ...pause, id: 'p2', obligationKey: 'h:us-hipaa:hhs' }] },
      {
        kind: 'resume',
        pauseId: 'p1',
        obligationKey: pause.obligationKey,
        resumedAt: '2026-08-01T14:00:00.000Z',
        also: [{ pauseId: 'p2', obligationKey: 'h:us-hipaa:hhs' }],
      },
    ];
    for (const change of changes) expect(recordChangeSchema.parse(change)).toEqual(change);
  });

  it('keeps the stated time of a recorded event', () => {
    const change: RecordChange = {
      kind: 'decision',
      rationale: 'Paid',
      decision: {
        id: 'd1',
        regimeId: 'us-nydfs-500-17c',
        entityIds: ['h'],
        kind: 'classification',
        outcome: 'payment_made',
        decidedAt: '2026-11-24T18:10:00.000Z',
        decidedBy: 'acc-tomasz',
        occurredAt: '2026-11-24T16:30:00.000Z',
      },
    };
    expect(recordChangeSchema.parse(change)).toEqual(change);
  });
});
