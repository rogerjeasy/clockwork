import { route } from '@forge/api';
import { describe, expect, it, vi } from 'vitest';
import { RateLimited, UpstreamUnavailable } from '../../platform/errors';
import { instantRetries, jsonResponse } from '../../testing/http';
import type { ResponseLike } from '../http';
import { createCommentAdapter } from './commentAdapter';
import type { JiraRequest } from './request';

function adapterReturning(...responses: ResponseLike[]) {
  const requestJira = vi.fn<JiraRequest>();
  for (const response of responses) requestJira.mockResolvedValueOnce(response);
  return { comments: createCommentAdapter({ requestJira, http: instantRetries() }), requestJira };
}

describe('CommentAdapter.addInternal', () => {
  it('posts an internal comment in Atlassian Document Format, with real mentions', async () => {
    const { comments, requestJira } = adapterReturning(jsonResponse(201, { id: '1' }));
    await comments.addInternal('10042', [
      [
        { kind: 'text', text: 'DORA is due. Owner: ' },
        { kind: 'mention', accountId: 'acc-tomasz' },
      ],
      [{ kind: 'text', text: 'See the panel.' }],
    ]);
    const [path, init] = requestJira.mock.calls[0] ?? [];
    expect(path?.value).toBe(route`/rest/api/3/issue/${'10042'}/comment`.value);
    expect(init?.method).toBe('POST');
    expect(JSON.parse(init?.body ?? 'null')).toEqual({
      body: {
        type: 'doc',
        version: 1,
        content: [
          {
            type: 'paragraph',
            content: [
              { type: 'text', text: 'DORA is due. Owner: ' },
              { type: 'mention', attrs: { id: 'acc-tomasz' } },
            ],
          },
          { type: 'paragraph', content: [{ type: 'text', text: 'See the panel.' }] },
        ],
      },
      properties: [{ key: 'sd.public.comment', value: { internal: true } }],
    });
  });

  it('writes a link as linked text', async () => {
    const { comments, requestJira } = adapterReturning(jsonResponse(201, { id: '1' }));
    await comments.addInternal('10042', [
      [{ kind: 'link', text: 'Regulatory Record', href: 'https://northwind.atlassian.net/wiki/x' }],
    ]);
    const [, init] = requestJira.mock.calls[0] ?? [];
    expect(JSON.parse(init?.body ?? 'null')).toMatchObject({
      body: {
        content: [
          {
            content: [
              {
                type: 'text',
                text: 'Regulatory Record',
                marks: [
                  { type: 'link', attrs: { href: 'https://northwind.atlassian.net/wiki/x' } },
                ],
              },
            ],
          },
        ],
      },
    });
  });

  it('answers with the id Jira gave the comment, or null when its answer has none', async () => {
    const { comments } = adapterReturning(
      jsonResponse(201, { id: '10301', self: 'https://x' }),
      jsonResponse(201, { self: 'https://x' }),
    );
    await expect(comments.addInternal('10042', [[{ kind: 'text', text: 'x' }]])).resolves.toBe(
      '10301',
    );
    // Posted all the same: an answer without the id must not make a caller post again.
    await expect(comments.addInternal('10042', [[{ kind: 'text', text: 'x' }]])).resolves.toBe(
      null,
    );
  });

  it('retries a rate limit, which Jira refuses without posting', async () => {
    const { comments, requestJira } = adapterReturning(
      jsonResponse(429, {}),
      jsonResponse(201, { id: '1' }),
    );
    await comments.addInternal('10042', [[{ kind: 'text', text: 'x' }]]);
    expect(requestJira).toHaveBeenCalledTimes(2);
  });

  it('does not repost after a server error, which may have posted the comment', async () => {
    const { comments, requestJira } = adapterReturning(jsonResponse(503, {}));
    await expect(
      comments.addInternal('10042', [[{ kind: 'text', text: 'x' }]]),
    ).rejects.toBeInstanceOf(UpstreamUnavailable);
    expect(requestJira).toHaveBeenCalledTimes(1);
  });

  it('gives up on a persistent rate limit', async () => {
    const { comments } = adapterReturning(
      jsonResponse(429, {}),
      jsonResponse(429, {}),
      jsonResponse(429, {}),
    );
    await expect(
      comments.addInternal('10042', [[{ kind: 'text', text: 'x' }]]),
    ).rejects.toBeInstanceOf(RateLimited);
  });
});
