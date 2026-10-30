import { describe, expect, it } from 'vitest';
import type { RecordChange } from '../evidence/changes';
import { affectedServicesOf } from './affected';

const set = (ids: string[], at: string, reason: string | null = null): RecordChange => ({
  kind: 'impact_services',
  services: ids.map((id) => ({ id, name: id })),
  reason,
  by: 'acc-tomasz',
  at,
});

describe('affectedServicesOf', () => {
  it('is null until someone records the services', () => {
    expect(affectedServicesOf([])).toBeNull();
    expect(
      affectedServicesOf([
        {
          kind: 'resume',
          pauseId: 'p1',
          obligationKey: 'k',
          resumedAt: '2026-11-14T01:20:00.000Z',
        },
      ]),
    ).toBeNull();
  });

  it('is the latest full set recorded, with who and when', () => {
    expect(
      affectedServicesOf([
        set(['auth-gateway'], '2026-11-14T01:20:00.000Z'),
        set(['auth-gateway', 'card-vault'], '2026-11-14T01:31:00.000Z'),
      ]),
    ).toEqual({
      services: [
        { id: 'auth-gateway', name: 'auth-gateway' },
        { id: 'card-vault', name: 'card-vault' },
      ],
      by: 'acc-tomasz',
      at: '2026-11-14T01:31:00.000Z',
    });
  });
});
