import SectionMessage from '@atlaskit/section-message';
import { Stack, Text } from '@atlaskit/primitives/compiled';
import type { ImpactView } from '@clockwork/shared';
import type { ImpactGap } from '@clockwork/shared/impact';
import { DegradedBanner, usePlatformContext } from '@clockwork/ui-shared';
import { PANEL_COPY } from '../../copy';
import { gapLines } from './model';

const C = PANEL_COPY.impact;

// Gaps that hide whom we may owe are warnings; the rest are information.
const OWED: ReadonlySet<ImpactGap['kind']> = new Set([
  'customer_country_unknown',
  'organization_not_in_catalogue',
  'regulator_missing',
]);
// Gaps only a Jira admin can close, by completing the catalogue.
const CATALOGUE: ReadonlySet<ImpactGap['kind']> = new Set([
  'unknown_service',
  'unknown_entity',
  'customer_country_unknown',
  'organization_not_in_catalogue',
]);

/** What Clockwork could not establish: shown, never hidden (PRODUCT.md F3). */
export function ImpactGaps({ view }: { readonly view: ImpactView }) {
  const { locale } = usePlatformContext();
  const all = view.impact?.gaps ?? [];
  const unreadable = all.some((gap) => gap.kind === 'organizations_unreadable');
  // An unreachable source is a degraded state with its own banner (docs/standards/ui.md).
  const gaps = all.filter((gap) => gap.kind !== 'organizations_unreadable');
  const banner = unreadable && (
    <DegradedBanner title={C.degraded.organizationsTitle} body={C.gaps.organizations_unreadable} />
  );
  if (gaps.length === 0) return unreadable ? banner : null;
  const owed = gaps.some((gap) => OWED.has(gap.kind));
  const lines = gapLines({ ...view, impact: view.impact && { ...view.impact, gaps } }, locale);
  return (
    <>
      {banner}
      <SectionMessage
        appearance={owed ? 'warning' : 'information'}
        title={C.gaps.title}
        headingLevel="h3"
      >
        <Stack space="space.050">
          {lines.map((line, index) => (
            // Lines can repeat (two unknown services with one name); position keys them.
            <Text as="p" key={index}>
              {line}
            </Text>
          ))}
          {gaps.some((gap) => CATALOGUE.has(gap.kind)) && (
            <Text as="p" color="color.text.subtle">
              {C.gaps.askAdmin}
            </Text>
          )}
        </Stack>
      </SectionMessage>
    </>
  );
}
