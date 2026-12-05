import { DISCLAIMER, EVIDENCE_COPY } from '@clockwork/shared';
import type { EvidenceReport } from '../../domain/evidence/report';
import type { EvidenceRendererPort } from '../../ports/evidencePack';
import { createLayout, SIZE, SUBTLE } from './layout';

const R = EVIDENCE_COPY.report;
const INDENT = 12;

export interface EvidencePdfDeps {
  /** Written into the PDF's producer field. */
  readonly producer: string;
}

/** Lays out the evidence record (F7 P2): heading, obligations, decision records, timeline. */
export function createEvidencePdf(deps: EvidencePdfDeps): EvidenceRendererPort {
  return {
    async recordPdf(report: EvidenceReport) {
      const layout = await createLayout();
      const { pdf, regular, bold, write, gap } = layout;
      const section = (title: string, empty: boolean) => {
        gap(14);
        write(title, bold, SIZE.heading + 2);
        if (empty) write(R.none, regular, SIZE.body, SUBTLE);
      };

      write(report.title, bold, SIZE.title);
      gap(6);
      if (report.banner !== null) {
        write(report.banner, bold, SIZE.body);
        gap(6);
      }
      for (const [label, value] of report.meta) {
        write(R.line(label, value), regular, SIZE.small, SUBTLE);
      }

      section(R.obligations, report.obligations.length === 0);
      for (const obligation of report.obligations) {
        gap(6);
        write(obligation.title, bold, SIZE.body);
        write(R.recipient(obligation.counterpart, obligation.outcome), regular, SIZE.body);
      }

      section(R.decisions, report.decisions.length === 0);
      for (const decision of report.decisions) {
        gap(6);
        write(decision.title, bold, SIZE.body);
        write(R.decided(decision.by), regular, SIZE.small, SUBTLE);
        for (const line of decision.lines) write(line, regular, SIZE.small);
        if (decision.facts.length > 0) {
          write(R.facts, bold, SIZE.small);
          for (const fact of decision.facts) write(fact, regular, SIZE.small, undefined, INDENT);
        }
      }

      section(R.timeline, report.timeline.length === 0);
      for (const entry of report.timeline) {
        gap(6);
        write(entry.heading, regular, SIZE.small, SUBTLE);
        write(entry.title, bold, SIZE.body);
        for (const line of entry.lines) write(line, regular, SIZE.small, undefined, INDENT);
        write(R.hash(entry.hash), regular, SIZE.small, SUBTLE, INDENT);
      }

      if (layout.approximated()) {
        gap(10);
        write(R.approximated, bold, SIZE.small);
      }
      layout.footer((page, pages) => [
        report.footer,
        `${DISCLAIMER} Page ${String(page)} of ${String(pages)}`,
      ]);

      pdf.setTitle(report.title);
      pdf.setSubject(report.issueKey);
      pdf.setProducer(deps.producer);
      pdf.setCreator(deps.producer);
      // The record's own time, so the same record always renders to the same bytes.
      pdf.setCreationDate(new Date(report.generatedAt));
      pdf.setModificationDate(new Date(report.generatedAt));
      return { bytes: await pdf.save(), approximated: layout.approximated() };
    },
  };
}
