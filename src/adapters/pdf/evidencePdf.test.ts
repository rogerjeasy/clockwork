import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import type { EvidenceReport } from '../../domain/evidence/report';
import { pagesText } from '../../testing/pdf';
import { createEvidencePdf } from './evidencePdf';

const report = (overrides: Partial<EvidenceReport> = {}): EvidenceReport => ({
  title: 'Evidence record · INC-412',
  issueKey: 'INC-412',
  banner: null,
  generatedAt: '2026-11-14T06:00:00.000Z',
  meta: [
    ['Incident', 'INC-412 · Card payments failing at checkout'],
    ['Chain head', 'a'.repeat(64)],
  ],
  obligations: [
    {
      title: 'DORA · Initial notification',
      counterpart: 'Central Bank of Ireland',
      outcome: 'Submitted 2026-11-14 05:40 GMT (05:40 UTC) via Regulator portal',
    },
  ],
  decisions: [
    {
      title: 'DORA: Major ICT-related incident',
      by: 'Tomasz Nowak, 2026-11-14 01:44 GMT (01:44 UTC)',
      lines: ['Rationale: Two thresholds met.'],
      facts: ['EU Member States affected (Northwind Payments Ltd): at least 5'],
    },
  ],
  timeline: Array.from({ length: 60 }, (_, index) => ({
    heading: `#${String(index + 1)} · 2026-11-14 01:44 GMT (01:44 UTC) · Decision · Łukasz Zieliński`,
    title: 'DORA: Major ICT-related incident',
    lines: ['Decision: Classification'],
    hash: 'b'.repeat(64),
  })),
  footer: `Evidence chain hash as of this record: ${'a'.repeat(64)}`,
  ...overrides,
});

const renderer = createEvidencePdf({ producer: 'Clockwork test' });

describe('EvidencePdf (F7 P2)', () => {
  it('writes the record in its sections, the timeline running onto further pages', async () => {
    const { bytes } = await renderer.recordPdf(report());
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getTitle()).toBe('Evidence record · INC-412');
    expect(pdf.getCreationDate()?.toISOString()).toBe('2026-11-14T06:00:00.000Z');
    expect(pdf.getPageCount()).toBeGreaterThan(1);
    const [first = '', ...rest] = await pagesText(bytes);
    for (const text of [
      'Evidence record · INC-412',
      'Incident: INC-412 · Card payments failing at checkout',
      'Obligations and outcomes',
      'DORA · Initial notification',
      'To Central Bank of Ireland. Submitted 2026-11-14 05:40 GMT (05:40 UTC) via Regulator portal',
      'Decision records',
      'Decided by Tomasz Nowak, 2026-11-14 01:44 GMT (01:44 UTC)',
      'EU Member States affected (Northwind Payments Ltd): at least 5',
      'Timeline',
    ]) {
      expect(first).toContain(text);
    }
    expect(rest.join('\n')).toContain(`Hash ${'b'.repeat(64)}`);
  });

  it('carries the chain head and the disclaimer in every footer, and notes approximated names', async () => {
    const { bytes, approximated } = await renderer.recordPdf(report());
    const pages = await pagesText(bytes);
    for (const text of pages) {
      expect(text).toContain(`Evidence chain hash as of this record: ${'a'.repeat(64)}`);
      expect(text).toContain('Guidance, not legal advice.');
    }
    expect(approximated).toBe(true);
    expect(pages.join('\n')).toContain('Lukasz Zielinski');
    expect(pages.at(-1)).toContain('evidence-log.json has the exact text');
  });

  it('heads a demo incident’s record with the demo banner (F12)', async () => {
    const banner = 'DEMO DATA. This incident is fictional.';
    const [first = ''] = await pagesText((await renderer.recordPdf(report({ banner }))).bytes);
    expect(first.indexOf(banner)).toBeGreaterThan(first.indexOf('Evidence record · INC-412'));
    expect(first.indexOf(banner)).toBeLessThan(first.indexOf('Incident: INC-412'));
  });

  it('says when there is nothing in a section', async () => {
    const { bytes, approximated } = await renderer.recordPdf(
      report({ obligations: [], decisions: [], timeline: [] }),
    );
    const [text = ''] = await pagesText(bytes);
    expect(text).toContain('None.');
    expect(approximated).toBe(false);
  });
});
