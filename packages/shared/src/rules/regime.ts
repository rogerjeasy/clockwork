import { z } from 'zod';
import { isoDateSchema, roleSchema } from '../schemas';
import { calendarIdSchema, duplicates, slugSchema as slug } from './common';
import { checkChecklist, checklistSchema, predicateFacts } from './checklist';
import { decisionKindSchema } from './decisionKind';
import { predicateSchema } from './predicate';

// The regime rule document (ARCHITECTURE.md §7.1). Keys are snake_case because
// rule documents are a stored data format that people read and edit as JSON.

const isoDate = isoDateSchema;
const timeOfDay = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Must be HH:mm');

export { decisionKindSchema, type DecisionKind } from './decisionKind';

const citationSchema = z.strictObject({ id: slug, ref: z.string().min(1), url: z.url() });

/** What starts a clock: awareness, the regime's decision, or submitting another obligation. */
export const anchorSchema = z.discriminatedUnion('event', [
  z.strictObject({ event: z.literal('awareness') }),
  z.strictObject({ event: z.literal('decision') }),
  z.strictObject({
    event: z.literal('submission'),
    of: slug,
    /**
     * Which of several submissions of `of` starts the clock. `first` (the
     * default) gives the earlier, conservative deadline; `latest` follows an
     * updated report, as DORA's final report runs "one month after the
     * submission of the latest updated intermediate report" (CDR (EU)
     * 2025/301 Art. 5(1)(c)).
     */
    which: z.enum(['first', 'latest']).optional(),
  }),
]);
export type Anchor = z.infer<typeof anchorSchema>;

const durationSchema = z.strictObject({
  amount: z.int().positive(),
  unit: z.enum(['hours', 'calendar_days', 'business_days', 'months']),
  calendar: calendarIdSchema.optional(),
});

const clockSchema = z.strictObject({
  id: slug,
  label: z.string().min(1).optional(),
  anchor: anchorSchema,
  duration: durationSchema,
  /** Local time of day the deadline falls at, for day-based durations. */
  due_time_of_day: timeOfDay.optional(),
  /**
   * `year_end` counts from the end of the calendar year the anchor falls in,
   * as an annual log is due "60 days after the end of each calendar year"
   * (45 CFR 164.408(c)); absent, it counts from the anchor itself.
   */
  count_from: z.literal('year_end').optional(),
  /**
   * Runs before the decision and governs only if the decision is recorded
   * before it elapses; otherwise it lapses (CDR (EU) 2025/301 Art. 5(2)).
   */
  backstop: z.boolean().default(false),
  /** `soft` clocks have a target, not a statutory deadline, and never go overdue. */
  mode: z.enum(['hard', 'soft']).default('hard'),
  pausable: z.boolean().default(false),
  /**
   * The days an oral law-enforcement statement pauses the clock at most,
   * unless a written one follows (45 CFR 164.412(b): 30). Absent, a pause
   * lasts until resumed.
   */
  oral_pause_limit_days: z.int().positive().max(365).optional(),
  citation: slug,
});

/** Lets a deadline on a closed day be met by a set time on the next open day. */
const closedDayReliefSchema = z.strictObject({
  until: timeOfDay,
  unless: predicateSchema.optional(),
  citation: slug,
});

const obligationSchema = z.strictObject({
  kind: slug,
  label: z.string().min(1),
  /** A regulator from the entity profile, or a named party such as affected data subjects. */
  counterpart: z.union([
    z.strictObject({ regulator: slug }),
    z.strictObject({ party: z.string().min(1) }),
  ]),
  owner_role: roleSchema,
  approvals: z.array(roleSchema),
  /**
   * The entities the obligation falls on, by entity facts: a HIPAA business
   * associate notifies the covered entity, which notifies everyone else
   * (45 CFR 164.410). Absent, every entity the regime applies to owes it; an
   * entity whose facts cannot settle it owes it too (fail closed).
   */
  applies_to: predicateSchema.optional(),
  /** Outcomes that make this obligation required; defaults to every notifiable outcome. */
  when: z.array(slug).min(1).optional(),
  clocks: z.array(clockSchema).min(1),
  due: z.literal('earliest').default('earliest'),
  closed_day_relief: closedDayReliefSchema.optional(),
});

