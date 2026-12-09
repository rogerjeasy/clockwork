import { route } from '@forge/api';
import { describe, expect, it, vi } from 'vitest';
import type { SignalQuery } from '../../ports/awarenessSignals';
import { instantRetries, jsonResponse } from '../../testing/http';
import type { ResponseLike } from '../http';
import type { JiraRequest } from '../jira/request';
import { adfText, createJiraSignals } from './jiraSignals';
import { SOURCE_REASONS } from './sourceErrors';

const QUERY: SignalQuery = {
  issueId: '10050',
  issueKey: 'INC-7',
  summary: 'Payments down',
  createdAt: '2026-12-05T10:00:00.000Z',
  cloudId: 'cloud-1',
  siteUrl: 'https://example.atlassian.net',
  serviceNames: ['payments-api'],
  now: '2026-12-05T12:00:00.000Z',
};
const BROWSE = 'https://example.atlassian.net/browse/INC-7';

const paragraph = (text: string) => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
});

function issue(fields: Record<string, unknown>) {
  return { fields: { created: '2026-12-05T10:00:00.000+0000', ...fields } };
}

function reader(...responses: ResponseLike[]) {
  const requestJira = vi.fn<JiraRequest>();
  for (const response of responses) requestJira.mockResolvedValueOnce(response);
  return { signals: createJiraSignals({ requestJira, http: instantRetries() }), requestJira };
}

describe('adfText', () => {
  it('reads nothing from a missing document', () => {
    expect(adfText(null)).toBe('');
    expect(adfText(undefined)).toBe('');
  });

  it('puts each paragraph, heading and list item on its own line, and joins inline nodes', () => {
    const doc = {
      type: 'doc',
      content: [
        { type: 'heading', content: [{ type: 'text', text: 'Timeline' }] },
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Paged at ' },
            { type: 'strong', content: [{ type: 'text', text: '09:12 UTC' }] },
          ],
        },
        {
          type: 'bulletList',
          content: [
            { type: 'listItem', content: [{ type: 'paragraph', content: [{ text: 'a' }] }] },
          ],
        },
        { type: 'rule' },
      ],
    };
    expect(adfText(doc)).toBe('Timeline\nPaged at 09:12 UTC\na\n\n');
  });

  it('reads a bare text node as its text', () => {
    expect(adfText({ type: 'text', text: 'hello' })).toBe('hello');
  });
});

