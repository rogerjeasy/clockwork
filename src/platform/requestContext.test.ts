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

  it('answers null, not an error, when asked for the current issue on a module without one', () => {
    expect(parseRequestContext({ accountId: 'a-1' }).currentIssue()).toBeNull();
    expect(
      parseRequestContext({
        accountId: 'a-1',
        extension: { issue: { key: 'INC-7' } },
      }).currentIssue(),
    ).toBe('INC-7');
  });

  it('reads the project the module is rendered in', () => {
    const ctx = parseRequestContext({
      accountId: 'a-1',
      extension: {
        issue: { key: 'INC-7' },
        project: { key: 'INC', id: '10000', type: 'service_desk' },
      },
    });
    expect(ctx.projectKey()).toBe('INC');
  });

  it('throws only when a project is asked for on a module without one', () => {
    expect(() => parseRequestContext({ accountId: 'a-1' }).projectKey()).toThrow(ValidationError);
  });

  it('reads the project page’s project, and no project on the global page', () => {
    const page = (extension: unknown) => parseRequestContext({ accountId: 'a-1', extension });
    expect(page({ type: 'jira:projectPage', project: { key: 'INC' } }).pageProject()).toBe('INC');
    expect(page({ type: 'jira:globalPage' }).pageProject()).toBeNull();
    // Only the project page scopes by project: elsewhere a project in the context is ignored.
    expect(page({ type: 'jira:globalPage', project: { key: 'INC' } }).pageProject()).toBeNull();
  });

  it('refuses a project page without its project', () => {
    expect(() =>
      parseRequestContext({
        accountId: 'a-1',
        extension: { type: 'jira:projectPage' },
      }).pageProject(),
    ).toThrow(ValidationError);
  });
});
