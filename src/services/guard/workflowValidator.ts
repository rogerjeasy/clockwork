import { z } from 'zod';
import { errorFields, type Logger } from '../../platform/logger';
import type { ClosingGuard } from './closingGuard';

/** The answer Jira expects: whether the transition may go ahead, and why not. */
export interface ValidatorResult {
  readonly result: boolean;
  readonly errorMessage?: string;
}

export interface WorkflowValidatorDeps {
  /** Builds the guard on first use, so nothing that can throw runs at module load. */
  readonly guard: () => ClosingGuard;
  readonly logger: Logger;
}

// Jira's ids, which the module reference shows as strings and some payloads send as numbers.
const id = z
  .union([z.string(), z.number().int().nonnegative()])
  .transform(String)
  .pipe(z.string().regex(/^\d{1,18}$/));

// The validator's arguments, as the module reference documents them; the rest is ignored.
const argsSchema = z.object({
  issue: z.object({ id, key: z.string().max(255) }),
  transition: z.object({ to: z.object({ id }) }),
});

const BASE = { component: 'workflow-guard' } as const;

/**
 * The `jira:workflowValidator` function (F11, ADR-40): asks the closing guard
 * and answers Jira. Every failure, even one building the guard, lets the
 * transition through and is logged: an outage of Clockwork never stops a team
 * closing incidents. The module reference does not say what Jira does when a
 * validator throws or times out, so this is best effort.
 */
export function createWorkflowValidator(
  deps: WorkflowValidatorDeps,
): (args: unknown) => Promise<ValidatorResult> {
  let guard: ClosingGuard | undefined;
  return async (args) => {
    const started = performance.now();
    const parsed = argsSchema.safeParse(args);
    if (!parsed.success) {
      deps.logger.error('guard.unreadable_args', {
        ...BASE,
        outcome: 'allowed',
        errorName: 'ZodError',
      });
      return { result: true };
    }
    const { issue, transition } = parsed.data;
    const fields = () => ({
      ...BASE,
      issueKey: issue.key,
      durationMs: Math.round(performance.now() - started),
    });
    try {
      guard ??= deps.guard();
      const answer = await guard.check({ issueId: issue.id, toStatusId: transition.to.id });
      if (!answer.allowed) {
        deps.logger.info('guard.checked', { ...fields(), outcome: 'blocked' });
        return { result: false, errorMessage: answer.message };
      }
      if (answer.reason === 'unavailable' || answer.reason === 'timed_out') {
        const why =
          answer.reason === 'unavailable' ? errorFields(answer.error) : { errorName: 'Timeout' };
        deps.logger.error('guard.failed_open', { ...fields(), outcome: 'allowed', ...why });
      } else {
        deps.logger.info('guard.checked', { ...fields(), outcome: answer.reason });
      }
      return { result: true };
    } catch (error) {
      deps.logger.error('guard.failed_open', {
        ...fields(),
        outcome: 'allowed',
        ...errorFields(error),
      });
      return { result: true };
    }
  };
}
