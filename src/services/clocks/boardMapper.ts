import type { Board, BoardObligation, DecisionTarget } from '@clockwork/shared';
import type { EntityProfile, Regime } from '@clockwork/shared/rules';
import { toEpochMs } from '@clockwork/shared/time';
import {
  allows,
  allowsManual,
  allowsSubmission,
  type AccessFacts,
} from '../../domain/access/policy';
import { drillMark } from '../../domain/drill/drill';
import { approvalProgress, type DraftApproval } from '../../domain/drafts/approvals';
import type { DraftVersion } from '../../domain/drafts/draft';
import type { AwaitingEvent, Evaluation } from '../../domain/evaluate';
import { blocksClosing } from '../../domain/obligations/closing';
import type { IncidentRecords } from '../../domain/obligations/records';
import { effectiveAwareness } from '../../domain/awareness/effective';
import type { ObligationView } from '../../domain/obligations/view';
import type { ProjectAccess } from '../../ports/access';
import type { JiraIssue, JiraUser } from '../../ports/jira';
import { submissionRefusal, tracksContract } from './rules';

/** Everything one board is built from. */
export interface BoardSource {
  readonly issue: JiraIssue;
  readonly profile: EntityProfile | null;
  readonly regimes: readonly Regime[];
  readonly evaluation: Evaluation;
  readonly records: IncidentRecords;
  /** Saved notice versions and their approvals: numbers, roles and people only (F6 A9). */
  readonly drafts: readonly DraftVersion[];
  readonly approvals: readonly DraftApproval[];
  readonly access: ProjectAccess;
  readonly people: readonly JiraUser[];
  readonly degraded: readonly 'people'[];
  readonly now: string;
}

/** An obligation's decision as the contracts carry it, with its outcome's label. */
export function decisionOf(
  view: ObligationView,
  regimes: readonly Regime[],
  statedAt: string | undefined = view.statedAt,
): BoardObligation['decision'] {
  if (!view.decision) return null;
  const { outcome, occurredAt: stated } = view.decision;
  // The clocks run from the earliest stated time; the latest decision may state a later one.
  const occurredAt = statedAt ?? stated;
  const outcomes = regimes.find((regime) => regime.id === view.regime.id)?.trigger.outcomes ?? [];
  return {
    id: view.decision.id,
    outcome,
    // Recorded decisions are validated against the regime, so the label exists.
    outcomeLabel: outcomes.find((candidate) => candidate.id === outcome)?.label ?? outcome,
    decidedAt: view.decision.decidedAt,
    ...(occurredAt !== undefined && { occurredAt }),
    ...(stated !== undefined && stated !== occurredAt && { restatedAt: stated }),
    decidedBy: view.decision.decidedBy,
  };
}

/** The latest saved version of the obligation's notice and the approvals that apply to it. */
function approvalOf(view: ObligationView, source: BoardSource): BoardObligation['approval'] {
  const { version, approved } = approvalProgress(view, source.drafts, source.approvals);
  return { version, approved: approved.map(({ role, by, at }) => ({ role, by, at })) };
}

function toObligation(
  view: ObligationView,
  source: BoardSource,
  facts: AccessFacts,
): BoardObligation {
  // The earliest submission is the one that met the deadline and anchors dependants.
  const submission =
    source.records.submissions
      .filter((candidate) => candidate.obligationKey === view.key)
      .toSorted((a, b) => toEpochMs(a.submittedAt) - toEpochMs(b.submittedAt))[0] ?? null;
  // The board carries the stated time on the decision, where people read it.
  const { statedAt, ...rest } = view;
  return {
    ...rest,
    submission: submission && {
      submittedAt: submission.submittedAt,
      recordedAt: submission.recordedAt,
      recordedBy: submission.recordedBy,
      channel: submission.channel,
      reference: submission.reference,
      ...(submission.draft && { draft: submission.draft }),
      ...(submission.unapproved && {
        unapproved: {
          roles: [...submission.unapproved.roles],
          reason: submission.unapproved.reason,
        },
      }),
    },
    approval: approvalOf(view, source),
    actions: {
      recordSubmission:
        allowsSubmission(facts, view.decisionKind, tracksContract(view)) &&
        submissionRefusal(view) === null,
    },
    approvals: [...view.approvals],
    escalation: {
      thresholds: [...view.escalation.thresholds],
      crossed: [...view.escalation.crossed],
      window: view.escalation.window,
    },
    decision: decisionOf(rest, source.regimes, statedAt),
    clocks: view.clocks.map(({ oralPauseLimitDays, ...clock }) => ({
      ...clock,
      ...(oralPauseLimitDays !== null && { oralPauseLimitDays }),
      anchor:
        clock.anchor.event === 'decision'
          ? { event: 'decision', at: clock.anchor.at }
          : clock.anchor,
      steps: [...clock.steps],
      citation: { ref: clock.citation.ref, url: clock.citation.url },
    })),
    adjustments: {
      ...view.adjustments,
      activePause: view.adjustments.activePause && {
        pausedAt: view.adjustments.activePause.pausedAt,
        reason: view.adjustments.activePause.reason,
        ...(view.adjustments.activePause.statement && {
          statement: view.adjustments.activePause.statement,
          endsAt: view.adjustments.activePause.endsAt,
        }),
      },
    },
    relief: view.relief && {
      latestAt: view.relief.latestAt,
      closedDays: [...view.relief.closedDays],
      citation: { ref: view.relief.citation.ref, url: view.relief.citation.url },
    },
  };
}

