import { issueKeySchema, type Contract, type Envelope } from '@clockwork/shared';
import type { z } from 'zod';
import { underConsentWatch } from './consent';
import type { Handler, HandlerDefinition, HandlerRequest } from './defineHandler';

// A Forge `action` (Rovo actions and MCP tools) is a plain function called with
// `(payload, context)`: the payload holds the inputs the model filled, plus a
// `context` key with the Jira issue the user is viewing when there is one; the
// second argument holds the invoking user as `principal.accountId`
// (developer.atlassian.com: action module, function arguments, Dec 2026).

type Fields = Readonly<Record<string, unknown>>;

const isRecord = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const field = (value: unknown, key: string): unknown => (isRecord(value) ? value[key] : undefined);

/**
 * Turns an action invocation into the request shape `defineHandler` reads.
 * The user comes only from the platform's context, never from the inputs.
 * The issue the user is viewing becomes the context's issue, which an action
 * uses when the model leaves its incident key out. Models send empty optional
 * inputs as `""` or null; those count as not given.
 */
export function actionRequest(payload: unknown, context: unknown): HandlerRequest {
  if (!isRecord(payload)) return { payload, context: actionContext(undefined, context) };
  const { context: platform, ...inputs } = payload;
  return {
    payload: Object.fromEntries(
      Object.entries(inputs).filter(([, value]) => value !== '' && value !== null),
    ),
    context: actionContext(field(platform, 'jira'), context),
  };
}

function actionContext(jira: unknown, context: unknown) {
  const accountId = field(field(context, 'principal'), 'accountId');
  // Forge's own example sends a number here; only a real key is used.
  const issue = issueKeySchema.safeParse(field(jira, 'issueKey'));
  const project = field(jira, 'projectKey');
  return {
    ...(typeof accountId === 'string' && accountId !== '' && { accountId }),
    extension: {
      type: 'action',
      ...(issue.success && { issue: { key: issue.data } }),
      ...(typeof project === 'string' && project !== '' && { project: { key: project } }),
    },
  };
}

/** A Forge action function: called with the payload and the invocation context. */
export type ActionFunction<C extends Contract<string, z.ZodType, z.ZodType>> = (
  payload: unknown,
  context: unknown,
) => ReturnType<Handler<C>>;

/**
 * An action as Jira Automation calls it (ADR-46). Automation stops a rule and
 * emails its owner the messages of an `errors` array in the answer; any other
 * answer lets the rule go on (developer.atlassian.com: automation action,
 * "Handling errors", Sep 2026). A failed envelope carries its user-safe message
 * there too; a success passes through unchanged.
 */
export function forAutomation<T>(
  action: (payload: unknown, context: unknown) => Promise<Envelope<T>>,
) {
  return async (payload: unknown, context: unknown) => {
    const envelope = await action(payload, context);
    return envelope.ok ? envelope : { ...envelope, errors: [{ message: envelope.error.message }] };
  };
}

/**
 * Returns `defineAction`, the sibling of `defineHandler` for Rovo actions and
 * MCP tools: the same steps, in the same order, after `actionRequest` has
 * read the invocation, with a watch on the user's consent for the client.
 */
export function createActionFactory(
  defineHandler: <C extends Contract<string, z.ZodType, z.ZodType>, S>(
    definition: HandlerDefinition<C, S>,
  ) => Handler<C>,
) {
  return function defineAction<C extends Contract<string, z.ZodType, z.ZodType>, S>(
    definition: HandlerDefinition<C, S>,
  ): ActionFunction<C> {
    const handler = defineHandler(definition);
    return (payload, context) => underConsentWatch(() => handler(actionRequest(payload, context)));
  };
}
