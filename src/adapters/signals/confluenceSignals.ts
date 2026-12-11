import { EVIDENCE_COPY, type AwarenessSignal, type SignalSource } from '@clockwork/shared';
import { addHours, toEpochMs, toUtcInstant } from '@clockwork/shared/time';
import { route } from '@forge/api';
import { z } from 'zod';
import { UpstreamUnavailable } from '../../platform/errors';
import type { SignalQuery, SignalReader, SourceRead } from '../../ports/awarenessSignals';
import type { ConfluenceRequest } from '../confluence/confluenceAdapter';
import { ensureOk, readJson, requestWithRetry, type RetryOptions } from '../http';
import { unavailable } from './sourceErrors';
import { webLink } from './webLink';

// F13: Confluence pages that name the incident or an affected service, created
// in the day before the ticket (CQL search, scope search:confluence). A page is
// context, never proof: it shows what someone was writing about, so it is
// listed but never raises the flag on its own.

const SOURCES: readonly SignalSource[] = ['confluence'];
// Clockwork's own Regulatory Record pages name the same services and would
// read as signs of every later incident; they record, they never alert.
const RECORD_TITLE_END = EVIDENCE_COPY.report.pageTitle('');
const WINDOW_HOURS = 24;
const LIMIT = 25;

const searchSchema = z.object({
  results: z.array(
    z.looseObject({
      content: z
        .looseObject({
          id: z.string(),
          title: z.string(),
          history: z
            .looseObject({
              createdDate: z.string().optional(),
              createdBy: z.looseObject({ displayName: z.string().optional() }).optional(),
            })
            .optional(),
          _links: z.looseObject({ webui: z.string().optional() }).optional(),
        })
        .optional(),
    }),
  ),
  _links: z.looseObject({ base: z.string().optional() }).optional(),
});

export interface ConfluenceSignalsDeps {
  /** `api.asUser().requestConfluence`: a person sees the pages they may read. */
  readonly requestConfluence: ConfluenceRequest;
  readonly http: RetryOptions;
}

/** A CQL string literal: quotes and backslashes escaped. */
function literal(value: string): string {
  return `"${value.replace(/["\\]/g, (char) => `\\${char}`)}"`;
}

export function createConfluenceSignals(deps: ConfluenceSignalsDeps): SignalReader {
  async function read(query: SignalQuery): Promise<readonly SourceRead[]> {
    const terms = [
      query.issueKey,
      ...query.serviceNames.map((name) => name.trim()).filter((name) => name.length >= 3),
    ]
      .slice(0, 6)
      .map((term) => `text ~ ${literal(term)}`);
    const from = addHours(query.createdAt, -WINDOW_HOURS);
    // CQL dates are day-precise in the searcher's zone: search wide, filter exactly below.
    const cql = `type = page AND (${terms.join(' OR ')}) AND created >= "${from.slice(0, 10)}" AND created <= "${addHours(query.createdAt, 24).slice(0, 10)}"`;
    const params = new URLSearchParams({
      cql,
      limit: String(LIMIT),
      expand: 'content.history',
    });
    const response = await requestWithRetry(
      () => deps.requestConfluence(route`/wiki/rest/api/search?${params}`),
      deps.http,
    );
    ensureOk(response);
    const body = searchSchema.safeParse(await readJson(response));
    if (!body.success) throw new UpstreamUnavailable(undefined, { cause: body.error });
    const base = body.data._links?.base ?? null;
    const fromMs = toEpochMs(from);
    const toMs = toEpochMs(query.createdAt);
    const signals = body.data.results.flatMap(({ content }): AwarenessSignal[] => {
      const created = content?.history?.createdDate;
      const at = created === undefined ? null : toUtcInstant(created);
      if (!content || at === null || content.title.endsWith(RECORD_TITLE_END)) return [];
      if (toEpochMs(at) < fromMs || toEpochMs(at) > toMs) return [];
      const webui = content._links?.webui;
      return [
        {
          id: `page:${content.id}`,
          source: 'confluence',
          kind: 'page.created',
          strength: 'context',
          at,
          who: content.history?.createdBy?.displayName ?? null,
          summary: `Page created: ${content.title}`.slice(0, 300),
          link: base && webui ? webLink(`${base}${webui}`) : null,
        },
      ];
    });
    return [{ source: 'confluence', status: 'ok', signals }];
  }

  return {
    sources: SOURCES,
    async read(query) {
      try {
        return await read(query);
      } catch (error) {
        return unavailable(SOURCES, error);
      }
    },
  };
}
