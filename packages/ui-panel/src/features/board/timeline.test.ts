import type { Board } from '@clockwork/shared';
import { formatDual } from '@clockwork/shared/time';
import { STATE_PRESENTATION } from '@clockwork/ui-shared';
import { awarenessFor, boardClock, BOARDS } from '@clockwork/ui-shared/testing';
import { describe, expect, it } from 'vitest';
import { byEntity, liveRows } from './model';
import {
  firstDecision,
  ghostsFrom,
  timelineModel,
  type Bar,
  type TimelineGhosts,
} from './timeline';

const DAY = 24 * 3_600_000;
const ZONE = 'Europe/Paris';

function modelOf(board: Board, ghosts: TimelineGhosts | null = null, now = boardClock(board)) {
  const rows = liveRows(board, now);
  return timelineModel({
    groups: byEntity(board, rows),
    awarenessAt: board.awareness.at,
    decidedAt: firstDecision(board),
    now,
    ghosts,
    zone: ZONE,
  });
}

const bars = (model: ReturnType<typeof timelineModel>): Bar[] =>
  model.lanes.flatMap((lane) => lane.bars);

const barOf = (model: ReturnType<typeof timelineModel>, key: string): Bar => {
  const bar = bars(model).find((candidate) => candidate.key === key);
  if (!bar) throw new Error(`no bar for ${key}`);
  return bar;
};

const DORA_INITIAL = 'northwind-payments:eu-dora:initial';
const NIS2_EARLY = 'northwind-digital:eu-nis2:early_warning';

/** The board with only `entityId`'s obligations, and one entity. */
function onlyEntity(board: Board, entityId: string): Board {
  return {
    ...board,
    entities: board.entities.filter((entity) => entity.id === entityId),
    obligations: board.obligations.filter((obligation) => obligation.entityId === entityId),
  };
}

describe('timelineModel range', () => {
  it('runs from awareness to the latest due instant', () => {
    const model = modelOf(BOARDS.decided);
    expect(model.start).toBe(Date.parse('2026-11-14T01:12:00.000Z'));
    expect(model.end).toBe(Date.parse('2026-11-17T01:12:00.000Z'));
    expect(model.endAt).toBe('2026-11-17T01:12:00.000Z');
    expect(model.columns).toBe(48);
  });

  it('is capped at 30 days, and pins a later deadline at the end, labelled later', () => {
    const model = modelOf(BOARDS.us);
    expect(model.end - model.start).toBe(30 * DAY);
    const hipaa = bars(model).filter((bar) => bar.label.startsWith('HIPAA'));
    expect(hipaa.length).toBeGreaterThan(0);
    for (const bar of hipaa) expect(bar).toMatchObject({ to: 48, later: true });
    expect(barOf(model, DORA_INITIAL).later).toBe(false);
  });

  it('keeps now in view on an incident older than 30 days, pinning past deadlines at the start', () => {
    const awareness = Date.parse(BOARDS.us.awareness.at);
    const now = awareness + 40 * DAY;
    const model = modelOf(BOARDS.us, null, now);
    expect(model.end - model.start).toBe(30 * DAY);
    expect(model.start).toBeLessThan(now);
    expect(model.end).toBeGreaterThan(now);
    expect(model.startClipped).toBe(true);
    expect(model.startAt).toBe(new Date(model.start).toISOString());
    const nowMarker = model.markers.find((m) => m.kind === 'now');
    expect(nowMarker?.column).toBeLessThan(48);
    expect(barOf(model, DORA_INITIAL)).toMatchObject({
      from: 0,
      to: 2,
      earlier: true,
      later: false,
    });
    expect(barOf(model, DORA_INITIAL).accessibleName).toMatch(/, earlier than shown$/);
  });

  it('starts at the earliest anchor while now is within the first part of the range', () => {
    const model = modelOf(BOARDS.us);
    expect(model.startClipped).toBe(false);
    expect(bars(model).every((bar) => !bar.earlier)).toBe(true);
  });

  it('keeps every bar and marker within the 48 columns, at least two columns wide', () => {
    for (const board of [BOARDS.fresh, BOARDS.decided, BOARDS.overdue, BOARDS.sec, BOARDS.us]) {
      const model = modelOf(board);
      for (const bar of bars(model)) {
        expect(bar.from).toBeGreaterThanOrEqual(0);
        expect(bar.to).toBeLessThanOrEqual(48);
        expect(bar.to - bar.from).toBeGreaterThanOrEqual(2);
      }
      for (const marker of model.markers) {
        expect(marker.column).toBeGreaterThanOrEqual(0);
        expect(marker.column).toBeLessThanOrEqual(48);
      }
    }
  });

  it('runs a bar from its anchor, the decision or awareness, to its due instant', () => {
    const model = modelOf(BOARDS.decided);
    // DORA's initial clock runs from the classification at 01:44: 32 minutes
    // into a 72-hour range is column 0; its 05:44 due is column 4 (3.02, rounded up).
    expect(barOf(model, DORA_INITIAL)).toMatchObject({ from: 0, to: 4 });
    expect(barOf(model, NIS2_EARLY)).toMatchObject({ from: 0, to: 16 });
  });

  it('stretches to now when every deadline has passed, and never ends at its start', () => {
    const now = Date.parse('2026-11-20T01:12:00.000Z');
    const model = modelOf(BOARDS.decided, null, now);
    expect(model.end).toBe(now);
    const nothing = modelOf(
      { ...BOARDS.decided, obligations: [] },
      null,
      Date.parse(BOARDS.decided.awareness.at),
    );
    expect(nothing.end).toBeGreaterThan(nothing.start);
  });

  it('starts at an anchor earlier than awareness, such as a stated event time', () => {
    const early = '2026-11-13T13:12:00.000Z';
    const board: Board = {
      ...BOARDS.decided,
      obligations: BOARDS.decided.obligations.map((obligation) =>
        obligation.key === DORA_INITIAL ? { ...obligation, startedAt: early } : obligation,
      ),
    };
    const model = modelOf(board);
    expect(model.start).toBe(Date.parse(early));
    expect(barOf(model, DORA_INITIAL).from).toBe(0);
  });
});

