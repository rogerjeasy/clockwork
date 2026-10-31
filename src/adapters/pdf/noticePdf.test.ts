import { inflateSync } from 'node:zlib';
import { PDFArray, PDFDocument, PDFRawStream, type PDFRef } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import type { NoticeDocument } from '../../domain/drafts/export';
import { createNoticePdf } from './noticePdf';

const doc = (overrides: Partial<NoticeDocument> = {}): NoticeDocument => ({
  issueKey: 'INC-412',
  obligationTitle: 'DORA · Initial notification',
  counterpart: 'Central Bank of Ireland',
  entityName: 'Northwind Payments Ltd',
  savedByName: 'Tomasz Nowak',
  zone: 'Europe/Dublin',
  exportedAt: '2026-11-14T04:50:00.000Z',
  title: 'DORA major ICT-related incident report',
  regime: 'eu-dora',
  templateVersion: '2026.10',
  report: { id: 'initial', label: 'Initial' },
  citation: {
    ref: 'Implementing Regulation (EU) 2025/302',
    url: 'https://eur-lex.europa.eu/eli/reg_impl/2025/302/oj',
  },
  version: 2,
  contentHash: 'a'.repeat(64),
  savedBy: 'acc-tomasz',
  savedAt: '2026-11-14T03:20:00.000Z',
  fields: [
    {
      id: '2.1',
      label: 'Incident reference code',
      type: 'text',
      required: 'mandatory',
      value: 'INC-412',
      display: 'INC-412',
      masked: 0,
    },
    {
      id: '2.4',
      label: 'Description of the major ICT-related incident',
      type: 'long_text',
      required: 'mandatory',
      value: 'x',
      display: 'Card authorisations have failed since 01:05. '.repeat(40),
      masked: 0,
    },
  ],
  masked: 0,
  missingRequired: [],
  approval: { required: [], given: [] },
  approvalLines: ['No approval is required for this notice.'],
  ...overrides,
});

const renderer = createNoticePdf({ producer: 'Clockwork test' });

/** The text drawn on each page, read back from the PDF's own content streams. */
async function pagesText(bytes: Uint8Array): Promise<string[]> {
  const pdf = await PDFDocument.load(bytes);
  return pdf.getPages().map((page) => {
    const contents = page.node.Contents();
    const streams =
      contents instanceof PDFArray
        ? contents.asArray().map((ref) => pdf.context.lookup(ref as PDFRef))
        : [contents];
    const operators = streams
      .map((stream) =>
        stream instanceof PDFRawStream ? inflateSync(stream.contents).toString('latin1') : '',
      )
      .join('\n');
    return [...operators.matchAll(/<([0-9A-Fa-f]*)> Tj/g)]
      .map((match) => Buffer.from(match[1] ?? '', 'hex').toString('latin1'))
      .join('\n');
  });
}

const field = (overrides: Partial<NoticeDocument['fields'][number]>) => ({
  id: '2.9',
  label: 'Recurring incident',
  type: 'boolean' as const,
  required: 'mandatory' as const,
  value: false,
  display: 'No',
  masked: 0,
  ...overrides,
});

describe('NoticePdf (F5.2 E6)', () => {
  it('writes a PDF that opens, titled after the notice, long text running onto further pages', async () => {
    const long = doc().fields[1];
    if (!long) throw new Error('the sample has a long field');
    const { bytes, approximated } = await renderer.pdf(
      doc({ fields: Array.from({ length: 6 }, () => long) }),
    );
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getTitle()).toBe('DORA major ICT-related incident report · INC-412 · version 2');
    expect(pdf.getPageCount()).toBeGreaterThan(1);
    expect(approximated).toBe(false);
  });

  it('approximates what Helvetica cannot write, and says so', async () => {
    const { bytes, approximated } = await renderer.pdf(
      doc({ entityName: 'Łódź Płatności Sp. z o.o. 支付' }),
    );
    expect(approximated).toBe(true);
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1);
  });

  it('writes the heading, every field with its requirement, and a footer on each page', async () => {
    const [page] = await pagesText(
      (
        await renderer.pdf(
          doc({
            fields: [
              field({}),
              field({
                id: '3.3',
                label: 'Date and time when the incident was resolved',
                required: 'conditional',
                display: '—',
              }),
              field({ id: '4.13', label: 'Direct costs', required: 'optional', display: '1200' }),
            ],
          }),
        )
      ).bytes,
    );
    expect(page).toContain('DORA major ICT-related incident report');
    expect(page).toContain('Incident: INC-412');
    expect(page).toContain('Legal entity: Northwind Payments Ltd');
    expect(page).toContain('saved by Tomasz Nowak');
    expect(page).toContain('2.9  Recurring incident');
    expect(page).toContain('When it applies');
    expect(page).toContain('Optional');
    expect(page).toContain('Page 1 of 1');
    expect(page).toContain('Guidance, not legal advice.');
    expect(page).not.toContain('masked in the file');
  });

  it('says how many flagged details were masked', async () => {
    const one = await pagesText((await renderer.pdf(doc({ masked: 1 }))).bytes);
    const three = await pagesText((await renderer.pdf(doc({ masked: 3 }))).bytes);
    expect(one[0]).toContain('1 flagged detail was masked in the file.');
    expect(three[0]).toContain('3 flagged details were masked in the file.');
  });

  it('leaves out the legal entity when the notice has none', async () => {
    const [page] = await pagesText((await renderer.pdf(doc({ entityName: null }))).bytes);
    expect(page).not.toContain('Legal entity');
  });

  it('keeps the accents Helvetica has, drops the others, writes letters it cannot as as "?", and points to the JSON', async () => {
    const [page] = await pagesText(
      (await renderer.pdf(doc({ entityName: 'Łódź Płatności Sp. z o.o. 支付' }))).bytes,
    );
    expect(page).toContain('Legal entity: Lódz Platnosci Sp. z o.o. ??');
    expect(page).toContain('the JSON export has the exact text');
  });

  it('keeps paragraphs, writes a tab as a space, and breaks a word too long for one line', async () => {
    const [page] = await pagesText(
      (
        await renderer.pdf(
          doc({
            fields: [
              field({
                id: '2.4',
                type: 'long_text',
                display: `First paragraph.\r\nSecond\tparagraph.\n${'0123456789'.repeat(20)}`,
              }),
            ],
          }),
        )
      ).bytes,
    );
    expect(page).toContain('First paragraph.\nSecond paragraph.');
    expect(page).not.toContain('0123456789'.repeat(20));
    expect(page?.replace(/\n/g, '')).toContain('0123456789'.repeat(20));
  });

  it('writes who approved the version, under its hash (F6 A6)', async () => {
    const lines = [
      'Approved by Priya Varga as Legal Approver, 2026-11-14 02:30 GMT (02:30 UTC).',
      'Not yet approved by: Compliance Owner.',
    ];
    const { bytes } = await renderer.pdf(doc({ approvalLines: lines }));
    const [first = ''] = await pagesText(bytes);
    expect(first).toContain(`Approval: ${lines[0] ?? ''}`);
    expect(first).toContain(`Approval: ${lines[1] ?? ''}`);
    expect(first.indexOf('Approval:')).toBeGreaterThan(first.indexOf('Content hash'));
  });
});
