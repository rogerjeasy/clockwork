import type { ChainCheck, EvidenceAnswer, EvidenceView, NextAction } from '@clockwork/shared';
import { allows } from '../../domain/access/policy';
import { AGENT_COPY } from './copy';
import { rolesAdmittedBy, type Presenter } from './present';

type EvidenceFacts = Omit<
  EvidenceAnswer,
  'generatedAt' | 'timeZone' | 'nextAction' | 'notes' | 'incident'
>;

/**
 * Where an incident's evidence stands: the chain as verified on the server
 * just now, the Confluence record and where the pack is downloaded. The pack
 * itself is never built here; the Evidence tab builds it and records who took it.
 */
export function evidenceFacts(
  p: Presenter,
  issueKey: string,
  view: EvidenceView,
  check: ChainCheck,
): EvidenceFacts {
  const broken = check.status === 'broken' ? check : null;
  return {
    chain: {
      status: check.status,
      events: check.status === 'empty' ? 0 : check.events,
      brokenAt: broken?.brokenAt ?? null,
      reason: broken && AGENT_COPY.chainBreak[broken.reason],
      headHash: check.status === 'valid' ? check.headHash : null,
      verifiedAt: p.time(check.verifiedAt),
    },
    record: view.record
      ? {
          status: view.record.status,
          url: view.record.url,
          syncedAt: view.record.syncedAt === null ? null : p.time(view.record.syncedAt),
        }
      : null,
    pack: { canDownload: view.can.exportPack, where: AGENT_COPY.where.evidence(issueKey) },
  };
}

/** Act on a broken chain at once; otherwise take the pack to whoever asked for it. */
export function evidenceNextAction(issueKey: string, check: ChainCheck): NextAction {
  if (check.status === 'broken') {
    return {
      action: AGENT_COPY.next.reportBrokenChain,
      owner: AGENT_COPY.owner.jiraAdmin,
      where: null,
    };
  }
  return {
    action:
      check.status === 'empty' ? AGENT_COPY.next.nothingRecorded : AGENT_COPY.next.downloadPack,
    owner: AGENT_COPY.owner.anyOf(rolesAdmittedBy((facts) => allows('evidence.export', facts))),
    where: AGENT_COPY.where.evidence(issueKey),
  };
}
