import type { AwarenessSignal, SignalSource } from '@clockwork/shared';
import { addHours, toEpochMs, toUtcInstant } from '@clockwork/shared/time';
import { route } from '@forge/api';
import { z } from 'zod';
import { statedTimes } from '../../domain/awareness/statedTime';
import { UpstreamUnavailable } from '../../platform/errors';
import type { SignalQuery, SignalReader, SourceRead } from '../../ports/awarenessSignals';
import { ensureOk, readJson, requestWithRetry, type RetryOptions } from '../http';
import { jsonPost, type JiraRequest } from '../jira/request';
import { unavailable } from './sourceErrors';

// F13 signs Jira itself holds: the times people wrote in its description and comments, and issues linked to it
// that were raised before it (an alert ticket, a problem, a customer report).

const SOURCES: readonly SignalSource[] = ['comment', 'linked_issue'];
// A stated time this long before the ticket is history ("the last deploy was
// on Monday"), not when anyone learned of this incident.
const STATED_WINDOW_HOURS = 72;
// A linked issue raised up to a day before the ticket may be its first sign.
const LINKED_WINDOW_HOURS = 24;
const MAX_LINKED = 20;

interface Adf {
  readonly type?: string | undefined;
  readonly text?: string | undefined;
  readonly content?: readonly Adf[] | undefined;
}
const adfSchema: z.ZodType<Adf> = z.lazy(() =>
  z.looseObject({
    type: z.string().optional(),
    text: z.string().optional(),
    content: z.array(adfSchema).optional(),
  }),
);

const linkedSchema = z.looseObject({ id: z.string(), key: z.string() });
const issueSchema = z.object({
  fields: z.object({
    created: z.string(),
    description: adfSchema.nullable().optional(),
    comment: z
      .object({
        comments: z.array(
          z.object({
            id: z.string(),
            created: z.string(),
            author: z
              .object({ displayName: z.string(), accountType: z.string().optional() })
              .optional(),
            body: adfSchema.optional(),
          }),
        ),
      })
      .optional(),
    issuelinks: z
      .array(
        z.looseObject({
          inwardIssue: linkedSchema.optional(),
          outwardIssue: linkedSchema.optional(),
        }),
      )
      .optional(),
  }),
});
const searchSchema = z.object({
  issues: z.array(
    z.object({
      id: z.string(),
      key: z.string(),
      fields: z.object({
        created: z.string(),
        summary: z.string(),
        issuetype: z.object({ name: z.string() }).optional(),
        reporter: z.object({ displayName: z.string() }).nullable().optional(),
      }),
    }),
  ),
});

/** The plain text of an ADF document, one line per block. */
export function adfText(node: Adf | null | undefined): string {
  if (!node) return '';
  if (typeof node.text === 'string') return node.text;
  const parts = (node.content ?? []).map(adfText);
  const block = node.type === 'paragraph' || node.type === 'heading' || node.type === 'listItem';
  return parts.join('') + (block ? '\n' : '');
}

export interface JiraSignalsDeps {
  /** `api.asUser().requestJira`: the caller sees only what they may browse. */
  readonly requestJira: JiraRequest;
  readonly http: RetryOptions;
}

function within(at: string, from: string, to: string): boolean {
  const ms = toEpochMs(at);
  return ms >= toEpochMs(from) && ms <= toEpochMs(to);
}

function statedSignals(
  query: SignalQuery,
  text: string,
  writtenAt: string,
  origin: { id: string; who: string | null; link: string | null; where: string },
): AwarenessSignal[] {
  const earliest = addHours(query.createdAt, -STATED_WINDOW_HOURS);
  return statedTimes(text, writtenAt).map((stated) => ({
    id: `${origin.id}:${String(stated.index)}`,
    source: 'comment',
    kind: 'stated.time',
    // A time a person wrote down says when a person knew; one far back is history.
    strength: within(stated.at, earliest, query.now) ? 'person' : 'context',
    at: stated.at,
    who: origin.who,
    summary: origin.where,
    quote: stated.quote,
    link: origin.link,
  }));
}

