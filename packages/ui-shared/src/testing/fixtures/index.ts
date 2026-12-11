import {
  boardSchema,
  classifyViewSchema,
  impactViewSchema,
  type Board,
  type ClassifyView,
  type ImpactView,
  type WallView,
  wallViewSchema,
  draftsViewSchema,
  type DraftsView,
  contracts,
  type OutputOf,
  portfolioViewSchema,
  type PortfolioView,
  recurringViewSchema,
  type RecurringView,
} from '@clockwork/shared';
import raw from './boards.json';
import rawClassify from './classify.json';
import rawRecurring from './recurring.json';
import rawImpacts from './impacts.json';
import rawWalls from './walls.json';
import rawDrafts from './drafts.json';
import rawSettings from './settings.json';
import rawSeed from './seed.json';
import rawEvidence from './evidence.json';
import rawDrills from './drills.json';
import rawPortfolio from './portfolio.json';

// Boards produced by the real engine (src/services/clocks/uiFixtures.test.ts),
// validated against the contract so a fixture can never drift from it.
const parse = (value: unknown): Board => boardSchema.parse(value);

export const BOARDS = {
  /** Northwind, 48 minutes after awareness, nothing decided yet. */
  fresh: parse(raw.fresh),
  /** DORA major, NIS2 significant, GDPR at risk, one manual obligation; DORA due in 54 minutes. */
  decided: parse(raw.decided),
  /** The same incident after the DORA deadline (a Saturday, so relief to Monday noon applies). */
  overdue: parse(raw.overdue),
  /** SEC material determination the day before Thanksgiving. */
  sec: parse(raw.sec),
  /** A site with no entity profile, seen by a Jira admin. */
  missingProfile: parse(raw.missingProfile),
  /** DORA major, its 05:44 deadline missed, then downgraded at 07:00: shown overdue, never running. */
  missedThenDowngraded: parse(raw.missedThenDowngraded),
  /** The decided incident for someone Jira will not show user names to. */
  namesUnavailable: parse(raw.namesUnavailable),
  /** A profile no regime applies to. */
  noRegimes: parse(raw.noRegimes),
  /**
   * The decided incident at 06:10, DORA's initial notification saved by Tomasz,
   * approved by Priya (Legal) and filed at 05:40 (recorded 05:52).
   */
  submitted: parse(raw.submitted),
  /** The same notice filed at 05:40 before Legal approved it, with the reason given (F6 A5). */
  submittedUnapproved: parse(raw.submittedUnapproved),
  /** The decided incident, seen by a responder with no Clockwork role. */
  readOnly: parse(raw.readOnly),
  /** A DORA drill at 60× (F10), 4 real minutes in: decided major, its notice due in 2 virtual hours. */
  drill: parse(raw.drill),
  // US regimes (ADR-41).
  /** Northwind Holdings also under NYDFS, HIPAA and CIRCIA (pending), nothing decided. */
  us: parse(raw.us),
  /** NYDFS and HIPAA decided; an extortion payment made at 11:30 New York time, recorded later. */
  usPayment: parse(raw.usPayment),
  /** Seven entities under the UK, Canadian, Singaporean, Indian and Australian regimes, 30 minutes after awareness (ADR-42). */
  international: parse(raw.international),
  /** A ransomware payment stated at 23:00 UTC on 18 Nov and recorded on the 20th: its 72 hours run from the payment. */
  ransomPaid: parse(raw.ransomPaid),
  /** The submitted incident moved to Resolved in Jira while obligations are still owed (F11). */
  resolvedOpen: parse(raw.resolvedOpen),
} as const;

// Impact views produced by the real resolver (src/services/impact/uiFixtures.test.ts).
const parseImpact = (value: unknown): ImpactView => impactViewSchema.parse(value);

