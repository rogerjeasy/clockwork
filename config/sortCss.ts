import { sort } from '@compiled/css';

/**
 * Sorts the built stylesheet as Compiled sorts its own: base rules first, then
 * at-rules, so a media query always comes after the rule it refines. Atlaskit
 * ships atomic classes, and a class used by two modules appears where each is
 * bundled; left in bundle order, a base rule could follow the media query that
 * should override it (a table hidden at every width once a form loaded, F1.2).
 * The Compiled plugin sorts too early, before Vite writes the CSS asset.
 */
export function sortCss() {
  return {
    name: 'clockwork-sort-css',
    enforce: 'post' as const,
    generateBundle(_options: unknown, bundle: Record<string, unknown>) {
      for (const [fileName, output] of Object.entries(bundle)) {
        const asset = output as { type?: string; source?: unknown };
        if (!fileName.endsWith('.css') || asset.type !== 'asset') continue;
        if (typeof asset.source !== 'string') continue;
        asset.source = sort(asset.source, { sortAtRulesEnabled: true, sortShorthandEnabled: true });
      }
    },
  };
}
