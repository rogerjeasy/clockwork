import { DISCLAIMER, DRILL_COPY, EVIDENCE_COPY } from '@clockwork/shared';
import type { DrillReportDocument } from '../../domain/drill/reportDocument';
import type { DrillReportRendererPort } from '../../ports/drillReportRenderer';
import { createLayout, SIZE, SUBTLE } from './layout';

export interface DrillReportPdfDeps {
  /** Written into the PDF's producer field. */
  readonly producer: string;
}

/** Lays out a drill's report (F10) in the evidence record's style. */
export function createDrillReportPdf(deps: DrillReportPdfDeps): DrillReportRendererPort {
  return {
    async reportPdf(report: DrillReportDocument) {
      const layout = await createLayout();
      const { pdf, regular, bold, write, gap } = layout;

      write(report.title, bold, SIZE.title);
      gap(6);
      for (const [label, value] of report.meta) {
        write(EVIDENCE_COPY.report.line(label, value), regular, SIZE.small, SUBTLE);
      }
      for (const section of report.sections) {
        gap(14);
        write(section.heading, bold, SIZE.heading + 2);
        if (section.lines.length === 0) write(DRILL_COPY.report.none, regular, SIZE.body, SUBTLE);
        for (const line of section.lines) {
          gap(3);
          write(line, regular, SIZE.body);
        }
      }

      if (layout.approximated()) {
        gap(10);
        write(EVIDENCE_COPY.report.approximated, bold, SIZE.small);
      }
      layout.footer((page, pages) => [
        report.footer,
        `${DISCLAIMER} Page ${String(page)} of ${String(pages)}`,
      ]);

      pdf.setTitle(report.title);
      pdf.setSubject(report.issueKey);
      pdf.setProducer(deps.producer);
      pdf.setCreator(deps.producer);
      // The drill's own end, so the same report always renders to the same bytes.
      pdf.setCreationDate(new Date(report.generatedAt));
      pdf.setModificationDate(new Date(report.generatedAt));
      return { bytes: await pdf.save(), approximated: layout.approximated() };
    },
  };
}