const triggerSchema = z.strictObject({
  decision_kind: decisionKindSchema,
  outcomes: z
    .array(z.strictObject({ id: slug, label: z.string().min(1), notifiable: z.boolean() }))
    .min(2),
  /** The classification checklist (F2): the law's tests and how they combine. */
  checklist: checklistSchema.optional(),
  /**
   * The decision records an event the law counts from, such as a ransomware
   * payment (ADR-42): the person states when it happened, and clocks anchored
   * on the decision run from that time, not from the time of recording.
   */
  event_time: z
    .strictObject({
      /** The question the person answers, in the law's words. */
      label: z.string().min(1).max(200),
      help: z.string().min(1).max(500).optional(),
      citation: slug,
      /**
       * The event may never happen, such as an extortion payment (ADR-41):
       * until a decision states it for an entity, the regime owes and asks
       * nothing there, though the event can still be recorded.
       */
      owes_nothing_until_stated: z.literal(true).optional(),
    })
    .optional(),
  /**
   * Incidents that are not notifiable alone but count as one when they recur
   * (DORA RTS 2024/1772 Art. 8(2), ADR-54): at least `min_occurrences` within
   * `window_months`, with the same apparent root cause, that together meet the
   * checklist's rule. A person still decides; Clockwork assesses.
   */
  recurring: z
    .strictObject({
      window_months: z.number().int().min(1).max(24),
      min_occurrences: z.number().int().min(2).max(10),
      /** The outcome the recurring incidents together count as. */
      outcome: slug,
      /** Entities the rule does not apply to, by their own facts. */
      not_for: predicateSchema.optional(),
      citation: slug,
    })
    .optional(),
});

/** Fractions of a clock's duration at which owners are chased by default (PRODUCT.md F4). */
export const DEFAULT_ESCALATION_THRESHOLDS = [0.5, 0.75, 0.9] as const;

const regimeShape = z.strictObject({
  $schema: z.string().optional(),
  id: slug,
  version: z.string().regex(/^\d{4}\.\d{2}$/, 'Must be yyyy.MM'),
  name: z.string().min(1),
  short_name: z.string().min(1).max(12),
  jurisdiction: z.string().min(2).max(8),
  effective_from: isoDate,
  effective_to: isoDate.nullable(),
  /**
   * The law is enacted but its duties start only with a rule not yet made, so
   * no date can be given (CIRCIA, ADR-41): the regime is upcoming whatever
   * `effective_from` says, and `text` says what it awaits, with its source.
   */
  pending: z.strictObject({ text: z.string().min(1).max(1000), citation: slug }).optional(),
  citations: z.array(citationSchema).min(1),
  applicability: predicateSchema,
  trigger: triggerSchema,
  obligations: z.array(obligationSchema),
  escalation_thresholds: z
    .array(z.number().gt(0).lt(1))
    .default([...DEFAULT_ESCALATION_THRESHOLDS]),
});

type Shape = z.infer<typeof regimeShape>;

type Issue = (message: string) => void;
type ShapeClock = Shape['obligations'][number]['clocks'][number];

function checkClock(
  clock: ShapeClock,
  kinds: readonly string[],
  citations: ReadonlySet<string>,
  issue: Issue,
): void {
  if (!citations.has(clock.citation)) issue(`Unknown citation "${clock.citation}"`);
  if (clock.anchor.event === 'submission' && !kinds.includes(clock.anchor.of)) {
    issue(`Unknown obligation kind "${clock.anchor.of}"`);
  }
  if (clock.duration.unit === 'hours' && clock.due_time_of_day !== undefined) {
    issue('A time of day applies only to day and month durations');
  }
  if (clock.duration.unit === 'business_days' && clock.duration.calendar === undefined) {
    issue('Business-day durations need a calendar');
  }
  if (clock.count_from === 'year_end' && clock.duration.unit === 'hours') {
    issue('Counting from the year end applies to day and month durations');
  }
  if (clock.oral_pause_limit_days !== undefined && !clock.pausable) {
    issue('An oral pause limit needs a pausable clock');
  }
  // A backstop runs before the decision, so only an awareness anchor makes sense.
  if (clock.backstop && clock.anchor.event !== 'awareness') {
    issue('A backstop clock must be anchored on awareness');
  }
}

/** Obligation kinds that depend, directly or not, on their own submission. */
function kindsInCycles(regime: Shape): string[] {
  const dependsOn = new Map(
    regime.obligations.map((obligation) => [
      obligation.kind,
      obligation.clocks.flatMap((clock) =>
        clock.anchor.event === 'submission' ? [clock.anchor.of] : [],
      ),
    ]),
  );
  const reaches = (from: string, target: string, seen: Set<string>): boolean =>
    (dependsOn.get(from) ?? []).some(
      (next) => next === target || (!seen.has(next) && reaches(next, target, seen.add(next))),
    );
  return regime.obligations.map((o) => o.kind).filter((kind) => reaches(kind, kind, new Set()));
}

