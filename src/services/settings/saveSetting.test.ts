import { describe, expect, it, vi } from 'vitest';
import { RuleError, ValidationError } from '../../platform/errors';
import { createMemorySettingStore } from '../../testing/fakes';
import { saveSetting } from './saveSetting';

const sha256 = (text: string) => String(text.length).padStart(64, '0');
const deps = <T>(initial: T | null = null) => ({
  store: createMemorySettingStore<T>(initial),
  sha256,
  now: () => '2026-11-14T02:00:00.000Z',
});
const input = (expectedVersion = 0, idempotencyKey = 'k-1') => ({
  value: 'b',
  expectedVersion,
  idempotencyKey,
});

describe('saveSetting (F1.1 P5)', () => {
  it('saves the next version, stamped with who and when, then answers', async () => {
    const d = deps('a');
    const answer = vi.fn(() => Promise.resolve('view'));
    await expect(
      saveSetting(d, {
        action: 'test',
        input: input(),
        by: 'acc-admin',
        reason: 'why',
        build: (current) => Promise.resolve(`${current?.doc ?? ''}b`),
        answer,
      }),
    ).resolves.toBe('view');
    expect(d.store.saved).toMatchObject([
      {
        doc: 'ab',
        expectedVersion: 0,
        by: 'acc-admin',
        at: '2026-11-14T02:00:00.000Z',
        reason: 'why',
      },
    ]);
  });

  it('answers a retry from the record, before any rule runs again', async () => {
    const d = deps<string>();
    const request = {
      action: 'test',
      input: input(),
      by: 'acc-admin',
      reason: null,
      build: () => Promise.resolve('b'),
      answer: () => Promise.resolve('view'),
    };
    await saveSetting(d, request);
    const build = vi.fn(() => Promise.reject(new Error('rules ran again')));
    await expect(saveSetting(d, { ...request, build })).resolves.toBe('view');
    expect(build).not.toHaveBeenCalled();
  });

  it('refuses a key used for another change', async () => {
    const d = deps<string>();
    const base = { action: 'test', by: 'a', reason: null, answer: () => Promise.resolve('v') };
    await saveSetting(d, { ...base, input: input(), build: () => Promise.resolve('b') });
    await expect(
      saveSetting(d, {
        ...base,
        input: { ...input(), value: 'other' },
        build: () => Promise.resolve('c'),
      }),
    ).rejects.toBeInstanceOf(ValidationError);
    d.store.applied = () => Promise.resolve({ kind: 'elsewhere' });
    await expect(
      saveSetting(d, { ...base, input: input(1, 'k-2'), build: () => Promise.resolve('c') }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('refuses a save on top of a version the editor did not see', async () => {
    const d = deps('a');
    const request = {
      action: 'test',
      input: input(3),
      by: 'a',
      reason: null,
      build: () => Promise.resolve('b'),
      answer: () => Promise.resolve('v'),
    };
    await expect(saveSetting(d, request)).rejects.toThrow(/since you opened it/);
    d.store.conflictNext();
    await expect(saveSetting(d, { ...request, input: input(0) })).rejects.toBeInstanceOf(RuleError);
  });

  it('answers a duplicate that landed between the check and the write', async () => {
    const d = deps<string>();
    d.store.save = () => Promise.resolve({ kind: 'repeat', version: 1 });
    const base = { action: 'test', input: input(), by: 'a', reason: null };
    await expect(
      saveSetting(d, {
        ...base,
        build: () => Promise.resolve('b'),
        answer: () => Promise.resolve('v'),
      }),
    ).resolves.toBe('v');
    d.store.save = () => Promise.resolve({ kind: 'key_reused' });
    await expect(
      saveSetting(d, {
        ...base,
        build: () => Promise.resolve('b'),
        answer: () => Promise.resolve('v'),
      }),
    ).rejects.toBeInstanceOf(ValidationError);
  });
});
