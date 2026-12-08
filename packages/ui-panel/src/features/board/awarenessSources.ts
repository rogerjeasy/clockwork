import type { AwarenessView } from '@clockwork/shared';
import { AWARENESS_COPY } from '../../copy';

type SourceStatus = AwarenessView['sources'][number];

/** The sources the review read, those this site does not offer, and those that failed. */
export interface SourcesByCause {
  readonly checked: readonly SourceStatus[];
  readonly notOnSite: readonly SourceStatus[];
  readonly failed: readonly SourceStatus[];
}

/**
 * Splits the sources by what their state means (F13). A source with no cause
 * comes from an answer older than the field, and counts as failed: a gap the
 * viewer should know about is never hidden.
 */
export function sourcesByCause(sources: AwarenessView['sources']): SourcesByCause {
  return {
    checked: sources.filter((s) => s.status === 'ok'),
    notOnSite: sources.filter((s) => s.status === 'unavailable' && s.cause === 'not_on_site'),
    failed: sources.filter((s) => s.status === 'unavailable' && s.cause !== 'not_on_site'),
  };
}

/**
 * The line's short names for these sources, each once and in the worst group
 * it falls in (failed, then not on this site, then checked), so pull requests
 * and deployments read as one "Teamwork Graph".
 */
export function lineNames(groups: SourcesByCause): {
  readonly checked: string;
  readonly notOnSite: string;
  readonly failed: string;
} {
  const seen = new Set<string>();
  const names = (sources: readonly SourceStatus[]) =>
    sources
      .flatMap(({ source }) => {
        const name = AWARENESS_COPY.line.sourceName[source];
        if (name === null || seen.has(name)) return [];
        seen.add(name);
        return [name];
      })
      .join(', ');
  const failed = names(groups.failed);
  const notOnSite = names(groups.notOnSite);
  return { failed, notOnSite, checked: names(groups.checked) };
}
