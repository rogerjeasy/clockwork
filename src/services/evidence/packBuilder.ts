import { effectiveAwareness } from '../../domain/awareness/effective';
import { demoMarkOf } from '../../domain/evidence/demo';
import type { OutputOf } from '@clockwork/shared';
import type { Regime, Template } from '@clockwork/shared/rules';
import type { RecordChange } from '../../domain/evidence/changes';
import {
  decisionsFile,
  evidenceLog,
  packManifest,
  timelineFile,
  VERIFY_TEXT,
  type PackFile,
} from '../../domain/evidence/pack';
import { evidenceReport, type ChainStatus } from '../../domain/evidence/report';
import { VERIFY_PAGE } from '../../domain/evidence/verifyPage';
import { timelineEntry, type StoredEvent } from '../../domain/evidence/timeline';
import { templateReportFor } from '../../domain/rules/builtin';
import type { ObligationView } from '../../domain/obligations/view';
import { RuleError } from '../../platform/errors';
import type { ArchivePort, EvidenceRendererPort } from '../../ports/evidencePack';
import type { NoticeRendererPort } from '../../ports/noticeRenderer';
import { noticeBytes, onCurrentEdition, savedDocument } from '../drafts/noticeFile';
import type { IncidentSnapshot } from '../incident/incidentReader';
import { replayView, timelineContext } from './record';

// The evidence pack (F7 P2): the record as a PDF, every filed notice, the
// decision records, the log exactly as hashed, how to verify it, and a manifest
// of every file's digest.

/** Larger packs are refused here; the Confluence record carries them (F7 P6). */
export const MAX_PACK_BYTES = 3_000_000;
const TOO_LARGE =
  'This evidence pack is too large to download from the panel. Open the Confluence record to take it.';
const EARLIER_EDITION =
  'This version was filed on an earlier edition of the form, so it is kept here as saved, without a PDF: the PDF’s labels come from the current form.';

export interface PackDeps {
  readonly regimes: readonly Regime[];
  readonly templates: readonly Template[];
  readonly noticeRenderer: NoticeRendererPort;
  readonly recordRenderer: EvidenceRendererPort;
  readonly archive: ArchivePort;
  readonly sha256Bytes: (bytes: Uint8Array) => string;
}

export interface PackInput {
  readonly snapshot: IncidentSnapshot;
  readonly events: readonly StoredEvent[];
  readonly obligations: readonly ObligationView[];
  readonly chain: ChainStatus;
  readonly by: string;
  readonly nameOf: (accountId: string) => string;
}

const json = (value: unknown) => new TextEncoder().encode(`${JSON.stringify(value, null, 2)}\n`);

/** Each filed version of a notice, as a notice export writes it, masked the same way. */
async function filedNotices(deps: PackDeps, input: PackInput): Promise<PackFile[]> {
  const { snapshot } = input;
  const files: PackFile[] = [];
  for (const submission of snapshot.records.submissions) {
    const obligation = input.obligations.find((o) => o.key === submission.obligationKey);
    const version = snapshot.drafts.find(
      (d) =>
        d.obligationKey === submission.obligationKey && d.version === submission.draft?.version,
    );
    const form =
      obligation && templateReportFor(deps.templates, obligation.regime.id, obligation.kind);
    if (!obligation || !version || !form || !snapshot.profile) continue;
    const notice = { profile: snapshot.profile, obligation, ...form };
    if (!onCurrentEdition(notice, version)) {
      const name = `${snapshot.issue.key}-${obligation.regime.id}-${version.template.report}-v${String(version.version)}`;
      files.push({
        path: `notices/${name}.saved.json`,
        bytes: json({ note: EARLIER_EDITION, version }),
      });
      continue;
    }
    const demo = demoMarkOf(input.events) !== null;
    const doc = savedDocument({ ...snapshot, demo }, { notice, version }, input.nameOf);
    for (const format of ['pdf', 'json'] as const) {
      const { filename, file } = await noticeBytes(doc, format, deps.noticeRenderer);
      files.push({ path: `notices/${filename}`, bytes: file.bytes });
    }
  }
  return files;
}

/** `INC-412-evidence-20261114T0450Z.zip`: a folder of packs sorts by incident, then by time. */
function packName(issueKey: string, at: string): string {
  const stamp = at.slice(0, 16).replace(/[-:]/g, '');
  return `${issueKey}-evidence-${stamp}Z.zip`;
}

/** The pack's files and the record they were written from, for a download or the Confluence record. */
export async function assemblePack(deps: PackDeps, input: PackInput) {
  const { snapshot, events } = input;
  const context = timelineContext(snapshot.profile, deps.regimes, input.obligations);
  const changes = events.flatMap((e): RecordChange[] => (e.change ? [e.change] : []));
  const zone = snapshot.profile?.entities[0]?.zone ?? 'UTC';
  const entries = events.map((event) => timelineEntry(event, context));
  const report = evidenceReport({
    issue: snapshot.issue,
    awarenessAt: effectiveAwareness(snapshot.issue.createdAt, snapshot.records),
    obligations: input.obligations,
    submissions: snapshot.records.submissions,
    decisions: changes.flatMap((c) => (c.kind === 'decision' ? [c] : [])),
    entries,
    chain: input.chain,
    generatedAt: snapshot.now,
    generatedBy: input.by,
    zone,
    nameOf: input.nameOf,
    context,
    drill: snapshot.records.drill !== undefined,
    demo: demoMarkOf(events) !== null,
  });
  const files: PackFile[] = [
    { path: 'evidence-record.pdf', bytes: (await deps.recordRenderer.recordPdf(report)).bytes },
    ...(await filedNotices(deps, input)),
    { path: 'decisions.json', bytes: json(decisionsFile(snapshot.issue.key, changes)) },
    { path: 'evidence-log.json', bytes: json(evidenceLog(snapshot.issue.key, events)) },
    { path: 'timeline.json', bytes: json(timelineFile(snapshot.issue.key, entries, input.nameOf)) },
    {
      path: 'replay.json',
      bytes: json(replayView(snapshot, events, deps.regimes, input.obligations)),
    },
    { path: 'VERIFY.txt', bytes: new TextEncoder().encode(VERIFY_TEXT) },
    { path: 'verify.html', bytes: new TextEncoder().encode(VERIFY_PAGE) },
  ];
  const manifest = packManifest(
    {
      issueKey: snapshot.issue.key,
      generatedAt: snapshot.now,
      generatedBy: input.by,
      chain: input.chain,
      files,
    },
    deps.sha256Bytes,
  );
  const all = [...files, { path: 'manifest.json', bytes: json(manifest) }];
  return { report, files: all, zip: deps.archive.zip(all, snapshot.now) };
}

/** The evidence pack as the browser downloads it. */
export async function buildPack(
  deps: PackDeps,
  input: PackInput,
): Promise<OutputOf<'v1.evidence.exportPack'>> {
  const { snapshot } = input;
  const { files, zip } = await assemblePack(deps, input);
  if (zip.byteLength > MAX_PACK_BYTES) throw new RuleError(TOO_LARGE);
  return {
    filename: packName(snapshot.issue.key, snapshot.now),
    mediaType: 'application/zip',
    base64: Buffer.from(zip).toString('base64'),
    files: files.length,
  };
}