/**
 * Regimes and entities matching `include`, as decision targets, in regime
 * order. `awaiting` adds the entities of regimes that owe nothing until their
 * event is recorded (ADR-41), which can still have it recorded.
 */
function decisionTargets(
  regimes: readonly Regime[],
  obligations: readonly ObligationView[],
  include: (obligation: ObligationView) => boolean,
  awaiting: readonly AwaitingEvent[] = [],
): DecisionTarget[] {
  return regimes.flatMap((regime) => {
    const entityIds = [
      ...new Set([
        ...obligations.flatMap((o) =>
          o.regime.id === regime.id && o.entityId !== null && include(o) ? [o.entityId] : [],
        ),
        ...awaiting.flatMap((a) => (a.regimeId === regime.id ? a.entityIds : [])),
      ]),
    ];
    if (entityIds.length === 0) return [];
    return [
      {
        regimeId: regime.id,
        regimeName: regime.name,
        regimeShortName: regime.short_name,
        decisionKind: regime.trigger.decision_kind,
        entityIds,
        outcomes: [...regime.trigger.outcomes],
        ...(regime.trigger.event_time && {
          eventTime: {
            label: regime.trigger.event_time.label,
            help: regime.trigger.event_time.help ?? null,
          },
        }),
      },
    ];
  });
}

const KINDS = ['classification', 'materiality', 'data_risk'] as const;

/** Maps the engine's evaluation to the `v1` board contract. */
export function toBoard(source: BoardSource): Board {
  const { profile, evaluation, access } = source;
  const facts: AccessFacts = access;
  const open = evaluation.obligations.filter(blocksClosing).length;
  return {
    issueKey: source.issue.key,
    generatedAt: source.now,
    awareness: {
      at: effectiveAwareness(source.issue.createdAt, source.records),
      source: 'created',
      // Additive (F13): who recorded awareness, when a person did.
      ...(source.records.awareness && {
        statement: {
          outcome: source.records.awareness.outcome,
          by: source.records.awareness.recordedBy,
          recordedAt: source.records.awareness.recordedAt,
        },
      }),
    },
    profile: profile ? { status: 'configured', name: profile.name } : { status: 'missing' },
    entities: (profile?.entities ?? []).map((entity) => ({ id: entity.id, name: entity.name })),
    people: [...source.people],
    degraded: [...source.degraded],
    decidable: decisionTargets(
      source.regimes,
      evaluation.obligations,
      () => true,
      evaluation.awaitingEvent,
    ),
    decisionsNeeded: decisionTargets(
      source.regimes,
      evaluation.obligations,
      (o) => o.awaitingDecision,
    ),
    obligations: evaluation.obligations.map((view) => toObligation(view, source, facts)),
    upcoming: evaluation.upcoming.map((regime) => ({
      ...regime,
      entityIds: [...regime.entityIds],
    })),
    access: {
      roles: [...access.roles],
      source: access.source,
      decisionKinds: KINDS.filter((kind) => allows('decision.record', facts, kind)),
      can: {
        recordDecision: profile !== null && allows('decision.record', facts),
        pauseExtend: profile !== null && allows('clock.pauseExtend', facts),
        // The board's "Add obligation" is for any obligation; contract notices
        // are added from the Impact tab, which checks with the contract in hand.
        addManual: profile !== null && allowsManual(facts, false),
        useDemoProfile: profile === null && allows('profile.useDemo', facts),
        draft: allows('draft.view', facts),
        evidence: allows('evidence.view', facts),
      },
    },
    ...(source.records.drill && { drill: drillMark(source.records.drill) }),
    ...(source.issue.done === true && open > 0 && { closedWithOpen: { open } }),
  };
}
