/**
 * A stable id from a name, unique among `taken`: lower case, accents dropped,
 * words joined by hyphens, starting with a letter (`slugSchema`). Entities,
 * services and customers are named by id in decisions, incidents and
 * contracts, so an id is made once, when the item is first saved, and never
 * changes after (F1.1 P6, F1.2 C5).
 */
export function uniqueSlug(name: string, taken: readonly string[], fallback = 'item'): string {
  const base =
    name
      .normalize('NFKD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^[^a-z]+|-+$/g, '')
      .slice(0, 48) || fallback;
  if (!taken.includes(base)) return base;
  let n = 2;
  while (taken.includes(`${base}-${String(n)}`)) n += 1;
  return `${base}-${String(n)}`;
}
