import { describe, expect, it, vi } from 'vitest';
import { MIGRATIONS, runMigrations } from './migrations';

describe('MIGRATIONS', () => {
  it('are numbered, unique and in order, because an applied migration is never edited', () => {
    const names = MIGRATIONS.map((migration) => migration.name);
    expect(names).toEqual(names.toSorted());
    expect(new Set(names).size).toBe(names.length);
    for (const name of names) expect(name).toMatch(/^v\d{3}_[a-z0-9_]+$/);
  });

  it('are idempotent DDL, as the runner can apply a statement and crash before recording it', () => {
    for (const { statement } of MIGRATIONS)
      expect(statement).toMatch(/^CREATE TABLE IF NOT EXISTS /);
  });
});

describe('runMigrations', () => {
  it('enqueues every migration in order and runs them once', async () => {
    const enqueue = vi.fn();
    const runner = { enqueue, run: vi.fn(() => Promise.resolve(['v001_evidence_event'])) };
    enqueue.mockReturnValue(runner);
    await expect(runMigrations(runner)).resolves.toEqual(['v001_evidence_event']);
    expect(enqueue.mock.calls.map(([name]) => name as string)).toEqual(
      MIGRATIONS.map((m) => m.name),
    );
    expect(runner.run).toHaveBeenCalledTimes(1);
  });
});
