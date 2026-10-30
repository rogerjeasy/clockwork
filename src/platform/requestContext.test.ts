import { describe, expect, it } from 'vitest';
import { ValidationError } from './errors';
import { parseRequestContext } from './requestContext';

describe('parseRequestContext', () => {
  it('reads the account and the issue the module is rendered on', () => {
    const ctx = parseRequestContext({
      accountId: 'a-1',
      extension: { issue: { key: 'INC-7', id: '1' } },
      cloudId: 'c',
    });
    expect(ctx.accountId).toBe('a-1');
    expect(ctx.issueKey()).toBe('INC-7');
  });

  it('rejects a context whose issue key is not a Jira key', () => {
    expect(() =>
      parseRequestContext({ accountId: 'a-1', extension: { issue: { key: 'not a key' } } }),
    ).toThrow(ValidationError);
  });

  it('rejects a context that is not an object', () => {
    expect(() => parseRequestContext('nope')).toThrow(ValidationError);
  });

  it('throws only when an issue is asked for on a module without one', () => {
    const ctx = parseRequestContext({ accountId: 'a-1' });
    expect(() => ctx.issueKey()).toThrow(ValidationError);
  });
});
