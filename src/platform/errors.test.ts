import { describe, expect, it } from 'vitest';
import { ConfigError, IntegrityError, RuleError } from './errors';

describe('error taxonomy additions (ARCHITECTURE.md §18)', () => {
  it('RuleError carries the RULE code, is not retryable and keeps its user-safe message', () => {
    const error = new RuleError('This clock cannot be paused.');
    expect(error).toMatchObject({
      code: 'RULE',
      retryable: false,
      message: 'This clock cannot be paused.',
    });
    expect(error.name).toBe('RuleError');
  });

  it('ConfigError carries the CONFIG code and is not retryable', () => {
    expect(new ConfigError('Set up the entity profile first.')).toMatchObject({
      code: 'CONFIG',
      retryable: false,
    });
  });

  it('IntegrityError carries the INTEGRITY code and a fixed, user-safe message', () => {
    expect(new IntegrityError()).toMatchObject({ code: 'INTEGRITY', retryable: false });
    expect(new IntegrityError().message).toMatch(/evidence/);
  });
});
