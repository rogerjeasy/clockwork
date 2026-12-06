import {
  MAX_EVIDENCE_ENTRIES,
  type EvidenceView,
  type InputOf,
  type OutputOf,
  type RecordStatusView,
} from '@clockwork/shared';
import { allows } from '../../domain/access/policy';
import { canonicalJson, type Hasher } from '../../domain/evidence/chain';
import { demoMarkOf } from '../../domain/evidence/demo';
import { recordedData } from '../../domain/evidence/recordedData';
import { timelineEntry } from '../../domain/evidence/timeline';
import {
  IntegrityError,
  PermissionError,
  UpstreamUnavailable,
  ValidationError,
} from '../../platform/errors';
import type { RecordQueuePort } from '../../ports/recordQueue';
import type { BoardEventsPort } from '../../ports/boardEvents';
import { appendOnce, withoutKey } from '../incident/appendOnce';
import { createIncidentReader, type IncidentReaderDeps } from '../incident/incidentReader';
import { buildPack, type PackDeps } from './packBuilder';
import {
  accountsIn,
  allObligations,
  assertEvidenceAccess,
  chainStatus,
  namesOf,
  recordNamer,
  replayView,
  timelineContext,
} from './record';
import type { Logger } from '../../platform/logger';

export interface EvidenceServiceDeps extends IncidentReaderDeps, PackDeps {
  readonly sha256: Hasher;
  readonly newId: () => string;
  readonly events: BoardEventsPort;
  /** Where the incident's Confluence record stands (F7 C7); absent before it is wired. */
  readonly recordStatus?: (issueId: string, headSeq: number | null) => Promise<RecordStatusView>;
  readonly recordQueue: RecordQueuePort;
  /** Raises the alert for a broken chain, whoever asked for the check (F7 V7). */
  readonly logger: Pick<Logger, 'error'>;
}

/** The Evidence tab and the evidence pack of one incident (PRODUCT.md F7). */
export interface EvidenceService {
  get(issueKey: string, accountId: string): Promise<EvidenceView>;
  verify(issueKey: string, accountId: string): Promise<OutputOf<'v1.evidence.verify'>>;
  exportPack(
    issueKey: string,
    accountId: string,
    input: InputOf<'v1.evidence.exportPack'>,
  ): Promise<OutputOf<'v1.evidence.exportPack'>>;
  /** The clocks as they stood after each recorded event (F7.4). */
  replay(issueKey: string, accountId: string): Promise<OutputOf<'v1.evidence.replay'>>;
  /** Queues the Confluence record's update now (F7 C8). */
  syncRecord(issueKey: string, accountId: string): Promise<OutputOf<'v1.evidence.syncRecord'>>;
}

// The tab's recorded data stays well inside the contract's limit; a larger
// payload (a decision on a very wide basis) is in the pack in full.
const MAX_DATA = 200_000;
const RESTRICTED: RecordStatusView = { status: 'restricted', url: null, syncedAt: null };
const DRILL_NO_RECORD = 'A drill keeps no Confluence record; its evidence stays in Jira.';
const UNSCHEDULED = 'Clockwork could not schedule the update. Try again in a moment.';
const DATA_TOO_LARGE = '{"note":"Too large to show here; the evidence pack holds it in full."}';

