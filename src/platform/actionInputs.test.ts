import { contracts } from '@clockwork/shared';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { actionInputs } from './actionInputs';

describe('actionInputs', () => {
  it('declares each field with its title, type, whether it is required and its description', () => {
    const schema = z.strictObject({
      key: z.string().trim().toUpperCase().meta({ title: 'Key', description: 'A key' }),
      count: z.int().meta({ title: 'Count', description: 'How many' }).optional(),
      ratio: z.number().meta({ title: 'Ratio', description: 'A share' }),
      on: z.boolean().meta({ title: 'On', description: 'Whether' }).optional(),
    });
    expect(actionInputs(schema)).toEqual({
      key: { title: 'Key', type: 'string', required: true, description: 'A key' },
      count: { title: 'Count', type: 'integer', required: false, description: 'How many' },
      ratio: { title: 'Ratio', type: 'number', required: true, description: 'A share' },
      on: { title: 'On', type: 'boolean', required: false, description: 'Whether' },
    });
  });

  it('declares a schema with no fields as no inputs', () => {
    expect(actionInputs(z.strictObject({}))).toEqual({});
  });

  it('reads the input side of a refined, piped schema', () => {
    expect(actionInputs(contracts['v1.agent.whatChanged'].input)).toEqual(
      expect.objectContaining({
        obligationId: expect.objectContaining({ type: 'string', required: false }),
        kind: expect.objectContaining({ type: 'string', required: false }),
      }),
    );
  });

  it('refuses a field a model could not fill or choose', () => {
    expect(() => actionInputs(z.strictObject({ key: z.string().meta({ title: 'Key' }) }))).toThrow(
      /needs a description/,
    );
    expect(() =>
      actionInputs(z.strictObject({ key: z.string().meta({ description: 'A key' }) })),
    ).toThrow(/needs a title/);
    expect(() =>
      actionInputs(
        z.strictObject({ keys: z.array(z.string()).meta({ title: 'Keys', description: 'Keys' }) }),
      ),
    ).toThrow(/strings, integers, numbers or booleans/);
  });

  it('refuses a schema that is not an object', () => {
    expect(() => actionInputs(z.string())).toThrow();
  });
});
