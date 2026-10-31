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
} from '@clockwork/shared';
import raw from './boards.json';
import rawClassify from './classify.json';
import rawImpacts from './impacts.json';
import rawWalls from './walls.json';
import rawDrafts from './drafts.json';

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

export const CLASSIFY = {
  /** INC-412 with its services recorded, nothing entered yet: DORA and NIS2 need facts. */
  demo: parseClassify(rawClassify.demo),
  /** Downtime of 3 h entered for Northwind Payments: DORA meets the major-incident criteria. */
  major: parseClassify(rawClassify.major),
  /** The same, with DORA decided major. */
  decided: parseClassify(rawClassify.decided),
  /** The major view for someone who cannot edit the incident or decide. */
  readOnly: parseClassify(rawClassify.readOnly),
  /** A site with no entity profile. */
  noProfile: parseClassify(rawClassify.noProfile),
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
} as const;
