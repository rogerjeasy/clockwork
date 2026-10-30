import { describe, expect, it } from 'vitest';
import { allows, allowsManual, allowsSubmission, type AccessFacts } from './policy';

const as = (
  roles: AccessFacts['roles'],
  jiraAdmin = false,
  canEditIssues = false,
): AccessFacts => ({
  roles,
  jiraAdmin,
  canEditIssues,
});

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

  it('lets anyone who can edit the incident enter checklist facts (F2 D9)', () => {
    expect(allows('facts.enter', as([], false, true))).toBe(true);
    expect(allows('facts.enter', as(['dpo']))).toBe(false);
  });

  it('lets anyone who can edit the incident record its affected services (design D4)', () => {
    expect(allows('impact.edit', as([], false, true))).toBe(true);
    // Roles do not stand in for Jira's own edit permission.
    expect(allows('impact.edit', as(['compliance']))).toBe(false);
  });

  it('lets the Account Owner reach adding and filing, for contract notices only (D17)', () => {
    expect(allows('obligation.addManual', as(['account']))).toBe(true);
    expect(allows('submission.record', as(['account']))).toBe(true);
  });
});

describe('allowsManual', () => {
  it('lets the Account Owner track a contract clause, beside Compliance and Legal', () => {
    for (const role of ['account', 'compliance', 'legal'] as const)
      expect(allowsManual(as([role]), true)).toBe(true);
    expect(allowsManual(as(['dpo']), true)).toBe(false);
  });

  it('keeps other hand-added obligations to Compliance and Legal', () => {
    expect(allowsManual(as(['account']), false)).toBe(false);
    expect(allowsManual(as(['legal']), false)).toBe(true);
  });
});

describe('allowsSubmission for contract notices', () => {
  it('lets the Account Owner or the Compliance Owner file a contract notice', () => {
    expect(allowsSubmission(as(['account']), null, true)).toBe(true);
    expect(allowsSubmission(as(['compliance']), null, true)).toBe(true);
    expect(allowsSubmission(as(['legal']), null, true)).toBe(false);
  });

  it('keeps other hand-added obligations to the Compliance Owner', () => {
    expect(allowsSubmission(as(['account']), null)).toBe(false);
  });
});
