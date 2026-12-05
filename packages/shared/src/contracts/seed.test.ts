import { describe, expect, it } from 'vitest';
import { seedModalResultSchema, setupModalContextSchema } from './v1/modal';
import { createIncidentProject, getSeed, removeSeed, startSeed } from './v1/seed';
import { getSetup } from './v2/settings';

const KEY = '5b6f0b1e-2a3c-4d5e-8f90-123456789abc';
const AT = '2026-12-05T10:00:00.000Z';

describe('v1 seed contracts (F12)', () => {
  it('starts the demo in a project named by its key, with an idempotency key', () => {
    const start = (input: unknown) => startSeed.input.safeParse(input).success;
    expect(start({ projectKey: 'INC', idempotencyKey: KEY })).toBe(true);
    expect(start({ projectKey: 'inc', idempotencyKey: KEY })).toBe(false);
    expect(start({ projectKey: 'INC' })).toBe(false);
    expect(start({ projectKey: 'INC', idempotencyKey: KEY, extra: 1 })).toBe(false);
    expect(removeSeed.input.safeParse({ idempotencyKey: KEY }).success).toBe(true);
  });

  it('describes a job step by step, with what it created', () => {
    const view = getSeed.output.safeParse({
      generatedAt: AT,
      status: 'attention',
      operation: 'seed',
      requestedBy: 'acc-admin',
      requestedAt: AT,
      finishedAt: AT,
      project: { key: 'INC', name: 'Incidents' },
      steps: [
        { id: 'profile', status: 'done', note: null, count: null, detail: null },
        {
          id: 'organizations',
          status: 'attention',
          note: 'not_permitted',
          count: 0,
          detail: null,
        },
        {
          id: 'live',
          status: 'failed',
          note: 'required_field',
          count: null,
          detail: 'Impact is required.',
        },
      ],
      incidents: [{ role: 'live', key: 'INC-1', id: '10001', present: true }],
      people: [{ accountId: 'acc-admin', displayName: 'Ada Admin' }],
    });
    expect(view.success).toBe(true);
  });

  it('asks for a new project with a name and a valid key', () => {
    const create = (input: unknown) => createIncidentProject.input.safeParse(input).success;
    expect(create({ name: 'Incidents', key: 'INC', idempotencyKey: KEY })).toBe(true);
    expect(create({ name: 'I', key: 'INC', idempotencyKey: KEY })).toBe(false);
    expect(create({ name: 'Incidents', key: '1NC', idempotencyKey: KEY })).toBe(false);
    expect(create({ name: 'Incidents', key: 'ABCDEFGHIJK', idempotencyKey: KEY })).toBe(false);
  });

  it('opens the remove dialog with the demo the person saw, and closes with the job', () => {
    const seed = {
      generatedAt: AT,
      status: 'done',
      operation: 'seed',
      requestedBy: 'acc-admin',
      requestedAt: AT,
      finishedAt: AT,
      project: { key: 'INC', name: 'Incidents' },
      steps: [],
      incidents: [],
      people: [],
    };
    const dialog = { kind: 'removeDemo' };
    expect(setupModalContextSchema.safeParse({ v: 1, dialog, seed }).success).toBe(true);
    expect(setupModalContextSchema.safeParse({ v: 1, dialog }).success).toBe(false);
    expect(
      setupModalContextSchema.safeParse({ v: 1, dialog: { kind: 'other' }, seed }).success,
    ).toBe(false);
    expect(seedModalResultSchema.safeParse({ seed }).success).toBe(true);
  });

  it('keeps setup readable without the site part, which came later', () => {
    const base = {
      generatedAt: AT,
      profile: { status: 'missing', entities: [], readiness: [], changed: null },
      roles: [],
      catalogue: null,
      regimes: [],
    };
    expect(getSetup.output.safeParse(base).success).toBe(true);
    const site = { projects: 'read', incidentProjects: [] };
    expect(getSetup.output.safeParse({ ...base, site }).success).toBe(true);
  });
});
