import type { TemplateField } from '@clockwork/shared/rules';
import { describe, expect, it } from 'vitest';
import type { DraftVersion } from './draft';
import type { FilledField } from './fill';
import { applyEdits, compose, valueProblem } from './compose';

const fresh = (
  fieldId: string,
  value: FilledField['value'],
  origin: FilledField['origin'] = 'filled',
): FilledField => ({
  fieldId,
  definition: {
    id: fieldId,
    label: fieldId,
    description: 'D',
    citation: 'law',
    // Lists are country lists here, everything else free text.
    type: Array.isArray(value) ? 'country_list' : 'long_text',
    fill: { kind: 'person', look_at: [] },
  },
  required: 'mandatory',
  condition: null,
  value,
  origin,
  sources: origin === 'filled' ? ['impact.memberStates'] : [],
  missing: origin === 'missing' ? ['entity.parentName'] : [],
  lookAt: [],
});

const saved = (fields: DraftVersion['fields']): DraftVersion => ({
  id: 'v1',
  obligationKey: 'k',
  version: 1,
  template: { id: 'eu-dora', version: '2026.10', report: 'initial' },
  fields,
  contentHash: 'h'.repeat(64),
  savedBy: 'acc-tomasz',
  savedAt: '2026-11-14T02:00:00.000Z',
});

describe('compose (F5 D5)', () => {
  it('shows the fresh fill before anything is saved', () => {
    expect(compose([fresh('2.6', ['IE'])], null)).toEqual([
      expect.objectContaining({ value: ['IE'], origin: 'filled', changedSince: null }),
    ]);
  });

  it('keeps what a person wrote or edited, whatever the facts say now', () => {
    const view = compose(
      [fresh('2.4', null, 'person'), fresh('2.6', ['IE', 'DE'])],
      saved({
        '2.4': { value: 'Card payments failing', origin: 'person', sources: [] },
        '2.6': { value: ['IE'], origin: 'edited', sources: [] },
      }),
    );
    expect(view.map((f) => [f.fieldId, f.value, f.origin, f.changedSince])).toEqual([
      ['2.4', 'Card payments failing', 'person', null],
      ['2.6', ['IE'], 'edited', null],
    ]);
  });

  it('shows a saved filled value, and says when the facts have changed since', () => {
    const view = compose(
      [fresh('2.6', ['IE', 'DE'])],
      saved({ '2.6': { value: ['IE'], origin: 'filled', sources: ['impact.memberStates'] } }),
    );
    expect(view[0]).toMatchObject({
      value: ['IE'],
      origin: 'filled',
      changedSince: { fresh: ['IE', 'DE'] },
    });
  });

  it('does not call a value that moves with the clock changed (duration so far)', () => {
    const view = compose(
      [{ ...fresh('3.15', '00:03:38'), sources: ['fact.incident.durationHours'] }],
      saved({
        '3.15': { value: '00:01:48', origin: 'filled', sources: ['fact.incident.durationHours'] },
      }),
      new Set(['fact.incident.durationHours']),
    );
    expect(view[0]).toMatchObject({ value: '00:01:48', changedSince: null });
  });

  it('says nothing changed when the facts still give the saved value', () => {
    const view = compose(
      [fresh('2.6', ['IE'])],
      saved({ '2.6': { value: ['IE'], origin: 'filled', sources: [] } }),
    );
    expect(view[0]?.changedSince).toBeNull();
  });

  it('drops a saved value that no longer fits its field after a template update', () => {
    const number = {
      ...fresh('3.4', 4200),
      definition: { ...fresh('3.4', 4200).definition, type: 'number' as const },
    };
    const view = compose(
      [number],
      saved({ '3.4': { value: 'about four thousand', origin: 'edited', sources: [] } }),
    );
    expect(view[0]).toMatchObject({ value: 4200, origin: 'filled', changedSince: null });
  });

  it('shows the fresh fill for a field the saved version did not have', () => {
    expect(compose([fresh('3.1', 'CBI-123')], saved({}))[0]).toMatchObject({
      value: 'CBI-123',
      origin: 'filled',
    });
  });

  it('fills a person’s field saved empty once the profile has the fact, such as the LEI', () => {
    const view = compose(
      [fresh('1.3', '529900T8BM49AURSDO55')],
      saved({ '1.3': { value: null, origin: 'person', sources: [] } }),
    );
    expect(view[0]).toMatchObject({
      value: '529900T8BM49AURSDO55',
      origin: 'filled',
      changedSince: null,
    });
  });
});

describe('applyEdits on a field the profile fills (prefill)', () => {
  const shapes: Record<string, Pick<TemplateField, 'type' | 'fill' | 'choices'>> = {
    '1.3': { type: 'text', fill: { kind: 'person', prefill: 'entity.lei', look_at: [] } },
    '1.14': { type: 'text', fill: { kind: 'person', prefill: 'entity.parentLei', look_at: [] } },
  };
  const view = compose([fresh('1.3', '529900T8BM49AURSDO55'), fresh('1.14', null, 'person')], null);

  it('records a change to the profile’s value as edited, and a value written in its absence as the person’s', () => {
    const result = applyEdits(view, shapes, { '1.3': 'X', '1.14': 'Y' }, false);
    expect(result).toEqual({
      fields: {
        '1.3': { value: 'X', origin: 'edited', sources: [] },
        '1.14': { value: 'Y', origin: 'person', sources: [] },
      },
    });
  });

  it('goes back to the profile’s value when the edit is cleared', () => {
    const result = applyEdits(view, shapes, { '1.3': null }, false);
    expect(result).toMatchObject({
      fields: {
        '1.3': { value: '529900T8BM49AURSDO55', origin: 'filled' },
      },
    });
  });
});

