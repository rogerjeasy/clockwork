import { z } from 'zod';
import { issueKeySchema, utcInstantSchema } from '../../schemas';
import { isValidZone } from '../../time';
import { defineContract } from '../define';

// Portfolio and Metrics (PRODUCT.md F11, ADR-40): figures across the incidents
// the caller can open, for one period, each with the incidents behind it.
// Every number is derived from the evidence log; nothing here is stored.

const shortText = z.string().min(1).max(500);
const id = z.string().min(1).max(200);
const count = z.int().nonnegative();
/** A length of time in milliseconds. */
const span = z.int().nonnegative();
const MAX_INCIDENTS = 500;
const issueKeys = z.array(issueKeySchema).max(MAX_INCIDENTS);

/** The periods a report can cover; rolling ones end now, calendar ones in the caller's zone. */
export const PORTFOLIO_PERIODS = [
  'last_30_days',
  'last_90_days',
  'last_12_months',
  'quarter_to_date',
  'previous_quarter',
  'year_to_date',
  'previous_year',
] as const;
export const portfolioPeriodSchema = z.enum(PORTFOLIO_PERIODS);
export type PortfolioPeriod = z.infer<typeof portfolioPeriodSchema>;

/** One incident's own figures: the rows of the report and of its export. */
export const portfolioIncidentSchema = z.object({
  issueKey: issueKeySchema,
  summary: z.string().max(1000),
  project: z.object({ key: id, name: shortText }),
  awarenessAt: utcInstantSchema,
  /** Created by the demo seed (label `clockwork-demo`): counted, and marked as such. */
  demo: z.boolean(),
  /** The first decision on any regime; null while none is recorded. */
  classifiedAt: utcInstantSchema.nullable(),
  timeToClassifyMs: span.nullable(),
  /** The earliest notice filed, against its own deadline; null before any filing. */
  firstNotification: z
    .object({
      title: shortText,
      counterpart: shortText,
      submittedAt: utcInstantSchema,
      /** Null for a notice with no statutory deadline (a soft clock). */
      dueAt: utcInstantSchema.nullable(),
      afterAwarenessMs: span,
      /** Time to spare at filing: negative when it was filed late. */
      marginMs: z.int().nullable(),
    })
    .nullable(),
  /**
   * Notices with a statutory deadline: filed by it, filed after it (or missed
   * before a downgrade), and still unfiled past it now. `open` counts every
   * obligation still owed, deadline or not.
   */
  deadlines: z.object({ onTime: count, late: count, overdue: count, open: count }),
  /** Regimes a decision found notifiable for at least one legal entity. */
  regimes: z.array(z.object({ id, shortName: shortText })).max(50),
  /** From the first request for approval to the first version carrying every required approval. */
  approvals: z.object({ latenciesMs: z.array(span).max(300), pending: count }),
  /** Submissions recorded without the approvals their rule requires (ADR-31). */
  unapprovedFilings: count,
});
export type PortfolioIncident = z.infer<typeof portfolioIncidentSchema>;

/** A count and the incidents behind it, for drilling down. */
const tallySchema = z.object({ count, issueKeys });
/** A distribution of times, over the incidents behind it. */
const timesSchema = tallySchema.extend({
  medianMs: span.nullable(),
  longestMs: span.nullable(),
});

export const portfolioFiguresSchema = z.object({
  incidents: z.object({ count, demo: count }),
  withOpenObligations: tallySchema,
  timeToClassify: timesSchema,
  firstNotification: tallySchema.extend({
    onTime: count,
    late: count,
    medianAfterAwarenessMs: span.nullable(),
    medianMarginMs: z.int().nullable(),
  }),
  /** Counted per obligation; the incidents are those with at least one. */
  deadlines: z.object({ onTime: tallySchema, late: tallySchema, overdue: tallySchema }),
  approvalLatency: timesSchema.extend({ pending: count }),
  unapprovedFilings: tallySchema,
  /** Most triggered first; `count` is incidents. */
  regimes: z.array(tallySchema.extend({ id, shortName: shortText })).max(50),
});
export type PortfolioFigures = z.infer<typeof portfolioFiguresSchema>;

export const portfolioViewSchema = z.object({
  generatedAt: utcInstantSchema,
  period: z.object({
    id: portfolioPeriodSchema,
    start: utcInstantSchema,
    end: utcInstantSchema,
    zone: shortText,
  }),
  profile: z.enum(['ready', 'missing']),
  /**
   * `site`: every incident the caller can open (a Jira admin, or a role granted
   * through a group); `projects`: only those in projects where a project role
   * grants one (ADR-40).
   */
  scope: z.enum(['site', 'projects']),
  /** The most incidents one report covers; `truncated` says the newest were kept. */
  limit: z.int().positive(),
  truncated: z.boolean(),
  /** Drill incidents (by their chain's `drill_started`, ADR-39) found in the period and left out. */
  excluded: z.object({ drill: count }),
  figures: portfolioFiguresSchema,
  incidents: z.array(portfolioIncidentSchema).max(MAX_INCIDENTS),
});
export type PortfolioView = z.infer<typeof portfolioViewSchema>;

/** The Portfolio page (F11): figures for a period across the incidents the caller can open. */
export const getPortfolio = defineContract({
  version: 'v1',
  area: 'portfolio',
  action: 'get',
  input: z.strictObject({
    period: portfolioPeriodSchema.default('last_90_days'),
    /** The caller's zone, for calendar periods; UTC when absent. */
    zone: z.string().max(64).refine(isValidZone, 'Must be an IANA time zone').optional(),
  }),
  output: portfolioViewSchema,
});