export const IMPACTS = {
  /** INC-412 with auth-gateway and card-vault recorded, and Acme Ltd named on the incident. */
  demo: parseImpact(rawImpacts.demo),
  /** The demo catalogue, but nobody has recorded the affected services yet. */
  nothingRecorded: parseImpact(rawImpacts.nothingRecorded),
  /** A site that has not described its services, seen by a Jira admin. */
  emptyCatalogueAdmin: parseImpact(rawImpacts.emptyCatalogueAdmin),
  /** The same site, seen by a responder who cannot load the demo. */
  emptyCatalogueViewer: parseImpact(rawImpacts.emptyCatalogueViewer),
  /** A customer with no country and an organisation Clockwork does not know. */
  gaps: parseImpact(rawImpacts.gaps),
  /** The Organizations field could not be read; the services path still works. */
  organizationsUnavailable: parseImpact(rawImpacts.organizationsUnavailable),
  /** The demo incident seen by someone who cannot edit it. */
  readOnly: parseImpact(rawImpacts.readOnly),
  /** A site with no entity profile. */
  noProfile: parseImpact(rawImpacts.noProfile),
} as const;

// Classify views produced by the real engine (src/services/classify/uiFixtures.test.ts).
const parseClassify = (value: unknown): ClassifyView => classifyViewSchema.parse(value);

// Recurring views produced by the real service (src/services/classify/recurringService.test.ts).
const parseRecurring = (value: unknown): RecurringView => recurringViewSchema.parse(value);

/** Recurring incidents of INC-412 (ADR-54). */
export const RECURRING = {
  /** INC-301, decided not major, shares the root cause: together they meet the criteria. */
  assessed: parseRecurring(rawRecurring.assessed),
  /** No root cause recorded yet. */
  noRootCause: parseRecurring(rawRecurring.noRootCause),
  /** No other incident shares the root cause. */
  tooFew: parseRecurring(rawRecurring.tooFew),
};

export const CLASSIFY = {
  /** INC-412 with its services recorded, nothing entered yet: DORA and NIS2 need facts. */
  demo: parseClassify(rawClassify.demo),
  /** Downtime of 3 h entered for Northwind Payments: DORA meets the major-incident criteria. */
  major: parseClassify(rawClassify.major),
  /** The same, with DORA decided major. */
  decided: parseClassify(rawClassify.decided),
  /** The major view for someone who cannot edit the incident or decide. */
  readOnly: parseClassify(rawClassify.readOnly),
  /**
   * The major view with an agent's proposals waiting (ADR-49): the share of
   * clients from the description, and 4 h of downtime from a comment, which
   * differs from the 3 h Tomasz entered.
   */
  proposed: parseClassify(rawClassify.proposed),
  /** A site with no entity profile. */
  noProfile: parseClassify(rawClassify.noProfile),
  /** The international profile (ADR-42): a ransomware payment report counts from the time stated. */
  international: parseClassify(rawClassify.international),
} as const;

// Walls produced by the real service (src/services/wall/uiFixtures.test.ts).
const parseWall = (value: unknown): WallView => wallViewSchema.parse(value);

export const WALLS = {
  /**
   * The global page at 04:50: INC-412 decided with DORA due in 54 minutes, INC-398's
   * DORA notice overdue since Wednesday, INC-420 just opened and undecided, and
   * INC-301 never decided since October.
   */
  demo: parseWall(rawWalls.demo),
  /** The same incidents on the INC project page, set up. */
  project: parseWall(rawWalls.project),
  /** A project with no incident issue type, on a site without an impact catalogue. */
  projectNotReady: parseWall(rawWalls.projectNotReady),
  /** Nothing open anywhere the caller can see. */
  empty: parseWall(rawWalls.empty),
  /** A site with no entity profile. */
  noProfile: parseWall(rawWalls.noProfile),
  /** The demo wall for someone Jira will not show user names to. */
  namesUnavailable: parseWall(rawWalls.namesUnavailable),
  /** The demo wall with INC-900, a DORA drill at 60× 20 real minutes in (F10). */
  withDrill: parseWall(rawWalls.withDrill),
} as const;

