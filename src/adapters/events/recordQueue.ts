import { z } from 'zod';
import type { RecordQueuePort } from '../../ports/recordQueue';

// The Confluence record's jobs on the `regulatory-record` queue (F7 C4).
// Delivery is at least once and jobs run one at a time, so two jobs never
// create the space or the same page together, and a repeated job finds the
// page already up to date.

/** A burst of evidence (a decision, then a draft, then an export) becomes one page update. */
export const RECORD_DELAY_SECONDS = 30;
const CONCURRENCY = { key: 'regulatory-record', limit: 1 } as const;

export const recordJobSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('incident'),
    issueId: z.string().min(1).max(32),
    /** Asked for by a person: rewrite the page even if the bookkeeping says it is current. */
    force: z.boolean().optional(),
  }),
  z.object({ kind: z.literal('readers') }),
]);
export type RecordJob = z.infer<typeof recordJobSchema>;

interface PushEvent {
  readonly body: RecordJob;
  readonly delayInSeconds?: number;
  readonly concurrency: { readonly key: string; readonly limit: number };
}

export interface RecordQueueDeps {
  /** `new Queue({ key: 'regulatory-record' }).push`. */
  readonly push: (event: PushEvent) => Promise<unknown>;
}

export function createRecordQueue(deps: RecordQueueDeps): RecordQueuePort {
  return {
    async incidentChanged(issueId) {
      await deps.push({
        body: { kind: 'incident', issueId },
        delayInSeconds: RECORD_DELAY_SECONDS,
        concurrency: CONCURRENCY,
      });
    },
    async incidentNow(issueId) {
      await deps.push({
        body: { kind: 'incident', issueId, force: true },
        concurrency: CONCURRENCY,
      });
    },
    async readersChanged() {
      await deps.push({ body: { kind: 'readers' }, concurrency: CONCURRENCY });
    },
  };
}
