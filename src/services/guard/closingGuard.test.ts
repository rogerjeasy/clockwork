import { CLOCKWORK_LABELS } from '@clockwork/shared';
import { describe, expect, it } from 'vitest';
import type { RecordChange } from '../../domain/evidence/changes';
import { BUILTIN_REGIMES, DEMO_PROFILE } from '../../domain/rules/builtin';
import { UpstreamUnavailable } from '../../platform/errors';
import type { GuardedIssue, WorkflowJiraPort } from '../../ports/workflow';
import { createMemoryIncidentStore, createMemoryProfileStore } from '../../testing/fakes';
import { createClosingGuard } from './closingGuard';

const ISSUE: GuardedIssue = {
  id: '10412',
  key: 'INC-412',
  createdAt: '2026-11-14T01:12:00.000Z',
};
const NOW = '2026-11-14T10:00:00.000Z';
const PAYMENTS = 'northwind-payments';
const DIGITAL = 'northwind-digital';
const DONE = '10003';
const IN_PROGRESS = '3';

const decided = (
  regimeId: string,
  outcome: string,
  entityIds: string[],
  at: string,
): RecordChange => ({
  kind: 'decision',
  rationale: 'Assessed on the bridge.',
  decision: {
    id: `${regimeId}-${outcome}`,
    regimeId,
    entityIds,
    kind:
      regimeId === 'eu-gdpr' || regimeId === 'uk-gdpr'
        ? 'data_risk'
        : regimeId === 'us-sec-8k'
          ? 'materiality'
          : 'classification',
    outcome,
    decidedAt: at,
    decidedBy: 'acc-tomasz',
  },
});

const NOTHING_OWED: RecordChange[] = [
  decided('eu-dora', 'not_major', [PAYMENTS], '2026-11-14T02:00:00.000Z'),
  decided('eu-nis2', 'not_significant', [DIGITAL], '2026-11-14T02:01:00.000Z'),
  decided('eu-gdpr', 'unlikely_risk', [PAYMENTS, DIGITAL], '2026-11-14T02:02:00.000Z'),
  decided('us-sec-8k', 'not_material', ['northwind-holdings'], '2026-11-14T02:03:00.000Z'),
  decided('uk-gdpr', 'unlikely_risk', [PAYMENTS], '2026-11-14T02:04:00.000Z'),
];

function jira(
  issue: GuardedIssue = ISSUE,
  calls: string[] = [],
): WorkflowJiraPort & { calls: string[] } {
  return {
    calls,
    statusCategory: (id) => {
      calls.push(`status:${id}`);
      return Promise.resolve(id === DONE ? 'done' : 'indeterminate');
    },
    issue: (id) => {
      calls.push(`issue:${id}`);
      return Promise.resolve(issue);
    },
  };
}

async function guard(
  changes: readonly RecordChange[],
  options: {
    issue?: GuardedIssue;
    profile?: boolean;
    port?: WorkflowJiraPort;
    wait?: () => Promise<void>;
  } = {},
) {
  const store = createMemoryIncidentStore();
  for (const [index, change] of changes.entries()) {
    await store.append({
      issueId: ISSUE.id,
      issueKey: ISSUE.key,
      expectedHead: index === 0 ? null : { seq: index, hash: `h${String(index)}` },
      idempotencyKey: `k${String(index)}`,
      requestHash: 'r',
      change,
      actor: 'acc-tomasz',
      at: NOW,
    });
  }
  const port = options.port ?? jira(options.issue);
  return {
    port,
    guard: createClosingGuard({
      jira: port,
      incidents: store,
      profiles: createMemoryProfileStore(options.profile === false ? null : DEMO_PROFILE),
      regimes: BUILTIN_REGIMES,
      now: () => NOW,
      wait: options.wait ?? (() => new Promise(() => undefined)),
      deadlineMs: 8_000,
    }),
  };
}

const check = { issueId: ISSUE.id, toStatusId: DONE };

/** What the drill code records first on a drill's own chain (ADR-39). */
const DRILL_STARTED: RecordChange = {
  kind: 'drill_started',
  drill: {
    id: 'drill-1',
    scenario: 'dora-payments-outage',
    compression: 60,
    startedAt: ISSUE.createdAt,
    stopsBy: '2026-11-14T06:00:00.000Z',
    entityIds: null,
    by: 'acc-tomasz',
  },
};

