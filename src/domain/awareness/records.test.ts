import { describe, expect, it } from 'vitest';
import { allows, type AccessFacts } from '../access/policy';
import { foldChanges, type RecordChange } from '../evidence/changes';
import { BUILTIN_REGIMES } from '../rules/builtin';
import { timelineEntry } from '../evidence/timeline';
import { loadStory, storyDescription, storyIncident } from '../seed/story';
import story from '../../../rules/demo/northwind-incidents.json';
import type { AwarenessStatement } from './statement';

// F13 as the rest of the domain sees it: the event, the record it folds into,
// how the evidence words it, who may record it, and the demo's responder note.

const AT = '2026-11-14T01:12:00.000Z';
const STATEMENT: AwarenessStatement = {
  id: 's1',
  outcome: 'corrected',
  at: '2026-11-14T00:58:00.000Z',
  previousAt: AT,
  recordedAt: '2026-11-14T02:00:00.000Z',
  recordedBy: 'acc-t',
  reason: 'Maya was paged before the ticket.',
  signals: [
    {
      id: 'comment:1:0',
      kind: 'stated.time',
      source: 'comment',
      at: '2026-11-14T00:58:00.000Z',
      link: null,
    },
  ],
  seenSignalIds: ['comment:1:0'],
  unavailableSources: ['alert'],
  signalsHash: 'c'.repeat(64),
};

const facts = (roles: AccessFacts['roles'], canEditIssues = false): AccessFacts => ({
  roles,
  jiraAdmin: false,
  canEditIssues,
});

describe('awareness in the records', () => {
  it('keeps the latest statement', () => {
    const kept: AwarenessStatement = { ...STATEMENT, id: 's2', outcome: 'kept', at: STATEMENT.at };
    const changes: RecordChange[] = [
      { kind: 'awareness', statement: STATEMENT },
      { kind: 'awareness', statement: kept },
    ];
    expect(foldChanges(changes).awareness).toEqual(kept);
  });

  it('words a correction with the previous time, and a kept one without', () => {
    const entry = (statement: AwarenessStatement) =>
      timelineEntry(
        {
          seq: 4,
          issueKey: 'INC-412',
          type: 'awareness.stated',
          payload: { kind: 'awareness', statement },
          actor: 'acc-t',
          at: statement.recordedAt,
          prevHash: 'b'.repeat(64),
          hash: 'a'.repeat(64),
          change: { kind: 'awareness', statement },
        },
        { regimes: BUILTIN_REGIMES, obligationTitle: (key) => key, entityName: (id) => id },
      );
    const corrected = entry(STATEMENT);
    expect(corrected.title).toBe('Awareness corrected');
    expect(corrected.category).toBe('clock');
    expect(corrected.details).toEqual([
      { kind: 'instant', label: 'Awareness', at: STATEMENT.at },
      { kind: 'instant', label: 'Was', at: AT },
      { kind: 'text', label: 'Reason', text: STATEMENT.reason },
      { kind: 'text', label: 'Signs cited', text: 'stated.time 2026-11-14T00:58:00.000Z' },
      { kind: 'text', label: 'Sources not readable then', text: 'alert' },
      { kind: 'hash', label: 'Signs hash', hash: STATEMENT.signalsHash },
    ]);
    const kept = entry({ ...STATEMENT, outcome: 'kept', signals: [], unavailableSources: [] });
    expect(kept.title).toBe('Awareness kept after review');
    expect(kept.details.map((detail) => detail.label)).toEqual([
      'Awareness',
      'Reason',
      'Signs hash',
    ]);
  });
});

describe('who may record awareness', () => {
  it('lets anyone who may edit the incident, or a Compliance Owner, record it', () => {
    expect(allows('awareness.record', facts([], true))).toBe(true);
    expect(allows('awareness.record', facts(['compliance']))).toBe(true);
    expect(allows('awareness.record', facts(['legal']))).toBe(false);
  });

  it('leaves correcting it after a decision to the Compliance Owner', () => {
    expect(allows('awareness.correct', facts(['compliance']))).toBe(true);
    expect(allows('awareness.correct', facts(['legal', 'dpo'], true))).toBe(false);
  });
});

describe('the demo responder note (F13)', () => {
  it('times the page before the ticket, both in UTC', () => {
    const live = storyIncident(loadStory(story), 'live');
    const text = storyDescription(live, '2026-11-14T01:12:40.000Z');
    expect(text).toContain('paged by the auth-gateway error-rate alert at 00:58 UTC');
    expect(text).toContain('this ticket was raised at 01:12 UTC');
  });

  it('leaves a description without a note as it is', () => {
    const minor = storyIncident(loadStory(story), 'history_minor');
    expect(storyDescription(minor, AT)).toBe(minor.description.join('\n\n'));
  });
});
