import type { Regime } from '@clockwork/shared/rules';
import { isDrill } from '../../domain/drill/drill';
import { evaluate } from '../../domain/evaluate';
import { blocksClosing } from '../../domain/obligations/closing';
import {
  counterpartName,
  obligationTitle,
  type ObligationState,
  type ObligationView,
} from '../../domain/obligations/view';
import type { IncidentStorePort } from '../../ports/incidentStore';
import type { ProfileStorePort } from '../../ports/profileStore';
import type { WorkflowJiraPort } from '../../ports/workflow';
import { effectiveAwareness } from '../../domain/awareness/effective';

export interface ClosingGuardDeps {
  readonly jira: WorkflowJiraPort;
  readonly incidents: Pick<IncidentStorePort, 'load'>;
  readonly profiles: Pick<ProfileStorePort, 'get'>;
  readonly regimes: readonly Regime[];
  readonly now: () => string;
  /** Resolves after `ms`; the guard gives up and lets the transition through then. */
  readonly wait: (ms: number) => Promise<void>;
  readonly deadlineMs: number;
}

export type GuardResult =
  | {
      readonly allowed: true;
      readonly reason: 'not_done' | 'drill' | 'no_profile' | 'nothing_open';
    }
  /** Clockwork could not read its data: the transition goes through (ADR-40). */
  | { readonly allowed: true; readonly reason: 'unavailable'; readonly error: unknown }
  | { readonly allowed: true; readonly reason: 'timed_out' }
  | { readonly allowed: false; readonly open: number; readonly message: string };

export interface ClosingGuard {
  /** Whether an incident may move to the status a transition goes to. */
  check(request: { readonly issueId: string; readonly toStatusId: string }): Promise<GuardResult>;
}

const LISTED = 5;

// Jira shows this to whoever tried the transition, in the transition dialog.
const COPY = {
  state: {
    needs_decision: 'decision needed',
    not_started: 'waiting on an earlier report',
    running: 'running',
    due_soon: 'due soon',
    overdue: 'overdue',
    target: 'target running',
    target_passed: 'target passed',
    paused: 'paused',
    submitted: 'submitted',
    not_required: 'not required',
  } satisfies Record<ObligationState, string>,
  intro: (key: string, open: number) =>
    `Clockwork: ${key} still has ${String(open)} open regulatory obligation${open === 1 ? '' : 's'}: `,
  more: (count: number) => `; and ${String(count)} more.`,
  action:
    ' Record the decision or the submission for each in the Clockwork panel on this incident, then try again.',
};

function refusal(key: string, open: readonly ObligationView[]): string {
  const listed = open
    .slice(0, LISTED)
    .map((o) => `${obligationTitle(o)} to ${counterpartName(o)} (${COPY.state[o.state]})`)
    .join('; ');
  const rest = open.length - LISTED;
  return `${COPY.intro(key, open.length)}${listed}${rest > 0 ? COPY.more(rest) : '.'}${COPY.action}`;
}

/**
 * The workflow guard (PRODUCT.md F2, F11): an incident may not move to a Done
 * status while it owes a hard deadline now (`blocksClosing`). It evaluates the
 * incident exactly as its board does, events or none, so the guard and the
 * panel never disagree. It never locks a team out: a drill, a site without a
 * profile, or any failure to read lets the transition through (ADR-40).
 */
export function createClosingGuard(deps: ClosingGuardDeps): ClosingGuard {
  async function decide(issueId: string, toStatusId: string): Promise<GuardResult> {
    if ((await deps.jira.statusCategory(toStatusId)) !== 'done') {
      return { allowed: true, reason: 'not_done' };
    }
    const [issue, loaded, profile] = await Promise.all([
      deps.jira.issue(issueId),
      deps.incidents.load(issueId),
      deps.profiles.get(),
    ]);
    // A drill by its own chain's record, never by the label anyone can add (ADR-39).
    if (isDrill(loaded.records)) return { allowed: true, reason: 'drill' };
    if (!profile) return { allowed: true, reason: 'no_profile' };
    const { obligations } = evaluate({
      profile,
      regimes: deps.regimes,
      incident: {
        awarenessAt: effectiveAwareness(issue.createdAt, loaded.records),
        ...loaded.records,
      },
      now: deps.now(),
    });
    const open = obligations.filter(blocksClosing);
    if (open.length === 0) return { allowed: true, reason: 'nothing_open' };
    return { allowed: false, open: open.length, message: refusal(issue.key, open) };
  }

  return {
    async check({ issueId, toStatusId }) {
      const timedOut = deps
        .wait(deps.deadlineMs)
        .then((): GuardResult => ({ allowed: true, reason: 'timed_out' }));
      try {
        return await Promise.race([decide(issueId, toStatusId), timedOut]);
      } catch (error) {
        return { allowed: true, reason: 'unavailable', error };
      }
    },
  };
}
