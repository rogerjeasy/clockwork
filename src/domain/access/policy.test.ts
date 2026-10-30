import { describe, expect, it } from 'vitest';
import { allows, allowsSubmission, type AccessFacts } from './policy';

const as = (roles: AccessFacts['roles'], jiraAdmin = false): AccessFacts => ({ roles, jiraAdmin });

describe('allows (DESIGN.md §4)', () => {
  it('lets everyone who can open the incident see its clocks', () => {
    expect(allows('incident.view', as([]))).toBe(true);
  });

  it('lets Compliance Owners and Legal Approvers record classification and materiality decisions', () => {
    for (const kind of ['classification', 'materiality'] as const) {
      expect(allows('decision.record', as(['compliance']), kind)).toBe(true);
      expect(allows('decision.record', as(['legal']), kind)).toBe(true);
      expect(allows('decision.record', as(['dpo']), kind)).toBe(false);
    }
  });

  it('lets the DPO record data-risk decisions as well', () => {
    expect(allows('decision.record', as(['dpo']), 'data_risk')).toBe(true);
  });

  it('allows recording some decision when no kind is given and any deciding role is held', () => {
    expect(allows('decision.record', as(['dpo']))).toBe(true);
    expect(allows('decision.record', as(['executive']))).toBe(false);
  });

  it('lets Compliance Owners and Legal Approvers pause, extend and add obligations', () => {
    expect(allows('clock.pauseExtend', as(['legal']))).toBe(true);
    expect(allows('clock.pauseExtend', as(['dpo']))).toBe(false);
    expect(allows('obligation.addManual', as(['compliance']))).toBe(true);
    expect(allows('obligation.addManual', as(['auditor']))).toBe(false);
  });

  it('lets only Jira admins load the demo profile, a site-wide write (design D7)', () => {
    expect(allows('profile.useDemo', as([], true))).toBe(true);
    // A project admin holds compliance through the role bootstrap; that must not reach site-wide settings.
    expect(allows('profile.useDemo', as(['compliance']))).toBe(false);
  });

  it('lets Compliance Owners record any submission, and the DPO those for their own regimes', () => {
    expect(allowsSubmission(as(['compliance']), 'classification')).toBe(true);
    expect(allowsSubmission(as(['compliance']), null)).toBe(true);
    expect(allowsSubmission(as(['dpo']), 'data_risk')).toBe(true);
    expect(allowsSubmission(as(['dpo']), 'classification')).toBe(false);
    // A hand-added obligation belongs to no regime, so it is the Compliance Owner's.
    expect(allowsSubmission(as(['dpo']), null)).toBe(false);
    // Legal approves notices but does not file them (DESIGN.md §4).
    expect(allowsSubmission(as(['legal']), 'materiality')).toBe(false);
  });

  it('lets anyone who may record some submission reach the action', () => {
    expect(allows('submission.record', as(['dpo']))).toBe(true);
    expect(allows('submission.record', as(['compliance']))).toBe(true);
    expect(allows('submission.record', as(['legal']))).toBe(false);
  });
});
