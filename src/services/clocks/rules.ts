import { ROLE_LABELS, type InputOf, type Role } from '@clockwork/shared';
import { earliestSubmission, SUBMISSION_SKEW_MS } from '@clockwork/shared/clock';
import { fromEpochMs, toEpochMs } from '@clockwork/shared/time';
import {
  allows,
  allowsManual,
  allowsSubmission,
  type Capability,
} from '../../domain/access/policy';
import { missingApprovals } from '../../domain/drafts/approvals';
import type { RecordChange } from '../../domain/evidence/changes';
import type { ObligationView } from '../../domain/obligations/view';
import { entityFacts, evaluatePredicate } from '../../domain/rules/predicate';
import {
  NotFoundError,
  PermissionError,
  RuleError,
  ValidationError,
  type AppError,
} from '../../platform/errors';
import type { DecisionGrounds } from '../classify/classifyService';
import type { Context } from './clockService';

// The rules a legal action must satisfy, checked against the incident as
// loaded; the append then lands right after that state or is re-validated.

const FACTS_CHANGED = 'The facts changed since you opened this. Review them and confirm again.';
const UNKNOWN_CLAUSE =
  'This contract clause is not in Clockwork’s catalogue. Reopen it from the Impact tab.';
const WRONG_CUSTOMER = (customer: string) =>
  `A notice under this clause goes to its customer, ${customer}.`;
const ALREADY_TRACKED = 'This contract clause is already tracked on this incident.';
const STALE = 'This deadline changed since you opened it. Review the new deadline and try again.';
const ACTIVE: ReadonlySet<ObligationView['state']> = new Set([
  'running',
  'due_soon',
  'overdue',
  'target',
  'target_passed',
  'paused',
]);

/** Throws unless the caller may take the action (DESIGN.md §4). */
export function requireCapability(
  context: Context,
  capability: Capability,
  kind?: Parameters<typeof allows>[2],
): void {
  const facts = context.access;
  if (!allows(capability, facts, kind)) throw new PermissionError();
}

/**
 * The obligation an action targets, with a confirmed, running deadline. A
 * provisional deadline (decision pending), a finished obligation, or one
 * missed before a downgrade has nothing a pause or extension could act on.
 */
function runningObligation(context: Context, key: string): ObligationView & { dueAt: string } {
  const found = context.evaluation.obligations.find((obligation) => obligation.key === key);
  if (!found) throw new NotFoundError('This obligation does not exist on this incident.');
  if (found.awaitingDecision) {
    throw new RuleError('Record the decision first: this deadline is provisional until then.');
  }
  if (found.dueAt === null || !ACTIVE.has(found.state) || found.missedBeforeDowngrade !== null) {
    throw new RuleError('This obligation has no running deadline to change.');
  }
  return { ...found, dueAt: found.dueAt };
}

/**
 * When a recorded event happened (ADR-41), as the person states it: never in
 * the future beyond device skew (a little ahead is taken as now, as for a
 * submission, ADR-22) and never before awareness. Undefined for a regime whose
 * decision is not an event, and for an outcome that owes nothing.
 */
function eventTime(
  context: Context,
  regime: Context['regimes'][number],
  input: InputOf<'v1.decisions.record'>,
): string | undefined {
  if (!regime.trigger.event) {
    if (input.occurredAt !== undefined) {
      throw new ValidationError(`${regime.short_name} decisions do not take a time.`);
    }
    return undefined;
  }
  const notifiable = regime.trigger.outcomes.find((o) => o.id === input.outcome)?.notifiable;
  if (!notifiable) return undefined;
  const stated = toEpochMs(input.occurredAt ?? context.now);
  const now = toEpochMs(context.now);
  if (stated > now + SUBMISSION_SKEW_MS) throw new ValidationError('That time is in the future.');
  if (stated < toEpochMs(context.issue.createdAt)) {
    throw new ValidationError('That time is before awareness of this incident.');
  }
  return fromEpochMs(Math.min(stated, now));
}

