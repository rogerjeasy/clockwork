import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { regimeJsonSchema } from '@clockwork/shared/rules';

const FILE = fileURLToPath(new URL('../rules/schema/regime.schema.json', import.meta.url));

describe('rules/schema/regime.schema.json', () => {
  // Editors validate rule files against the checked-in JSON Schema, so it must
  // never drift from the zod schema. Regenerate with UPDATE_RULE_SCHEMA=1.
  it('matches the zod regime schema', () => {
    const generated = `${JSON.stringify(regimeJsonSchema(), null, 2)}\n`;
    if (process.env['UPDATE_RULE_SCHEMA'] === '1') writeFileSync(FILE, generated);
    expect(readFileSync(FILE, 'utf8')).toBe(generated);
  });
});
