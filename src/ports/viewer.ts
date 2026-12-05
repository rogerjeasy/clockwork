/**
 * What an agent answer needs about the person asking and their site, which a
 * panel gets from its browser: the time zone to write times in and the
 * address of the site to link to. Implementations ask Jira as that person.
 */
export interface ViewerPort {
  /** The caller's IANA time zone as Jira holds it, else the site's default, or null when Jira says neither. */
  timeZone(): Promise<string | null>;
  /** The site's address, such as `https://example.atlassian.net`, or null when unknown. */
  siteUrl(): Promise<string | null>;
}
