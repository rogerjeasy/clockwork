import type { PackFile } from '../domain/evidence/pack';
import type { EvidenceReport } from '../domain/evidence/report';
import type { RenderedPdf } from './noticeRenderer';

export type { PackFile };

/** Lays out the evidence record as a PDF (F7 P2, P5). */
export interface EvidenceRendererPort {
  recordPdf(report: EvidenceReport): Promise<RenderedPdf>;
}

/** Packs files into one archive (F7 P5). */
export interface ArchivePort {
  /** A ZIP of the files, in order; `modifiedAt` (UTC ISO-8601) stamps every entry. */
  zip(files: readonly PackFile[], modifiedAt: string): Uint8Array;
}