/** Cross-references that a field-by-field schema cannot express. */
function checkRecurring(regime: Shape, citations: ReadonlySet<string>, issue: Issue): void {
  const recurring = regime.trigger.recurring;
  if (!recurring) return;
  if (regime.trigger.checklist?.rule === undefined) {
    issue('Recurring incidents need a checklist with a rule');
  }
  const outcome = regime.trigger.outcomes.find((candidate) => candidate.id === recurring.outcome);
  if (!outcome) issue(`Unknown outcome "${recurring.outcome}"`);
  else if (!outcome.notifiable) issue('Recurring incidents must count as a notifiable outcome');
  if (!citations.has(recurring.citation)) issue(`Unknown citation "${recurring.citation}"`);
  for (const fact of recurring.not_for ? predicateFacts(recurring.not_for) : []) {
    if (!fact.startsWith('entity.'))
      issue(`Recurring incidents may exclude by entity facts only, not ${fact}`);
  }
}

function crossCheck(regime: Shape, ctx: z.RefinementCtx): void {
  const issue: Issue = (message) => {
    ctx.addIssue({ code: 'custom', message });
  };
  const citationIds = regime.citations.map((citation) => citation.id);
  const citations = new Set(citationIds);
  const kinds = regime.obligations.map((obligation) => obligation.kind);
  const outcomes = new Set(regime.trigger.outcomes.map((outcome) => outcome.id));

  if (regime.effective_to !== null && regime.effective_to < regime.effective_from) {
    issue('effective_to is before effective_from');
  }
  if (
    // Number(undefined) is NaN, which compares false, so the first value is never flagged.
    regime.escalation_thresholds.some((value, index, all) => value <= Number(all[index - 1]))
  ) {
    issue('Escalation thresholds must be strictly increasing');
  }
  for (const kind of duplicates(kinds)) issue(`Duplicate obligation kind "${kind}"`);
  for (const id of duplicates(citationIds)) issue(`Duplicate citation "${id}"`);
  const pendingCitation = regime.pending?.citation;
  if (pendingCitation !== undefined && !citations.has(pendingCitation)) {
    issue(`Unknown citation "${pendingCitation}"`);
  }
  if (regime.pending && regime.obligations.length > 0) {
    issue('A regime awaiting its rule-making has no obligations');
  }
  for (const obligation of regime.obligations) {
    // An obligation's scope picks entities, as a checklist test's does.
    for (const fact of obligation.applies_to ? predicateFacts(obligation.applies_to) : []) {
      if (!fact.startsWith('entity.'))
        issue(`Obligation "${obligation.kind}" may be scoped by entity facts only, not ${fact}`);
    }
    for (const id of obligation.when ?? []) {
      if (!outcomes.has(id)) issue(`Unknown outcome "${id}"`);
    }
    const relief = obligation.closed_day_relief;
    if (relief && !citations.has(relief.citation)) issue(`Unknown citation "${relief.citation}"`);
    for (const id of duplicates(obligation.clocks.map((clock) => clock.id))) {
      issue(`Duplicate clock "${id}" in "${obligation.kind}"`);
    }
    for (const clock of obligation.clocks) checkClock(clock, kinds, citations, issue);
  }
  const eventTime = regime.trigger.event_time;
  if (eventTime && !citations.has(eventTime.citation)) {
    issue(`Unknown citation "${eventTime.citation}"`);
  }
  if (regime.trigger.checklist) {
    checkChecklist(regime.trigger.checklist, citations, outcomes, issue);
  }
  checkRecurring(regime, citations, issue);
  const cyclic = kindsInCycles(regime);
  if (cyclic.length > 0) issue(`Obligations depend on each other in a cycle: ${cyclic.join(', ')}`);
}

/** A validated regime rule document. */
export const regimeSchema = regimeShape.superRefine(crossCheck);

export type Regime = z.output<typeof regimeSchema>;
export type RegimeInput = z.input<typeof regimeSchema>;
export type RegimeObligation = Regime['obligations'][number];
export type RegimeClock = RegimeObligation['clocks'][number];
export type Citation = Regime['citations'][number];

/** Validates an unknown value as a regime document. */
export function parseRegime(input: unknown): z.ZodSafeParseResult<Regime> {
  return regimeSchema.safeParse(input);
}
