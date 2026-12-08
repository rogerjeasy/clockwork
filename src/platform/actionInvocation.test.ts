import { contracts } from '@clockwork/shared';
import { describe, expect, it, vi } from 'vitest';
import { actionRequest, createActionFactory, forAutomation } from './actionInvocation';
import { watchConsent } from './consent';
import { createHandlerFactory } from './defineHandler';
import { parseRequestContext } from './requestContext';

const PRINCIPAL = { installContext: 'ari:x', principal: { accountId: 'acc-1' } };

describe('actionRequest', () => {
  it('takes the inputs from the payload and the user from the platform context', () => {
    const request = actionRequest(
      {
        incidentKey: 'INC-7',
        context: {
          cloudId: 'c',
          moduleKey: 'cw-list-obligations',
          jira: { issueKey: 'INC-9', projectKey: 'INC', issueId: 12 },
        },
      },
      PRINCIPAL,
    );
    expect(request.payload).toEqual({ incidentKey: 'INC-7' });
    const ctx = parseRequestContext(request.context);
    expect(ctx.accountId).toBe('acc-1');
    expect(ctx.currentIssue()).toBe('INC-9');
    expect(ctx.projectKey()).toBe('INC');
  });

  it('never takes the user from the inputs', () => {
    const request = actionRequest({ accountId: 'acc-evil' }, {});
    expect(parseRequestContext(request.context).accountId).toBeUndefined();
    expect(request.payload).toEqual({ accountId: 'acc-evil' });
  });

  it('drops inputs a model sent empty', () => {
    expect(actionRequest({ incidentKey: '', kind: null, regimeId: 'eu-dora' }, PRINCIPAL)).toEqual(
      expect.objectContaining({ payload: { regimeId: 'eu-dora' } }),
    );
  });

  it('ignores an issue key in the context that is not a Jira key, as in Forge’s own example', () => {
    const request = actionRequest(
      { context: { jira: { issueKey: 1, projectKey: '' } } },
      PRINCIPAL,
    );
    const ctx = parseRequestContext(request.context);
    expect(ctx.currentIssue()).toBeNull();
    expect(() => ctx.projectKey()).toThrow();
  });

  it('passes a payload that is not an object on, for validation to refuse', () => {
    expect(actionRequest('INC-7', PRINCIPAL).payload).toBe('INC-7');
    expect(parseRequestContext(actionRequest(['x'], 'nope').context).accountId).toBeUndefined();
  });
});

describe('defineAction', () => {
  const contract = contracts['v1.agent.evidencePack'];

  function setup(run: () => Promise<never> = () => Promise.reject(new Error('not reached'))) {
    const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
    const defineAction = createActionFactory(
      createHandlerFactory({
        logger,
        authorizer: { can: () => Promise.resolve(true) },
        newRequestId: () => 'req-1',
        now: () => 0,
      }),
    );
    const scope = vi.fn(
      (ctx: { currentIssue(): string | null }, input: { incidentKey?: string | undefined }) =>
        Promise.resolve({ issueKey: input.incidentKey ?? ctx.currentIssue() }),
    );
    const action = defineAction({
      contract,
      capability: 'evidence.view',
      scope,
      run,
    });
    return { action, scope };
  }

  it('reads the invocation, then validates, scopes and authorizes like every handler', async () => {
    const { action, scope } = setup();
    const result = await action(
      { incidentKey: 'inc-7 ', context: { jira: { issueKey: 'INC-9' } } },
      PRINCIPAL,
    );
    expect(scope).toHaveBeenCalledWith(expect.anything(), { incidentKey: 'INC-7' });
    expect(result).toEqual(expect.objectContaining({ ok: false }));
  });

  it('refuses an invocation without a user', async () => {
    const { action, scope } = setup();
    await expect(action({}, { installContext: 'ari:x' })).resolves.toEqual({
      ok: false,
      error: expect.objectContaining({ code: 'UNAUTHENTICATED' }),
    });
    expect(scope).not.toHaveBeenCalled();
  });

  it('refuses inputs the action does not declare', async () => {
    const { action } = setup();
    await expect(action({ incidentKey: 'INC-7', sql: 'drop' }, PRINCIPAL)).resolves.toEqual({
      ok: false,
      error: expect.objectContaining({ code: 'VALIDATION' }),
    });
  });

  it('reports missing consent with how to grant it, never as a plain refusal', async () => {
    const request = watchConsent(
      () => Promise.resolve({ status: 401 }),
      () => false,
    );
    const { action } = setup(async () => {
      await request();
      throw new Error('not reached');
    });
    const result = await action({ incidentKey: 'INC-7' }, PRINCIPAL);
    expect(result).toEqual({
      ok: false,
      error: expect.objectContaining({
        code: 'CONSENT_REQUIRED',
        message: expect.stringContaining('Connected apps') as unknown,
      }),
    });
  });

  describe('forAutomation (ADR-46)', () => {
    it('adds Automation’s errors to a failure, so the rule stops and its audit log says why', async () => {
      const { action } = setup();
      const result = await forAutomation(action)({ incidentKey: 'INC-7' }, {});
      expect(result).toEqual({
        ok: false,
        error: expect.objectContaining({ code: 'UNAUTHENTICATED' }),
        errors: [{ message: expect.any(String) as unknown }],
      });
    });

    it('passes a success through unchanged', async () => {
      const done = { ok: true, data: { fine: true } } as const;
      const action = vi.fn(() => Promise.resolve(done));
      await expect(forAutomation(action)({}, PRINCIPAL)).resolves.toBe(done);
    });
  });
});
