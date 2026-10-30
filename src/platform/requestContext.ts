import { issueKeySchema } from '@clockwork/shared';
import { z } from 'zod';
import { ValidationError } from './errors';

// Forge passes more than this; only what Clockwork reads is validated. Loose
// objects keep unknown keys so platform additions never break parsing.
const forgeContextSchema = z.looseObject({
  accountId: z.string().min(1).optional(),
  extension: z
    .looseObject({
      issue: z.looseObject({ key: issueKeySchema }).optional(),
      project: z.looseObject({ key: z.string().min(1).max(255) }).optional(),
    })
    .optional(),
});

/** The trusted, platform-provided context of one invocation. */
export interface RequestContext {
  readonly accountId: string | undefined;
  /** The issue the module is rendered on. Throws when the module has none. */
  issueKey(): string;
  /** The project the module is rendered in. Throws when the module has none. */
  projectKey(): string;
}

export function parseRequestContext(raw: unknown): RequestContext {
  const parsed = forgeContextSchema.safeParse(raw);
  if (!parsed.success)
    throw new ValidationError('The request context was not valid.', { cause: parsed.error });
  const { accountId, extension } = parsed.data;
  return {
    accountId,
    issueKey: () => {
      const key = extension?.issue?.key;
      if (key === undefined) throw new ValidationError('This action needs an issue.');
      return key;
    },
    projectKey: () => {
      const key = extension?.project?.key;
      if (key === undefined) throw new ValidationError('This action needs a project.');
      return key;
    },
  };
}
