import { describe, expect, it } from 'vitest';
import {
  allows,
  allowsDraft,
  allowsManual,
  allowsSubmission,
  rolesAdmitted,
  type AccessFacts,
} from './policy';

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

describe('allowsDraft (F5 D6, DESIGN.md §4)', () => {
  it('lets Compliance and Legal view and edit every regime’s notice', () => {
    for (const kind of ['classification', 'materiality', 'data_risk'] as const) {
      expect(allowsDraft(as(['compliance']), kind)).toBe(true);
      expect(allowsDraft(as(['legal']), kind)).toBe(true);
    }
  });

  it('lets the DPO draft data-risk notices only', () => {
    expect(allowsDraft(as(['dpo']), 'data_risk')).toBe(true);
    expect(allowsDraft(as(['dpo']), 'classification')).toBe(false);
  });

  it('lets the Account Owner draft contract notices, beside Compliance and Legal', () => {
    expect(allowsDraft(as(['account']), null, true)).toBe(true);
    expect(allowsDraft(as(['account']), null, false)).toBe(false);
    expect(allowsDraft(as(['compliance']), null, false)).toBe(true);
  });

  it('keeps drafts from responders, executives and auditors', () => {
    expect(allowsDraft(as([]), 'classification')).toBe(false);
    expect(allowsDraft(as(['executive', 'auditor']), 'data_risk')).toBe(false);
  });

  it('lets anyone who may draft some notice reach the Drafts tab', () => {
    expect(allows('draft.view', as(['dpo']))).toBe(true);
    expect(allows('draft.edit', as(['account']))).toBe(true);
    expect(allows('draft.view', as(['executive']))).toBe(false);
  });

  it('lets anyone who may draft some notice ask to approve one; the rule names the role (F6 A2)', () => {
    expect(allows('draft.approve', as(['legal']))).toBe(true);
    expect(allows('draft.approve', as(['executive', 'auditor']))).toBe(false);
  });

  it('lets only Jira admins map roles and see the setup (F1.1 P1)', () => {
    expect(allows('settings.manage', as([], true))).toBe(true);
    expect(allows('settings.manage', as(['compliance']))).toBe(false);
  });

  it('lets everyone read the site-wide settings (F1.1 P2, F1.2 C2)', () => {
    expect(allows('settings.view', as([]))).toBe(true);
  });

  it('lets Jira admins and site-wide Compliance Owners edit the entity profile (F1.1 P2)', () => {
    expect(allows('profile.edit', as([], true))).toBe(true);
    expect(allows('profile.edit', as(['compliance']))).toBe(true);
    expect(allows('profile.edit', as(['legal', 'dpo', 'account']))).toBe(false);
  });

  it('lets Jira admins, Compliance Owners and Account Owners edit the services, customers and contracts (F1.2 C2)', () => {
    expect(allows('catalogue.edit', as([], true))).toBe(true);
    expect(allows('catalogue.edit', as(['compliance']))).toBe(true);
    expect(allows('catalogue.edit', as(['account']))).toBe(true);
    expect(allows('catalogue.edit', as(['legal', 'dpo']))).toBe(false);
  });
});

describe('the portfolio (F11, ADR-40)', () => {
  it('is for Compliance Owners, Executives, Auditors and Jira admins', () => {
    for (const role of ['compliance', 'executive', 'auditor'] as const) {
      expect(allows('portfolio.view', as([role]))).toBe(true);
    }
    expect(allows('portfolio.view', as([], true))).toBe(true);
  });

  it('is not for responders, Legal, the DPO or the Account Owner', () => {
    expect(allows('portfolio.view', as([]))).toBe(false);
    expect(allows('portfolio.view', as(['legal', 'dpo', 'account']))).toBe(false);
  });
});

describe('evidence (F7 V1, DESIGN.md §4)', () => {
  it('lets Compliance, Legal, the DPO, Executives and Auditors read and export the evidence', () => {
    for (const role of ['compliance', 'legal', 'dpo', 'executive', 'auditor'] as const) {
      expect(allows('evidence.view', as([role]))).toBe(true);
      expect(allows('evidence.export', as([role]))).toBe(true);
    }
  });

  it('lets Compliance Owners and Jira admins run drills, and nobody else (F10)', () => {
    expect(allows('drill.run', as(['compliance']))).toBe(true);
    expect(allows('drill.run', as([], true))).toBe(true);
    expect(allows('drill.run', as(['legal', 'dpo', 'executive', 'account'], false, true))).toBe(
      false,
    );
  });

  it('keeps it from responders and from the Account Owner, who has the customer notices', () => {
    for (const roles of [[], ['account']] as const) {
      expect(allows('evidence.view', as(roles, true, true))).toBe(false);
      expect(allows('evidence.export', as(roles, true, true))).toBe(false);
    }
  });
});

describe('rolesAdmitted', () => {
  it('names each role that may act on its own, as the policy decides', () => {
    expect(rolesAdmitted((facts) => allows('decision.record', facts, 'data_risk'))).toEqual([
      'compliance',
      'legal',
      'dpo',
    ]);
    expect(rolesAdmitted((facts) => allows('portfolio.view', facts))).toEqual([
      'compliance',
      'executive',
      'auditor',
    ]);
  });
});
