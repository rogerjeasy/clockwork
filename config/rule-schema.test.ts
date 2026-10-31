import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { regimeJsonSchema, templateJsonSchema } from '@clockwork/shared/rules';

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

const TEMPLATE_FILE = fileURLToPath(
  new URL('../rules/schema/template.schema.json', import.meta.url),
);

describe('rules/schema/template.schema.json', () => {
  it('matches the zod template schema', () => {
    const generated = `${JSON.stringify(templateJsonSchema(), null, 2)}\n`;
    if (process.env['UPDATE_RULE_SCHEMA'] === '1') writeFileSync(TEMPLATE_FILE, generated);
    expect(readFileSync(TEMPLATE_FILE, 'utf8')).toBe(generated);
  });
});
