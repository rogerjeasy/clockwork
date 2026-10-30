import { z } from 'zod';
import { regimeSchema } from './regime';

/**
 * The JSON Schema for regime documents, generated from the zod schema so the two
 * cannot disagree. Input mode, because authors may omit fields that have defaults.
 */
export function regimeJsonSchema(): Record<string, unknown> {
  return z.toJSONSchema(regimeSchema, { io: 'input', unrepresentable: 'any' });
}