export function createEvidenceService(deps: EvidenceServiceDeps): EvidenceService {
  const reader = createIncidentReader(deps);

  async function read(issueKey: string, accountId: string) {
    const snapshot = await reader.read(issueKey, accountId);
    assertEvidenceAccess(snapshot);
    const events = await deps.incidents.chain(snapshot.issue.id);
    return { snapshot, events, obligations: allObligations(snapshot, deps.regimes) };
  }

  /**
   * The issue, the caller's access and the chain as stored, without folding the
   * records: a stored event that no longer reads as its kind must still be
   * shown, and verification must name it (F7 V7).
   */
  async function readChain(issueKey: string, accountId: string) {
    const issue = await deps.jira.getIssue(issueKey);
    const access = await deps.access.forProject({ accountId, projectKey: issue.projectKey });
    if (!allows('evidence.view', access)) throw new PermissionError();
    return { issue, access, events: await deps.incidents.chain(issue.id) };
  }

  return {
    async get(issueKey, accountId) {
      const { issue, access, events } = await readChain(issueKey, accountId);
      // Obligation titles come from the folded records; a damaged chain falls back to keys.
      const snapshot = await reader.read(issueKey, accountId).catch((error: unknown) => {
        if (error instanceof IntegrityError) return null;
        throw error;
      });
      const profile = snapshot ? snapshot.profile : await deps.profiles.get();
      const obligations = snapshot ? allObligations(snapshot, deps.regimes) : [];
      const context = timelineContext(profile, deps.regimes, obligations);
      const shown = events.slice(-MAX_EVIDENCE_ENTRIES);
      const entries = shown.map((event) => {
        const data = JSON.stringify(JSON.parse(canonicalJson(recordedData(event))), null, 2);
        const entry = timelineEntry(event, context);
        return {
          ...entry,
          details: entry.details.map((detail) =>
            detail.kind === 'people' ? { ...detail, accountIds: [...detail.accountIds] } : detail,
          ),
          data: data.length > MAX_DATA ? DATA_TOO_LARGE : data,
        };
      });
      const last = events.at(-1);
      const mark = demoMarkOf(events);
      const [people, record] = await Promise.all([
        namesOf(deps.jira, accountsIn(entries)),
        issue.secured === true
          ? deps.recordStatus && RESTRICTED
          : // A drill keeps no Confluence record, so the tab says nothing of one (F10).
            snapshot?.records.drill
            ? undefined
            : deps.recordStatus?.(issue.id, last?.seq ?? null),
      ]);
      return {
        generatedAt: deps.now(),
        issueKey: issue.key,
        entries,
        omitted: events.length - shown.length,
        head: last ? { seq: last.seq, hash: last.hash } : null,
        people: (people ?? []).map(({ accountId: id, displayName }) => ({
          accountId: id,
          displayName,
        })),
        degraded: people === null ? ['people'] : [],
        can: { exportPack: allows('evidence.export', access) },
        ...(record && { record }),
        ...(mark && { demo: { requestedBy: mark.requestedBy, at: mark.at } }),
      };
    },

    async verify(issueKey, accountId) {
      const { events } = await readChain(issueKey, accountId);
      const check = chainStatus(events, deps.sha256);
      // A broken chain means stored evidence changed: worth an alert (F7 V7).
      if (check.status === 'broken') {
        deps.logger.error('evidence.chain_broken', {
          component: 'evidence',
          issueKey,
          outcome: check.reason,
        });
      }
      return { ...check, verifiedAt: deps.now() };
    },

    async replay(issueKey, accountId) {
      const { snapshot, events, obligations } = await read(issueKey, accountId);
      return replayView(snapshot, events, deps.regimes, obligations);
    },

    async syncRecord(issueKey, accountId) {
      const snapshot = await reader.read(issueKey, accountId);
      assertEvidenceAccess(snapshot);
      if (snapshot.records.drill) throw new ValidationError(DRILL_NO_RECORD);
      try {
        await deps.recordQueue.incidentNow(snapshot.issue.id);
      } catch (cause) {
        throw new UpstreamUnavailable(UNSCHEDULED, { cause });
      }
      return { scheduled: true };
    },

    async exportPack(issueKey, accountId, input) {
      // Built before it is recorded: a pack refused (too large) is never on the record as taken.
      const { snapshot, events, obligations } = await read(issueKey, accountId);
      if (!allows('evidence.export', snapshot.access)) throw new PermissionError();
      const context = timelineContext(snapshot.profile, deps.regimes, obligations);
      const nameOf = await recordNamer(deps.jira, events, context);
      const pack = await buildPack(deps, {
        snapshot,
        events,
        obligations,
        chain: chainStatus(events, deps.sha256),
        by: accountId,
        nameOf,
      });
      const coversSeq = events.at(-1)?.seq ?? 0;
      return appendOnce(deps, {
        load: () => reader.read(issueKey, accountId),
        idempotencyKey: input.idempotencyKey,
        request: { issueKey, ...withoutKey('evidence.exportPack', input) },
        actor: accountId,
        // Evidence of a read: no board changes, so open panels need not refetch.
        announce: false,
        change: (current) => ({
          kind: 'pack_exported',
          pack: { id: deps.newId(), coversSeq, by: accountId, at: current.now },
        }),
        answer: () => Promise.resolve(pack),
      });
    },
  };
}
