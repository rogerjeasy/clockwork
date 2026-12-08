// Where Clockwork's own pages are, as manifest.yml names them, for links that
// move the Jira page with `platform.openPage`.

/** The global page (Apps › Clockwork): the wall and every site-wide screen, as subpages. */
export const GLOBAL_PAGE = 'cw-global-page';

/** The global page's subpages, by their manifest routes. */
export const GLOBAL_ROUTES = {
  profile: 'profile',
  catalogue: 'catalogue',
  regimes: 'regimes',
  /** Setup and Roles, for Jira admins: Apps › Clockwork › Setup. */
  setup: 'setup',
} as const;
