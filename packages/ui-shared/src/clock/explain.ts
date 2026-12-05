import type { BoardClock, BoardObligation, DerivationStep } from '@clockwork/shared';
import { formatDual, formatPlainDate } from '@clockwork/shared/time';
import { COPY } from '../copy';
import { formatSpan } from './countdown';

/** One line of an explanation; `clock` lines head each clock's steps. */
export interface ExplanationLine {
  readonly kind: 'clock' | 'anchor' | 'step' | 'source' | 'note';
  readonly text: string;
  /** The primary source, for `source` lines. */
  readonly href?: string;
}

export interface ExplainContext {
  /** The viewer's zone; instants show in it with UTC alongside (DESIGN.md §7). */
  readonly zone: string;
  readonly nameOf: (accountId: string) => string;
}

const T = COPY.explain;
const humanise = (kind: string) => kind.replaceAll('_', ' ');

function anchorLine(clock: BoardClock, obligation: BoardObligation, ctx: ExplainContext): string {
  const { anchor } = clock;
  switch (anchor.event) {
    case 'awareness':
      return T.awareness(formatDual(anchor.at, ctx.zone));
    case 'decision': {
      const { decision } = obligation;
      if (anchor.at === null || decision === null) return T.decisionPending;
      const by = ctx.nameOf(decision.decidedBy);
      if (decision.restatedAt !== undefined) {
        return T.statedEarliest(formatDual(anchor.at, ctx.zone), decision.outcomeLabel);
      }
      return decision.occurredAt === undefined
        ? T.decision(decision.outcomeLabel, by, formatDual(anchor.at, ctx.zone))
        : T.statedTime(
            formatDual(anchor.at, ctx.zone),
            decision.outcomeLabel,
            by,
            formatDual(decision.decidedAt, ctx.zone),
          );
    }
    case 'submission':
      return anchor.at === null
        ? T.submissionPending(humanise(anchor.of))
        : T.submission(humanise(anchor.of), formatDual(anchor.at, ctx.zone));
  }
}

/** A later time the latest decision stated, which the clock does not run from (ADR-42). */
function restatedLines(clock: BoardClock, obligation: BoardObligation, ctx: ExplainContext) {
  const { decision } = obligation;
  if (clock.anchor.event !== 'decision' || decision?.restatedAt === undefined) return [];
  return [
    {
      kind: 'note' as const,
      text: T.restated(ctx.nameOf(decision.decidedBy), formatDual(decision.restatedAt, ctx.zone)),
    },
  ];
}

function stepLine(step: DerivationStep, ctx: ExplainContext, yearEnd: boolean): string {
  switch (step.kind) {
    case 'add_hours':
      return T.hours(step.hours, formatDual(step.at, ctx.zone));
    case 'add_calendar_days':
      return T.days(step.days, step.zone, formatDual(step.at, ctx.zone));
    case 'add_months':
      return T.months(step.months, step.zone, step.clamped, formatDual(step.at, ctx.zone));
    case 'count_business_day':
      return T.businessDay(step.n, formatPlainDate(step.date));
    case 'skip_closed_day':
      return T.skipped(
        formatPlainDate(step.date),
        step.reason.kind === 'weekend' ? T.weekend : step.reason.name,
      );
    case 'set_time_of_day':
      // A clock counted from the year end starts with the year's last second.
      if (yearEnd) {
        return T.yearEnd(step.zone, formatPlainDate(step.date), formatDual(step.at, ctx.zone));
      }
      return T.timeOfDay(
        step.time,
        step.zone,
        formatPlainDate(step.date),
        formatDual(step.at, ctx.zone),
      );
  }
}

function adjustmentLines(obligation: BoardObligation, ctx: ExplainContext): ExplanationLine[] {
  const { extension, pausedMs } = obligation.adjustments;
  const notes: string[] = [];
  if (extension)
    notes.push(
      T.extended(formatDual(extension.dueAt, ctx.zone), extension.grantedBy, extension.reason),
    );
  if (pausedMs > 0) notes.push(T.paused(formatSpan(pausedMs)));
  if (obligation.relief) {
    notes.push(
      T.relief(formatDual(obligation.relief.latestAt, ctx.zone), obligation.relief.citation.ref),
    );
  }
  if (obligation.missedBeforeDowngrade !== null) {
    notes.push(T.missed(formatDual(obligation.missedBeforeDowngrade, ctx.zone)));
  }
  return notes.map((text) => ({ kind: 'note', text }));
}

/**
 * "Explain this clock": every clock of an obligation with its anchor, each
 * arithmetic step and its source, then any extension, pause or relief. Built
 * only from the engine's derivation, so the explanation cannot disagree with
 * the deadline it explains.
 */
export function explainObligation(
  obligation: BoardObligation,
  ctx: ExplainContext,
): ExplanationLine[] {
  const lines = obligation.clocks.flatMap((clock): ExplanationLine[] => [
    { kind: 'clock', text: `${clock.label ?? T.clock}: ${T.status[clock.status]}` },
    { kind: 'anchor', text: anchorLine(clock, obligation, ctx) },
    ...restatedLines(clock, obligation, ctx),
    ...clock.steps.map((step, index): ExplanationLine => ({
      kind: 'step',
      text: stepLine(step, ctx, clock.fromYearEnd === true && index === 0),
    })),
    {
      kind: 'source',
      text: T.source(clock.citation.ref, obligation.regime.version),
      href: clock.citation.url,
    },
  ]);
  return [...lines, ...adjustmentLines(obligation, ctx)];
}
