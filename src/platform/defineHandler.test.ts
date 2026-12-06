import { describe, expect, it, vi } from 'vitest';
import { contracts } from '@clockwork/shared';
import { createAuthorizer } from './capabilities';
import { createHandlerFactory } from './defineHandler';
import { NotFoundError, PermissionError } from './errors';
import type { Logger } from './logger';

const contract = contracts['v1.clocks.getBoard'];
const OUTPUT = {
  issueKey: 'INC-7',
  generatedAt: '2026-11-14T04:44:00.000Z',
  awareness: { at: '2026-11-14T04:44:00.000Z', source: 'created' as const },
  profile: { status: 'missing' as const },
  entities: [],
  people: [],
  degraded: [],
  decidable: [],
  decisionsNeeded: [],
  obligations: [],
  upcoming: [],
  access: {
    roles: [],
    source: 'none' as const,
    decisionKinds: [],
    can: { recordDecision: false, pauseExtend: false, addManual: false, useDemoProfile: false },
  },
};
const CONTEXT = { accountId: 'acc-1', extension: { issue: { key: 'INC-7' } } };

function setup(overrides: { allow?: boolean } = {}) {
  const logger: Logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
  const ticks = [100, 142.4];
  const define = createHandlerFactory({
    logger,
    authorizer: { can: () => Promise.resolve(overrides.allow ?? true) },
    newRequestId: () => 'req-1',
    now: () => ticks.shift() ?? 0,
  });
  const run = vi.fn<(scope: unknown) => Promise<unknown>>(() => Promise.resolve(OUTPUT));
  const handler = define({
    contract,
    capability: 'incident.view',
    scope: (ctx) => ({ issueKey: ctx.issueKey() }),
    run: ({ scope }) => run(scope) as Promise<typeof OUTPUT>,
  });
  return { handler, run, logger };
}

describe('defineHandler', () => {
  it('runs the service with scope taken from the context and wraps the result', async () => {
    const { handler, run, logger } = setup();
    await expect(handler({ payload: {}, context: CONTEXT })).resolves.toEqual({
      ok: true,
      data: OUTPUT,
    });
    expect(run).toHaveBeenCalledWith({ issueKey: 'INC-7' });
    expect(logger.info).toHaveBeenCalledWith('handler.completed', {
      handler: 'v1.clocks.getBoard',
      requestId: 'req-1',
      issueKey: 'INC-7',
      durationMs: 42,
      outcome: 'ok',
    });
  });

  it('rejects a caller without an account id before doing anything else', async () => {
    const { handler, run } = setup();
    const result = await handler({ payload: {}, context: { extension: CONTEXT.extension } });
    expect(result).toEqual({
      ok: false,
      error: {
        code: 'UNAUTHENTICATED',
        message: expect.any(String),
        retryable: false,
        requestId: 'req-1',
      },
    });
    expect(run).not.toHaveBeenCalled();
  });

  it('rejects unknown payload keys instead of trusting them', async () => {
    const { handler, run } = setup();
    const result = await handler({ payload: { issueKey: 'OTHER-1' }, context: CONTEXT });
    expect(result).toMatchObject({ ok: false, error: { code: 'VALIDATION', retryable: false } });
    expect(run).not.toHaveBeenCalled();
  });

  it('rejects oversized payloads before parsing them', async () => {
    const { handler } = setup();
    const result = await handler({ payload: { blob: 'x'.repeat(70_000) }, context: CONTEXT });
    expect(result).toMatchObject({ ok: false, error: { code: 'VALIDATION' } });
  });

  it('reports a missing issue in the context as a validation error', async () => {
    const { handler, run } = setup();
    const result = await handler({ payload: {}, context: { accountId: 'acc-1', extension: {} } });
    expect(result).toMatchObject({ ok: false, error: { code: 'VALIDATION' } });
    expect(run).not.toHaveBeenCalled();
  });

  it('denies when the capability check fails', async () => {
    const { handler, run } = setup({ allow: false });
    const result = await handler({ payload: {}, context: CONTEXT });
    expect(result).toMatchObject({ ok: false, error: { code: 'PERMISSION', retryable: false } });
    expect(run).not.toHaveBeenCalled();
  });

  it('maps typed application errors to their code and user-safe message', async () => {
    const { handler, run, logger } = setup();
    run.mockRejectedValueOnce(new NotFoundError());
    const result = await handler({ payload: {}, context: CONTEXT });
    expect(result).toEqual({
      ok: false,
      error: {
        code: 'NOT_FOUND',
        message: new NotFoundError().message,
        retryable: false,
        requestId: 'req-1',
      },
    });
    expect(logger.warn).toHaveBeenCalledWith(
      'handler.failed',
      expect.objectContaining({ errorCode: 'NOT_FOUND', outcome: 'error' }),
    );
  });

  it('hides unexpected errors behind INTERNAL and logs only their stack frames', async () => {
    const { handler, run, logger } = setup();
    run.mockRejectedValueOnce(new Error('SELECT * FROM secrets failed'));
    const result = await handler({ payload: {}, context: CONTEXT });
    expect(result).toMatchObject({ ok: false, error: { code: 'INTERNAL', retryable: true } });
    expect(JSON.stringify(result)).not.toContain('secrets');
    expect(logger.error).toHaveBeenCalledWith(
      'handler.failed',
      expect.objectContaining({
        errorCode: 'INTERNAL',
        errorName: 'Error',
        stack: expect.stringContaining('at '),
      }),
    );
    // The stack's first line repeats the message, which can carry upstream content; only frames are logged.
    expect(JSON.stringify(vi.mocked(logger.error).mock.calls)).not.toContain('secrets');
  });

  it('treats a service result that breaks the contract as INTERNAL', async () => {
    const { handler, run } = setup();
    run.mockResolvedValueOnce({ issueKey: 'not a key' });
    const result = await handler({ payload: {}, context: CONTEXT });
    expect(result).toMatchObject({ ok: false, error: { code: 'INTERNAL' } });
  });

  it('logs permission failures as warnings, not errors', async () => {
    const { handler, run, logger } = setup();
    run.mockRejectedValueOnce(new PermissionError());
    await handler({ payload: {}, context: CONTEXT });
    expect(logger.error).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalled();
  });
});

