import { describe, expect, it, vi } from 'vitest';
import { canonicalJson } from '../../domain/evidence/chain';
import type { JqlDocument } from '../../domain/obligations/jql';
import type { RecordChange } from '../../domain/evidence/changes';
import { BUILTIN_REGIMES, DEMO_PROFILE } from '../../domain/rules/builtin';
import { UpstreamUnavailable } from '../../platform/errors';
import type { IssuePropertyWriter } from '../../ports/issueProperty';
import type { JiraIssue } from '../../ports/jira';
import { createMemoryIncidentStore, createMemoryProfileStore, fakeJira } from '../../testing/fakes';
import { createJqlSync } from './jqlSync';

const ISSUE: JiraIssue = {
  id: '10042',
  key: 'INC-412',
  projectKey: 'INC',
  createdAt: '2026-11-14T01:12:00.000Z',
};
const major: RecordChange = {
  kind: 'decision',
  decision: {
    id: 'd1',
    regimeId: 'eu-dora',
    entityIds: ['northwind-payments'],
    kind: 'classification',
    outcome: 'major',
    decidedAt: '2026-11-14T01:44:00.000Z',
    decidedBy: 'acc-tomasz',
  },
  rationale: 'Payments down for all customers',
};
const drillStarted: RecordChange = {
  kind: 'drill_started',
  drill: {
    id: 'drill-1',
    scenario: 'dora-payments-outage',
    compression: 60,
    startedAt: '2026-11-14T01:00:00.000Z',
    stopsBy: '2026-11-14T02:30:00.000Z',
    entityIds: ['northwind-payments'],
    by: 'acc-maya',
  },
};

function setup(
  options: { issue?: JiraIssue; profile?: boolean; writer?: IssuePropertyWriter } = {},
) {
  let now = '2026-11-14T02:00:00.000Z';
  const store = createMemoryIncidentStore();
  const written: { issueId: string; document: JqlDocument }[] = [];
  const writer: IssuePropertyWriter = options.writer ?? {
    writeState: vi.fn((issueId: string, document: JqlDocument) => {
      written.push({ issueId, document });
      return Promise.resolve();
    }),
  };
  const jira = fakeJira(options.issue ?? ISSUE);
  const getIssue = vi.spyOn(jira, 'getIssue');
  const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
  const jql = createJqlSync({
    incidents: store,
    profiles: createMemoryProfileStore(options.profile === false ? null : DEMO_PROFILE),
    jira,
    writer,
    regimes: BUILTIN_REGIMES,
    now: () => now,
    logger,
  });
  const append = (change: RecordChange, key: string) =>
    store.append({
      issueId: ISSUE.id,
      issueKey: ISSUE.key,
      expectedHead: null,
      idempotencyKey: key,
      requestHash: key,
      change,
      actor: 'acc-tomasz',
      at: now,
    });
  return {
    jql,
    written,
    getIssue,
    logger,
    append,
    at: (instant: string) => {
      now = instant;
    },
  };
}

