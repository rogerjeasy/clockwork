import type { PortfolioView } from '@clockwork/shared';
import { DISCLAIMER, portfolioViewSchema } from '@clockwork/shared';
import { PORTFOLIO } from '@clockwork/ui-shared/testing';
import { describe, expect, it } from 'vitest';
import {
  drillDown,
  exportName,
  figureKeys,
  hours,
  periodDates,
  portfolioCsv,
  portfolioJson,
  type FigureId,
} from './model';

const view = PORTFOLIO.demo;
const keysOf = (id: FigureId | null) => drillDown(view, id).map((i) => i.issueKey);

describe('drilling down from a figure (F11)', () => {
  it('lists the incidents behind each figure, in the report’s order', () => {
    expect(keysOf(null)).toEqual(['INC-412', 'INC-398', 'INC-301', 'INC-288']);
    expect(keysOf('open')).toEqual(['INC-412', 'INC-398', 'INC-301']);
    expect(keysOf('classified')).toEqual(['INC-412', 'INC-398', 'INC-288']);
    expect(keysOf('notified')).toEqual(['INC-412', 'INC-398']);
    expect(keysOf('onTime')).toEqual(['INC-412']);
    expect(keysOf('late')).toEqual(['INC-398']);
    expect(keysOf('overdue')).toEqual(['INC-301']);
    expect(keysOf('approvals')).toEqual(['INC-412']);
    expect(keysOf('unapproved')).toEqual(['INC-398']);
    expect(keysOf('regime:eu-dora')).toEqual(['INC-412', 'INC-398']);
  });

  it('finds nothing behind a regime the report does not hold', () => {
    expect(figureKeys(view, 'regime:us-sec-8k')).toEqual([]);
  });
});

describe('the period', () => {
  it('names its first and last local day', () => {
    expect(periodDates(view)).toEqual({ start: '2026-08-16', end: '2026-11-14' });
    const quarter: PortfolioView = {
      ...view,
      period: {
        id: 'previous_quarter',
        start: '2026-07-01T00:00:00.000Z',
        end: '2026-10-01T00:00:00.000Z',
        zone: 'UTC',
      },
    };
    expect(periodDates(quarter)).toEqual({ start: '2026-07-01', end: '2026-09-30' });
    expect(exportName(quarter, 'csv')).toBe('clockwork-portfolio-2026-07-01-to-2026-09-30.csv');
  });
});

describe('the board-pack export', () => {
  it('turns spans into hours a spreadsheet can compute with', () => {
    expect(hours(null)).toBeNull();
    expect(hours(5_400_000)).toBe(1.5);
    expect(hours(-1_080_000)).toBe(-0.3);
  });

  it('writes the figures, the incidents and the disclaimer as CSV', () => {
    const lines = portfolioCsv(view).split('\r\n');
    expect(lines[0]).toBe('Figure,Value,Incidents');
    expect(lines).toContain('Incidents with open obligations,3,INC-412 INC-398 INC-301');
    expect(lines).toContain('Incidents triggering DORA,2,INC-412 INC-398');
    expect(lines).toContain('Drill incidents left out,1,');
    expect(lines.find((line) => line.startsWith('INC-412,'))).toContain(',yes,');
    expect(lines.at(-2)).toBe(`"${DISCLAIMER.replaceAll('"', '""')}"`);
    expect(lines.at(-1)).toBe('');
  });

  it('never lets a summary run as a spreadsheet formula, and quotes what needs quoting', () => {
    const [first] = view.incidents;
    if (first === undefined) throw new Error('the demo portfolio has incidents');
    const hostile: PortfolioView = {
      ...view,
      incidents: [
        { ...first, summary: '=HYPERLINK("http://evil.example","Click")' },
        { ...first, issueKey: 'INC-2', summary: 'Checkout, "card" declines' },
        { ...first, issueKey: 'INC-3', summary: '@SUM(A1)' },
      ],
    };
    const csv = portfolioCsv(hostile);
    expect(csv).toContain(`"'=HYPERLINK(""http://evil.example"",""Click"")"`);
    expect(csv).toContain('"Checkout, ""card"" declines"');
    expect(csv).toContain(`'@SUM(A1)`);
    expect(csv).not.toMatch(/,=HYPERLINK/);
  });

  it('writes JSON that is the report as derived, with the disclaimer', () => {
    const parsed = JSON.parse(portfolioJson(view)) as Record<string, unknown>;
    expect(parsed['disclaimer']).toBe(DISCLAIMER);
    expect(parsed['figures']).toEqual(view.figures);
    expect(parsed['incidents']).toEqual(view.incidents);
    expect(
      portfolioViewSchema
        .pick({ period: true, figures: true, incidents: true, excluded: true })
        .safeParse(parsed).success,
    ).toBe(true);
    expect(exportName(view, 'json')).toBe('clockwork-portfolio-2026-08-16-to-2026-11-14.json');
  });
});
