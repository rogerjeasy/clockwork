import { boardSchema, type Board } from '@clockwork/shared';
import raw from './boards.json';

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
  /** The decided incident at 06:10, DORA's initial notification filed at 05:40 (recorded 05:52). */
  submitted: parse(raw.submitted),
  /** The decided incident, seen by a responder with no Clockwork role. */
  readOnly: parse(raw.readOnly),
} as const;
