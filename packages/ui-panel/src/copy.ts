import type { IncidentSummary } from '@clockwork/shared';

/** Issue panel copy (DESIGN.md §5 S1, §7). Shared strings live in @clockwork/ui-shared. */
export const PANEL_COPY = {
  title: 'Regulatory clocks',
  awareness: 'Awareness',
  awarenessSource: { created: 'Created' } satisfies Record<
    IncidentSummary['awareness']['source'],
    string
  >,
  empty: {
    title: 'No regulatory obligations yet',
    description: 'Clocks appear here once Clockwork evaluates this incident.',
  },
} as const;
