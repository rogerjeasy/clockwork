import { describe, expect, it } from 'vitest';
import { jqlDocument, type JqlObligation } from './jql';

function obligation(
  shortName: string,
  state: JqlObligation['state'],
  dueAt: string | null = null,
  extra: Partial<JqlObligation> = {},
): JqlObligation {
  return {
    regime: { id: shortName.toLowerCase(), version: '1', name: shortName, shortName },
    state,
    timing: dueAt === null ? null : 'running',
    dueAt,
    source: { kind: 'rule' },
    ...extra,
  };
}

describe('jqlDocument (ADR-46)', () => {
  it('says none for an incident that starts no obligation', () => {
    expect(jqlDocument([])).toEqual({ schemaVersion: 1, state: 'none', regimes: [], open: 0 });
  });

  it('says all_filed once every obligation is submitted or not required', () => {
    expect(
      jqlDocument([obligation('DORA', 'submitted'), obligation('GDPR', 'not_required')]),
    ).toEqual({ schemaVersion: 1, state: 'all_filed', regimes: ['DORA', 'GDPR'], open: 0 });
  });

  it('takes the most urgent open state, in the summary strip order', () => {
    const document = jqlDocument([
      obligation('NIS2', 'running', '2026-11-15T01:12:00.000Z'),
      obligation('DORA', 'due_soon', '2026-11-14T05:44:00.000Z'),
      obligation('GDPR', 'needs_decision', '2026-11-17T01:12:00.000Z'),
      obligation('DORA', 'submitted'),
    ]);
    expect(document.state).toBe('needs_decision');
    expect(document.open).toBe(3);
  });

  it('says overdue whatever else is open', () => {
    const document = jqlDocument([
      obligation('GDPR', 'needs_decision'),
      obligation('DORA', 'overdue', '2026-11-14T05:44:00.000Z'),
      obligation('NIS2', 'not_started'),
    ]);
    expect(document.state).toBe('overdue');
  });

  it('names the earliest open due time, to the second, in a form Jira indexes as a date', () => {
    const document = jqlDocument([
      obligation('NIS2', 'running', '2026-11-15T01:12:30.250Z'),
      obligation('DORA', 'overdue', '2026-11-14T05:44:00.000Z'),
      // Filed early: its deadline no longer counts.
      obligation('GDPR', 'submitted', '2026-11-14T02:00:00.000Z', { timing: null }),
    ]);
    expect(document.nextDue).toBe('2026-11-14T05:44:00Z');
    expect(jqlDocument([obligation('NIS2', 'running', '2026-11-15T01:12:30.250Z')]).nextDue).toBe(
      '2026-11-15T01:12:30Z',
    );
  });

  it('leaves out a due time no clock counts toward: paused, or not started', () => {
    const document = jqlDocument([
      obligation('DORA', 'paused', '2026-11-14T05:44:00.000Z', { timing: null }),
      obligation('DORA', 'not_started'),
    ]);
    expect(document).toEqual({ schemaVersion: 1, state: 'paused', regimes: ['DORA'], open: 2 });
  });

  it('lists each regime once, sorted, and no manual obligation as a regime', () => {
    const document = jqlDocument([
      obligation('SEC 8-K', 'running', '2026-11-18T00:00:00.000Z'),
      obligation('DORA', 'running', '2026-11-14T05:44:00.000Z'),
      obligation('DORA', 'not_started'),
      obligation('Manual', 'running', '2026-11-16T00:00:00.000Z', {
        source: { kind: 'manual', createdBy: 'acc-ana', createdAt: '2026-11-14T02:00:00.000Z' },
      }),
    ]);
    expect(document.regimes).toEqual(['DORA', 'SEC 8-K']);
    expect(document.open).toBe(4);
  });

  it('gives equal boards equal documents, whatever their order', () => {
    const a = obligation('DORA', 'running', '2026-11-14T05:44:00.000Z');
    const b = obligation('GDPR', 'due_soon', '2026-11-17T01:12:00.000Z');
    expect(JSON.stringify(jqlDocument([a, b]))).toBe(JSON.stringify(jqlDocument([b, a])));
  });
});
