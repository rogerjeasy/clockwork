import { awarenessViewSchema, type AwarenessView, type Board } from '@clockwork/shared';

// F13 awareness views over a fixture board, shaped as the service answers them:
// the board's own awareness, with a responder's comment stating an earlier page.

const MINUTE = 60_000;
const at = (iso: string, minutes: number) =>
  new Date(Date.parse(iso) + minutes * MINUTE).toISOString().replace(/\.\d{3}Z$/, '.000Z');

/**
 * The sources as a fresh site answers them: the incident, its comments and
 * linked work read; JSM alerts and the Teamwork Graph not on the site.
 */
export const FRESH_SITE_SOURCES: AwarenessView['sources'] = [
  { source: 'incident', status: 'ok' },
  { source: 'comment', status: 'ok' },
  { source: 'linked_issue', status: 'ok' },
  {
    source: 'alert',
    status: 'unavailable',
    reason: 'Not connected on this site.',
    cause: 'not_on_site',
  },
  { source: 'confluence', status: 'ok' },
  {
    source: 'pull_request',
    status: 'unavailable',
    reason: 'You cannot read this source, or Clockwork was not granted access to it.',
    cause: 'not_on_site',
  },
  {
    source: 'deployment',
    status: 'unavailable',
    reason: 'You cannot read this source, or Clockwork was not granted access to it.',
    cause: 'not_on_site',
  },
];

/** The awareness view of `board`: `earlier` shows a sign 14 minutes before it. */
export function awarenessFor(
  board: Board,
  variant: 'earlier' | 'consistent' = 'earlier',
): AwarenessView {
  const awarenessAt = board.awareness.at;
  const signAt = at(awarenessAt, -14);
  const site = 'https://northwind.atlassian.net';
  const baseline = {
    id: 'incident:10412',
    source: 'incident' as const,
    kind: 'incident.created' as const,
    strength: 'baseline' as const,
    at: awarenessAt,
    who: null,
    summary: `${board.issueKey} raised`,
    link: `${site}/browse/${board.issueKey}`,
  };
  const stated = {
    id: 'comment:20031:42',
    source: 'comment' as const,
    kind: 'stated.time' as const,
    strength: 'person' as const,
    at: signAt,
    who: 'Maya Chen',
    summary: 'Written in a comment',
    quote: `Maya (on-call) was paged by the auth-gateway error-rate alert at ${signAt.slice(11, 16)} UTC`,
    link: `${site}/browse/${board.issueKey}?focusedCommentId=20031`,
  };
  const effects =
    variant === 'earlier'
      ? board.obligations
          .filter((obligation) => obligation.dueAt !== null)
          .slice(0, 4)
          .map((obligation) => ({
            obligationKey: obligation.key,
            title: `${obligation.regime.shortName} · ${obligation.label}`,
            dueBefore: obligation.dueAt,
            dueAfter: obligation.dueAt === null ? null : at(obligation.dueAt, -14),
            stateBefore: obligation.state,
            stateAfter: obligation.state,
          }))
      : [];
  return awarenessViewSchema.parse({
    awarenessAt,
    createdAt: awarenessAt,
    basis: 'created',
    statement: null,
    verdict: variant === 'earlier' ? 'earlier_sign' : 'consistent',
    earliest: variant === 'earlier' ? stated : null,
    gapMinutes: variant === 'earlier' ? 14 : null,
    signals: variant === 'earlier' ? [stated, baseline] : [baseline],
    sources: [
      { source: 'incident', status: 'ok' },
      { source: 'comment', status: 'ok' },
      { source: 'linked_issue', status: 'ok' },
      { source: 'alert', status: 'ok' },
      { source: 'confluence', status: 'ok' },
      { source: 'pull_request', status: 'ok' },
      { source: 'deployment', status: 'ok' },
    ],
    effects,
    signalsHash: 'a'.repeat(64),
    canRecord: true,
    canMoveLater: true,
    latestAllowed: board.generatedAt,
    earliestAllowed: at(signAt, -24 * 60),
  });
}
