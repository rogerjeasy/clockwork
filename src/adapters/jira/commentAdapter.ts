import { route } from '@forge/api';
import { z } from 'zod';
import type { CommentBody, CommentPort, CommentSegment } from '../../ports/comments';
import { ensureOk, requestWithRetry, type RetryOptions } from '../http';
import { jsonPost, type JiraRequest } from './request';

export interface CommentAdapterDeps {
  /** `api.asApp().requestJira`: the comment comes from Clockwork, not from a person (ARCHITECTURE.md §15). */
  readonly requestJira: JiraRequest;
  readonly http: RetryOptions;
}

const createdSchema = z.object({ id: z.string().min(1).max(100) });

function node(segment: CommentSegment) {
  switch (segment.kind) {
    case 'text':
      return { type: 'text', text: segment.text };
    case 'mention':
      // An ADF mention makes Jira notify the account, by email and in the product.
      return { type: 'mention', attrs: { id: segment.accountId } };
    case 'link':
      return {
        type: 'text',
        text: segment.text,
        marks: [{ type: 'link', attrs: { href: segment.href } }],
      };
  }
}

/**
 * Posts with the Jira platform API (POST /rest/api/3/issue/{id}/comment). The
 * `sd.public.comment` property marks it internal, so JSM never shows it on the
 * customer portal; the JSM request API would need the app to be an agent.
 */
export function createCommentAdapter(deps: CommentAdapterDeps): CommentPort {
  return {
    async addInternal(issueId: string, body: CommentBody) {
      const payload = {
        body: {
          type: 'doc',
          version: 1,
          content: body.map((paragraph) => ({ type: 'paragraph', content: paragraph.map(node) })),
        },
        properties: [{ key: 'sd.public.comment', value: { internal: true } }],
      };
      const response = await requestWithRetry(
        () => deps.requestJira(route`/rest/api/3/issue/${issueId}/comment`, jsonPost(payload)),
        // Posting twice would chase twice: only a rate limit, which Jira refuses
        // without posting, is retried.
        { ...deps.http, idempotent: false },
      );
      ensureOk(response);
      // The comment is posted whatever the body says, so an unreadable one is no id, not an error.
      const created = createdSchema.safeParse(await response.json().catch(() => null));
      return created.success ? created.data.id : null;
    },
  };
}
