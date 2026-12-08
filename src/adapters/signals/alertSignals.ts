import type { AwarenessSignal, SignalSource } from '@clockwork/shared';
import { addHours, toEpochMs, toUtcInstant } from '@clockwork/shared/time';
import { route } from '@forge/api';
import { z } from 'zod';
import { UpstreamUnavailable } from '../../platform/errors';
import type { SignalQuery, SignalReader, SourceRead } from '../../ports/awarenessSignals';
import { ensureOk, readJson, requestWithRetry, type RetryOptions } from '../http';
import type { JiraRequest } from '../jira/request';
import { SOURCE_REASONS, unavailable } from './sourceErrors';

// F13: JSM Operations alerts in the day before the ticket (GET
// /jsm/ops/api/{cloudId}/v1/alerts, scope read:ops-alert:jira-service-management).
// An alert's creation says a system knew; its acknowledgement says a person did.
// An alert belongs to the incident when it names the issue or an affected service.

const SOURCES: readonly SignalSource[] = ['alert'];
const WINDOW_HOURS = 24;
const PAGE_SIZE = 100;
// A service name this short ("db") would match half the alerts on a site.
const MIN_NAME = 3;

const alertSchema = z.looseObject({
  id: z.string(),
  tinyId: z.string().optional(),
  message: z.string().optional(),
  description: z.string().optional(),
  alias: z.string().optional(),
  entity: z.string().optional(),
  tags: z.array(z.string()).optional(),
  createdAt: z.string(),
  acknowledged: z.boolean().optional(),
  ackTime: z.string().nullable().optional(),
  owner: z.string().nullable().optional(),
  priority: z.string().optional(),
});
const listSchema = z.object({ values: z.array(alertSchema) });
type Alert = z.infer<typeof alertSchema>;

export interface AlertSignalsDeps {
  /** `api.asUser().requestJira`: a responder sees the alerts their teams may see. */
  readonly requestJira: JiraRequest;
  readonly http: RetryOptions;
}

function matches(alert: Alert, needles: readonly string[]): boolean {
  const haystack = [
    alert.message,
    alert.description,
    alert.alias,
    alert.entity,
    ...(alert.tags ?? []),
  ]
    .filter((part): part is string => typeof part === 'string')
    .join(' ')
    .toLowerCase();
  return needles.some((needle) => haystack.includes(needle));
}

function signalsOf(alert: Alert, label: string): AwarenessSignal[] {
  const created = toUtcInstant(alert.createdAt);
  if (created === null) return [];
  const head = `${alert.priority ? `${alert.priority} ` : ''}alert ${label}`;
  const title = (alert.message ? `${head}: ${alert.message}` : head).slice(0, 300);
  const signals: AwarenessSignal[] = [
    {
      id: `alert:${alert.id}`,
      source: 'alert',
      kind: 'alert.created',
      strength: 'system',
      at: created,
      who: null,
      summary: title,
      link: null,
    },
  ];
  const acked = alert.acknowledged === true && alert.ackTime ? toUtcInstant(alert.ackTime) : null;
  if (acked !== null) {
    signals.push({
      id: `alert:${alert.id}:ack`,
      source: 'alert',
      kind: 'alert.acknowledged',
      strength: 'person',
      at: acked,
      who: alert.owner ?? null,
      summary: `Acknowledged: ${title}`.slice(0, 300),
      link: null,
    });
  }
  return signals;
}

export function createAlertSignals(deps: AlertSignalsDeps): SignalReader {
  async function read(query: SignalQuery, cloudId: string): Promise<readonly SourceRead[]> {
    const from = toEpochMs(addHours(query.createdAt, -WINDOW_HOURS));
    const to = toEpochMs(query.createdAt);
    const params = new URLSearchParams({
      query: `createdAt >= ${String(from)} AND createdAt <= ${String(to)}`,
      size: String(PAGE_SIZE),
      sort: 'createdAt',
      order: 'asc',
    });
    const response = await requestWithRetry(
      () => deps.requestJira(route`/jsm/ops/api/${cloudId}/v1/alerts?${params}`),
      deps.http,
    );
    ensureOk(response);
    const body = listSchema.safeParse(await readJson(response));
    if (!body.success) throw new UpstreamUnavailable(undefined, { cause: body.error });
    const needles = [query.issueKey, ...query.serviceNames]
      .map((name) => name.trim().toLowerCase())
      .filter((name) => name.length >= MIN_NAME);
    // The query narrows the search; the window is applied here too, so a looser
    // search upstream never turns an old alert into a sign.
    const inWindow = (alert: Alert) => {
      const at = toUtcInstant(alert.createdAt);
      return at !== null && toEpochMs(at) >= from && toEpochMs(at) <= to;
    };
    const signals = body.data.values
      .filter((alert) => inWindow(alert) && matches(alert, needles))
      .flatMap((alert) => signalsOf(alert, alert.tinyId ? `#${alert.tinyId}` : alert.id));
    return [{ source: 'alert', status: 'ok', signals }];
  }

  return {
    sources: SOURCES,
    async read(query) {
      if (query.cloudId === null) {
        return [
          {
            source: 'alert',
            status: 'unavailable',
            reason: SOURCE_REASONS.noSite,
            cause: 'failed',
          },
        ];
      }
      try {
        return await read(query, query.cloudId);
      } catch (error) {
        return unavailable(SOURCES, error);
      }
    },
  };
}
