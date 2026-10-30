import { describe, expect, it } from 'vitest';
import { SAMPLE_BOARD } from '../testing/sampleBoard';
import { SAMPLE_IMPACT } from '../testing/sampleImpact';
import { contracts } from './registry';
import { impactModalResultSchema, panelModalContextSchema } from './v1/modal';

const KEY = '0f8fad5b-d9cb-469f-a165-70867728950e';
const setServices = contracts['v1.impact.setServices'].input;

describe('v1.impact.get', () => {
  it('takes nothing: the incident comes from the context, never the payload', () => {
    expect(contracts['v1.impact.get'].input.safeParse({}).success).toBe(true);
    expect(contracts['v1.impact.get'].input.safeParse({ issueKey: 'INC-1' }).success).toBe(false);
  });

  it('answers with the impact view', () => {
    expect(contracts['v1.impact.get'].output.safeParse(SAMPLE_IMPACT).success).toBe(true);
  });

  it('answers with no impact when the site has no entity profile', () => {
    const view = { ...SAMPLE_IMPACT, impact: null };
    expect(contracts['v1.impact.get'].output.safeParse(view).success).toBe(true);
  });
});

describe('v1.impact.setServices', () => {
  it('takes the full set of services, a reason or none, and an idempotency key', () => {
    expect(
      setServices.safeParse({ serviceIds: ['auth-gateway'], reason: null, idempotencyKey: KEY })
        .success,
    ).toBe(true);
    expect(
      setServices.safeParse({ serviceIds: [], reason: 'Wrong service', idempotencyKey: KEY })
        .success,
    ).toBe(true);
  });

  it('refuses the same service twice', () => {
    expect(
      setServices.safeParse({ serviceIds: ['a', 'a'], reason: null, idempotencyKey: KEY }).success,
    ).toBe(false);
  });

  it('refuses more than 50 services', () => {
    const serviceIds = Array.from({ length: 51 }, (_, i) => `s${String(i)}`);
    expect(setServices.safeParse({ serviceIds, reason: null, idempotencyKey: KEY }).success).toBe(
      false,
    );
  });

  it('refuses unknown keys', () => {
    expect(
      setServices.safeParse({ serviceIds: [], reason: null, idempotencyKey: KEY, by: 'x' }).success,
    ).toBe(false);
  });
});

describe('v1.impact.loadDemo', () => {
  it('says whether the demo customers became JSM organisations', () => {
    const output = contracts['v1.impact.loadDemo'].output;
    expect(output.safeParse({ ...SAMPLE_IMPACT, seed: { organizations: 'linked' } }).success).toBe(
      true,
    );
    expect(
      output.safeParse({ ...SAMPLE_IMPACT, seed: { organizations: 'not_permitted' } }).success,
    ).toBe(true);
  });
});

describe('v1.obligations.addManual', () => {
  const base = {
    label: 'Customer notice · MSA §12.3',
    counterpart: 'Acme Ltd',
    dueAt: '2026-11-15T01:12:00.000Z',
    ownerAccountId: null,
    idempotencyKey: KEY,
  };

  it('may name the contract clause it tracks (D16)', () => {
    const input = contracts['v1.obligations.addManual'].input;
    expect(input.safeParse(base).success).toBe(true);
    expect(input.safeParse({ ...base, contractId: 'acme-msa' }).success).toBe(true);
    expect(input.safeParse({ ...base, contractId: '' }).success).toBe(false);
  });
});

describe('panel modal for impact', () => {
  it('opens the add-obligation dialog pre-filled from a contract', () => {
    const context = {
      v: 1,
      dialog: {
        kind: 'manual',
        prefill: {
          label: 'Customer notice · MSA §12.3',
          counterpart: 'Acme Ltd',
          dueAt: '2026-11-15T01:12:00.000Z',
          contractId: 'acme-msa',
        },
      },
      board: SAMPLE_BOARD,
    };
    expect(panelModalContextSchema.safeParse(context).success).toBe(true);
  });

  it('opens the affected-services dialog with the impact the person saw', () => {
    const context = {
      v: 1,
      dialog: { kind: 'services' },
      board: SAMPLE_BOARD,
      impact: SAMPLE_IMPACT,
    };
    expect(panelModalContextSchema.safeParse(context).success).toBe(true);
  });

  it('returns the new impact and a notice', () => {
    expect(
      impactModalResultSchema.safeParse({ impact: SAMPLE_IMPACT, notice: 'Services updated.' })
        .success,
    ).toBe(true);
  });
});
