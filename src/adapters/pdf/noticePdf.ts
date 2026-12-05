import { DISCLAIMER, NOTICE_COPY } from '@clockwork/shared';
import { formatDual } from '@clockwork/shared/time';
import type { NoticeDocument } from '../../domain/drafts/export';
import type { NoticeRendererPort, RenderedPdf } from '../../ports/noticeRenderer';
import { createLayout, SIZE, SUBTLE } from './layout';

export interface NoticePdfDeps {
  /** Written into the PDF's producer field. */
  readonly producer: string;
}

/**
 * Renders a notice (F5.2 E6). When a character had to be approximated, the
 * PDF says the JSON export has the exact text.
 */
export function createNoticePdf(deps: NoticePdfDeps): NoticeRendererPort {
  return {
    async pdf(doc: NoticeDocument): Promise<RenderedPdf> {
      const layout = await createLayout();
      const { pdf, regular, bold, write, gap } = layout;

      if (doc.demo === true) {
        write(NOTICE_COPY.demo, bold, SIZE.heading);
        gap(4);
      }
      write(doc.title, bold, SIZE.title);
      write(`${doc.report.label} · ${doc.obligationTitle}`, regular, SIZE.body, SUBTLE);
      gap(8);
      const meta: [string, string][] = [
        ['Incident', doc.issueKey],
        ['Recipient', doc.counterpart],
        ...(doc.entityName ? [['Legal entity', doc.entityName] as [string, string]] : []),
        [
          'Version',
          `${String(doc.version)}, saved by ${doc.savedByName}, ${formatDual(doc.savedAt, doc.zone)}`,
        ],
        ['Content hash', doc.contentHash],
        ...doc.approvalLines.map((line): [string, string] => ['Approval', line]),
        ['Form', doc.citation.ref],
      ];
      for (const [label, value] of meta) write(`${label}: ${value}`, regular, SIZE.small, SUBTLE);
      if (doc.masked > 0) {
        gap(4);
        write(NOTICE_COPY.masked(doc.masked), bold, SIZE.small);
      }
      for (const field of doc.fields) {
        gap(10);
        write(`${field.id}  ${field.label}`, bold, SIZE.heading);
        if (field.required !== 'mandatory') {
          write(NOTICE_COPY.requirement[field.required], regular, SIZE.small, SUBTLE);
        }
        write(field.display, regular, SIZE.body);
      }
      if (layout.approximated()) {
        gap(10);
        write(NOTICE_COPY.approximated, bold, SIZE.small);
      }

      const stamp = `Clockwork · version ${String(doc.version)} · hash ${doc.contentHash.slice(0, 16)}… · exported ${formatDual(doc.exportedAt, doc.zone)}`;
      layout.footer((page, pages) => [
        ...(doc.demo === true ? [NOTICE_COPY.demo] : []),
        stamp,
        `${DISCLAIMER} Page ${String(page)} of ${String(pages)}`,
      ]);

      pdf.setTitle(`${doc.title} · ${doc.issueKey} · version ${String(doc.version)}`);
      pdf.setSubject(doc.obligationTitle);
      pdf.setProducer(deps.producer);
      pdf.setCreator(deps.producer);
      pdf.setCreationDate(new Date(doc.exportedAt));
      pdf.setModificationDate(new Date(doc.exportedAt));
      return { bytes: await pdf.save(), approximated: layout.approximated() };
    },
  };
}
