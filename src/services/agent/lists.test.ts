import type { Board, BoardObligation, WallIncident, WallView } from '@clockwork/shared';
import { describe, expect, it } from 'vitest';
import { BUILTIN_REGIMES } from '../../domain/rules/builtin';
import { agentSetup } from '../../testing/agentFixtures';
import { DORA, ISSUE, NOW } from '../../testing/draftFixtures';
import { listObligations } from './lists';
import { agentObligation, boardNaming, obligationsNextAction } from './obligations';
import { createPresenter } from './present';

const TOMASZ = 'acc-tomasz';
const presenter = () =>
  createPresenter(
    { timeZone: () => Promise.resolve('UTC'), siteUrl: () => Promise.resolve(null) },
    NOW,
  );

async function views() {
  const { wall, clocks } = await agentSetup();
  const [shown, board] = await Promise.all([wall.get(null), clocks.getBoard(ISSUE.key, TOMASZ)]);
  const [incident] = shown.incidents;
  if (!incident) throw new Error('the wall shows INC-412');
  return { shown, board, incident };
}

function lists(wall: WallView, board?: Board) {
  return listObligations(
    {
      clocks: { getBoard: () => (board ? Promise.resolve(board) : Promise.reject(new Error())) },
      wall: { get: () => Promise.resolve(wall) },
      regimes: BUILTIN_REGIMES,
    },
    presenter,
  );
}

const copy = (incident: WallIncident, n: number, changes: Partial<WallIncident> = {}) => ({
  ...incident,
  issueKey: `INC-${String(1000 + n)}`,
  ...changes,
});

describe('listObligations across incidents', () => {
  it('keeps every overdue and due-soon obligation when it caps the list', async () => {
    const { shown, incident } = await views();
    const open = incident.obligations.filter((o) => o.state !== 'submitted');
    const eight = Array.from({ length: 8 }, (_, n) => ({
      ...(open[n % open.length] ?? open[0]),
      key: `manual:o${String(n)}`,
      state: 'needs_decision' as const,
    })) as WallIncident['obligations'];
    const [first, second, ...rest] = eight;
    if (!first || !second) throw new Error('eight obligations');
    const late: WallIncident['obligations'] = [
      { ...first, state: 'overdue', dueAt: '2026-11-14T03:00:00.000Z' },
      { ...second, state: 'due_soon', dueAt: '2026-11-14T05:00:00.000Z' },
      ...rest,
    ];
    const many: WallView = {
      ...shown,
      truncated: false,
      degraded: ['people'],
      incidents: Array.from({ length: 40 }, (_, n) =>
        copy(incident, n, { obligations: n === 39 ? late : eight }),
      ),
    };
    const answer = await lists(many).listObligations(TOMASZ, null);
    const listed = answer.incidents.flatMap((i) => i.obligations);
    // Never more obligations than one answer carries, however many incidents are open.
    expect(listed).toHaveLength(200);
    expect(answer.incidents.every((i) => i.obligations.length > 0)).toBe(true);
    expect(answer.incidents[0]?.incident.key).toBe('INC-1039');
    expect(listed.map((o) => o.id)).toEqual(
      expect.arrayContaining(['INC-1039/manual:o0', 'INC-1039/manual:o1']),
    );
    expect(answer.truncated).toBe(true);
    expect(answer.omitted).toEqual({
      incidents: 40 - answer.incidents.length,
      obligations: 320 - 200,
    });
    expect(answer.notes).toEqual([
      `The ${String(answer.incidents.length)} most urgent incidents are listed with 200 open obligations; 120 more obligations, on ${String(40 - answer.incidents.length)} incidents not listed and on those listed, are on the Obligations page.`,
      'Names could not be read, so owners are shown by role only.',
      'Clockwork could not read the site’s address, so there are no links.',
    ]);
  });

  it('lists at most 50 incidents', async () => {
    const { shown, incident } = await views();
    const one = incident.obligations.slice(0, 1);
    const many: WallView = {
      ...shown,
      incidents: Array.from({ length: 60 }, (_, n) => copy(incident, n, { obligations: one })),
    };
    const answer = await lists(many).listObligations(TOMASZ, null);
    expect(answer.incidents).toHaveLength(50);
    expect(answer).toMatchObject({ truncated: true, omitted: { incidents: 10, obligations: 10 } });
  });

  it('lists real incidents before drills, and leaves out those with nothing open', async () => {
    const { shown, incident } = await views();
    const closed = incident.obligations.map((o) => ({ ...o, state: 'submitted' as const }));
    const answer = await lists({
      ...shown,
      incidents: [
        copy(incident, 0, {
          drill: {
            id: 'drill-1',
            scenarioTitle: 'DORA payments outage',
            startedAt: '2026-11-14T01:00:00.000Z',
            compression: 60,
            stopsAt: '2026-11-14T02:30:00.000Z',
            ended: false,
          },
        }),
        copy(incident, 1, { obligations: closed }),
        copy(incident, 2),
      ],
    }).listObligations(TOMASZ, null);
    expect(answer.incidents.map((i) => [i.incident.key, i.incident.drill])).toEqual([
      ['INC-1002', false],
      ['INC-1000', true],
    ]);
    expect(answer).toMatchObject({ truncated: false, omitted: { incidents: 0, obligations: 0 } });
  });

  it('has nothing to do when no incident is open', async () => {
    const { shown } = await views();
    const answer = await lists({ ...shown, incidents: [] }).listObligations(TOMASZ, null);
    expect(answer.incidents).toEqual([]);
    expect(answer.nextAction?.action).toMatch(/^Nothing is open/);
  });
});

