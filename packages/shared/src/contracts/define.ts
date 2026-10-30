import type { z } from 'zod';

/** A versioned callable: its key and the schemas both sides validate against. */
export interface Contract<K extends string, I extends z.ZodType, O extends z.ZodType> {
  readonly key: K;
  readonly input: I;
  readonly output: O;
}

/**
 * Declares a callable contract. The key is always `<version>.<area>.<action>`,
 * so a breaking change is a new version, never an edit (docs/standards/api.md).
 * Inputs should be strict objects; outputs plain objects, so older readers
 * tolerate fields added later within the same version.
 */
export function defineContract<
  const V extends `v${number}`,
  const A extends string,
  const N extends string,
  I extends z.ZodType,
  O extends z.ZodType,
>(spec: { version: V; area: A; action: N; input: I; output: O }): Contract<`${V}.${A}.${N}`, I, O> {
  return {
    key: `${spec.version}.${spec.area}.${spec.action}`,
    input: spec.input,
    output: spec.output,
  };
}
