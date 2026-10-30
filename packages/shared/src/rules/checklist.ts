import { z } from 'zod';
import { duplicates, slugSchema as slug } from './common';
import type { FactPath } from './facts';
import { predicateSchema, type Predicate } from './predicate';

// The classification checklist of a regime's trigger (F2): tests the law
// states, each a fact predicate with its citation, and the rule that
// combines them into a verdict. A judgement regime (GDPR, SEC) has tests but
// no rule: the tests are the factors, and some point towards an outcome.

/** How tests combine. `at_least` is true once n of its parts are met. */
export type RuleExpression =
  | { readonly test: string }
  | { readonly all: readonly RuleExpression[] }
  | { readonly any: readonly RuleExpression[] }
  | { readonly at_least: number; readonly of: readonly RuleExpression[] };

export const ruleExpressionSchema: z.ZodType<RuleExpression> = z.lazy(() =>
  z.union([
    z.strictObject({ test: slug }),
    z.strictObject({ all: z.array(ruleExpressionSchema).min(1) }),
    z.strictObject({ any: z.array(ruleExpressionSchema).min(1) }),
    z.strictObject({ at_least: z.int().min(1), of: z.array(ruleExpressionSchema).min(1) }),
  ]),
);

const testSchema = z.strictObject({
  id: slug,
  label: z.string().min(1),
  citation: slug,
  when: predicateSchema,
  /** The entities the test applies to; elsewhere it is not applicable and counts as not met. */
  applies_to: predicateSchema.optional(),
  /** For judgement checklists: the outcome a met test points towards, never decides. */
  suggests: slug.optional(),
});

export const checklistSchema = z.strictObject({
  tests: z.array(testSchema).min(1),
  rule: ruleExpressionSchema.optional(),
  /** The outcome a met and a not-met rule suggest. */
  verdict: z.strictObject({ met: slug, not_met: slug }).optional(),
  /** Clockwork's reading where the text is ambiguous, shown with the verdict. */
  reading: z.string().min(1).optional(),
  notes: z.array(z.strictObject({ text: z.string().min(1), citation: slug })).optional(),
});

export type Checklist = z.output<typeof checklistSchema>;
export type ChecklistInput = z.input<typeof checklistSchema>;
export type ChecklistTest = Checklist['tests'][number];

/** The facts a predicate reads, in order of appearance, each once. */
export function predicateFacts(predicate: Predicate): FactPath[] {
  const all = (parts: readonly Predicate[]) => parts.flatMap(predicateFacts);
  const facts =
    'all' in predicate
      ? all(predicate.all)
      : 'any' in predicate
        ? all(predicate.any)
        : 'not' in predicate
          ? predicateFacts(predicate.not)
          : [predicate.fact];
  return [...new Set(facts)];
}

function checkRule(
  rule: RuleExpression,
  tests: ReadonlySet<string>,
  issue: (message: string) => void,
): void {
  if ('test' in rule) {
    if (!tests.has(rule.test)) issue(`The rule names unknown test "${rule.test}"`);
    return;
  }
  const parts = 'all' in rule ? rule.all : 'any' in rule ? rule.any : rule.of;
  if ('at_least' in rule && rule.at_least > rule.of.length) {
    issue(`"at_least ${String(rule.at_least)}" lists only ${String(rule.of.length)} tests`);
  }
  for (const part of parts) checkRule(part, tests, issue);
}

/** Cross-references within a checklist and to its regime's citations and outcomes. */
export function checkChecklist(
  checklist: Checklist,
  citations: ReadonlySet<string>,
  outcomes: ReadonlySet<string>,
  issue: (message: string) => void,
): void {
  const ids = checklist.tests.map((test) => test.id);
  for (const id of duplicates(ids)) issue(`Duplicate test "${id}"`);
  if ((checklist.rule === undefined) !== (checklist.verdict === undefined)) {
    issue('A checklist with a rule needs a verdict, and one without a rule has none');
  }
  if (checklist.rule) checkRule(checklist.rule, new Set(ids), issue);
  const named = [
    ...(checklist.verdict ? [checklist.verdict.met, checklist.verdict.not_met] : []),
    ...checklist.tests.flatMap((test) => (test.suggests === undefined ? [] : [test.suggests])),
  ];
  for (const outcome of named) if (!outcomes.has(outcome)) issue(`Unknown outcome "${outcome}"`);
  const cited = [
    ...checklist.tests.map((test) => test.citation),
    ...(checklist.notes ?? []).map((note) => note.citation),
  ];
  for (const id of cited) if (!citations.has(id)) issue(`Unknown citation "${id}"`);
  for (const test of checklist.tests) {
    for (const fact of test.applies_to ? predicateFacts(test.applies_to) : []) {
      // A test's scope picks entities; incident facts belong in `when`.
      if (!fact.startsWith('entity.'))
        issue(`Test "${test.id}" may be scoped by entity facts only, not ${fact}`);
    }
  }
}
