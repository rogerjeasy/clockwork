import type { NoticeDocument } from '../domain/drafts/export';

export interface RenderedPdf {
  readonly bytes: Uint8Array;
  /** True when some characters could not be written in the PDF's font and were approximated. */
  readonly approximated: boolean;
}

/** Turns a notice into a PDF (F5.2 E6, E7). */
export interface NoticeRendererPort {
  pdf(doc: NoticeDocument): Promise<RenderedPdf>;
}
