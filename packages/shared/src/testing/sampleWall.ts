import { wallObligationSchema, type WallView } from '../contracts/v1/wall';
import { SAMPLE_BOARD } from './sampleBoard';

/** A valid wall for contract tests: the sample board's incident, seen across incidents. */
export const SAMPLE_WALL: WallView = {
  generatedAt: '2026-11-14T02:00:00.000Z',
  project: null,
  profile: 'ready',
  entities: SAMPLE_BOARD.entities,
  limit: 200,
  truncated: false,
  incidents: [
    {
      issueKey: SAMPLE_BOARD.issueKey,
      summary: 'Card payments failing at checkout',
      project: { key: 'INC', name: 'Incidents' },
      awarenessAt: SAMPLE_BOARD.awareness.at,
      decisions: [
        {
          regimeId: 'eu-dora',
          regimeShortName: 'DORA',
          outcomeLabel: 'Major ICT-related incident',
          entityIds: ['northwind-payments'],
          decidedAt: '2026-11-14T01:44:00.000Z',
        },
      ],
      obligations: SAMPLE_BOARD.obligations.map((obligation) =>
        wallObligationSchema.parse(obligation),
      ),
    },
  ],
  people: SAMPLE_BOARD.people,
  degraded: [],
  readiness: [
    { item: 'profile', ok: true },
    { item: 'catalogue', ok: true },
  ],
};
