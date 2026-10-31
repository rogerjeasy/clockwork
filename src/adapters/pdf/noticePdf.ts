import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from 'pdf-lib';
import { DISCLAIMER, NOTICE_COPY } from '@clockwork/shared';
import { formatDual } from '@clockwork/shared/time';
import type { NoticeDocument } from '../../domain/drafts/export';
import type { NoticeRendererPort, RenderedPdf } from '../../ports/noticeRenderer';

// A4 in points, with margins that leave room for the footer.
const PAGE = { width: 595.28, height: 841.89 } as const;
const MARGIN = 50;
const FOOTER = 36;
const SIZE = { title: 16, heading: 10, body: 10, small: 8, footer: 7 } as const;
const LEADING = 1.35;
const SUBTLE = rgb(0.35, 0.35, 0.4);

export interface NoticePdfDeps {
  /** Written into the PDF's producer field. */
  readonly producer: string;
}

/**
 * Renders a notice with pdf-lib's standard Helvetica (F5.2 E6): no font file to
 * license or ship. Characters outside its Windows-1252 set lose their accents,
 * or become "?", and the PDF then says the JSON export has the exact text.
 */
export function createNoticePdf(deps: NoticePdfDeps): NoticeRendererPort {
  return {
    async pdf(doc: NoticeDocument): Promise<RenderedPdf> {
      const pdf = await PDFDocument.create();
      const regular = await pdf.embedFont(StandardFonts.Helvetica);
      const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
      const seen = { approximated: false };
      const safe = (font: PDFFont, text: string) => {
        const written = writable(font, text);
        if (written !== text) seen.approximated = true;
        return written;
      };

      const pages: PDFPage[] = [];
      let page = newPage();
      let y = PAGE.height - MARGIN;
      function newPage(): PDFPage {
        const added = pdf.addPage([PAGE.width, PAGE.height]);
        pages.push(added);
        return added;
      }
      const width = PAGE.width - 2 * MARGIN;
      const write = (text: string, font: PDFFont, size: number, colour = rgb(0, 0, 0)) => {
        for (const line of wrap(safe(font, text), font, size, width)) {
          if (y - size * LEADING < MARGIN + FOOTER) {
            page = newPage();
            y = PAGE.height - MARGIN;
          }
          y -= size * LEADING;
          page.drawText(line, { x: MARGIN, y, size, font, color: colour });
        }
      };
      const gap = (points: number) => {
        y -= points;
      };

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
      if (seen.approximated) {
        gap(10);
        write(NOTICE_COPY.approximated, bold, SIZE.small);
      }

      const stamp = safe(
        regular,
        `Clockwork · version ${String(doc.version)} · hash ${doc.contentHash.slice(0, 16)}… · exported ${formatDual(doc.exportedAt, doc.zone)}`,
      );
      pages.forEach((p, index) => {
        const lines = [stamp, `${DISCLAIMER} Page ${String(index + 1)} of ${String(pages.length)}`];
        lines.forEach((line, row) => {
          p.drawText(line, {
            x: MARGIN,
            y: MARGIN / 2 + (lines.length - 1 - row) * SIZE.footer * LEADING,
            size: SIZE.footer,
            font: regular,
            color: SUBTLE,
          });
        });
      });

      pdf.setTitle(`${doc.title} · ${doc.issueKey} · version ${String(doc.version)}`);
      pdf.setSubject(doc.obligationTitle);
      pdf.setProducer(deps.producer);
      pdf.setCreator(deps.producer);
      pdf.setCreationDate(new Date(doc.exportedAt));
      pdf.setModificationDate(new Date(doc.exportedAt));
      return { bytes: await pdf.save(), approximated: seen.approximated };
    },
  };
}

/** The text with what the font cannot encode approximated: accents dropped, else "?". */
function writable(font: PDFFont, text: string): string {
  let result = '';
  for (const char of text.replace(/\r\n?/g, '\n').replace(/\t/g, ' ')) {
    if (char === '\n' || encodes(font, char)) {
      result += char;
      continue;
    }
    const plain = char.normalize('NFD').replace(/\p{M}/gu, '');
    result += plain !== '' && encodes(font, plain) ? plain : (APPROXIMATIONS[char] ?? '?');
  }
  return result;
}

// Letters without a decomposition into a base letter and an accent.
const APPROXIMATIONS: Readonly<Record<string, string>> = {
  Ł: 'L',
  ł: 'l',
  Đ: 'D',
  đ: 'd',
  ß: 'ss',
};

function encodes(font: PDFFont, char: string): boolean {
  try {
    font.encodeText(char);
    return true;
  } catch {
    return false;
  }
}

/** Lines that fit the width, breaking at spaces, and inside a word only when it alone is too long. */
function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const word of paragraph.split(' ')) {
      const candidate = line === '' ? word : `${line} ${word}`;
      if (font.widthOfTextAtSize(candidate, size) <= width) {
        line = candidate;
        continue;
      }
      if (line !== '') lines.push(line);
      line = word;
      while (font.widthOfTextAtSize(line, size) > width) {
        let cut = line.length - 1;
        while (cut > 1 && font.widthOfTextAtSize(line.slice(0, cut), size) > width) cut -= 1;
        lines.push(line.slice(0, cut));
        line = line.slice(cut);
      }
    }
    lines.push(line);
  }
  return lines;
}
