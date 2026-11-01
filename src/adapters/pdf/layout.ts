import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage, type RGB } from 'pdf-lib';

// What Clockwork's PDFs share (F5.2 E6, F7 P5): A4 pages, wrapped text that
// flows onto new pages, pdf-lib's standard Helvetica (no font file to license
// or ship) and a footer on every page. Characters outside Helvetica's
// Windows-1252 set lose their accents, or become "?", and the layout says so.

// A4 in points, with margins that leave room for the footer.
const PAGE = { width: 595.28, height: 841.89 } as const;
const MARGIN = 50;
const FOOTER = 36;
const LEADING = 1.35;
export const SIZE = { title: 16, heading: 10, body: 10, small: 8, footer: 7 } as const;
export const SUBTLE = rgb(0.35, 0.35, 0.4);

export interface Layout {
  readonly pdf: PDFDocument;
  readonly regular: PDFFont;
  readonly bold: PDFFont;
  /** Writes wrapped text, starting a new page when the current one is full. */
  readonly write: (
    text: string,
    font: PDFFont,
    size: number,
    colour?: RGB,
    indent?: number,
  ) => void;
  readonly gap: (points: number) => void;
  /** The text as the font can write it, noting any character it had to approximate. */
  readonly safe: (font: PDFFont, text: string) => string;
  /** Writes the footer lines on every page; call once, after the content. */
  readonly footer: (lines: (page: number, pages: number) => readonly string[]) => void;
  /** True once some character was approximated. */
  readonly approximated: () => boolean;
}

export async function createLayout(): Promise<Layout> {
  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  let approximated = false;
  const pages: PDFPage[] = [];
  const newPage = () => {
    const added = pdf.addPage([PAGE.width, PAGE.height]);
    pages.push(added);
    return added;
  };
  let page = newPage();
  let y = PAGE.height - MARGIN;
  const safe = (font: PDFFont, text: string) => {
    const written = writable(font, text);
    if (written !== text) approximated = true;
    return written;
  };
  return {
    pdf,
    regular,
    bold,
    safe,
    write: (text, font, size, colour = rgb(0, 0, 0), indent = 0) => {
      const width = PAGE.width - 2 * MARGIN - indent;
      for (const line of wrap(safe(font, text), font, size, width)) {
        if (y - size * LEADING < MARGIN + FOOTER) {
          page = newPage();
          y = PAGE.height - MARGIN;
        }
        y -= size * LEADING;
        page.drawText(line, { x: MARGIN + indent, y, size, font, color: colour });
      }
    },
    gap: (points) => {
      y -= points;
    },
    footer: (lines) => {
      pages.forEach((p, index) => {
        const written = lines(index + 1, pages.length).map((line) => safe(regular, line));
        written.forEach((line, row) => {
          p.drawText(line, {
            x: MARGIN,
            y: MARGIN / 2 + (written.length - 1 - row) * SIZE.footer * LEADING,
            size: SIZE.footer,
            font: regular,
            color: SUBTLE,
          });
        });
      });
    },
    approximated: () => approximated,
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
