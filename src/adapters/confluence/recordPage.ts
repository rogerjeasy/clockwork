import { DISCLAIMER, EVIDENCE_COPY } from '@clockwork/shared';
import type { EvidenceReport } from '../../domain/evidence/report';

// The Regulatory Record page in Atlassian Document Format (DESIGN.md S12),
// written from the same report as the evidence pack's PDF (F7 C3).

const R = EVIDENCE_COPY.report;

interface AdfNode {
  readonly type: string;
  readonly attrs?: Readonly<Record<string, unknown>>;
  readonly content?: readonly AdfNode[];
  readonly text?: string;
  readonly marks?: readonly {
    readonly type: string;
    readonly attrs?: Readonly<Record<string, unknown>>;
  }[];
}

const text = (value: string, marks?: AdfNode['marks']): AdfNode =>
  marks ? { type: 'text', text: value, marks } : { type: 'text', text: value };
const paragraph = (...content: AdfNode[]): AdfNode => ({ type: 'paragraph', content });
const heading = (level: number, value: string): AdfNode => ({
  type: 'heading',
  attrs: { level },
  content: [text(value)],
});
const bullets = (items: readonly string[]): AdfNode => ({
  type: 'bulletList',
  content: items.map((item) => ({ type: 'listItem', content: [paragraph(text(item))] })),
});
const cell = (type: 'tableHeader' | 'tableCell', value: string): AdfNode => ({
  type,
  content: [paragraph(text(value))],
});
const row = (type: 'tableHeader' | 'tableCell', values: readonly string[]): AdfNode => ({
  type: 'tableRow',
  content: values.map((value) => cell(type, value)),
});
const none = () => paragraph(text(R.none));

/** The page body as an ADF document. */
export function recordPageAdf(report: EvidenceReport): unknown {
  const obligations: AdfNode[] =
    report.obligations.length === 0
      ? [none()]
      : [
          {
            type: 'table',
            attrs: { isNumberColumnEnabled: false, layout: 'default' },
            content: [
              row('tableHeader', [R.obligationHeader, R.recipientHeader, R.outcomeHeader]),
              ...report.obligations.map((o) =>
                row('tableCell', [o.title, o.counterpart, o.outcome]),
              ),
            ],
          },
        ];
  const decisions: AdfNode[] =
    report.decisions.length === 0
      ? [none()]
      : report.decisions.flatMap((decision) => [
          heading(3, decision.title),
          paragraph(text(R.decided(decision.by))),
          bullets(decision.lines),
          ...(decision.facts.length > 0
            ? [paragraph(text(R.facts, [{ type: 'strong' }])), bullets(decision.facts)]
            : []),
        ]);
  const timeline: AdfNode[] =
    report.timeline.length === 0
      ? [none()]
      : report.timeline.flatMap((entry) => [
          paragraph(text(entry.heading, [{ type: 'em' }])),
          paragraph(text(entry.title, [{ type: 'strong' }])),
          bullets([...entry.lines, R.hash(entry.hash)]),
        ]);
  return {
    type: 'doc',
    version: 1,
    content: [
      // Demo data says so before anything else (F12, ADR-38).
      ...(report.banner === null
        ? []
        : [
            {
              type: 'panel',
              attrs: { panelType: 'warning' },
              content: [paragraph(text(report.banner, [{ type: 'strong' }]))],
            },
          ]),
      {
        type: 'panel',
        attrs: { panelType: 'info' },
        content: [
          paragraph(
            text(R.openIncident(report.issueKey), [
              { type: 'link', attrs: { href: `/browse/${report.issueKey}` } },
            ]),
          ),
          ...report.meta.map(([label, value]) => paragraph(text(R.line(label, value)))),
        ],
      },
      heading(2, R.obligations),
      ...obligations,
      heading(2, R.decisions),
      ...decisions,
      heading(2, R.timeline),
      ...timeline,
      { type: 'rule' },
      paragraph(text(report.footer)),
      paragraph(text(R.generatedByClockwork), text(` ${DISCLAIMER}`)),
    ],
  };
}
