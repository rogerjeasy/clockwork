/** Strings every surface shares (DESIGN.md §7). Surface-specific copy lives in each package's copy.ts. */
export const COPY = {
  disclaimer:
    'Guidance, not legal advice. Rules carry their source and version; confirm with counsel.',
  loading: 'Loading',
  retry: 'Try again',
  reference: 'Reference',
  sourcePrefix: 'from',
  error: {
    title: 'Clockwork couldn’t load this',
    network: 'Couldn’t reach Clockwork. Check your connection and try again.',
    unexpected:
      'Clockwork sent an unexpected response. Try again; if it keeps happening, contact your Jira admin.',
  },
  noAccess: {
    title: 'You can’t see this',
    body: 'Clockwork shows only what Jira lets you see. Ask your Jira admin or this project’s admin for access.',
  },
} as const;
