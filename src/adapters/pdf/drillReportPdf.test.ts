import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import type { DrillReportDocument } from '../../domain/drill/reportDocument';
import { pagesText } from '../../testing/pdf';
import { createDrillReportPdf } from './drillReportPdf';

const report: DrillReportDocument = {
  title: 'DRILL report · INC-900',
  issueKey: 'INC-900',
  generatedAt: '2026-11-15T01:00:00.000Z',
  meta: [['Scenario', 'DORA: payments outage']],
  sections: [
    { heading: 'Pace', lines: ['Time to classify: 45 min'] },
    { heading: 'Escalations fired', lines: [] },
  ],
  footer: 'A Clockwork drill: a tabletop exercise. Nothing in it was owed or sent.',
};

describe('DrillReportPdf (F10)', () => {
  it('writes the report with its sections, dated at the drill’s end', async () => {
    const { bytes, approximated } = await createDrillReportPdf({
      producer: 'Clockwork test',
    }).reportPdf(report);
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getTitle()).toBe('DRILL report · INC-900');
    expect(pdf.getCreationDate()?.toISOString()).toBe('2026-11-15T01:00:00.000Z');
    expect(approximated).toBe(false);
    const [text = ''] = await pagesText(bytes);
    for (const expected of [
      'DRILL report · INC-900',
      'Scenario: DORA: payments outage',
      'Time to classify: 45 min',
      'Escalations fired',
      'None.',
      'tabletop exercise',
    ])
      expect(text).toContain(expected);
  });

  it('notes when a character had to be approximated', async () => {
    const { approximated } = await createDrillReportPdf({ producer: 'p' }).reportPdf({
      ...report,
      sections: [{ heading: 'Pace', lines: ['Zoë 東京'] }],
    });
    expect(approximated).toBe(true);
  });
});
