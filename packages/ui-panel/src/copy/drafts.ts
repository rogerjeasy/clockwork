import { NOTICE_COPY } from '@clockwork/shared';

/** Drafts tab copy (DESIGN.md S5, F5). Part of the panel's one catalogue. */
export const DRAFTS_COPY = {
  notices: 'Notices',
  empty: {
    title: 'No notices for you to draft yet',
    description:
      'Notices appear here when a regime applies to this incident and your role drafts its notices.',
  },
  choose: 'Choose a notice to draft it.',
  back: 'All notices',
  notice: {
    version: (n: number) => `Version ${String(n)}`,
    notStarted: 'Not started',
    noTemplate: 'No template yet',
    ifNotifiable: 'if notifiable',
    open: (title: string) => `Draft ${title}`,
    draft: 'Draft',
    editShort: 'Edit',
    approved: 'Approved',
    awaitingApproval: 'Awaiting approval',
  },
  form: {
    region: 'Draft notice',
    template: (report: string) => `Form: ${report}`,
    saved: (n: number, by: string, at: string) => `Version ${String(n)} saved by ${by}, ${at}`,
    notSaved: 'Not saved yet. The values shown are filled from the facts; save to keep a version.',
    missingRequired: (n: number) =>
      n === 1
        ? '1 required field still to complete'
        : `${String(n)} required fields still to complete`,
    complete: 'Every required field has a value',
    findings: (n: number) =>
      n === 1
        ? '1 field contains details that should not leave the incident unreviewed'
        : `${String(n)} fields contain details that should not leave the incident unreviewed`,
    proposed: (n: number) =>
      n === 1
        ? '1 field has proposed words waiting for you to accept or dismiss'
        : `${String(n)} fields have proposed words waiting for you to accept or dismiss`,
    changed: (n: number) =>
      n === 1
        ? '1 filled value has changed since this version'
        : `${String(n)} filled values have changed since this version`,
    showOptional: (n: number) => `Show ${String(n)} optional fields`,
    hideOptional: 'Hide optional fields',
    compare: 'Compare versions',
    refill: 'Refill from facts',
    refillConfirm: 'Refill and save',
    refillExplain: (n: number) =>
      `Refill updates the ${String(n)} values Clockwork fills to today's facts and saves a new version. Text people wrote or edited stays as it is.`,
    refillKeeps: (fields: string) => `Stays as written: ${fields}.`,
    refillKeepsMore: (fields: string, more: number) =>
      `Stays as written: ${fields} and ${String(more)} more.`,
    cancel: 'Cancel',
  },
  file: {
    region: 'File this notice',
    exportPdf: 'Export PDF',
    exportJson: 'Export JSON',
    needsRequired: 'Complete the required fields to export this notice.',
    exportsSaved: (n: number) =>
      `Exports version ${String(n)} as saved, with flagged details masked.`,
    exported: (n: number, format: string, filename: string) =>
      `Version ${String(n)} exported as ${format}: ${filename}. If the download did not start, use Download again.`,
    masked: NOTICE_COPY.masked,
    approximated: NOTICE_COPY.approximated,
    downloadAgain: 'Download again',
    record: 'Record submission…',
    filedVersion: (n: number) => `Version ${String(n)} of the draft`,
    submitted: (at: string) => `Recorded as submitted ${at}.`,
    submittedVersion: (at: string, n: number) =>
      `Recorded as submitted ${at}, version ${String(n)} of this draft.`,
  },
  approval: {
    region: 'Approval',
    approved: (role: string, name: string, at: string) => `${role}: approved by ${name}, ${at}`,
    /** ADR-52: an approval of demo data by its author. */
    waivedSuffix: ', four-eyes waived (demo)',
    demoWaiver:
      'This is demo data. To see the rest of the flow on your own, you may approve your own text; the evidence records that four-eyes was waived. A real incident always needs a second person.',
    approveWaived: 'Approve with four-eyes waived (demo)',
    awaiting: (role: string, n: number) => `${role}: awaiting approval of version ${String(n)}`,
    awaitingUnsaved: (role: string) => `${role}: approves once a version is saved`,
    earlier: (name: string, role: string, approved: number, latest: number) =>
      `${name} approved version ${String(approved)} as ${role}. Version ${String(latest)} has changed since, so it needs approval again.`,
    notRequired: 'This notice needs no approval.',
    blocked: {
      not_saved: 'Save a version to ask for approval.',
      missing_required: 'Complete the required fields before approval.',
      four_eyes: 'You wrote part of this text, so someone else must approve it (four-eyes).',
      earlier_edition:
        'This version was saved on an earlier edition of the form. Refill from facts to save it on the current one, then ask for approval.',
      already_approved:
        'You approved this version. Each other required role needs a second person.',
      no_role: (roles: string) => `Approval needs: ${roles}.`,
    },
    review: 'Review and approve',
    request: 'Request approval',
    requested: (by: string, at: string, whom: string) =>
      `Approval requested by ${by}, ${at}, from ${whom}.`,
    requestUnposted: (by: string, at: string) =>
      `${by} asked for approval ${at}, but Jira did not post the comment, so nobody was notified.`,
    withdrawn: (name: string, version: number, role: string, at: string, reason: string) =>
      `${name} withdrew approval of version ${String(version)} as ${role}, ${at}: ${reason}`,
    withdraw: 'Withdraw my approval',
    // Starts with the visible text, so voice control finds the button by what it says.
    withdrawRole: (role: string) => `Withdraw my approval as ${role}`,
    askedFrom: (whom: string) => `Approval requested from ${whom}.`,
    notNotified:
      'The request is recorded, but Jira did not post the comment. Reach the approvers directly.',
  },
  withdraw: {
    title: 'Withdraw your approval',
    help: 'The notice will need approval again before it is filed. Your approval stays in the record, marked as withdrawn.',
    reason: 'Why you are withdrawing it',
    confirm: 'Withdraw approval',
    notice: 'Notice',
    version: 'Version',
    role: 'Approved as',
    reasonRecord: 'Reason',
    by: 'Withdrawn by',
    at: 'Withdrawn at',
    done: (n: number) => `Your approval of version ${String(n)} is withdrawn.`,
  },
  approve: {
    title: 'Review and approve',
    saved: (n: number, by: string, at: string) => `Version ${String(n)}, saved by ${by}, ${at}`,
    hash: (hash: string) => `Content hash ${hash}`,
    checklist: 'Checklist',
    approvedSoFar: (who: string) => `Approved so far: ${who}`,
    changesSince: (n: number) => `What changed since version ${String(n)}`,
    changesSinceApproved: (n: number, name: string) =>
      `What changed since version ${String(n)}, approved by ${name}`,
    firstVersion: 'This is the first version of the notice.',
    fields: 'The notice, field by field',
    as: 'Approve as',
    attest: 'I have reviewed the facts and the draft',
    comment: 'Comment (optional)',
    confirm: (role: string) => `Approve as ${role}`,
    notice: 'Notice',
    version: 'Version',
    contentHash: 'Content hash',
    role: 'Approved as',
    by: 'Approved by',
    at: 'Approved at',
    done: (n: number, role: string) => `Version ${String(n)} approved as ${role}.`,
    /** ADR-52: approving the demo's own text, four-eyes waived. */
    waivedNote:
      'Four-eyes waived: you wrote this text, and this is demo data. The evidence records the waiver. A real incident always needs a second person.',
    fourEyes: 'Four-eyes',
    fourEyesWaived: 'Waived (demo data)',
    doneWaived: (n: number, role: string) =>
      `Version ${String(n)} approved as ${role}, with four-eyes waived on demo data.`,
    nothing:
      'There is nothing for you to approve here now: the notice changed since this opened. Close it and check the Drafts tab.',
    close: 'Close',
  },
  /** F5.3: words an agent proposed, waiting beside their field. */
  proposal: {
    heading: 'Proposal: proposed words',
    label: (field: string) => `Proposal for ${field}`,
    by: (person: string, at: string) => `From an AI agent run by ${person}, ${at}`,
    basis: (basis: string) => `Written from: ${basis}`,
    beforeAwareness: (quote: string, at: string) =>
      `States "${quote}" (${at}), before the awareness the clocks count from. Check it with the team; if it is right, review awareness in the Clocks tab.`,
    notYet: 'Not in the notice until you accept it. Accepting saves a new version.',
    acceptShort: 'Accept',
    accept: (field: string) => `Accept the proposed words for ${field}`,
    dismissShort: 'Dismiss',
    dismiss: (field: string) => `Dismiss the proposed words for ${field}`,
    accepted: (n: number) => `Proposed words accepted in version ${String(n)}`,
    dismissed: 'Proposal dismissed',
    someone: 'someone whose name Jira did not give',
  },
  field: {
    requirement: NOTICE_COPY.requirement,
    from: (sources: string) => `From ${sources}`,
    setByForm: 'Set by the form for this report',
    edited: 'Edited by a person',
    written: 'Written by a person',
    toWrite: 'To be written',
    missing: (where: string) => `Not known yet: supply it in ${where}`,
    missingTemplate: 'Not known yet',
    changed: (value: string) => `The facts now give ${value}. Refill to use it.`,
    movesWithClock: 'Counted from awareness to the last save; refill before filing.',
    // Starts with the visible text, so voice control finds the button by what it says.
    mask: (label: string) => `Remove it: the flagged details in ${label}`,
    maskShort: 'Remove it',
    onlyWhen: (condition: string) => `Only when: ${condition}`,
    edit: (label: string) => `Edit ${label}`,
    empty: NOTICE_COPY.empty,
    yes: NOTICE_COPY.yes,
    no: NOTICE_COPY.no,
    findings: {
      card: 'Looks like a card number',
      iban: 'Looks like an IBAN',
      email: 'Contains an email address',
      phone: 'Contains a phone number',
    },
    findingAdvice: 'Remove it, or keep it only if the recipient must have it.',
  },
  supplyAt: {
    incident: 'the Jira incident',
    profile: 'the entity profile',
    impact: 'the Impact tab',
    classify: 'the Classify tab',
    decision: 'the decision',
    submission: 'the earlier report’s submission record',
  },
  dialog: {
    law: 'What the form asks',
    guidance: 'How to answer',
    lookAt: 'Facts to look at',
    value: 'Value',
    enterValue: 'Enter a value',
    useFilledPlain: 'Use the value Clockwork fills from the facts',
    backToFilled: 'Goes back to the value Clockwork fills',
    choices: 'Choices',
    countries: 'Country codes, separated by commas, such as IE, DE',
    number: 'Number',
    confirm: 'Save version',
    recordField: 'Field',
    recordValue: 'New value',
    recordVersion: 'Saved as',
    nextVersion: (n: number) => `Version ${String(n)}`,
  },
  compare: {
    title: 'Compare versions',
    from: 'From',
    to: 'To',
    none: 'No field changed between these versions.',
    before: 'Before',
    after: 'After',
    close: 'Close',
    loading: 'Comparing…',
  },
  done: {
    saved: (n: number) => `Version ${String(n)} saved`,
    refilled: (n: number) => `Refilled from the facts as version ${String(n)}`,
    nothingToRefill: 'Nothing to refill: the draft already matches the facts.',
    masked: (n: number) => `Flagged details removed in version ${String(n)}`,
  },
} as const;
