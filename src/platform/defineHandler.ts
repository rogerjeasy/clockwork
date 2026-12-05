import { failure, success, type Contract, type Envelope } from '@clockwork/shared';
import type { z } from 'zod';
import type { Authorizer, Capability, Caller } from './capabilities';
import { AppError, PermissionError, UnauthenticatedError, ValidationError } from './errors';
import { errorFields, type Logger } from './logger';
import { parseRequestContext, type RequestContext } from './requestContext';

// Larger payloads are rejected before parsing; no current contract comes close.
const MAX_PAYLOAD_CHARS = 64_000;

export interface HandlerRequest {
  readonly payload: unknown;
  readonly context: unknown;
}

export interface HandlerDefinition<C extends Contract<string, z.ZodType, z.ZodType>, S> {
  readonly contract: C;
  readonly capability: Capability;
  /**
   * Derives the resources this call acts on from the context. Only an action
   * whose payload names an incident reads it from the input, and then checks
   * the caller can see it as the user before it is used (docs/standards/api.md, step 4).
   */
  readonly scope: (context: RequestContext, input: z.output<C['input']>) => S | Promise<S>;
  readonly run: (args: {
    input: z.output<C['input']>;
    scope: S;
    caller: Caller;
    requestId: string;
  }) => Promise<z.input<C['output']>>;
}

export interface HandlerDeps {
  readonly logger: Logger;
  readonly authorizer: Authorizer;
  readonly newRequestId: () => string;
  /** Monotonic milliseconds, for durations only. */
  readonly now: () => number;
}

export type Handler<C extends Contract<string, z.ZodType, z.ZodType>> = (
  request: HandlerRequest,
) => Promise<Envelope<z.output<C['output']>>>;

const INTERNAL_MESSAGE =
  'Something went wrong in Clockwork. Try again; if it keeps happening, contact your Jira admin.';

function issueKeyOf(scope: unknown): string | undefined {
  if (
    typeof scope === 'object' &&
    scope !== null &&
    'issueKey' in scope &&
    typeof scope.issueKey === 'string'
  ) {
    return scope.issueKey;
  }
  return undefined;
}

// A stack's first line repeats the error message, which may quote upstream
// responses or incident content. Logs keep only the frames, i.e. the code path.
function stackFrames(stack: string): string {
  return stack
    .split('\n')
    .filter((line) => line.trimStart().startsWith('at '))
    .join('\n');
}

function payloadTooLarge(payload: unknown): boolean {
  return JSON.stringify(payload ?? null).length > MAX_PAYLOAD_CHARS;
}

/**
 * Returns `defineHandler`, the only way to build a callable (docs/standards/api.md).
 * Every handler authenticates, validates, scopes, authorizes, runs one service,
 * validates its output, maps errors to the envelope and writes one log line.
 */
export function createHandlerFactory(deps: HandlerDeps) {
  return function defineHandler<C extends Contract<string, z.ZodType, z.ZodType>, S>(
    definition: HandlerDefinition<C, S>,
  ): Handler<C> {
    const { contract } = definition;
    return async ({ payload, context }) => {
      const requestId = deps.newRequestId();
      const started = deps.now();
      let issueKey: string | undefined;
      try {
        const ctx = parseRequestContext(context);
        if (ctx.accountId === undefined) throw new UnauthenticatedError();
        const caller: Caller = { accountId: ctx.accountId };
        if (payloadTooLarge(payload)) throw new ValidationError('The request is too large.');
        const input = contract.input.safeParse(payload ?? {});
        if (!input.success) throw new ValidationError(undefined, { cause: input.error });
        const scope = await definition.scope(ctx, input.data as z.output<C['input']>);
        issueKey = issueKeyOf(scope);
        if (!(await deps.authorizer.can(definition.capability, caller, scope)))
          throw new PermissionError();

        const result = await definition.run({
          input: input.data as z.output<C['input']>,
          scope,
          caller,
          requestId,
        });
        const output = contract.output.safeParse(result);
        if (!output.success)
          throw new Error(`Output of ${contract.key} broke its contract`, { cause: output.error });

        deps.logger.info('handler.completed', {
          handler: contract.key,
          requestId,
          ...(issueKey && { issueKey }),
          durationMs: Math.round(deps.now() - started),
          outcome: 'ok',
        });
        return success(output.data as z.output<C['output']>);
      } catch (error) {
        const durationMs = Math.round(deps.now() - started);
        const base = {
          handler: contract.key,
          requestId,
          ...(issueKey && { issueKey }),
          durationMs,
          outcome: 'error',
        };
        if (error instanceof AppError) {
          deps.logger.warn('handler.failed', { ...base, ...errorFields(error) });
          return failure({
            code: error.code,
            message: error.message,
            retryable: error.retryable,
            requestId,
          });
        }
        const err = error instanceof Error ? error : new Error(String(error));
        deps.logger.error('handler.failed', {
          ...base,
          errorCode: 'INTERNAL',
          errorName: err.name,
          ...(err.stack && { stack: stackFrames(err.stack) }),
        });
        return failure({ code: 'INTERNAL', message: INTERNAL_MESSAGE, retryable: true, requestId });
      }
    };
  };
}
