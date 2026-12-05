import { describe, expect, it } from 'vitest';
import { resolveDecision, type Decision } from './decisions';

const decision = (
  id: string,
  outcome: string,
  decidedAt: string,
  overrides: Partial<Decision> = {},
): Decision => ({
  id,
  regimeId: 'eu-dora',
  entityIds: ['payments'],
  kind: 'classification',
  outcome,
  decidedAt,
  decidedBy: 'acc-tomasz',
  ...overrides,
});

const MAJOR = ['major'];
const resolve = (decisions: Decision[], required = MAJOR) =>
  resolveDecision(decisions, 'eu-dora', 'payments', required);

describe('resolveDecision', () => {
  it('is undecided when no decision names this regime and entity', () => {
    expect(
      resolve([
        decision('d1', 'major', '2026-11-14T01:44:00.000Z', { regimeId: 'eu-nis2' }),
        decision('d2', 'major', '2026-11-14T01:44:00.000Z', { entityIds: ['digital'] }),
      ]),
    ).toEqual({ status: 'undecided' });
  });

  it('anchors on the decision that made the obligation required', () => {
    const major = decision('d1', 'major', '2026-11-14T01:44:00.000Z');
    expect(resolve([major])).toEqual({
      status: 'required',
      decision: major,
      anchorAt: major.decidedAt,
    });
  });

  it('keeps the first anchor when the same outcome is confirmed again', () => {
    const first = decision('d1', 'major', '2026-11-14T01:44:00.000Z');
    const again = decision('d2', 'major', '2026-11-14T03:00:00.000Z');
    expect(resolve([again, first])).toEqual({
      status: 'required',
      decision: again,
      anchorAt: first.decidedAt,
    });
  });

  it('is not required when the latest decision has another outcome', () => {
    const major = decision('d1', 'major', '2026-11-14T01:44:00.000Z');
    const downgraded = decision('d2', 'not_major', '2026-11-14T05:00:00.000Z');
    expect(resolve([major, downgraded])).toEqual({ status: 'not_required', decision: downgraded });
  });

  it('re-anchors on a reclassification after a downgrade', () => {
    const decisions = [
      decision('d1', 'not_major', '2026-11-14T01:44:00.000Z'),
      decision('d2', 'major', '2026-11-15T09:00:00.000Z'),
    ];
    expect(resolve(decisions)).toMatchObject({
      status: 'required',
      anchorAt: '2026-11-15T09:00:00.000Z',
    });
  });

  it('anchors each obligation on the first decision in its own outcome set', () => {
    // GDPR: Art. 33 needs notifiable or high risk; Art. 34 needs high risk.
    const decisions = [
      decision('d1', 'notifiable', '2026-11-14T03:00:00.000Z', {
        regimeId: 'eu-gdpr',
        kind: 'data_risk',
      }),
      decision('d2', 'high_risk', '2026-11-14T08:00:00.000Z', {
        regimeId: 'eu-gdpr',
        kind: 'data_risk',
      }),
    ];
    const gdpr = (required: string[]) =>
      resolveDecision(decisions, 'eu-gdpr', 'payments', required);
    expect(gdpr(['notifiable', 'high_risk'])).toMatchObject({
      anchorAt: '2026-11-14T03:00:00.000Z',
    });
    expect(gdpr(['high_risk'])).toMatchObject({ anchorAt: '2026-11-14T08:00:00.000Z' });
  });

  it('anchors on the time the decision states the event happened, when it states one', () => {
    // Cyber Security Act 2024 (Cth) s.27(1): 72 hours from making the ransomware
    // payment, which is recorded in Clockwork after it was made.
    const paid = decision('d1', 'payment_made', '2026-11-14T09:00:00.000Z', {
      occurredAt: '2026-11-13T22:30:00.000Z',
    });
    expect(resolve([paid], ['payment_made'])).toEqual({
      status: 'required',
      decision: paid,
      anchorAt: '2026-11-13T22:30:00.000Z',
      statedAt: '2026-11-13T22:30:00.000Z',
    });
  });

  it('moves the anchor to an earlier time a later decision states: a correction', () => {
    const first = decision('d1', 'payment_made', '2026-11-14T09:00:00.000Z', {
      occurredAt: '2026-11-13T23:00:00.000Z',
    });
    const corrected = decision('d2', 'payment_made', '2026-11-14T11:00:00.000Z', {
      occurredAt: '2026-11-13T10:00:00.000Z',
    });
    expect(resolve([first, corrected], ['payment_made'])).toEqual({
      status: 'required',
      decision: corrected,
      anchorAt: '2026-11-13T10:00:00.000Z',
      statedAt: '2026-11-13T10:00:00.000Z',
    });
  });

  it('keeps the earliest stated time across a "no payment" in between: a payment cannot un-happen', () => {
    const paid = decision('d1', 'payment_made', '2026-11-14T09:00:00.000Z', {
      occurredAt: '2026-11-14T08:00:00.000Z',
    });
    const retracted = decision('d2', 'no_payment', '2026-11-14T10:00:00.000Z');
    const paidAgain = decision('d3', 'payment_made', '2026-11-17T07:00:00.000Z', {
      occurredAt: '2026-11-17T06:00:00.000Z',
    });
    expect(resolve([paid, retracted, paidAgain], ['payment_made'])).toMatchObject({
      decision: paidAgain,
      anchorAt: '2026-11-14T08:00:00.000Z',
      statedAt: '2026-11-14T08:00:00.000Z',
    });
  });

  it('keeps the first stated time when the same outcome is confirmed again', () => {
    const first = decision('d1', 'payment_made', '2026-11-14T09:00:00.000Z', {
      occurredAt: '2026-11-13T22:30:00.000Z',
    });
    const again = decision('d2', 'payment_made', '2026-11-14T10:00:00.000Z', {
      occurredAt: '2026-11-14T08:00:00.000Z',
    });
    expect(resolve([first, again], ['payment_made'])).toMatchObject({
      anchorAt: '2026-11-13T22:30:00.000Z',
    });
  });
});