export function createJiraSignals(deps: JiraSignalsDeps): SignalReader {
  async function linkedIssues(
    query: SignalQuery,
    ids: readonly string[],
  ): Promise<AwarenessSignal[]> {
    if (ids.length === 0) return [];
    const request = {
      jql: `id in (${ids.join(',')})`,
      fields: ['created', 'summary', 'issuetype', 'reporter'],
      maxResults: MAX_LINKED,
    };
    const response = await requestWithRetry(
      () => deps.requestJira(route`/rest/api/3/search/jql`, jsonPost(request)),
      deps.http,
    );
    ensureOk(response);
    const body = searchSchema.safeParse(await readJson(response));
    if (!body.success) throw new UpstreamUnavailable(undefined, { cause: body.error });
    const from = addHours(query.createdAt, -LINKED_WINDOW_HOURS);
    return body.data.issues.flatMap((issue): AwarenessSignal[] => {
      const at = toUtcInstant(issue.fields.created);
      if (at === null) return [];
      return [
        {
          id: `issue:${issue.id}`,
          source: 'linked_issue',
          kind: 'issue.linked_created',
          strength: within(at, from, query.createdAt) ? 'system' : 'context',
          at,
          who: issue.fields.reporter?.displayName ?? null,
          summary:
            `${issue.key} ${issue.fields.issuetype?.name ?? ''} raised: ${issue.fields.summary}`
              .replace(/\s+/g, ' ')
              .slice(0, 300),
          link: query.siteUrl && `${query.siteUrl}/browse/${issue.key}`,
        },
      ];
    });
  }

  async function read(query: SignalQuery): Promise<readonly SourceRead[]> {
    const response = await requestWithRetry(
      () =>
        deps.requestJira(
          route`/rest/api/3/issue/${query.issueKey}?fields=created,description,comment,issuelinks`,
        ),
      deps.http,
    );
    ensureOk(response);
    const body = issueSchema.safeParse(await readJson(response));
    if (!body.success) throw new UpstreamUnavailable(undefined, { cause: body.error });
    const { fields } = body.data;
    const browse = query.siteUrl && `${query.siteUrl}/browse/${query.issueKey}`;
    const stated = [
      ...statedSignals(query, adfText(fields.description), query.createdAt, {
        id: `description:${query.issueId}`,
        who: null,
        link: browse,
        where: 'Written in the incident description',
      }),
      ...(fields.comment?.comments ?? []).flatMap((comment) => {
        const writtenAt = toUtcInstant(comment.created);
        // A time is a sign because a person wrote it. An app's comment is not a
        // person's statement, and Clockwork's own reminders quote the deadlines
        // themselves, which would read as signs of awareness.
        if (writtenAt === null || comment.author?.accountType === 'app') return [];
        const who = comment.author?.displayName ?? null;
        return statedSignals(query, adfText(comment.body), writtenAt, {
          id: `comment:${comment.id}`,
          who,
          link: browse && `${browse}?focusedCommentId=${comment.id}`,
          where: 'Written in a comment',
        });
      }),
    ];
    const linkedIds = [
      ...new Set(
        (fields.issuelinks ?? []).flatMap((link) =>
          [link.inwardIssue?.id, link.outwardIssue?.id].filter(
            (id): id is string => id !== undefined && /^\d+$/.test(id),
          ),
        ),
      ),
    ].slice(0, MAX_LINKED);
    let linked: SourceRead;
    try {
      linked = {
        source: 'linked_issue',
        status: 'ok',
        signals: await linkedIssues(query, linkedIds),
      };
    } catch (error) {
      [linked] = unavailable(['linked_issue'], error) as [SourceRead];
    }
    return [{ source: 'comment', status: 'ok', signals: stated }, linked];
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