const FIELDS: Record<string, Pick<TemplateField, 'type' | 'fill' | 'choices'>> = {
  '2.4': { type: 'long_text', fill: { kind: 'person', look_at: [] } },
  '2.6': { type: 'country_list', fill: { kind: 'source', source: 'impact.memberStates' } },
  '2.7': {
    type: 'choice',
    choices: [{ code: 'staff', label: 'staff' }],
    fill: { kind: 'person', look_at: [] },
  },
};

const fieldsOf = (result: ReturnType<typeof applyEdits>) => {
  if ('problem' in result) throw new Error(result.problem);
  return result.fields;
};

describe('applyEdits', () => {
  const view = compose(
    [fresh('2.4', null, 'person'), fresh('2.6', ['IE', 'DE']), fresh('2.7', null, 'person')],
    saved({ '2.6': { value: ['IE'], origin: 'filled', sources: ['impact.memberStates'] } }),
  );

  it('records a person’s value as theirs, and an edit of a filled value as edited', () => {
    const fields = fieldsOf(
      applyEdits(view, FIELDS, { '2.4': 'Card payments failing', '2.6': ['IE', 'FR'] }, false),
    );
    expect(fields['2.4']).toEqual({
      value: 'Card payments failing',
      origin: 'person',
      sources: [],
    });
    expect(fields['2.6']).toEqual({ value: ['IE', 'FR'], origin: 'edited', sources: [] });
  });

  it('refills what Clockwork filled, never what a person wrote', () => {
    const fields = fieldsOf(applyEdits(view, FIELDS, { '2.4': 'Written' }, true));
    expect(fields['2.6']).toEqual({
      value: ['IE', 'DE'],
      origin: 'filled',
      sources: ['impact.memberStates'],
    });
    expect(fields['2.4']?.value).toBe('Written');
  });

  it('keeps the saved filled value when not refilling', () => {
    expect(fieldsOf(applyEdits(view, FIELDS, {}, false))['2.6']?.value).toEqual(['IE']);
  });

  it('goes back to what Clockwork fills when an edit is cleared, and empties a person’s field', () => {
    const edited = compose(
      [fresh('2.6', ['IE', 'DE']), fresh('2.4', null, 'person')],
      saved({
        '2.6': { value: ['FR'], origin: 'edited', sources: [] },
        '2.4': { value: 'x', origin: 'person', sources: [] },
      }),
    );
    const fields = fieldsOf(applyEdits(edited, FIELDS, { '2.6': null, '2.4': null }, false));
    expect(fields['2.6']).toEqual({
      value: ['IE', 'DE'],
      origin: 'filled',
      sources: ['impact.memberStates'],
    });
    expect(fields['2.4']).toEqual({ value: null, origin: 'person', sources: [] });
  });

  it('saves several choices in the form’s order, so the same choices always hash the same', () => {
    const shapes = {
      ...FIELDS,
      '2.5': {
        type: 'multi_choice' as const,
        choices: [
          { code: 'a', label: 'A' },
          { code: 'b', label: 'B' },
        ],
        fill: { kind: 'person' as const, look_at: [] },
      },
    };
    const withChoices = compose([fresh('2.5', null, 'person')], null);
    expect(
      fieldsOf(applyEdits(withChoices, shapes, { '2.5': ['b', 'a'] }, false))['2.5']?.value,
    ).toEqual(['a', 'b']);
    // A single choice is kept as it is.
    expect(fieldsOf(applyEdits(view, FIELDS, { '2.7': 'staff' }, false))['2.7']?.value).toBe(
      'staff',
    );
  });

  it('refuses an edit for a field the report does not have, or a value that does not fit', () => {
    expect(applyEdits(view, FIELDS, { '9.9': 'x' }, false)).toEqual({
      problem: 'This notice has no field 9.9.',
    });
    expect(applyEdits(view, FIELDS, { '2.7': 'nobody' }, false)).toEqual({
      problem: 'Field 2.7: Pick one of the choices offered.',
    });
  });
});

describe('valueProblem', () => {
  const field = (type: TemplateField['type'], choices?: TemplateField['choices']) => ({
    type,
    ...(choices && { choices }),
  });
  it.each([
    ['text', 'short', null],
    ['text', 'x'.repeat(501), 'too long'],
    ['long_text', 'x'.repeat(10_000), null],
    ['long_text', 'x'.repeat(10_001), 'too long'],
    ['long_text', 3, 'text'],
    ['datetime', '2026-11-14T01:12:00.000Z', null],
    ['datetime', '14/11/2026', 'date and time'],
    ['date', '2026-11-14', null],
    ['date', '2026-13-40', 'date'],
    ['number', 2.5, null],
    ['number', Number.NaN, 'number'],
    ['boolean', true, null],
    ['boolean', 'yes', 'yes or no'],
    ['country_list', ['IE', 'DE'], null],
    ['country_list', ['Ireland'], 'country'],
  ] as const)('%s field given %j: %s', (type, value, problem) => {
    const result = valueProblem(field(type), value);
    if (problem === null) expect(result).toBeNull();
    else expect(result).toMatch(new RegExp(problem));
  });

  it('accepts only offered choices, each once', () => {
    const choices = [
      { code: 'a', label: 'A' },
      { code: 'b', label: 'B' },
    ];
    expect(valueProblem(field('choice', choices), 'a')).toBeNull();
    expect(valueProblem(field('choice', choices), ['a'])).toMatch(/choice/);
    expect(valueProblem(field('multi_choice', choices), ['a', 'b'])).toBeNull();
    expect(valueProblem(field('multi_choice', choices), ['a', 'a'])).toMatch(/choice/);
    expect(valueProblem(field('multi_choice', choices), 'a')).toMatch(/choice/);
  });
});
