import { route } from '@forge/api';
import { describe, expect, it, vi } from 'vitest';
import type { SignalQuery } from '../../ports/awarenessSignals';
import { instantRetries, jsonResponse } from '../../testing/http';
import type { ResponseLike } from '../http';
import type { JiraRequest } from '../jira/request';
import { createAlertSignals } from './alertSignals';
import { SOURCE_REASONS } from './sourceErrors';

const QUERY: SignalQuery = {
  issueId: '10050',
  issueKey: 'INC-7',
  summary: 'Payments down',
  createdAt: '2026-12-05T10:00:00.000Z',
  cloudId: 'cloud-1',
  siteUrl: 'https://example.atlassian.net',
  serviceNames: ['  Payments-API ', 'db'],
  now: '2026-12-05T12:00:00.000Z',
};

function reader(...responses: ResponseLike[]) {
  const requestJira = vi.fn<JiraRequest>();
  for (const response of responses) requestJira.mockResolvedValueOnce(response);
  return { signals: createAlertSignals({ requestJira, http: instantRetries() }), requestJira };
}

const alert = (fields: Record<string, unknown>) => ({
  id: 'a-1',
  createdAt: '2026-12-05T09:00:00.000Z',
  ...fields,
});

describe('createAlertSignals', () => {
  it('names the source it answers for', () => {
    expect(reader().signals.sources).toEqual(['alert']);
  });

  it('answers unavailable without asking when the site is unknown', async () => {
    const { signals, requestJira } = reader();
    await expect(signals.read({ ...QUERY, cloudId: null })).resolves.toEqual([
      { source: 'alert', status: 'unavailable', reason: SOURCE_REASONS.noSite, cause: 'failed' },
    ]);
    expect(requestJira).not.toHaveBeenCalled();
  });

  it('asks for the alerts created in the day before the ticket', async () => {
    const { signals, requestJira } = reader(jsonResponse(200, { values: [] }));
    await expect(signals.read(QUERY)).resolves.toEqual([
      { source: 'alert', status: 'ok', signals: [] },
    ]);
    const from = Date.parse('2026-12-04T10:00:00.000Z');
    const to = Date.parse('2026-12-05T10:00:00.000Z');
    const params = new URLSearchParams({
      query: `createdAt >= ${String(from)} AND createdAt <= ${String(to)}`,
      size: '100',
      sort: 'createdAt',
      order: 'asc',
    });
    expect(requestJira.mock.calls[0]?.[0].value).toBe(
      route`/jsm/ops/api/cloud-1/v1/alerts?${params}`.value,
    );
  });

  it('keeps the alerts that name the issue or an affected service, with their acknowledgements', async () => {
    const { signals } = reader(
      jsonResponse(200, {
        values: [
          alert({
            id: 'a-1',
            tinyId: '12',
            priority: 'P1',
            message: 'INC-7 errors spiking',
            acknowledged: true,
            ackTime: '2026-12-05T09:05:00.000+0000',
            owner: 'Ada Responder',
          }),
          alert({
            id: 'a-2',
            tags: ['payments-api', 'prod'],
            acknowledged: true,
            ackTime: '2026-12-05T09:30:00.000Z',
          }),
          alert({ id: 'a-3', entity: 'PAYMENTS-API host', acknowledged: true, ackTime: null }),
          alert({
            id: 'a-4',
            alias: 'payments-api',
            acknowledged: false,
            ackTime: '2026-12-05T09:30:00.000Z',
          }),
          alert({ id: 'a-5', description: 'payments-api', acknowledged: true, ackTime: 'soon' }),
          alert({ id: 'a-6', message: 'db disk full' }),
          alert({ id: 'a-7', message: 'INC-7', createdAt: 'not a time' }),
          // Outside the day before the ticket, whatever the search answered.
          alert({ id: 'a-8', message: 'INC-7', createdAt: '2026-12-01T00:00:00.000Z' }),
          alert({ id: 'a-9', message: 'INC-7', createdAt: '2026-12-05T10:30:00.000Z' }),
        ],
      }),
    );
    const [read] = await signals.read(QUERY);
    expect(read).toEqual({
      source: 'alert',
      status: 'ok',
      signals: [
        {
          id: 'alert:a-1',
          source: 'alert',
          kind: 'alert.created',
          strength: 'system',
          at: '2026-12-05T09:00:00.000Z',
          who: null,
          summary: 'P1 alert #12: INC-7 errors spiking',
          link: null,
        },
        {
          id: 'alert:a-1:ack',
          source: 'alert',
          kind: 'alert.acknowledged',
          strength: 'person',
          at: '2026-12-05T09:05:00.000Z',
          who: 'Ada Responder',
          summary: 'Acknowledged: P1 alert #12: INC-7 errors spiking',
          link: null,
        },
        {
          id: 'alert:a-2',
          source: 'alert',
          kind: 'alert.created',
          strength: 'system',
          at: '2026-12-05T09:00:00.000Z',
          who: null,
          summary: 'alert a-2',
          link: null,
        },
        {
          id: 'alert:a-2:ack',
          source: 'alert',
          kind: 'alert.acknowledged',
          strength: 'person',
          at: '2026-12-05T09:30:00.000Z',
          who: null,
          summary: 'Acknowledged: alert a-2',
          link: null,
        },
        expect.objectContaining({ id: 'alert:a-3', kind: 'alert.created' }),
        expect.objectContaining({ id: 'alert:a-4', kind: 'alert.created' }),
        expect.objectContaining({ id: 'alert:a-5', kind: 'alert.created' }),
      ],
    });
  });

  it.each([
    [403, SOURCE_REASONS.permission, 'not_on_site'],
    [404, SOURCE_REASONS.notConnected, 'not_on_site'],
    [400, SOURCE_REASONS.notConnected, 'not_on_site'],
    [500, SOURCE_REASONS.unreachable, 'failed'],
  ])('answers unavailable when the alerts API answers %i', async (status, reason, cause) => {
    const requestJira = vi.fn<JiraRequest>().mockResolvedValue(jsonResponse(status, {}));
    const signals = createAlertSignals({ requestJira, http: instantRetries() });
    await expect(signals.read(QUERY)).resolves.toEqual([
      { source: 'alert', status: 'unavailable', reason, cause },
    ]);
  });

  it('answers unreachable when the answer is malformed', async () => {
    const { signals } = reader(jsonResponse(200, { values: [{ id: 1 }] }));
    await expect(signals.read(QUERY)).resolves.toEqual([
      {
        source: 'alert',
        status: 'unavailable',
        reason: SOURCE_REASONS.unreachable,
        cause: 'failed',
      },
    ]);
  });

  it('answers unreachable when the request itself fails', async () => {
    const requestJira = vi.fn<JiraRequest>().mockRejectedValue(new Error('socket hang up'));
    const signals = createAlertSignals({ requestJira, http: instantRetries() });
    await expect(signals.read(QUERY)).resolves.toEqual([
      {
        source: 'alert',
        status: 'unavailable',
        reason: SOURCE_REASONS.unreachable,
        cause: 'failed',
      },
    ]);
  });
});
