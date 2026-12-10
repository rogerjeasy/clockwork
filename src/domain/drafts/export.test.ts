import { describe, expect, it } from 'vitest';
import { BUILTIN_TEMPLATES, templateReportFor } from '../rules/builtin';
import type { DraftVersion } from './draft';
import { missingRequired, noticeDocument, noticeJson } from './export';

const found = templateReportFor(BUILTIN_TEMPLATES, 'eu-dora', 'initial');
if (!found) throw new Error('DORA has an initial report');
const { template, report } = found;

const version = (fields: DraftVersion['fields']): DraftVersion => ({
  id: 'v2',
  obligationKey: 'northwind-payments:eu-dora:initial',
  version: 2,
  template: { id: 'eu-dora', version: '2026.10', report: 'initial' },
  fields,
  contentHash: 'a'.repeat(64),
  savedBy: 'acc-tomasz',
  savedAt: '2026-11-14T03:20:00.000Z',
});

const context = {
  issueKey: 'INC-412',
  obligationTitle: 'DORA · Initial notification',
  counterpart: 'Central Bank of Ireland',
  entityName: 'Northwind Payments Ltd',
  savedByName: 'Tomasz Nowak',
  zone: 'Europe/Dublin',
  exportedAt: '2026-11-14T04:50:00.000Z',
  approval: { required: [], given: [] },
};

const filled = (value: DraftVersion['fields'][string]['value']) => ({
  value,
  origin: 'filled' as const,
  sources: [],
});
const written = (value: string) => ({ value, origin: 'person' as const, sources: [] });

describe('noticeDocument (F5.2 E3, E5)', () => {
  const doc = noticeDocument({
    template,
    report,
    version: version({
      '1.1': filled('initial_notification'),
      '2.2': filled('2026-11-14T01:12:00.000Z'),
      '2.4': written('Card 4111 1111 1111 1111 declined; contact jane.doe@example.com'),
      '1.8': written('soc@northwind.example'),
      '2.6': filled(['IE', 'DE']),
      '2.9': { value: false, origin: 'person' as const, sources: [] },
    }),
    context,
  });
  const field = (id: string) => doc.fields.find((f) => f.id === id);

  it('describes the notice, its version and hash', () => {
    expect(doc).toMatchObject({
      title: 'DORA major ICT-related incident report',
      report: { id: 'initial', label: 'Initial' },
      issueKey: 'INC-412',
      version: 2,
      contentHash: 'a'.repeat(64),
      savedAt: '2026-11-14T03:20:00.000Z',
    });
  });

  it('writes each value for a person: choices by label, times in the regulator’s zone with UTC', () => {
    expect(field('1.1')?.display).toBe('initial notification');
    expect(field('2.2')?.display).toBe('2026-11-14 01:12 GMT (01:12 UTC)');
    expect(field('2.6')?.display).toBe('IE, DE');
    expect(field('2.9')?.display).toBe('No');
  });

  it('masks what was flagged, except contact details in a contact field', () => {
    expect(field('2.4')).toMatchObject({
      value: 'Card [card number removed] declined; contact [email address removed]',
      masked: 2,
    });
    expect(field('1.8')).toMatchObject({ value: 'soc@northwind.example', masked: 0 });
    expect(doc.masked).toBe(2);
  });

  it('lists the required fields still empty, in the form’s order', () => {
    // The test version leaves 1.2 to 1.4 empty; 1.8 holds a contact.
    expect(doc.missingRequired.slice(0, 4)).toEqual(['1.2', '1.3', '1.4', '1.7']);
    expect(doc.missingRequired).not.toContain('2.4');
  });

  it('keeps every field of the report in the form’s order', () => {
    expect(doc.fields.map((f) => f.id).slice(0, 3)).toEqual(['1.1', '1.2', '1.3']);
    expect(doc.fields).toHaveLength(report.fields.length);
  });
});

describe('a drill’s notice (F10)', () => {
  it('says DRILL in its title and its JSON', () => {
    const doc = noticeDocument({
      template,
      report,
      version: version({}),
      context: { ...context, drill: true },
    });
    expect(doc.title.startsWith('DRILL · ')).toBe(true);
    expect(noticeJson(doc)).toMatchObject({ drill: true });
  });
});

describe('noticeJson (F5.2 E5)', () => {
  it('follows the form field by field, with choice labels beside codes', () => {
    const doc = noticeDocument({
      template,
      report,
      version: version({
        '1.1': filled('initial_notification'),
        '2.9': { value: true, origin: 'person', sources: [] },
      }),
      context,
    });
    const json = noticeJson(doc);
    expect(json).toMatchObject({
      format: 'clockwork.notice.v1',
      template: { regime: 'eu-dora', version: '2026.10', report: 'initial' },
      incident: 'INC-412',
      version: 2,
      contentHash: 'a'.repeat(64),
    });
    expect(json.fields[0]).toEqual({
      id: '1.1',
      label: 'Type of submission',
      required: 'mandatory',
      value: 'initial_notification',
      valueLabel: 'initial notification',
    });
    expect(json.fields.find((f) => f.id === '2.9')).toMatchObject({
      value: true,
      valueLabel: 'Yes',
    });
  });
});

