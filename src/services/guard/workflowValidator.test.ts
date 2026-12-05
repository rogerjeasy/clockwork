import { describe, expect, it, vi } from 'vitest';
import type { ClosingGuard, GuardResult } from './closingGuard';
import { createWorkflowValidator } from './workflowValidator';

const ARGS = {
  issue: { id: '10412', key: 'INC-412' },
  transition: { from: { id: '3' }, to: { id: '10003' } },
  context: { cloudId: 'cloud' },
  user: { accountId: 'acc-tomasz' },
};

function setup(answer: GuardResult | Error | 'unbuildable') {
  const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
  const check = vi.fn<ClosingGuard['check']>(() =>
    answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer as GuardResult),
  );
  const validate = createWorkflowValidator({
    guard: () => {
      if (answer === 'unbuildable') throw new Error('no SQL client');
      return { check };
    },
    logger,
  });
  return { validate, logger, check };
}

const REFUSAL: GuardResult = { allowed: false, open: 1, message: 'Clockwork: INC-412 …' };

describe('the workflow validator (F11, ADR-40)', () => {
  it('answers Jira with the refusal the guard gives', async () => {
    const { validate, logger, check } = setup(REFUSAL);
    await expect(validate(ARGS)).resolves.toEqual({
      result: false,
      errorMessage: 'Clockwork: INC-412 …',
    });
    expect(check).toHaveBeenCalledWith({ issueId: '10412', toStatusId: '10003' });
    expect(logger.info).toHaveBeenCalledWith(
      'guard.checked',
      expect.objectContaining({ outcome: 'blocked', issueKey: 'INC-412' }),
    );
  });

  it('takes ids sent as numbers as well as strings', async () => {
    const { validate, check } = setup({ allowed: true, reason: 'not_done' });
    await expect(
      validate({ ...ARGS, issue: { id: 10412, key: 'INC-412' }, transition: { to: { id: 31 } } }),
    ).resolves.toEqual({ result: true });
    expect(check).toHaveBeenCalledWith({ issueId: '10412', toStatusId: '31' });
  });

  it('lets the transition through, logged, when Jira sends something unreadable', async () => {
    const { validate, logger, check } = setup(REFUSAL);
    await expect(validate({ issue: { id: 'x' } })).resolves.toEqual({ result: true });
    expect(check).not.toHaveBeenCalled();
    expect(logger.error).toHaveBeenCalledWith(
      'guard.unreadable_args',
      expect.objectContaining({ outcome: 'allowed' }),
    );
  });

  it.each<[string, GuardResult | Error | 'unbuildable', string]>([
    [
      'the guard could not read',
      { allowed: true, reason: 'unavailable', error: new Error() },
      'Error',
    ],
    ['the deadline passed', { allowed: true, reason: 'timed_out' }, 'Timeout'],
    ['the guard itself threw', new TypeError('bug'), 'TypeError'],
    ['the guard could not be built', 'unbuildable', 'Error'],
  ])('fails open, logged, when %s', async (_case, answer, errorName) => {
    const { validate, logger } = setup(answer);
    await expect(validate(ARGS)).resolves.toEqual({ result: true });
    expect(logger.error).toHaveBeenCalledWith(
      'guard.failed_open',
      expect.objectContaining({ outcome: 'allowed', errorName }),
    );
  });

  it('logs why an allowed transition went through', async () => {
    const { validate, logger } = setup({ allowed: true, reason: 'drill' });
    await expect(validate(ARGS)).resolves.toEqual({ result: true });
    expect(logger.info).toHaveBeenCalledWith(
      'guard.checked',
      expect.objectContaining({ outcome: 'drill' }),
    );
  });
});
