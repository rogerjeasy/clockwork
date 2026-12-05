import { z } from 'zod';

/** One input of a Forge `action` module, as the manifest declares it. */
export interface ActionInput {
  readonly title: string;
  readonly type: 'string' | 'integer' | 'number' | 'boolean';
  readonly required: boolean;
  readonly description: string;
}

const TYPES = ['string', 'integer', 'number', 'boolean'] as const;

const propertySchema = z.object({
  type: z.enum(TYPES, { error: 'Forge action inputs are strings, integers, numbers or booleans' }),
  title: z.string({ error: 'Every action input needs a title' }).min(1),
  description: z.string({ error: 'Every action input needs a description' }).min(1),
});

const objectSchema = z.object({
  type: z.literal('object'),
  properties: z.record(z.string(), z.unknown()),
  required: z.array(z.string()).optional(),
});

/**
 * The manifest `inputs` of an action, generated from the zod schema its
 * handler validates with (docs/standards/api.md: never copied by hand). The
 * MCP server's tool schemas come from the same declaration. Throws when the
 * schema cannot be declared: a nested value, or a field without its title
 * or description, which the model needs to choose and fill the input.
 */
export function actionInputs(schema: z.ZodType): Record<string, ActionInput> {
  const json = objectSchema.parse(z.toJSONSchema(schema, { io: 'input' }));
  const required = new Set(json.required ?? []);
  return Object.fromEntries(
    Object.entries(json.properties).map(([name, property]) => {
      const parsed = propertySchema.safeParse(property);
      if (!parsed.success) {
        throw new Error(`Input "${name}": ${parsed.error.issues.map((i) => i.message).join('; ')}`);
      }
      const { title, type, description } = parsed.data;
      return [name, { title, type, required: required.has(name), description }];
    }),
  );
}