// Drafts views produced by the real service and templates (src/services/drafts/uiFixtures.test.ts).
const parseDrafts = (value: unknown): DraftsView => draftsViewSchema.parse(value);

export const DRAFTS = {
  /** INC-412's notices, none opened. */
  list: parseDrafts(rawDrafts.list),
  /** DORA's initial notification, filled from the facts, nothing saved yet. */
  fresh: parseDrafts(rawDrafts.fresh),
  /** Version 2 saved: the description written, a card number flagged, clients changed since. */
  saved: parseDrafts(rawDrafts.saved),
  /** F5.3: words the Clockwork agent proposed for the recovery field, one time before awareness. */
  proposed: parseDrafts(rawDrafts.proposed),
  /** Version 1 with every required field answered: ready to export and file (F5.2). */
  ready: parseDrafts(rawDrafts.ready),
  /** The ready notice as Priya, the Legal Approver, sees it: hers to review and approve (F6). */
  reviewable: parseDrafts(rawDrafts.reviewable),
  /** The same, once Priya approved version 1. */
  approved: parseDrafts(rawDrafts.approved),
  /** Tomasz saved version 2 after Priya approved version 1: it awaits approval again (F6 A1). */
  replaced: parseDrafts(rawDrafts.replaced),
  /** Tomasz asked Priya to approve the ready notice (F6.2 R2): seen by Tomasz. */
  requested: parseDrafts(rawDrafts.requested),
  /** Priya approved, then withdrew her approval with a reason (F6.2 R1): seen by Priya. */
  withdrawn: parseDrafts(rawDrafts.withdrawn),
  /** GDPR's supervisory authority notification. */
  gdpr: parseDrafts(rawDrafts.gdpr),
  /** The ready notice on the demo, seen by Tomasz, its author: four-eyes may be waived (ADR-52). */
  waivable: parseDrafts(rawDrafts.waivable),
  /** Tomasz approved his own text on the demo, with four-eyes waived (ADR-52). */
  waived: parseDrafts(rawDrafts.waived),
} as const;

// Settings views produced by the real services (src/services/settings/uiFixtures.test.ts).
const output = <K extends keyof typeof contracts>(key: K, value: unknown): OutputOf<K> =>
  contracts[key].output.parse(value) as OutputOf<K>;