describe('defineHandler without an issue scope', () => {
  it('accepts a missing payload as empty input and logs without an issue key', async () => {
    const logger: Logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
    const define = createHandlerFactory({
      logger,
      authorizer: { can: () => Promise.resolve(true) },
      newRequestId: () => 'req-2',
      now: () => 0,
    });
    const handler = define({
      contract,
      capability: 'incident.view',
      scope: () => ({}),
      run: () => Promise.resolve(OUTPUT),
    });
    await expect(handler({ payload: undefined, context: CONTEXT })).resolves.toEqual({
      ok: true,
      data: OUTPUT,
    });
    expect(logger.info).toHaveBeenCalledWith('handler.completed', {
      handler: 'v1.clocks.getBoard',
      requestId: 'req-2',
      durationMs: 0,
      outcome: 'ok',
    });
  });

  it('maps non-Error throwables to INTERNAL', async () => {
    const logger: Logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
    const define = createHandlerFactory({
      logger,
      authorizer: { can: () => Promise.resolve(true) },
      newRequestId: () => 'req-3',
      now: () => 0,
    });
    const handler = define({
      contract,
      capability: 'incident.view',
      scope: () => ({}),
      // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- simulates a library rejecting with a string
      run: () => Promise.reject('boom'),
    });
    await expect(handler({ payload: {}, context: CONTEXT })).resolves.toMatchObject({
      ok: false,
      error: { code: 'INTERNAL' },
    });
    expect(logger.error).toHaveBeenCalledWith(
      'handler.failed',
      expect.objectContaining({ errorName: 'Error' }),
    );
  });
});

describe('createAuthorizer', () => {
  it('passes the caller and scope to the capability policy', async () => {
    const policy = vi.fn(() => Promise.resolve(true));
    const deny = () => Promise.resolve(false);
    const authorizer = createAuthorizer({
      'incident.view': policy,
      'decision.record': deny,
      'clock.pauseExtend': deny,
      'obligation.addManual': deny,
      'submission.record': deny,
      'profile.useDemo': deny,
      'impact.edit': deny,
      'facts.enter': deny,
      'draft.view': deny,
      'draft.edit': deny,
      'draft.approve': deny,
      'settings.manage': deny,
      'settings.view': deny,
      'profile.edit': deny,
      'catalogue.edit': deny,
      'evidence.view': deny,
      'evidence.export': deny,
      'drill.run': deny,
      'portfolio.view': deny,
      'awareness.record': deny,
      'awareness.correct': deny,
    });
    await expect(
      authorizer.can('incident.view', { accountId: 'a' }, { issueKey: 'INC-1' }),
    ).resolves.toBe(true);
    expect(policy).toHaveBeenCalledWith({ accountId: 'a' }, { issueKey: 'INC-1' });
  });
});
