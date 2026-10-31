import { z } from 'zod';
import { regimeSchema } from './regime';
import { templateSchema } from './template';

/**
 * The JSON Schema for regime documents, generated from the zod schema so the two
 * cannot disagree. Input mode, because authors may omit fields that have defaults.
 */
export function regimeJsonSchema(): Record<string, unknown> {
  return z.toJSONSchema(regimeSchema, { io: 'input', unrepresentable: 'any' });
}

/** The JSON Schema of notice templates, for editors of `rules/templates/*.json` (F5 D2). */
export function templateJsonSchema(): Record<string, unknown> {
  return z.toJSONSchema(templateSchema, { io: 'input', unrepresentable: 'any' });
}
