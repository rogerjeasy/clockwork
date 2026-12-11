import { EVIDENCE_COPY } from '@clockwork/shared';
import { describe, expect, it, vi } from 'vitest';
import type { SignalQuery } from '../../ports/awarenessSignals';
import { instantRetries, jsonResponse } from '../../testing/http';
import type { ConfluenceRequest } from '../confluence/confluenceAdapter';
import type { ResponseLike } from '../http';
import { createConfluenceSignals } from './confluenceSignals';
import { SOURCE_REASONS } from './sourceErrors';

const QUERY: SignalQuery = {
  issueId: '10050',
  issueKey: 'INC-7',
  summary: 'Payments down',
  createdAt: '2026-12-05T10:00:00.000Z',
  cloudId: 'cloud-1',
  siteUrl: 'https://example.atlassian.net',
  serviceNames: ['pay"ments\\api', 'db'],
  now: '2026-12-05T12:00:00.000Z',
};

function reader(...responses: ResponseLike[]) {
  const requestConfluence = vi.fn<ConfluenceRequest>();
  for (const response of responses) requestConfluence.mockResolvedValueOnce(response);
  return {
    signals: createConfluenceSignals({ requestConfluence, http: instantRetries() }),
    requestConfluence,
  };
}

const page = (
  id: string,
  createdDate: string | undefined,
  extra: Record<string, unknown> = {},
) => ({
  content: {
    id,
    title: `Page ${id}`,
    history: {
      ...(createdDate !== undefined && { createdDate }),
      createdBy: { displayName: 'Ada Writer' },
    },
    _links: { webui: `/spaces/OPS/pages/${id}` },
    ...extra,
  },
});

function searchedParams(mock: ReturnType<typeof vi.fn<ConfluenceRequest>>) {
  const path = mock.mock.calls[0]?.[0].value ?? '';
  return new URLSearchParams(path.slice(path.indexOf('?') + 1));
}

describe('createConfluenceSignals', () => {
  it('names the source it answers for', () => {
    expect(reader().signals.sources).toEqual(['confluence']);
  });

  it('searches pages naming the incident or a service, created around the ticket', async () => {
    const { signals, requestConfluence } = reader(jsonResponse(200, { results: [] }));
    await expect(signals.read(QUERY)).resolves.toEqual([
      { source: 'confluence', status: 'ok', signals: [] },
    ]);
    const path = requestConfluence.mock.calls[0]?.[0].value ?? '';
    expect(path.startsWith('/wiki/rest/api/search?')).toBe(true);
    const params = searchedParams(requestConfluence);
    expect(params.get('cql')).toBe(
      'type = page AND (text ~ "INC-7" OR text ~ "pay\\"ments\\\\api") AND created >= "2026-12-04" AND created <= "2026-12-06"',
    );
    expect(params.get('limit')).toBe('25');
    expect(params.get('expand')).toBe('content.history');
  });

  it('searches for at most six terms', async () => {
    const { signals, requestConfluence } = reader(jsonResponse(200, { results: [] }));
    await signals.read({
      ...QUERY,
      serviceNames: ['svc-a', 'svc-b', 'svc-c', 'svc-d', 'svc-e', 'svc-f', 'svc-g'],
    });
    expect(
      searchedParams(requestConfluence)
        .get('cql')
        ?.match(/text ~/g),
    ).toHaveLength(6);
  });

  it('lists the pages created in the day before the ticket as context', async () => {
    const { signals } = reader(
      jsonResponse(200, {
        _links: { base: 'https://example.atlassian.net/wiki' },
        results: [
          page('1', '2026-12-05T08:00:00.000Z'),
          page('2', '2026-12-04T09:59:00.000Z'),
          page('3', '2026-12-05T10:01:00.000Z'),
          page('4', undefined),
          page('5', 'last week'),
          page('6', '2026-12-04T10:00:00.000Z', {
            history: { createdDate: '2026-12-04T10:00:00.000Z' },
            _links: {},
          }),
          page('7', '2026-12-05T10:00:00.000Z', { history: undefined }),
          {},
        ],
      }),
    );
    await expect(signals.read(QUERY)).resolves.toEqual([
      {
        source: 'confluence',
        status: 'ok',
        signals: [
          {
            id: 'page:1',
            source: 'confluence',
            kind: 'page.created',
            strength: 'context',
            at: '2026-12-05T08:00:00.000Z',
            who: 'Ada Writer',
            summary: 'Page created: Page 1',
            link: 'https://example.atlassian.net/wiki/spaces/OPS/pages/1',
          },
          {
            id: 'page:6',
            source: 'confluence',
            kind: 'page.created',
            strength: 'context',
            at: '2026-12-04T10:00:00.000Z',
            who: null,
            summary: 'Page created: Page 6',
            link: null,
          },
        ],
      },
    ]);
  });

  it("leaves out Clockwork's own Regulatory Record pages, which name the same services", async () => {
    const { signals } = reader(
      jsonResponse(200, {
        results: [
          page('1', '2026-12-05T08:00:00.000Z', {
            title: EVIDENCE_COPY.report.pageTitle('INC-3'),
          }),
          page('2', '2026-12-05T09:00:00.000Z'),
        ],
      }),
    );
    const [read] = await signals.read(QUERY);
    expect(read).toMatchObject({ status: 'ok', signals: [{ id: 'page:2' }] });
    expect(read?.status === 'ok' ? read.signals : []).toHaveLength(1);
  });

  it('leaves a page without a link when the answer has no base address', async () => {
    const { signals } = reader(
      jsonResponse(200, { results: [page('1', '2026-12-05T08:00:00.000Z')] }),
    );
    const [read] = await signals.read(QUERY);
    expect(read).toMatchObject({ status: 'ok', signals: [{ id: 'page:1', link: null }] });
  });

  it.each([
    [403, SOURCE_REASONS.permission, 'not_on_site'],
    [404, SOURCE_REASONS.notConnected, 'not_on_site'],
    [500, SOURCE_REASONS.unreachable, 'failed'],
  ])('answers unavailable when the search answers %i', async (status, reason, cause) => {
    const requestConfluence = vi
      .fn<ConfluenceRequest>()
      .mockResolvedValue(jsonResponse(status, {}));
    const signals = createConfluenceSignals({ requestConfluence, http: instantRetries() });
    await expect(signals.read(QUERY)).resolves.toEqual([
      { source: 'confluence', status: 'unavailable', reason, cause },
    ]);
  });

  it('answers unreachable when the answer is malformed', async () => {
    const { signals } = reader(jsonResponse(200, { results: 'none' }));
    await expect(signals.read(QUERY)).resolves.toEqual([
      {
        source: 'confluence',
        status: 'unavailable',
        reason: SOURCE_REASONS.unreachable,
        cause: 'failed',
      },
    ]);
  });
});