export function decisionChange(
  context: Context,
  accountId: string,
  input: InputOf<'v1.decisions.record'>,
  id: string,
  grounds: DecisionGrounds,
): RecordChange {
  const regime = context.regimes.find((candidate) => candidate.id === input.regimeId);
  if (!regime) throw new ValidationError('This regime is not in the rule library.');
  requireCapability(context, 'decision.record', regime.trigger.decision_kind);
  if (!regime.trigger.outcomes.some((outcome) => outcome.id === input.outcome)) {
    throw new ValidationError(`${regime.short_name} does not define this outcome.`);
  }
  const profile = context.profile;
  for (const entityId of input.entityIds) {
    const entity = profile?.entities.find((candidate) => candidate.id === entityId);
    if (!entity || evaluatePredicate(regime.applicability, entityFacts(entity)) === false) {
      throw new ValidationError(
        `${regime.short_name} does not apply to one of the chosen entities.`,
      );
    }
  }
  // A regime that applies but is not yet in force starts no clocks, so a
  // decision on it would anchor nothing.
  if (context.evaluation.upcoming.some((upcoming) => upcoming.regimeId === regime.id)) {
    throw new ValidationError(`${regime.short_name} is not in force for this incident yet.`);
  }
  // A decision rests on the facts the person reviewed; if they moved, they review again.
  if (input.factsHash !== undefined && input.factsHash !== grounds.factsHash) {
    throw new RuleError(FACTS_CHANGED);
  }
  const occurredAt = eventTime(context, regime, input);
  return {
    kind: 'decision',
    decision: {
      id,
      regimeId: regime.id,
      entityIds: input.entityIds,
      kind: regime.trigger.decision_kind,
      outcome: input.outcome,
      decidedAt: context.now,
      decidedBy: accountId,
      ...(occurredAt !== undefined && { occurredAt }),
      ...(grounds.record && {
        basis: { ...grounds.record, reviewed: input.factsHash !== undefined },
      }),
    },
    rationale: input.rationale,
  };
}

export function pauseChange(
  context: Context,
  input: InputOf<'v1.clocks.pause'>,
  id: string,
): RecordChange {
  requireCapability(context, 'clock.pauseExtend');
  const obligation = runningObligation(context, input.obligationKey);
  if (!obligation.pausable) {
    throw new RuleError(
      'This clock cannot be paused: its rule allows no pause. Record an extension instead.',
    );
  }
  if (obligation.adjustments.activePause)
    throw new ValidationError('This clock is already paused.');
  if (obligation.timing === 'overdue') throw new RuleError('An overdue deadline cannot be paused.');
  if (obligation.dueAt !== input.expectedDueAt) throw new ValidationError(STALE);
  return {
    kind: 'pause',
    pause: {
      id,
      obligationKey: obligation.key,
      pausedAt: context.now,
      resumedAt: null,
      reason: input.reason,
    },
  };
}

export function resumeChange(context: Context, input: InputOf<'v1.clocks.resume'>): RecordChange {
  requireCapability(context, 'clock.pauseExtend');
  const active = runningObligation(context, input.obligationKey).adjustments.activePause;
  if (!active) throw new ValidationError('This clock is not paused.');
  return {
    kind: 'resume',
    pauseId: active.id,
    obligationKey: input.obligationKey,
    resumedAt: context.now,
  };
}

export function extensionChange(
  context: Context,
  input: InputOf<'v1.clocks.extend'>,
  id: string,
): RecordChange {
  requireCapability(context, 'clock.pauseExtend');
  const obligation = runningObligation(context, input.obligationKey);
  if (obligation.dueAt !== input.expectedDueAt) throw new ValidationError(STALE);
  if (toEpochMs(input.newDueAt) <= toEpochMs(obligation.dueAt)) {
    throw new ValidationError('An extension must move the deadline later.');
  }
  return {
    kind: 'extension',
    extension: {
      id,
      obligationKey: obligation.key,
      // Bound to the clock that governs now (ADR-21): another clock taking over drops it.
      clockId: obligation.escalation.window?.clockId ?? null,
      dueAt: input.newDueAt,
      grantedAt: context.now,
      grantedBy: input.grantedBy,
      reason: input.reason,
    },
  };
}

/** The contract clause a notice tracks, as the catalogue has it. */
export interface ContractClause {
  readonly contractId: string;
  readonly customerName: string;
}

/**
 * A hand-added obligation. One that tracks a contract clause (D16) must name a
 * clause the catalogue has, go to that clause's customer, and be the only one
 * tracking it here: the clause is what lets the Account Owner add it (D17).
 */
export function manualChange(
  context: Context,
  accountId: string,
  input: InputOf<'v1.obligations.addManual'>,
  id: string,
  clause: ContractClause | null | undefined,
): RecordChange {
  if (!allowsManual(context.access, input.contractId !== undefined)) throw new PermissionError();
  if (input.contractId !== undefined) {
    if (!clause) throw new ValidationError(UNKNOWN_CLAUSE);
    if (input.counterpart.trim() !== clause.customerName)
      throw new ValidationError(WRONG_CUSTOMER(clause.customerName));
    if (context.records.manualObligations.some((m) => m.contractId === input.contractId))
      throw new RuleError(ALREADY_TRACKED);
  }
  return {
    kind: 'manual',
    manual: {
      id,
      label: input.label,
      counterpart: input.counterpart,
      dueAt: input.dueAt,
      ownerAccount: input.ownerAccountId,
      createdAt: context.now,
      createdBy: accountId,
      ...(input.contractId !== undefined && { contractId: input.contractId }),
    },
  };
}

