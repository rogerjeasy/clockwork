import { issueKeySchema } from '@clockwork/shared';
import { z } from 'zod';
import { ValidationError } from './errors';

// Forge passes more than this; only what Clockwork reads is validated. Loose
// objects keep unknown keys so platform additions never break parsing.
const forgeContextSchema = z.looseObject({
  accountId: z.string().min(1).optional(),
  // Never fails the call: a context without a usable address only loses links.
  siteUrl: z.string().optional().catch(undefined),
  cloudId: z.string().min(1).max(100).optional().catch(undefined),
  extension: z
    .looseObject({
      type: z.string().optional(),
      issue: z.looseObject({ key: issueKeySchema }).optional(),
      project: z.looseObject({ key: z.string().min(1).max(255) }).optional(),
    })
    .optional(),
});

/** The trusted, platform-provided context of one invocation. */
export interface RequestContext {
  readonly accountId: string | undefined;
  /** The site's cloud id, which JSM Operations and Teamwork Graph addresses need; null where Forge gave none. */
  readonly cloudId: string | null;
  /** The site's address, for links back to it; null where Forge gave none. */
  readonly siteUrl: string | null;
  /** The issue the module is rendered on. Throws when the module has none. */
  issueKey(): string;
  /** The issue the module is rendered on, or null when it has none. */
  currentIssue(): string | null;
  /** The project the module is rendered in. Throws when the module has none. */
  projectKey(): string;
  /** The project page's project; null on any other page, such as the global page. */
  pageProject(): string | null;
}

export function parseRequestContext(raw: unknown): RequestContext {
  const parsed = forgeContextSchema.safeParse(raw);
  if (!parsed.success)
    throw new ValidationError('The request context was not valid.', { cause: parsed.error });
  const { accountId, extension, cloudId, siteUrl } = parsed.data;
  const projectKey = () => {
    const key = extension?.project?.key;
    if (key === undefined) throw new ValidationError('This action needs a project.');
    return key;
  };
  return {
    accountId,
    cloudId: cloudId ?? null,
    siteUrl: siteUrl?.startsWith('https://') ? siteUrl.replace(/\/+$/, '') : null,
    issueKey: () => {
      const key = extension?.issue?.key;
      if (key === undefined) throw new ValidationError('This action needs an issue.');
      return key;
    },
    currentIssue: () => extension?.issue?.key ?? null,
    projectKey,
    pageProject: () => (extension?.type === 'jira:projectPage' ? projectKey() : null),
  };
}
