/**
 * What an agent answer needs about the person asking and their site, which a
 * panel gets from its browser: the time zone to write times in and the
 * address of the site to link to. Implementations ask Jira as that person.
 */
/** What an answer is written with: the caller's zone and the site's address. */
export type ViewerPlace = Pick<ViewerPort, 'timeZone' | 'siteUrl'>;

export interface ViewerPort {
  /** The caller's IANA time zone as Jira holds it, else the site's default, or null when Jira says neither. */
  timeZone(): Promise<string | null>;
  /** The site's address, such as `https://example.atlassian.net`, or null when unknown. */
  siteUrl(): Promise<string | null>;
  /** Whether Jira lets the caller comment on the issue, so the app never posts for someone who could not. */
  canComment(issueKey: string): Promise<boolean>;
}
