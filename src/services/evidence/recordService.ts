import { EVIDENCE_COPY, type RoleMapping } from '@clockwork/shared';
import { NotFoundError, PermissionError, UpstreamUnavailable } from '../../platform/errors';
import type { CommentPort } from '../../ports/comments';
import type { ConfluencePort, ConfluenceReach, RecordPageRef } from '../../ports/confluence';
import type { IncidentRecordState, RecordStatePort, SpaceState } from '../../ports/recordState';
import type { EvidenceReport } from '../../domain/evidence/report';
import type { StoredEvent } from '../../domain/evidence/timeline';
import { createIncidentReader, type IncidentReaderDeps } from '../incident/incidentReader';
import { assemblePack, type PackDeps } from './packBuilder';
import { createRecordSpace } from './recordSpace';
import { allObligations, chainStatus, recordNamer, timelineContext } from './record';
import type { Hasher } from '../../domain/evidence/chain';

// The Confluence Regulatory Record (F7.3): run by the record consumer, as the
// app, one job at a time. The evidence log stays the record (ADR-20); the page
// is a rendering of it, rebuilt whenever the chain head moves.

const C = EVIDENCE_COPY.record;

export interface RecordServiceDeps extends IncidentReaderDeps, PackDeps {
  readonly confluence: ConfluencePort;
  readonly state: RecordStatePort;
  readonly comments: CommentPort;
  readonly roleMapping: () => Promise<RoleMapping | null>;
  readonly sha256: Hasher;
}

/** Where an incident's record stands, for the Evidence tab (F7 C6, C7). */
export interface RecordStatus {
  readonly status: 'not_connected' | 'pending' | 'ready';
  readonly url: string | null;
  readonly syncedAt: string | null;
}

export interface RecordService {
  /** Brings the incident's page up to date with its chain. */
  /** `force` rewrites the page even when the bookkeeping says it is current (F7 C8). */
  syncIncident(
    issueId: string,
    options?: { readonly force?: boolean },
  ): Promise<'synced' | 'unchanged' | 'unavailable' | 'restricted' | 'drill'>;
  /** Gives the space to exactly the groups holding an evidence role. */
  syncReaders(): Promise<void>;
  status(issueId: string, headSeq: number | null): Promise<RecordStatus>;
}

/**
 * Where an incident's record stands, read from the bookkeeping alone, so the
 * Evidence tab never waits on Confluence (F7 C6, C7).
 */
export async function recordStatusOf(
  state: RecordStatePort,
  issueId: string,
  headSeq: number | null,
): Promise<RecordStatus> {
  const [reach, saved] = await Promise.all([state.reach(), state.incident(issueId)]);
  const url = saved?.url ?? null;
  if (reach?.status === 'unavailable') return { status: 'not_connected', url, syncedAt: null };
  const ready = saved !== null && headSeq !== null && saved.syncedSeq >= headSeq;
  return ready
    ? { status: 'ready', url, syncedAt: saved.syncedAt }
    : { status: 'pending', url, syncedAt: saved?.syncedAt ?? null };
}