describe('listObligations for one incident', () => {
  it('notes a regulator the profile does not name yet', async () => {
    const { shown, board } = await views();
    const unnamed: Board = {
      ...board,
      degraded: ['people'],
      obligations: board.obligations.map((o) =>
        o.key === DORA
          ? { ...o, counterpart: { kind: 'missing_regulator', regulator: 'dora' } }
          : o,
      ),
    };
    const answer = await lists(shown, unnamed).listObligations(TOMASZ, ISSUE);
    expect(answer.notes).toEqual([
      'Names could not be read, so owners are shown by role only.',
      'The entity profile does not name the regulator "dora" yet.',
      'Clockwork could not read the site’s address, so there are no links.',
    ]);
  });
});

describe('an obligation that belongs to no entity or role', () => {
  async function manual() {
    const [p, { board }] = await Promise.all([presenter(), views()]);
    const dora = board.obligations.find((o) => o.key === DORA);
    if (!dora) throw new Error('DORA initial notification missing from the board');
    const own: BoardObligation = {
      ...dora,
      key: 'manual:customer-notice',
      entityId: null,
      ownerRole: null,
      ownerAccount: null,
      counterpart: { kind: 'party', name: 'Acme Ltd' },
      approvals: [],
      approval: { version: null, approved: [] },
      dueAt: null,
      awaitingDecision: false,
    };
    return { p, own, naming: boardNaming(board) };
  }

  it('lists it without an entity, a due time or approvals', async () => {
    const { p, own, naming } = await manual();
    const filed = {
      ...own,
      submission: {
        submittedAt: NOW,
        recordedAt: NOW,
        recordedBy: TOMASZ,
        channel: 'email' as const,
        reference: null,
      },
    };
    expect(agentObligation(p, 'INC-412', filed, naming)).toMatchObject({
      entity: null,
      counterpart: 'Acme Ltd',
      due: null,
      owner: null,
      approvals: { required: [], given: [] },
      filed: { local: '2026-11-14 04:50 UTC' },
    });
  });

  it('asks for a decision without naming an entity, and to file once saved', async () => {
    const { p, own, naming } = await manual();
    expect(
      obligationsNextAction(p, 'INC-412', [{ ...own, awaitingDecision: true }], [], naming).action,
    ).toBe('Confirm or reject the DORA classification');
    const saved = { ...own, approval: { version: 1, approved: [] } };
    expect(obligationsNextAction(p, 'INC-412', [saved], [], naming)).toMatchObject({
      action: 'File the DORA · Initial notification with Acme Ltd, then record the submission',
      owner: 'Compliance Owner',
    });
  });
});
