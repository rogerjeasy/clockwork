import { WALLS } from '@clockwork/ui-shared/testing';
import { describe, expect, it } from 'vitest';
import {
  approvalRows,
  awaitingApproval,
  countViews,
  filterRows,
  inView,
  incidentClock,
  incidentSummaries,
  wallRows,
  type WallRow,
} from './model';

// The fixtures are evaluated at 04:50 UTC on 14 Nov 2026.
const NOW = Date.UTC(2026, 10, 14, 4, 50);
const rows = wallRows(WALLS.demo, NOW);
const describeRow = (row: WallRow) =>
  row.kind === 'decision'
    ? `${row.incident.issueKey} decision ${row.state} [${row.regimes.join(', ')}]`
    : `${row.incident.issueKey} ${row.obligation.regime.shortName} ${row.obligation.label} ${row.state}`;

describe('wallRows (F4.4 D3)', () => {
  it('collapses an incident’s undecided obligations into one decision row', () => {
    const decisions = rows.filter((row) => row.kind === 'decision');
    expect(decisions.map(describeRow)).toEqual([
      'INC-301 decision overdue [DORA, GDPR, NIS2, SEC, UK GDPR]',
      'INC-420 decision needs_decision [DORA, GDPR, NIS2, SEC, UK GDPR]',
    ]);
  });

  it('gives a decision row the earliest provisional deadline', () => {
    const fresh = rows.find(
      (row) => row.kind === 'decision' && row.incident.issueKey === 'INC-420',
    );
    // DORA's 24 h backstop and NIS2's early warning both land 24 h after awareness.
    expect(fresh?.dueAt).toBe('2026-11-15T03:55:00.000Z');
  });

  it('orders rows as the board does: overdue, decisions needed, then by due time', () => {
    expect(rows.slice(0, 4).map(describeRow)).toEqual([
      // Both missed; the longer-missed deadline first.
      'INC-301 decision overdue [DORA, GDPR, NIS2, SEC, UK GDPR]',
      'INC-398 DORA Initial notification overdue',
      'INC-420 decision needs_decision [DORA, GDPR, NIS2, SEC, UK GDPR]',
      'INC-412 DORA Initial notification due_soon',
    ]);
  });

  it('moves states with time: an hour later, the DORA deadline is overdue', () => {
    const later = wallRows(WALLS.demo, NOW + 60 * 60_000);
    const dora = later.find(
      (row) =>
        row.kind === 'obligation' &&
        row.obligation.key.endsWith('eu-dora:initial') &&
        row.incident.issueKey === 'INC-412',
    );
    expect(dora?.state).toBe('overdue');
  });
});

describe('views (F4.4 D2)', () => {
  it('needs attention: overdue, due soon and decisions needed', () => {
    expect(rows.filter((row) => inView(row, 'attention', NOW)).map(describeRow)).toEqual([
      // Both missed; the longer-missed deadline first.
      'INC-301 decision overdue [DORA, GDPR, NIS2, SEC, UK GDPR]',
      'INC-398 DORA Initial notification overdue',
      'INC-420 decision needs_decision [DORA, GDPR, NIS2, SEC, UK GDPR]',
      'INC-412 DORA Initial notification due_soon',
    ]);
  });

  it('due in 24 h: deadlines still to come within a day', () => {
    expect(rows.filter((row) => inView(row, 'due24h', NOW)).map(describeRow)).toEqual([
      'INC-420 decision needs_decision [DORA, GDPR, NIS2, SEC, UK GDPR]',
      'INC-412 DORA Initial notification due_soon',
      'INC-412 NIS2 Early warning running',
    ]);
  });

  it('leaves out of Needs attention an undecided regime with no clock running yet', () => {
    const [fresh] = WALLS.demo.incidents.filter((i) => i.issueKey === 'INC-420');
    if (!fresh) throw new Error('INC-420 is in the fixture');
    // SEC's clock starts at the materiality determination, so nothing runs before it.
    const secOnly = {
      ...WALLS.demo,
      incidents: [
        { ...fresh, obligations: fresh.obligations.filter((o) => o.regime.id === 'us-sec-8k') },
      ],
    };
    const [row] = wallRows(secOnly, NOW);
    expect(row).toMatchObject({ kind: 'decision', state: 'needs_decision', dueAt: null });
    expect(row && inView(row, 'attention', NOW)).toBe(false);
    expect(row && inView(row, 'undecided', NOW)).toBe(true);
  });

  it('awaiting decision: the decision rows only', () => {
    expect(rows.filter((row) => inView(row, 'undecided', NOW))).toHaveLength(2);
  });

  it('awaiting approval: notices saved and still missing an approval, decided or not (F6.2 R6)', () => {
    const awaiting = approvalRows(WALLS.demo, NOW);
    expect(awaiting.map(describeRow)).toEqual([
      'INC-420 DORA Initial notification needs_decision',
      'INC-412 DORA Initial notification due_soon',
    ]);
    expect(awaiting.every((row) => inView(row, 'approval', NOW))).toBe(true);
  });

  it('counts every view at once', () => {
    expect(countViews(rows, NOW, approvalRows(WALLS.demo, NOW))).toEqual({
      attention: 4,
      due24h: 3,
      undecided: 2,
      approval: 2,
      all: rows.length,
    });
  });
});