export const SETTINGS = {
  setup: {
    /** A fresh site: no profile, no role mapping, no catalogue. */
    fresh: output('v2.setup.get', rawSettings.setup.fresh),
    /** The Northwind demo loaded; roles still held by project administrators. */
    demo: output('v2.setup.get', rawSettings.setup.demo),
    /** Roles mapped, and a new entity whose NIS2 regulator is not named yet. */
    mapped: output('v2.setup.get', rawSettings.setup.mapped),
  },
  roles: {
    /** Nothing mapped: project administrators act for Compliance, Legal and DPO. */
    bootstrap: output('v2.roles.get', rawSettings.roles.bootstrap),
    /** Compliance and Legal mapped to groups, Account Owner to a project role, by Ana. */
    mapped: output('v2.roles.get', rawSettings.roles.mapped),
    /** A mapping naming a group Jira no longer has. */
    stale: output('v2.roles.get', rawSettings.roles.stale),
  },
  /** What the Roles page's picker offers before anything is typed. */
  principals: output('v1.roles.searchPrincipals', rawSettings.principals),
  profile: {
    /** No profile yet, seen by a Jira admin. */
    none: output('v2.profile.get', rawSettings.profile.none),
    /** No profile yet, seen by someone who cannot set it up. */
    noneReadOnly: output('v2.profile.get', rawSettings.profile.noneReadOnly),
    /** The Northwind demo profile, from before the change history, seen by a Jira admin. */
    demo: output('v2.profile.get', rawSettings.profile.demo),
    /** The same, seen by a responder. */
    readOnly: output('v2.profile.get', rawSettings.profile.readOnly),
    /** Renamed by Ana: version 1. */
    saved: output('v2.profile.get', rawSettings.profile.saved),
    /** A new entity whose NIS2 regulator is not named yet. */
    incomplete: output('v2.profile.get', rawSettings.profile.incomplete),
  },
  review: {
    /** A first profile: every entity added, nothing runs yet. */
    first: output('v2.profile.review', rawSettings.review.first),
    /** Northwind Payments stops being a GDPR controller after GDPR was decided on INC-412. */
    removesRecorded: output('v2.profile.review', rawSettings.review.removesRecorded),
    /** A new NIS2 entity: its notices start on INC-412, and its regulator is still to name. */
    addsEntity: output('v2.profile.review', rawSettings.review.addsEntity),
  },
  /** The history after Ana renamed the demo profile. */
  history: output('v2.profile.history', rawSettings.history.saved),
  regimes: {
    /** Every regime, with what each does for the Northwind entities. */
    list: output('v1.regimes.list', rawSettings.regimes.list),
    /** The same before the site has an entity profile. */
    none: output('v1.regimes.list', rawSettings.regimes.none),
    /** DORA: a checklist, a backstop, notices that wait on each other, closed-day relief. */
    dora: output('v2.regimes.get', rawSettings.regimes.dora),
    /** GDPR: a judgement checklist and a notice to a party, the data subjects. */
    gdpr: output('v2.regimes.get', rawSettings.regimes.gdpr),
    /** SEC: business days, a time of day, the parent entity. */
    sec: output('v2.regimes.get', rawSettings.regimes.sec),
    /** UK FCA/PRA: not yet in force, nothing modelled. */
    // US regimes (ADR-41), for a profile whose US parent they cover.
    /** Every regime, with NYDFS, HIPAA and CIRCIA covering Northwind Holdings. */
    us: output('v1.regimes.list', rawSettings.regimes.us),
    /** NYDFS 500.17(a): a checklist any one limb meets, 72 hours from the determination. */
    nydfs: output('v2.regimes.get', rawSettings.regimes.nydfs),
    /** NYDFS 500.17(c): a dated event, the extortion payment, and two notices from it. */
    nydfsPayment: output('v2.regimes.get', rawSettings.regimes.nydfsPayment),
    /** HIPAA: notices scoped by role, an annual log counted from the year end, pauses. */
    hipaa: output('v2.regimes.get', rawSettings.regimes.hipaa),
    /** CIRCIA: awaiting its final rule, starting no clocks. */
    circia: output('v2.regimes.get', rawSettings.regimes.circia),
    fca: output('v2.regimes.get', rawSettings.regimes.fca),
    /** Australia SOCI (ADR-42): three outcomes, a judgement checklist that suggests one. */
    soci: output('v2.regimes.get', rawSettings.regimes.soci),
    /** Australian ransomware payment report (ADR-42): clocks from a time the decision states. */
    ransomware: output('v2.regimes.get', rawSettings.regimes.ransomware),
  },
  catalogue: {
    /** The Northwind catalogue, from before the change history, seen by an Account Owner. */
    demo: output('v1.catalogue.get', rawSettings.catalogue.demo),
    /** The same, seen by a responder. */
    readOnly: output('v1.catalogue.get', rawSettings.catalogue.readOnly),
    /** Nothing described yet, seen by an Account Owner. */
    none: output('v1.catalogue.get', rawSettings.catalogue.none),
    /** Ana added Initech Ireland Ltd, linked to its JSM organisation: version 1. */
    changed: output('v1.catalogue.get', rawSettings.catalogue.changed),
    /** The history after Ana's change. */
    history: output('v1.catalogue.history', rawSettings.catalogue.history),
    /** The site's JSM organisations, to link a customer to. */
    organizations: output('v1.catalogue.organizations', rawSettings.catalogue.organizations),
  },
} as const;