/** Whether an obligation is a customer notice added from a contract clause (D17). */
export function tracksContract(obligation: ObligationView): boolean {
  return obligation.source.kind === 'manual' && obligation.source.contractId !== undefined;
}

/**
 * Why an obligation cannot be recorded as submitted now, or null when it can.
 * The board offers the action by the same test, so the two never disagree.
 */
export function submissionRefusal(obligation: ObligationView): AppError | null {
  if (obligation.state === 'submitted') {
    return new ValidationError('This obligation is already recorded as submitted.');
  }
  if (obligation.awaitingDecision) {
    return new RuleError('Record the decision first: this deadline is provisional until then.');
  }
  if (obligation.state === 'not_required' || obligation.missedBeforeDowngrade !== null) {
    return new RuleError('This obligation is not required, so there is nothing to submit.');
  }
  if (obligation.startedAt === null) {
    return new RuleError('This clock has not started yet: it waits for an earlier step.');
  }
  return null;
}

export function submissionChange(
  context: Context,
  accountId: string,
  input: InputOf<'v1.obligations.recordSubmission'>,
  id: string,
): RecordChange {
  const obligation = context.evaluation.obligations.find(
    (candidate) => candidate.key === input.obligationKey,
  );
  if (!obligation) throw new NotFoundError('This obligation does not exist on this incident.');
  const facts = context.access;
  if (!allowsSubmission(facts, obligation.decisionKind, tracksContract(obligation)))
    throw new PermissionError();
  const refusal = submissionRefusal(obligation);
  if (refusal) throw refusal;
  // The stated time is the legal anchor (ADR-22), so it is bounded by what the
  // server knows: not after its clock (a device a little ahead is skew, and is
  // recorded as the server's time), not before awareness or the report it follows.
  const stated = toEpochMs(input.submittedAt);
  const now = toEpochMs(context.now);
  if (stated > now + SUBMISSION_SKEW_MS) {
    throw new ValidationError(
      'A submission time cannot be in the future. Check the date and time.',
    );
  }
  if (stated < toEpochMs(earliestSubmission(obligation, context.issue.createdAt))) {
    throw new ValidationError(
      'This time is before the incident became known, or before the report it follows. Check the date and time.',
    );
  }
  const draft = input.draft && filedDraft(context, obligation.key, input.draft);
  const unapproved = unapprovedFiling(context, obligation, draft?.version ?? null, input);
  return {
    kind: 'submission',
    submission: {
      id,
      obligationKey: obligation.key,
      submittedAt: fromEpochMs(Math.min(stated, now)),
      recordedAt: context.now,
      recordedBy: accountId,
      channel: input.channel,
      reference: input.reference,
      ...(draft && { draft }),
      ...(unapproved && { unapproved }),
    },
  };
}

/**
 * The approvals missing on the text filed, with the person's reason (F6 A5).
 * Recording the truth is never refused, since the notice has already reached
 * the regulator, but a filing without its approvals must say why.
 */
function unapprovedFiling(
  context: Context,
  obligation: ObligationView,
  version: number | null,
  input: InputOf<'v1.obligations.recordSubmission'>,
): { readonly roles: readonly Role[]; readonly reason: string } | null {
  const roles = missingApprovals(obligation.approvals, context.approvals, obligation.key, version);
  if (roles.length === 0) return null;
  if (!input.withoutApproval) {
    const names = roles.map((role) => ROLE_LABELS[role]).join(' and ');
    const verb = roles.length > 1 ? 'have' : 'has';
    throw new ValidationError(
      `${names} ${verb} not approved the text filed. Give the reason it was filed without approval.`,
    );
  }
  return { roles, reason: input.withoutApproval.reason };
}

/**
 * The saved version a submission names (F5.2 E8), checked against the
 * evidence: it must exist, and still be the text the person filed.
 */
function filedDraft(
  context: Context,
  obligationKey: string,
  named: { readonly version: number; readonly contentHash: string },
): { readonly version: number; readonly contentHash: string } {
  const saved = context.drafts.find(
    (d) => d.obligationKey === obligationKey && d.version === named.version,
  );
  if (!saved) throw new NotFoundError('This version of the notice does not exist.');
  if (saved.contentHash !== named.contentHash) {
    throw new ValidationError(
      'This version of the notice is not the one you opened. Reopen the draft and try again.',
    );
  }
  return { version: saved.version, contentHash: saved.contentHash };
}