export function createRecordService(deps: RecordServiceDeps): RecordService {
  const reader = createIncidentReader(deps);
  const { confluence, state } = deps;
  const recordSpace = createRecordSpace(deps);

  /** Writes the page as the next version, or creates it; returns whether it is new. */
  async function writePage(
    space: SpaceState,
    title: string,
    report: EvidenceReport,
    saved: IncidentRecordState | null,
    message: string,
  ): Promise<{ page: RecordPageRef; created: boolean }> {
    const known = saved && { id: saved.pageId, version: saved.pageVersion, url: saved.url };
    const page = known ?? (await confluence.findPage(space.spaceId, title));
    if (!page)
      return { page: await confluence.createPage(space.spaceId, title, report), created: true };
    try {
      return { page: await confluence.updatePage(page, title, report, message), created: false };
    } catch (error) {
      // Edited in Confluence since (a stale version) or deleted: read it again.
      if (!(error instanceof UpstreamUnavailable || error instanceof NotFoundError)) throw error;
      const fresh = await confluence.findPage(space.spaceId, title);
      if (!fresh)
        return { page: await confluence.createPage(space.spaceId, title, report), created: false };
      return { page: await confluence.updatePage(fresh, title, report, message), created: false };
    }
  }

  /** The record as the page and the pack show it. */
  async function build(issueId: string, events: readonly StoredEvent[]) {
    const snapshot = await reader.read(issueId, 'system');
    const obligations = allObligations(snapshot, deps.regimes);
    const context = timelineContext(snapshot.profile, deps.regimes, obligations);
    const nameOf = await recordNamer(deps.jira, events, context);
    const pack = await assemblePack(deps, {
      snapshot,
      events,
      obligations,
      chain: chainStatus(events, deps.sha256),
      by: 'system',
      nameOf,
    });
    return { snapshot, ...pack };
  }

  /** The incident learns where its record is; never what it says (ADR-7). */
  function linkComment(issueId: string, title: string, url: string | null) {
    return deps.comments.addInternal(issueId, [
      [
        { kind: 'text', text: C.commentLead },
        url === null ? { kind: 'text', text: title } : { kind: 'link', text: title, href: url },
        { kind: 'text', text: C.commentTail },
      ],
    ]);
  }

  async function writeRecord(
    issueId: string,
    events: readonly StoredEvent[],
    headSeq: number,
    saved: IncidentRecordState | null,
    reach: Extract<ConfluenceReach, { status: 'available' }>,
    at: string,
  ) {
    const space = await recordSpace.ensure(reach);
    // The readers follow the role mapping even when a readers job was lost (F7 C2).
    await recordSpace.syncReaders();
    const { snapshot, report, files, zip } = await build(issueId, events);
    const title = EVIDENCE_COPY.report.pageTitle(snapshot.issue.key);
    const { page } = await writePage(space, title, report, saved, C.pageVersion(headSeq));
    let progress: IncidentRecordState = {
      issueKey: snapshot.issue.key,
      pageId: page.id,
      pageVersion: page.version,
      url: page.url,
      syncedSeq: saved?.syncedSeq ?? 0,
      syncedAt: saved?.syncedAt ?? at,
      attached: [...(saved?.attached ?? [])],
      commented: saved?.commented ?? false,
    };
    // Each step is kept as it lands: a refusal never makes the next run look for
    // the page again or comment twice, and the head moves only at the end.
    const keep = (next: Partial<IncidentRecordState>) => {
      progress = { ...progress, ...next };
      return state.saveIncident(issueId, progress);
    };
    await keep({});
    if (!progress.commented) {
      await linkComment(snapshot.issue.id, title, page.url);
      await keep({ commented: true });
    }
    await confluence.attach(page.id, {
      filename: `${snapshot.issue.key}-evidence-pack.zip`,
      mediaType: 'application/zip',
      bytes: zip,
    });
    for (const file of files) {
      const filename = file.path.slice('notices/'.length);
      const notice = file.path.startsWith('notices/') && filename.endsWith('.pdf');
      if (!notice || progress.attached.includes(filename)) continue;
      await confluence.attach(page.id, {
        filename,
        mediaType: 'application/pdf',
        bytes: file.bytes,
      });
      await keep({ attached: [...progress.attached, filename] });
    }
    await keep({ syncedSeq: headSeq, syncedAt: at });
  }

  return {
    async syncIncident(issueId, options = {}) {
      const events = await deps.incidents.chain(issueId);
      // A drill's evidence never joins the Regulatory Record of real incidents (F10).
      if (events.some((event) => event.change?.kind === 'drill_started')) return 'drill';
      const issue = await deps.jira.getIssue(issueId);
      // Stamped as a drill when Jira created it, before its start reached the chain (ADR-39).
      if (issue.drillId !== undefined) return 'drill';
      const head = events.at(-1);
      const saved = await state.incident(issueId);
      // Its readers might not be allowed to see this incident in Jira, and one
      // space cannot narrow by issue security: such incidents stay in Jira, and a
      // page written before the level was set is withdrawn, current or not (F7 C10).
      if (issue.secured === true) {
        if (saved) {
          await confluence.removePage(saved.pageId);
          await state.clearIncident(issueId);
        }
        return 'restricted';
      }
      const current = saved !== null && head !== undefined && saved.syncedSeq >= head.seq;
      if (!head || (current && options.force !== true)) return 'unchanged';
      const reach = await confluence.reach();
      const at = deps.now();
      await state.saveReach({ status: reach.status, at });
      if (reach.status === 'unavailable') return 'unavailable';
      try {
        await writeRecord(issueId, events, head.seq, saved, reach, at);
      } catch (error) {
        // Refused part-way (the app's access to the space taken away): say so, as
        // for a site Clockwork cannot reach, rather than leave the tab waiting.
        if (!(error instanceof PermissionError)) throw error;
        await state.saveReach({ status: 'unavailable', at });
        return 'unavailable';
      }
      return 'synced';
    },

    syncReaders: () => recordSpace.syncReaders(),
    status: (issueId, headSeq) => recordStatusOf(state, issueId, headSeq),
  };
}
