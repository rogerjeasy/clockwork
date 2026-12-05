import type { DrillReportDocument } from '../domain/drill/reportDocument';
import type { RenderedPdf } from './noticeRenderer';

/** Lays out a drill's report as a PDF (F10). */
export interface DrillReportRendererPort {
  reportPdf(document: DrillReportDocument): Promise<RenderedPdf>;
}