describe('the workflow guard (F11)', () => {
  it('lets a transition to a status that is not Done through without reading anything else', async () => {
    const calls: string[] = [];
    const { guard: g } = await guard([], { port: jira(ISSUE, calls) });
    await expect(g.check({ issueId: ISSUE.id, toStatusId: IN_PROGRESS })).resolves.toEqual({
      allowed: true,
      reason: 'not_done',
    });
    expect(calls).toEqual(['status:3']);
  });

  it('blocks closing while obligations are open, naming them and where to resolve them', async () => {
    const { guard: g } = await guard([
      decided('eu-dora', 'major', [PAYMENTS], '2026-11-14T01:44:00.000Z'),
      ...NOTHING_OWED.slice(1),
    ]);
    const result = await g.check(check);
    // The intermediate and final reports wait on the initial one: not owed now (ADR-40).
    expect(result).toMatchObject({ allowed: false, open: 1 });
    if (result.allowed) throw new Error('expected a refusal');
    expect(result.message).toBe(
      'Clockwork: INC-412 still has 1 open regulatory obligation: ' +
        'DORA · Initial notification to Central Bank of Ireland (overdue). ' +
        'Record the decision or the submission for each in the Clockwork panel on this incident, then try again.',
    );
  });

  it('names at most five, and says how many more', async () => {
    const { guard: g } = await guard([]);
    const result = await g.check(check);
    if (result.allowed) throw new Error('expected a refusal');
    expect(result.open).toBeGreaterThan(5);
    expect(result.message).toContain(`and ${String(result.open - 5)} more.`);
  });

  it('passes once every obligation is decided not notifiable, filed or paused', async () => {
    const { guard: g } = await guard(NOTHING_OWED);
    await expect(g.check(check)).resolves.toEqual({ allowed: true, reason: 'nothing_open' });
  });

  it('holds an incident nobody has decided yet, exactly as its board shows it', async () => {
    // No event is written when an incident is created, yet its provisional
    // clocks run from awareness (ADR-17): the guard evaluates as the board does.
    const { guard: g } = await guard([]);
    const result = await g.check(check);
    expect(result).toMatchObject({ allowed: false });
    if (result.allowed) throw new Error('expected a refusal');
    expect(result.message).toContain(
      'DORA · Initial notification to Central Bank of Ireland (decision needed)',
    );
  });

  it('passes a drill: a rehearsal never holds up a workflow', async () => {
    const { guard: g } = await guard([
      DRILL_STARTED,
      decided('eu-dora', 'major', [PAYMENTS], '2026-11-14T01:44:00.000Z'),
    ]);
    await expect(g.check(check)).resolves.toEqual({ allowed: true, reason: 'drill' });
  });

  it('holds a real incident that only carries the drill label: anyone who edits it can add one', async () => {
    // Jira's issue as it is, label included; the guard must not take the label's word.
    const labelled = { ...ISSUE, labels: [CLOCKWORK_LABELS.drill] };
    const { guard: g } = await guard(
      [decided('eu-dora', 'major', [PAYMENTS], '2026-11-14T01:44:00.000Z')],
      { issue: labelled },
    );
    await expect(g.check(check)).resolves.toMatchObject({ allowed: false });
  });

  it('passes when the site has no entity profile, since no clock can run', async () => {
    const { guard: g } = await guard(
      [decided('eu-dora', 'major', [PAYMENTS], '2026-11-14T01:44:00.000Z')],
      { profile: false },
    );
    await expect(g.check(check)).resolves.toEqual({ allowed: true, reason: 'no_profile' });
  });

  it('fails open when Clockwork cannot read its data, and hands back why', async () => {
    const failure = new UpstreamUnavailable();
    const { guard: g } = await guard([], {
      port: { statusCategory: () => Promise.reject(failure), issue: () => Promise.reject(failure) },
    });
    await expect(g.check(check)).resolves.toEqual({
      allowed: true,
      reason: 'unavailable',
      error: failure,
    });
  });

  it('fails open when reading takes longer than the deadline', async () => {
    const { guard: g } = await guard([], {
      port: {
        statusCategory: () => new Promise(() => undefined),
        issue: () => Promise.reject(new Error()),
      },
      wait: () => Promise.resolve(),
    });
    await expect(g.check(check)).resolves.toMatchObject({ allowed: true, reason: 'timed_out' });
  });
});