describe('JqlSync.incidentChanged (ADR-48)', () => {
  it('writes the state the board shows, as the incident property', async () => {
    const { jql, written, append } = setup();
    await append(major, 'k1');
    await expect(jql.incidentChanged(ISSUE.id, ISSUE.key)).resolves.toBe('written');
    expect(written).toHaveLength(1);
    expect(written[0]?.issueId).toBe(ISSUE.id);
    expect(written[0]?.document).toMatchObject({
      schemaVersion: 1,
      state: 'needs_decision',
      // DORA's initial notification: four hours from the major classification.
      nextDue: '2026-11-14T05:44:00Z',
    });
    expect(written[0]?.document.regimes).toContain('DORA');
  });

  it('writes after every change, so a copy someone overwrote is repaired at once', async () => {
    const { jql, written, append } = setup();
    await append(major, 'k1');
    await jql.incidentChanged(ISSUE.id, ISSUE.key);
    await expect(jql.incidentChanged(ISSUE.id, ISSUE.key)).resolves.toBe('written');
    expect(written).toHaveLength(2);
  });

  it('leaves a drill alone: its clocks run on virtual time (ADR-39)', async () => {
    const stamped = setup({ issue: { ...ISSUE, drillId: 'drill-1' } });
    await expect(stamped.jql.incidentChanged(ISSUE.id, ISSUE.key)).resolves.toBe('skipped');
    const started = setup();
    await started.append(drillStarted, 'k1');
    await expect(started.jql.incidentChanged(ISSUE.id, ISSUE.key)).resolves.toBe('skipped');
    expect([...stamped.written, ...started.written]).toEqual([]);
  });

  it('writes nothing before an entity profile exists, since no clock can run', async () => {
    const { jql, written } = setup({ profile: false });
    await expect(jql.incidentChanged(ISSUE.id, ISSUE.key)).resolves.toBe('skipped');
    expect(written).toEqual([]);
  });

  it('never fails its caller: a refused write is logged and tried again next time', async () => {
    const writeState = vi
      .fn<IssuePropertyWriter['writeState']>()
      .mockRejectedValueOnce(new UpstreamUnavailable())
      .mockResolvedValue();
    const { jql, logger, append } = setup({ writer: { writeState } });
    await append(major, 'k1');
    await expect(jql.incidentChanged(ISSUE.id, ISSUE.key)).resolves.toBe('failed');
    expect(logger.warn).toHaveBeenCalledWith(
      'jql.write_failed',
      expect.objectContaining({ component: 'jql', issueKey: ISSUE.key, outcome: 'unwritten' }),
    );
    await expect(jql.incidentChanged(ISSUE.id, ISSUE.key)).resolves.toBe('written');
  });
});

describe('JqlSync.tracked (ADR-48)', () => {
  it('uses the issue and profile the tick already read', async () => {
    const { jql, written, getIssue, append } = setup();
    await append(major, 'k1');
    await expect(jql.tracked(ISSUE, DEMO_PROFILE)).resolves.toBe('written');
    expect(getIssue).not.toHaveBeenCalled();
    expect(written[0]?.document.state).toBe('needs_decision');
  });

  it('writes nothing while Jira already holds the document', async () => {
    const { jql, written, append } = setup();
    await append(major, 'k1');
    await jql.tracked(ISSUE, DEMO_PROFILE);
    const held = { ...ISSUE, jqlStateJson: canonicalJson(written[0]?.document) };
    await expect(jql.tracked(held, DEMO_PROFILE)).resolves.toBe('unchanged');
    expect(written).toHaveLength(1);
  });

  it('rewrites a property someone overwrote, at the next tick', async () => {
    const { jql, written, append } = setup();
    await append(major, 'k1');
    await jql.tracked(ISSUE, DEMO_PROFILE);
    const document = written[0]?.document;
    const tampered = { ...ISSUE, jqlStateJson: canonicalJson({ ...document, state: 'all_filed' }) };
    await expect(jql.tracked(tampered, DEMO_PROFILE)).resolves.toBe('written');
    expect(written[1]?.document).toEqual(document);
  });

  it('writes again once time moves the state on', async () => {
    const { jql, written, append, at } = setup();
    await append(major, 'k1');
    await jql.tracked(ISSUE, DEMO_PROFILE);
    const held = { ...ISSUE, jqlStateJson: canonicalJson(written[0]?.document) };
    at('2026-11-14T06:00:00.000Z');
    await expect(jql.tracked(held, DEMO_PROFILE)).resolves.toBe('written');
    expect(written.at(-1)?.document.state).toBe('overdue');
  });

  it('leaves a drill alone, by its stamp or by its chain', async () => {
    const { jql, written, append } = setup();
    await expect(jql.tracked({ ...ISSUE, drillId: 'drill-1' }, DEMO_PROFILE)).resolves.toBe(
      'skipped',
    );
    await append(drillStarted, 'k1');
    await expect(jql.tracked(ISSUE, DEMO_PROFILE)).resolves.toBe('skipped');
    expect(written).toEqual([]);
  });
});
