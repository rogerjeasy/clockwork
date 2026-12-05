import type { SeedOwnData } from './contracts/v1/seed';

// Its own module, apart from the seed contract, so the pages' first load,
// which holds every contract, does not carry copy only the Setup page shows.

/**
 * Why the demo does not load on a site with its own data: the server's refusal
 * and the Setup page's notice before anyone presses anything say the same.
 */
export const SEED_OWN_DATA_MESSAGES = {
  profile:
    'This site already has its own entity profile, so the demo would mix with real data. Use the demo on a site of its own.',
  catalogue:
    'This site already describes its own services and customers, so the demo would mix with real data. Use the demo on a site of its own.',
} as const satisfies Record<SeedOwnData, string>;