describe('noticeDocument values in words', () => {
  const doc = noticeDocument({
    template,
    report: dora('intermediate').report,
    version: version({
      '3.4': filled(4200),
      '3.13': filled(['reflected_in_media', 'repetitive_complaints']),
      '3.18': filled([]),
      '2.7': filled('a_code_this_form_dropped'),
    }),
    context,
  });
  const field = (id: string) => doc.fields.find((f) => f.id === id);

  it('writes numbers, several choices by label, an empty list as empty, and an unknown code as itself', () => {
    expect(field('3.4')?.display).toBe('4200');
    // The law's own labels, joined in the form's order.
    expect(field('3.13')?.display).toMatch(
      /^the major ICT-related incident has been reflected in the media; the major ICT/,
    );
    expect(field('3.18')?.display).toBe('—');
    expect(field('2.7')?.display).toBe('a_code_this_form_dropped');
  });

  it('asks only for the fields a short form has (NIS2 early warning)', () => {
    const nis2 = templateReportFor(BUILTIN_TEMPLATES, 'eu-nis2', 'early_warning');
    if (!nis2) throw new Error('NIS2 has an early warning');
    const short = noticeDocument({ ...nis2, version: version({}), context });
    expect(short.fields.map((f) => f.id)).toEqual([
      'suspected_unlawful_or_malicious',
      'possible_cross_border_impact',
    ]);
    expect(noticeJson(short).fields[0]).not.toHaveProperty('valueLabel');
  });
});

function dora(kind: string) {
  const found = templateReportFor(BUILTIN_TEMPLATES, 'eu-dora', kind);
  if (!found) throw new Error('DORA has the report');
  return found;
}

describe('missingRequired (F5.2 E4, F6 A4)', () => {
  it('lists the report’s mandatory fields with no answer, in the form’s order', () => {
    const missing = missingRequired(template, report, { '1.1': filled('initial_notification') });
    expect(missing).not.toContain('1.1');
    expect(missing.slice(0, 2)).toEqual(['1.2', '1.3']);
    expect(missing).toEqual(
      noticeDocument({
        template,
        report,
        version: version({ '1.1': filled('initial_notification') }),
        context,
      }).missingRequired,
    );
  });
});

describe('noticeDocument approvals (F6 A6)', () => {
  const at = '2026-11-14T02:30:00.000Z';
  const doc = (approval: Parameters<typeof noticeDocument>[0]['context']['approval']) =>
    noticeDocument({ template, report, version: version({}), context: { ...context, approval } });

  it('says who approved the version, as what and when, and who still must', () => {
    const approved = doc({
      required: ['legal', 'compliance'],
      given: [{ role: 'legal', by: 'acc-priya', byName: 'Priya Varga', at }],
    });
    expect(approved.approvalLines).toEqual([
      'Approved by Priya Varga as Legal Approver, 2026-11-14 02:30 GMT (02:30 UTC).',
      'Not yet approved by: Compliance Owner.',
    ]);
    expect(noticeJson(approved)).toMatchObject({
      approvalsRequired: ['legal', 'compliance'],
      approvals: [{ role: 'legal', by: 'acc-priya', byName: 'Priya Varga', at }],
    });
  });

  it('says when four-eyes was waived on demo data (ADR-52)', () => {
    const approved = doc({
      required: ['legal'],
      given: [{ role: 'legal', by: 'acc-t', byName: 'Tomasz Nowak', at, fourEyesWaived: 'demo' }],
    });
    expect(approved.approvalLines).toEqual([
      'Approved by Tomasz Nowak as Legal Approver, 2026-11-14 02:30 GMT (02:30 UTC), with four-eyes waived on demo data.',
    ]);
    expect(noticeJson(approved)).toMatchObject({ approvals: [{ fourEyesWaived: 'demo' }] });
  });

  it('says a notice from a demo incident is demo data, and leaves a real one unmarked (F12)', () => {
    const made = (demo: boolean) =>
      noticeJson(
        noticeDocument({ template, report, version: version({}), context: { ...context, demo } }),
      );
    expect(made(true).demo).toBe('DEMO DATA — not a real filing');
    expect(made(false)).not.toHaveProperty('demo');
  });

  it('says when the notice needs no approval', () => {
    expect(doc({ required: [], given: [] }).approvalLines).toEqual([
      'No approval is required for this notice.',
    ]);
  });
});
