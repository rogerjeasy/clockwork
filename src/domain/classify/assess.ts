import {
  predicateFacts,
  type Checklist,
  type ChecklistTest,
  type FactPath,
  type RuleExpression,
} from '@clockwork/shared/rules';
import { evaluatePredicate, type FactValues, type Truth } from '../rules/predicate';

/** What one entity's assessment reads: its own facts, the incident's, and which are lower bounds. */
export interface FactInputs {
  readonly entity: FactValues;
  /** Incident facts, with this entity's values for entity-scoped ones (F2 D15). */
  readonly facts: FactValues;
  /** Derived counts known only as "at least" (F2 D17). */
  readonly lowerBounds: ReadonlySet<FactPath>;
}

export type TestStatus = 'met' | 'not_met' | 'unknown' | 'not_applicable';

export interface TestResult {
  readonly id: string;
  readonly status: TestStatus;
  /** The facts the test reads. */
  readonly facts: readonly FactPath[];
}

/** `judgement`: the checklist names factors and no rule (GDPR, SEC). */
export type Verdict = 'met' | 'not_met' | 'unknown' | 'judgement';

export interface Assessment {
  readonly tests: readonly TestResult[];
  readonly verdict: Verdict;
  /** The outcome the verdict suggests; null while unknown or for a judgement. */
  readonly suggestedOutcome: string | null;
  /** For judgement checklists: met tests that point towards an outcome (F2 D14). */
  readonly pointsTowards: readonly { readonly testId: string; readonly outcome: string }[];
  /** Facts still open whose answer could change the verdict, in checklist order. */
  readonly missingFacts: readonly FactPath[];
}

function statusOf(test: ChecklistTest, inputs: FactInputs): TestStatus {
  // An entity's sector decides scope; unknown scope keeps the test (fail closed).
  if (test.applies_to && evaluatePredicate(test.applies_to, inputs.entity) === false)
    return 'not_applicable';
  const truth = evaluatePredicate(
    test.when,
    { ...inputs.entity, ...inputs.facts },
    inputs.lowerBounds,
  );
  return truth === null ? 'unknown' : truth ? 'met' : 'not_met';
}

const TRUTH: Record<TestStatus, Truth> = {
  met: true,
  not_met: false,
  not_applicable: false,
  unknown: null,
};

function ruleTruth(rule: RuleExpression, truths: ReadonlyMap<string, Truth>): Truth {
  if ('test' in rule) return truths.get(rule.test) ?? null;
  if ('all' in rule) {
    const parts = rule.all.map((part) => ruleTruth(part, truths));
    return parts.includes(false) ? false : parts.includes(null) ? null : true;
  }
  if ('any' in rule) {
    const parts = rule.any.map((part) => ruleTruth(part, truths));
    return parts.includes(true) ? true : parts.includes(null) ? null : false;
  }
  const parts = rule.of.map((part) => ruleTruth(part, truths));
  const met = parts.filter((part) => part === true).length;
  const open = parts.filter((part) => part === null).length;
  if (met >= rule.at_least) return true;
  return met + open < rule.at_least ? false : null;
}

/** The open facts of a test: unknown, or known only as a lower bound. */
function openFacts(result: TestResult, inputs: FactInputs): FactPath[] {
  return result.facts.filter(
    (fact) => inputs.facts[fact] === undefined || inputs.lowerBounds.has(fact),
  );
}

/**
 * Applies a regime's classification checklist to one legal entity (F2): each
 * test met, not met, unknown or not applicable, the verdict in three-valued
 * logic, and the open facts that could still change it. Pure; an assessment,
 * never a decision.
 */
export function assess(checklist: Checklist, inputs: FactInputs): Assessment {
  const tests: TestResult[] = checklist.tests.map((test) => ({
    id: test.id,
    status: statusOf(test, inputs),
    facts: predicateFacts(test.when),
  }));
  const truths = new Map(tests.map((test) => [test.id, TRUTH[test.status]]));
  const unknown = tests.filter((test) => test.status === 'unknown');
  const pointsTowards = checklist.tests.flatMap((test) =>
    test.suggests !== undefined && truths.get(test.id) === true
      ? [{ testId: test.id, outcome: test.suggests }]
      : [],
  );
  // A test one fact can settle comes before one that needs several, so the
  // first facts asked for are the ones most likely to decide (stable order otherwise).
  const missing = (relevant: readonly TestResult[]) => [
    ...new Set(
      relevant
        .map((test) => openFacts(test, inputs))
        .toSorted((a, b) => a.length - b.length)
        .flat(),
    ),
  ];

  if (!checklist.rule || !checklist.verdict) {
    return {
      tests,
      verdict: 'judgement',
      suggestedOutcome: null,
      pointsTowards,
      missingFacts: missing(unknown),
    };
  }
  const { rule, verdict: outcomes } = checklist;
  const truth = ruleTruth(rule, truths);
  // A test can be left out only when the rule comes out the same, and settled,
  // whichever way it goes; one that still leaves the rule open may yet decide it.
  const relevant = unknown.filter((test) => {
    const ifMet = ruleTruth(rule, new Map([...truths, [test.id, true]]));
    const ifNot = ruleTruth(rule, new Map([...truths, [test.id, false]]));
    return !(ifMet === ifNot && ifMet !== null);
  });
  return {
    tests,
    verdict: truth === null ? 'unknown' : truth ? 'met' : 'not_met',
    suggestedOutcome: truth === null ? null : truth ? outcomes.met : outcomes.not_met,
    pointsTowards,
    missingFacts: truth === null ? missing(relevant) : [],
  };
}
