import { describe, expect, it, vi } from 'vitest';
import type { TrackedIncident } from '../../ports/jira';
import { createMemoryIncidentStore } from '../../testing/fakes';
import { trackedIncidents } from './trackedIncidents';

const NOW = '2026-11-14T04:50:00.000Z';
const incident = (id: number, createdAt = '2026-11-01T09:00:00.000Z'): TrackedIncident => ({
  id: String(id),
  key: `INC-${String(id)}`,
  summary: `Incident ${String(id)}`,
  projectKey: 'INC',
  projectName: 'Incidents',
  createdAt,
  assignee: null,
});

function setup(recent: readonly TrackedIncident[], older: readonly TrackedIncident[] = []) {
  const incidents = createMemoryIncidentStore();
  const search = {
    recentIncidents: vi.fn(() => Promise.resolve(recent)),
    // Jira answers in its own order, not the order asked.
    incidentsByIds: vi.fn((ids: readonly string[]) =>
      Promise.resolve(older.filter((o) => ids.includes(o.id)).toReversed()),
    ),
  };
  let minute = 0;
  const touch = (issueId: string) => {
    minute += 1;
    const at = `2026-11-14T04:${String(minute).padStart(2, '0')}:00.000Z`;
    return incidents.append({
      issueId,
      issueKey: `INC-${issueId}`,
      expectedHead: null,
      idempotencyKey: `k-${issueId}-${String(minute)}`,
      requestHash: 'r',
      change: { kind: 'impact_services', services: [], reason: null, by: 'a', at },
      actor: 'a',
      at,
    });
  };
  return { deps: { search, incidents }, search, touch };
}

const LIMITS = { recentLimit: 500, activeLimit: 500 };

describe('trackedIncidents (ARCHITECTURE.md §12)', () => {
  it('looks back 90 days for created incidents and 180 days for activity', async () => {
    const { deps, search } = setup([incident(1)]);
    await trackedIncidents(deps, { now: NOW, ...LIMITS });
    expect(search.recentIncidents).toHaveBeenCalledWith('2026-08-16T04:50:00.000Z', 500, undefined);
  });

  it('adds older incidents with recent activity, each once, most recently active first', async () => {
    const { deps, search, touch } = setup([incident(1)], [incident(7), incident(8)]);
    await touch('1');
    await touch('7');
    await touch('8');
    const found = await trackedIncidents(deps, { now: NOW, ...LIMITS });
    expect(found.recent.map((i) => i.id)).toEqual(['1']);
    expect(found.older.map((i) => i.id)).toEqual(['8', '7']);
    expect(search.incidentsByIds).toHaveBeenCalledWith(['8', '7'], undefined);
    expect(found).toMatchObject({ recentCapped: false, activeCapped: false });
  });

  it('leaves out an active incident Jira does not return, such as one the caller cannot see', async () => {
    const { deps, touch } = setup([], [incident(7)]);
    await touch('7');
    await touch('9');
    const found = await trackedIncidents(deps, { now: NOW, ...LIMITS });
    expect(found.older.map((i) => i.id)).toEqual(['7']);
  });

  it('searches one project when asked', async () => {
    const { deps, search, touch } = setup([], [incident(7)]);
    await touch('7');
    await trackedIncidents(deps, { now: NOW, ...LIMITS, projectKey: 'INC' });
    expect(search.recentIncidents).toHaveBeenCalledWith(expect.any(String), 500, 'INC');
    expect(search.incidentsByIds).toHaveBeenCalledWith(['7'], 'INC');
  });

  it('says which list reached its limit', async () => {
    const { deps, touch } = setup([incident(1), incident(2)], [incident(7)]);
    await touch('7');
    const found = await trackedIncidents(deps, { now: NOW, recentLimit: 2, activeLimit: 1 });
    expect(found).toMatchObject({ recentCapped: true, activeCapped: true });
  });

  it('does not search for older incidents when none had activity', async () => {
    const { deps, search } = setup([incident(1)]);
    await trackedIncidents(deps, { now: NOW, ...LIMITS });
    expect(search.incidentsByIds).not.toHaveBeenCalled();
  });
});