describe('timelineModel lanes', () => {
  it('gives each entity with obligations a lane, soonest deadline first, empty lanes last', () => {
    const model = modelOf(BOARDS.decided);
    expect(model.lanes.map((lane) => lane.entityName)).toEqual([
      'Northwind Payments Ltd',
      'Northwind Digital Services Ltd',
      // Manual obligations tie to no entity; theirs is due with NIS2's early warning.
      null,
      'Northwind Holdings Inc.',
    ]);
  });

  it('gives an obligation with no due time no bar; its entity keeps an empty lane', () => {
    const model = modelOf(BOARDS.decided);
    const keys = bars(model).map((bar) => bar.key);
    expect(keys).not.toContain('northwind-payments:eu-dora:intermediate');
    expect(model.lanes.find((lane) => lane.entityId === 'northwind-holdings')?.bars).toEqual([]);
  });

  it('keeps the list’s order between lanes with no deadline', () => {
    const undated: Board = {
      ...BOARDS.fresh,
      obligations: BOARDS.fresh.obligations.filter((obligation) => obligation.dueAt === null),
    };
    const model = modelOf(undated);
    expect(model.lanes.map((lane) => lane.bars.length)).toEqual([0, 0, 0]);
    expect(model.lanes.map((lane) => lane.entityId)).toEqual(
      byEntity(undated, liveRows(undated, boardClock(undated))).map((group) => group.id),
    );
  });

  it('has one lane for a single entity', () => {
    const model = modelOf(onlyEntity(BOARDS.decided, 'northwind-payments'));
    expect(model.lanes).toHaveLength(1);
  });

  it('orders a lane’s bars by due time', () => {
    const lane = modelOf(BOARDS.decided).lanes[0];
    const dues = (lane?.bars ?? []).map((bar) => Date.parse(bar.dueAt));
    expect(dues).toEqual(dues.toSorted((a, b) => a - b));
  });
});

describe('timelineModel markers', () => {
  it('marks awareness, the first decision and now', () => {
    const model = modelOf(BOARDS.decided);
    expect(model.markers).toEqual([
      { kind: 'awareness', column: 0, at: '2026-11-14T01:12:00.000Z' },
      { kind: 'decision', column: 0, at: '2026-11-14T01:44:00.000Z' },
      { kind: 'now', column: 2, at: '2026-11-14T04:50:00.000Z' },
    ]);
  });

  it('has no decision marker before any decision', () => {
    const model = modelOf(BOARDS.fresh);
    expect(model.markers.map((marker) => marker.kind)).toEqual(['awareness', 'now']);
  });
});

