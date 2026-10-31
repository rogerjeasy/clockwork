// The field types and requirements of notice templates, apart from the template
// schema itself: contracts read only these, so every surface's initial bundle
// stays free of the template schema and the draft-source vocabulary.

export const FIELD_TYPES = [
  'text',
  'long_text',
  'datetime',
  'date',
  'number',
  'boolean',
  'choice',
  'multi_choice',
  'country_list',
] as const;
export type FieldType = (typeof FIELD_TYPES)[number];

export const REQUIREMENTS = ['mandatory', 'conditional', 'optional'] as const;
export type Requirement = (typeof REQUIREMENTS)[number];
