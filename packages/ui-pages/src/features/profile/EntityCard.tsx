import Button from '@atlaskit/button/new';
import { cssMap } from '@atlaskit/css';
import Heading from '@atlaskit/heading';
import { Box, Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import { token } from '@atlaskit/tokens';
import type { EntityReadinessView, ProfileView } from '@clockwork/shared';
import { CALENDAR_LABELS, sectorTagLabel, type Entity } from '@clockwork/shared/rules';
import { Card, COPY, StatusIcon, usePlatformContext } from '@clockwork/ui-shared';
import { SETTINGS_COPY } from '../../copy';
import { regimeNames } from './model';

const C = SETTINGS_COPY.profile.card;

const styles = cssMap({
  // Label and value side by side from xs (480 px), stacked below it. No base
  // column template: Compiled's atomic class for one would be shared by lazily
  // loaded chunks (Atlaskit Select ships it), and a chunk loaded later would
  // override the media query at equal specificity.
  facts: {
    display: 'grid',
    gap: token('space.075'),
    marginBlock: token('space.0'),
    paddingInlineStart: token('space.0'),
    '@media (min-width: 30rem)': { gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 2fr)' },
  },
  value: { minWidth: '0', overflowWrap: 'anywhere', marginInlineStart: token('space.0') },
  list: {
    display: 'flex',
    flexDirection: 'column',
    gap: token('space.050'),
    paddingInlineStart: token('space.0'),
    marginBlock: token('space.0'),
    listStyle: 'none',
  },
  text: { minWidth: '0', overflowWrap: 'anywhere' },
});

/** One legal entity, read: what it is, what applies to it, and whom it reports to (F1.1 P6, P10). */
export function EntityCard(props: {
  readonly entity: Entity;
  readonly view: ProfileView;
  readonly readiness: EntityReadinessView | undefined;
  readonly onEdit: (() => void) | null;
}) {
  const { entity, view, readiness } = props;
  const { locale } = usePlatformContext();
  const countries = new Intl.DisplayNames([locale], { type: 'region' });
  const parent = view.profile?.entities.find((e) => e.id === entity.parentId);
  const facts: [string, string][] = [
    [C.country, countries.of(entity.country) ?? entity.country],
    [C.zone, entity.zone],
    [C.calendar, CALENDAR_LABELS[entity.calendar]],
    [C.sector, entity.sectorTags.map(sectorTagLabel).join(', ') || C.none],
    [C.jurisdictions, entity.jurisdictions.join(', ') || C.none],
    ...(parent ? [[C.parent, parent.name] as [string, string]] : []),
    ...(entity.annualTurnoverEur === undefined
      ? []
      : [
          [
            C.turnover,
            new Intl.NumberFormat(locale, { style: 'currency', currency: 'EUR' }).format(
              entity.annualTurnoverEur,
            ),
          ] as [string, string],
        ]),
    ...(entity.lei === undefined ? [] : [[C.lei, entity.lei] as [string, string]]),
    ...(entity.reportingCurrency === undefined
      ? []
      : [[C.currency, entity.reportingCurrency] as [string, string]]),
    // Only people who may edit the profile receive the contacts (ARCHITECTURE.md §15).
    ...(['primary', 'secondary'] as const).flatMap((slot): [string, string][] => {
      const contact = entity.contacts?.[slot];
      return contact
        ? [[C.contact[slot], C.contactLine(contact.name, contact.email, contact.phone)]]
        : [];
    }),
  ];
  const applies = readiness?.applies ?? [];
  return (
    <Card label={entity.name}>
      <Stack space="space.150">
        <Inline space="space.100" spread="space-between" alignBlock="center" shouldWrap>
          <Box xcss={styles.text}>
            <Heading size="small" as="h3">
              {entity.name}
            </Heading>
          </Box>
          {props.onEdit && (
            <Button
              aria-label={SETTINGS_COPY.profile.editLabel(entity.name)}
              onClick={props.onEdit}
            >
              {SETTINGS_COPY.profile.edit}
            </Button>
          )}
        </Inline>
        <Box as="dl" xcss={styles.facts}>
          {facts.map(([label, value]) => (
            <Fact key={label} label={label} value={value} />
          ))}
          <Fact
            label={C.applies}
            value={
              applies.length === 0 && (readiness?.upcoming.length ?? 0) === 0
                ? C.noRegime
                : [
                    regimeNames(view, applies),
                    ...(readiness?.upcoming ?? []).map((u) =>
                      u.pending
                        ? COPY.regime.awaiting(regimeNames(view, [u.regimeId]))
                        : C.upcoming(regimeNames(view, [u.regimeId]), u.effectiveFrom),
                    ),
                  ]
                    .filter((part) => part !== '')
                    .join('; ')
            }
          />
        </Box>
        {(readiness?.regulators.length ?? 0) > 0 && (
          <Stack space="space.050">
            <Text as="p" size="small" weight="medium">
              {C.regulators}
            </Text>
            <Box as="ul" xcss={styles.list}>
              {readiness?.regulators.map((slot) => {
                const regulator = entity.regulators[slot.key];
                const regime = regimeNames(view, slot.regimeIds);
                return (
                  <Box as="li" key={slot.key} xcss={styles.text}>
                    <Inline space="space.075" alignBlock="start">
                      <StatusIcon
                        ok={regulator !== undefined}
                        label={
                          regulator
                            ? SETTINGS_COPY.setup.status.ok
                            : SETTINGS_COPY.setup.status.missing
                        }
                      />
                      <Text as="span" size="small">
                        {regulator
                          ? C.regulator(regime, regulator.name, regulator.shortName)
                          : C.missingRegulator(regime)}
                      </Text>
                    </Inline>
                  </Box>
                );
              })}
            </Box>
          </Stack>
        )}
      </Stack>
    </Card>
  );
}

function Fact({ label, value }: { readonly label: string; readonly value: string }) {
  return (
    <>
      <Box as="dt" xcss={styles.text}>
        <Text as="span" size="small" color="color.text.subtle">
          {label}
        </Text>
      </Box>
      <Box as="dd" xcss={styles.value}>
        <Text as="span" size="small">
          {value}
        </Text>
      </Box>
    </>
  );
}