describe('timelineModel ghosts', () => {
  it('draws each changed deadline from the earliest sign to its "after" time', () => {
    const ghosts = ghostsFrom(awarenessFor(BOARDS.decided));
    expect(ghosts).not.toBeNull();
    const model = modelOf(BOARDS.decided, ghosts);
    // The range starts at the sign, 14 minutes before awareness.
    expect(model.start).toBe(Date.parse('2026-11-14T00:58:00.000Z'));
    expect(model.markers[0]).toEqual({ kind: 'sign', column: 0, at: '2026-11-14T00:58:00.000Z' });
    // NIS2's early warning runs from awareness, so its ghost runs from the sign.
    expect(barOf(model, NIS2_EARLY).ghost).toEqual({
      from: 0,
      to: 16,
      later: false,
      earlier: false,
      dueAt: '2026-11-15T00:58:00.000Z',
    });
    // A clock the review does not move has no ghost.
    expect(barOf(model, 'northwind-digital:eu-gdpr:supervisory_authority').ghost).toBeNull();
  });

  it('keeps the anchor of a clock that does not run from awareness', () => {
    // DORA's intermediate report runs from the initial notification's filing at 05:40.
    const intermediate = 'northwind-payments:eu-dora:intermediate';
    const ghosts: TimelineGhosts = {
      at: '2026-11-14T00:58:00.000Z',
      dueAt: new Map([[intermediate, '2026-11-17T05:26:00.000Z']]),
    };
    const bar = barOf(modelOf(BOARDS.submitted, ghosts), intermediate);
    expect(bar.from).toBe(2);
    expect(bar.ghost).toMatchObject({ from: 2, to: 48 });
  });

  it('pins a ghost past the range at the end', () => {
    const ghosts: TimelineGhosts = {
      at: '2026-11-14T00:58:00.000Z',
      dueAt: new Map([[NIS2_EARLY, '2027-02-01T00:00:00.000Z']]),
    };
    expect(barOf(modelOf(BOARDS.decided, ghosts), NIS2_EARLY).ghost).toMatchObject({
      to: 48,
      later: true,
    });
  });

  it('come only from an earlier credible sign with a changed deadline', () => {
    expect(ghostsFrom(null)).toBeNull();
    expect(ghostsFrom(awarenessFor(BOARDS.decided, 'consistent'))).toBeNull();
    const undated = awarenessFor(BOARDS.decided);
    expect(
      ghostsFrom({
        ...undated,
        effects: undated.effects.map((effect) => ({ ...effect, dueAfter: null })),
      }),
    ).toBeNull();
    expect(ghostsFrom({ ...undated, earliest: null })).toBeNull();
    expect(ghostsFrom(awarenessFor(BOARDS.decided))?.dueAt.get(NIS2_EARLY)).toBe(
      '2026-11-15T00:58:00.000Z',
    );
  });
});

describe('timelineModel accessible names', () => {
  it('name the regime, notice, entity, due time in both zones and the state', () => {
    const bar = barOf(modelOf(BOARDS.decided), DORA_INITIAL);
    expect(bar.accessibleName).toBe(
      `DORA · Initial notification, Northwind Payments Ltd, due ${formatDual('2026-11-14T05:44:00.000Z', ZONE)}, ${STATE_PRESENTATION.due_soon.label}`,
    );
    expect(bar.state).toBe('due_soon');
  });

  it('say when a deadline is owed only if notifiable, has no entity, or is later', () => {
    const fresh = barOf(modelOf(BOARDS.fresh), DORA_INITIAL);
    expect(fresh.accessibleName).toContain(' if notifiable, ');
    const manual = bars(modelOf(BOARDS.decided)).find((bar) => bar.label.startsWith('Manual'));
    expect(manual?.accessibleName).toContain(', Not tied to an entity, ');
    const hipaa = bars(modelOf(BOARDS.us)).find((bar) => bar.later);
    expect(hipaa?.accessibleName).toMatch(/, later than shown$/);
  });
});

describe('firstDecision', () => {
  it('is the earliest decision on the board, or null', () => {
    expect(firstDecision(BOARDS.decided)).toBe('2026-11-14T01:44:00.000Z');
    expect(firstDecision(BOARDS.fresh)).toBeNull();
  });
});