// Evidence views produced by the real service (src/services/evidence/uiFixtures.test.ts).
// The Northwind demo on the Setup page (src/services/seed/uiFixtures.test.ts).
export const SEED = {
  /** Never loaded. */
  none: output('v1.seed.get', rawSeed.seed.none),
  /** Just started. */
  queued: output('v1.seed.get', rawSeed.seed.queued),
  /** Four steps done, the live incident next. */
  running: output('v1.seed.get', rawSeed.seed.running),
  /** Loaded, every step done. */
  done: output('v1.seed.get', rawSeed.seed.done),
  /** Loaded on a project with no service desk and no Confluence. */
  attention: output('v1.seed.get', rawSeed.seed.attention),
  /** Stopped at the roles step. */
  failed: output('v1.seed.get', rawSeed.seed.failed),
  /** Removed again; the profile stays. */
  removed: output('v1.seed.get', rawSeed.seed.removed),
  /** Never loaded, on a site with its own entity profile: the demo cannot load. */
  ownProfile: output('v1.seed.get', rawSeed.seed.ownProfile),
  setup: {
    /** A fresh site with no incident project. */
    noProject: output('v2.setup.get', rawSeed.setup.noProject),
    /** A fresh site with the INC incident project. */
    project: output('v2.setup.get', rawSeed.setup.project),
    /** Jira would not list its projects. */
    unavailable: output('v2.setup.get', rawSeed.setup.unavailable),
  },
};

export const EVIDENCE = {
  /** INC-412 from awareness to the DORA initial notification filed at 05:40, as Tomasz sees it. */
  full: output('v1.evidence.get', rawEvidence.full),
  /** The same record, seen by an Auditor mapped to the role. */
  auditor: output('v1.evidence.get', rawEvidence.auditor),
  /** The same record for someone Jira will not show user names to. */
  namesUnavailable: output('v1.evidence.get', rawEvidence.namesUnavailable),
  /** An incident with nothing recorded yet. */
  empty: output('v1.evidence.get', rawEvidence.empty),
  /** Every hash of the full record recomputed and matched. */
  verified: output('v1.evidence.verify', rawEvidence.verified),
  /** The clocks after each event of the same chain (F7.4). */
  replay: output('v1.evidence.replay', rawEvidence.replay),
  /** The decision's stored rationale edited after it was recorded: broken at event 3. */
  broken: output('v1.evidence.verify', rawEvidence.broken),
} as const;

// Drills pages produced by the real service (src/services/drill/uiFixtures.test.ts).
export const DRILLS = {
  /** A ransomware drill running at 240×, and a DORA drill ended with its report. */
  list: output('v1.drills.list', rawDrills.list),
  /** No drill yet, for a Compliance Owner who may start one. */
  empty: output('v1.drills.list', rawDrills.empty),
  /** No drill yet, for someone who may not start one. */
  noAccess: output('v1.drills.list', rawDrills.noAccess),
  /** A site with no entity profile. */
  noProfile: output('v1.drills.list', rawDrills.noProfile),
  /** What starting the ransomware drill answers. */
  started: output('v1.drills.start', rawDrills.started),
} as const;

// Portfolios produced by the real service (src/services/portfolio/uiFixtures.test.ts).
const parsePortfolio = (value: unknown): PortfolioView => portfolioViewSchema.parse(value);

export const PORTFOLIO = {
  /**
   * The last 90 days for an Executive: INC-412 (demo) filed on time, INC-398
   * filed late without approval, INC-301 undecided and overdue, INC-288 not
   * notifiable; one drill left out.
   */
  demo: parsePortfolio(rawPortfolio.demo),
  /** The same incidents for an Auditor on the INC project only. */
  projects: parsePortfolio(rawPortfolio.projects),
  /** More incidents than one report counts. */
  truncated: parsePortfolio(rawPortfolio.truncated),
  /** One incident, found not notifiable: nothing filed, nothing approved, nothing triggered. */
  quiet: parsePortfolio(rawPortfolio.quiet),
  /** No incident in the period. */
  empty: parsePortfolio(rawPortfolio.empty),
  /** A site with no entity profile. */
  noProfile: parsePortfolio(rawPortfolio.noProfile),
} as const;