describe('filterRows', () => {
  it('keeps one regime, including decision rows that wait on it', () => {
    const nis2 = filterRows(rows, {
      regimeId: 'eu-nis2',
      projectKey: null,
      mine: null,
      drills: false,
    });
    expect(
      nis2.every((row) =>
        row.kind === 'decision'
          ? row.regimeIds.includes('eu-nis2')
          : row.obligation.regime.id === 'eu-nis2',
      ),
    ).toBe(true);
    expect(nis2.filter((row) => row.kind === 'decision')).toHaveLength(2);
  });

  it('keeps what I own or decided', () => {
    const mine = filterRows(rows, {
      regimeId: null,
      projectKey: null,
      mine: 'acc-daniel',
      drills: false,
    });
    expect(mine.map(describeRow)).toEqual([
      'INC-412 GDPR Supervisory authority notification running',
      'INC-412 GDPR Supervisory authority notification running',
    ]);
  });

  it('keeps one project', () => {
    expect(
      filterRows(rows, { regimeId: null, projectKey: 'OPS', mine: null, drills: false }),
    ).toEqual([]);
  });
});

describe('incidentSummaries (S9)', () => {
  it('sums up each incident: decisions, open count, next deadline and worst state', () => {
    const summaries = incidentSummaries(wallRows(WALLS.project, NOW));
    expect(
      summaries.map((s) => [s.incident.issueKey, s.worst, s.open, s.next?.dueAt ?? null]),
    ).toEqual([
      // Undecided incidents have no decided obligation open yet; their decision row says so.
      ['INC-301', 'overdue', 0, '2026-10-21T10:00:00.000Z'],
      ['INC-398', 'overdue', 3, '2026-11-11T13:10:00.000Z'],
      ['INC-420', 'needs_decision', 0, '2026-11-15T03:55:00.000Z'],
      ['INC-412', 'due_soon', 9, '2026-11-14T05:44:00.000Z'],
    ]);
    // Every decision, negative ones included, in regime order.
    expect(
      summaries
        .find((s) => s.incident.issueKey === 'INC-398')
        ?.decided.map((d) => [d.regime, d.outcome]),
    ).toEqual([
      ['DORA', 'Major ICT-related incident'],
      ['GDPR', 'Unlikely to result in a risk to individuals'],
      ['NIS2', 'Not a significant incident'],
      ['SEC', 'Not material'],
      ['UK GDPR', 'Unlikely to result in a risk to individuals'],
    ]);
  });
});

describe('awaitingApproval (F6.2 R6)', () => {
  const obligationOf = (key: string) => {
    const row = rows.find(
      (r) =>
        r.kind === 'obligation' && r.incident.issueKey === 'INC-412' && r.obligation.key === key,
    );
    if (row?.kind !== 'obligation') throw new Error(`no row for ${key}`);
    return row.obligation;
  };

  it('names the saved version and the roles still to approve it', () => {
    expect(awaitingApproval(obligationOf('northwind-payments:eu-dora:initial'))).toEqual({
      version: 2,
      roles: ['legal'],
    });
  });

  it('is null once approved, before anything is saved, or with no approval required', () => {
    expect(awaitingApproval(obligationOf('northwind-digital:eu-nis2:early_warning'))).toBeNull();
    expect(
      awaitingApproval(obligationOf('northwind-payments:eu-gdpr:supervisory_authority')),
    ).toBeNull();
  });
});

describe('drills on the wall (F10, ADR-39)', () => {
  const withDrill = wallRows(WALLS.withDrill, NOW);
  const real = { regimeId: null, projectKey: null, mine: null, drills: false };

  it('keeps drills out of every view unless asked for, and shows only drills when asked', () => {
    expect(filterRows(withDrill, real).map(describeRow)).toEqual(rows.map(describeRow));
    const drills = filterRows(withDrill, { ...real, drills: true });
    expect(drills.length).toBeGreaterThan(0);
    expect(drills.every((row) => row.incident.issueKey === 'INC-900')).toBe(true);
  });

  it('reads a drill’s clocks at its virtual time', () => {
    const drill = WALLS.withDrill.incidents.find((i) => i.issueKey === 'INC-900');
    expect(drill && new Date(incidentClock(drill, NOW)).toISOString()).toBe(
      '2026-11-15T00:30:00.000Z',
    );
    const incident = WALLS.withDrill.incidents.find((i) => i.issueKey === 'INC-412');
    expect(incident && incidentClock(incident, NOW)).toBe(NOW);
    // 20 virtual hours into DORA's 24 h backstop: due within the day, on the drill's clock.
    const [row] = filterRows(withDrill, { ...real, drills: true });
    expect(row && inView(row, 'due24h', NOW)).toBe(true);
  });
});