describe('createJiraSignals', () => {
  it('names the sources it answers for', () => {
    expect(reader().signals.sources).toEqual(['comment', 'linked_issue']);
  });

  it('reads stated times from the description and comments, and the linked issues raised before', async () => {
    const { signals, requestJira } = reader(
      jsonResponse(
        200,
        issue({
          description: paragraph('Paged at 09:12 UTC. Last deploy 2026-11-20T08:00Z was fine.'),
          comment: {
            comments: [
              {
                id: '501',
                created: '2026-12-05T10:30:00.000+0000',
                author: { displayName: 'Ada Responder' },
                body: paragraph('Customer reported errors at 08:40 UTC.'),
              },
              { id: '502', created: '2026-12-05T10:40:00.000+0000' },
              {
                id: '503',
                created: 'yesterday',
                body: paragraph('Seen at 07:00 UTC.'),
              },
            ],
          },
          issuelinks: [
            { inwardIssue: { id: '10001', key: 'ALERT-1' } },
            { outwardIssue: { id: '10002', key: 'PRB-2' } },
            { inwardIssue: { id: '10001', key: 'ALERT-1' } },
            { outwardIssue: { id: 'abc', key: 'X-1' } },
            {},
          ],
        }),
      ),
      jsonResponse(200, {
        issues: [
          {
            id: '10001',
            key: 'ALERT-1',
            fields: {
              created: '2026-12-05T02:00:00.000+0000',
              summary: 'CPU   high',
              issuetype: { name: 'Alert' },
              reporter: { displayName: 'Monitor Bot' },
            },
          },
          {
            id: '10002',
            key: 'PRB-2',
            fields: { created: '2026-11-01T09:00:00.000+0000', summary: 'Old problem' },
          },
          {
            id: '10003',
            key: 'CS-3',
            fields: {
              created: '2026-12-05T11:00:00.000+0000',
              summary: 'Later report',
              reporter: null,
            },
          },
          { id: '10004', key: 'BAD-4', fields: { created: 'not a time', summary: 'x' } },
        ],
      }),
    );

    const result = await signals.read(QUERY);

    expect(requestJira.mock.calls[0]?.[0].value).toBe(
      route`/rest/api/3/issue/INC-7?fields=created,description,comment,issuelinks`.value,
    );
    expect(requestJira.mock.calls[1]?.[0].value).toBe(route`/rest/api/3/search/jql`.value);
    expect(JSON.parse(requestJira.mock.calls[1]?.[1]?.body ?? 'null')).toEqual({
      jql: 'id in (10001,10002)',
      fields: ['created', 'summary', 'issuetype', 'reporter'],
      maxResults: 20,
    });
    expect(result).toEqual([
      {
        source: 'comment',
        status: 'ok',
        signals: [
          {
            id: 'description:10050:9',
            source: 'comment',
            kind: 'stated.time',
            strength: 'person',
            at: '2026-12-05T09:12:00.000Z',
            who: null,
            summary: 'Written in the incident description',
            quote: 'Paged at 09:12 UTC.',
            link: BROWSE,
          },
          {
            id: 'description:10050:32',
            source: 'comment',
            kind: 'stated.time',
            strength: 'context',
            at: '2026-11-20T08:00:00.000Z',
            who: null,
            summary: 'Written in the incident description',
            quote: 'Last deploy 2026-11-20T08:00Z was fine.',
            link: BROWSE,
          },
          {
            id: 'comment:501:28',
            source: 'comment',
            kind: 'stated.time',
            strength: 'person',
            at: '2026-12-05T08:40:00.000Z',
            who: 'Ada Responder',
            summary: 'Written in a comment',
            quote: 'Customer reported errors at 08:40 UTC.',
            link: `${BROWSE}?focusedCommentId=501`,
          },
        ],
      },
      {
        source: 'linked_issue',
        status: 'ok',
        signals: [
          {
            id: 'issue:10001',
            source: 'linked_issue',
            kind: 'issue.linked_created',
            strength: 'system',
            at: '2026-12-05T02:00:00.000Z',
            who: 'Monitor Bot',
            summary: 'ALERT-1 Alert raised: CPU high',
            link: 'https://example.atlassian.net/browse/ALERT-1',
          },
          {
            id: 'issue:10002',
            source: 'linked_issue',
            kind: 'issue.linked_created',
            strength: 'context',
            at: '2026-11-01T09:00:00.000Z',
            who: null,
            summary: 'PRB-2 raised: Old problem',
            link: 'https://example.atlassian.net/browse/PRB-2',
          },
          {
            id: 'issue:10003',
            source: 'linked_issue',
            kind: 'issue.linked_created',
            strength: 'context',
            at: '2026-12-05T11:00:00.000Z',
            who: null,
            summary: 'CS-3 raised: Later report',
            link: 'https://example.atlassian.net/browse/CS-3',
          },
        ],
      },
    ]);
  });

  it('leaves signs without links when the site address is unknown', async () => {
    const { signals } = reader(
      jsonResponse(
        200,
        issue({
          description: null,
          comment: {
            comments: [
              { id: '9', created: '2026-12-05T10:30:00.000Z', body: paragraph('At 09:30 UTC.') },
            ],
          },
          issuelinks: [{ inwardIssue: { id: '10001', key: 'ALERT-1' } }],
        }),
      ),
      jsonResponse(200, {
        issues: [
          {
            id: '10001',
            key: 'ALERT-1',
            fields: { created: '2026-12-05T09:00:00.000Z', summary: 'CPU' },
          },
        ],
      }),
    );
    const [comment, linked] = await signals.read({ ...QUERY, siteUrl: null });
    expect(comment).toMatchObject({ status: 'ok', signals: [{ link: null, who: null }] });
    expect(linked).toMatchObject({ status: 'ok', signals: [{ link: null }] });
  });

  it('reads no time from a comment an app posted, Clockwork’s own reminders among them', async () => {
    const { signals } = reader(
      jsonResponse(
        200,
        issue({
          description: null,
          comment: {
            comments: [
              {
                id: '11',
                created: '2026-12-05T10:30:00.000Z',
                author: { displayName: 'clockwork', accountType: 'app' },
                body: paragraph('If notifiable, it is due 2026-12-06 09:00 GMT (09:00 UTC).'),
              },
              {
                id: '12',
                created: '2026-12-05T10:35:00.000Z',
                author: { displayName: 'Ada Responder', accountType: 'atlassian' },
                body: paragraph('Paged at 09:20 UTC.'),
              },
            ],
          },
        }),
      ),
    );
    const [comment] = await signals.read(QUERY);
    expect(comment).toMatchObject({ status: 'ok', signals: [{ who: 'Ada Responder' }] });
    expect(comment?.status === 'ok' && comment.signals).toHaveLength(1);
  });

  it('does not search when nothing is linked', async () => {
    const { signals, requestJira } = reader(jsonResponse(200, issue({})));
    await expect(signals.read(QUERY)).resolves.toEqual([
      { source: 'comment', status: 'ok', signals: [] },
      { source: 'linked_issue', status: 'ok', signals: [] },
    ]);
    expect(requestJira).toHaveBeenCalledTimes(1);
  });

  it('searches at most twenty linked issues', async () => {
    const links = Array.from({ length: 25 }, (_, i) => ({
      outwardIssue: { id: String(20000 + i), key: `L-${String(i)}` },
    }));
    const { signals, requestJira } = reader(
      jsonResponse(200, issue({ issuelinks: links })),
      jsonResponse(200, { issues: [] }),
    );
    await signals.read(QUERY);
    const body = JSON.parse(requestJira.mock.calls[1]?.[1]?.body ?? 'null') as { jql: string };
    expect(body.jql.split(',')).toHaveLength(20);
  });

  it('keeps the comment signs when the linked-issue search is refused', async () => {
    const { signals } = reader(
      jsonResponse(
        200,
        issue({
          description: paragraph('Paged at 09:12 UTC.'),
          issuelinks: [{ inwardIssue: { id: '10001', key: 'ALERT-1' } }],
        }),
      ),
      jsonResponse(403, {}),
    );
    const [comment, linked] = await signals.read(QUERY);
    expect(comment).toMatchObject({ status: 'ok', signals: [{ id: 'description:10050:9' }] });
    expect(linked).toEqual({
      source: 'linked_issue',
      status: 'unavailable',
      reason: SOURCE_REASONS.permission,
      cause: 'not_on_site',
    });
  });

  it('answers the linked issues as unreachable when the search answer is malformed', async () => {
    const { signals } = reader(
      jsonResponse(200, issue({ issuelinks: [{ inwardIssue: { id: '10001', key: 'A-1' } }] })),
      jsonResponse(200, { issues: [{ id: 10001 }] }),
    );
    const [comment, linked] = await signals.read(QUERY);
    expect(comment).toMatchObject({ status: 'ok' });
    expect(linked).toEqual({
      source: 'linked_issue',
      status: 'unavailable',
      reason: SOURCE_REASONS.unreachable,
      cause: 'failed',
    });
  });

  it.each([
    [403, SOURCE_REASONS.permission, 'not_on_site'],
    [401, SOURCE_REASONS.permission, 'not_on_site'],
    [404, SOURCE_REASONS.notConnected, 'not_on_site'],
    [500, SOURCE_REASONS.unreachable, 'failed'],
    [429, SOURCE_REASONS.unreachable, 'failed'],
  ])(
    'answers both sources as unavailable when the issue read fails with %i',
    async (status, reason, cause) => {
      const requestJira = vi.fn<JiraRequest>().mockResolvedValue(jsonResponse(status, {}));
      const signals = createJiraSignals({ requestJira, http: instantRetries() });
      await expect(signals.read(QUERY)).resolves.toEqual([
        { source: 'comment', status: 'unavailable', reason, cause },
        { source: 'linked_issue', status: 'unavailable', reason, cause },
      ]);
    },
  );

  it('answers both sources as unreachable when the issue answer is malformed', async () => {
    const { signals } = reader(jsonResponse(200, { fields: { created: 7 } }));
    await expect(signals.read(QUERY)).resolves.toEqual([
      {
        source: 'comment',
        status: 'unavailable',
        reason: SOURCE_REASONS.unreachable,
        cause: 'failed',
      },
      {
        source: 'linked_issue',
        status: 'unavailable',
        reason: SOURCE_REASONS.unreachable,
        cause: 'failed',
      },
    ]);
  });
});
