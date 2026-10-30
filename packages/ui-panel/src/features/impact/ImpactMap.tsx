import Button from '@atlaskit/button/new';
import { cssMap } from '@atlaskit/css';
import Lozenge from '@atlaskit/lozenge';
import { Box, Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import { token } from '@atlaskit/tokens';
import type { ImpactView } from '@clockwork/shared';
import {
  DATA_CATEGORY_LABELS,
  type ImpactCustomer,
  type IncidentImpact,
} from '@clockwork/shared/impact';
import { CriticalityLozenge, usePlatformContext } from '@clockwork/ui-shared';
import { useState, type ReactNode } from 'react';
import { PANEL_COPY } from '../../copy';
import { countryName, listOf } from './model';

const C = PANEL_COPY.impact.map;

// A tree, not a canvas (design D9): it reads at 300 px and at 1440 px, and a
// screen reader hears nested lists. Branch lines are token borders.
const styles = cssMap({
  // The list lays itself out: a wrapper between <ul> and <li> breaks list semantics.
  branch: {
    display: 'flex',
    flexDirection: 'column',
    gap: token('space.100'),
    listStyleType: 'none',
    marginBlock: '0',
    paddingInlineStart: token('space.200'),
    borderInlineStartWidth: token('border.width'),
    borderInlineStartStyle: 'solid',
    borderInlineStartColor: token('color.border'),
    minWidth: '0',
  },
  item: { minWidth: '0', overflowWrap: 'anywhere' },
});

function Branch(props: { readonly title: string; readonly children: ReactNode }) {
  return (
    <Stack space="space.050">
      <Text weight="medium">{props.title}</Text>
      <Box as="ul" xcss={styles.branch}>
        {props.children}
      </Box>
    </Stack>
  );
}

function CustomerItem({ customer }: { readonly customer: ImpactCustomer }) {
  const { locale } = usePlatformContext();
  const country =
    customer.country === null ? C.countryUnknown : countryName(customer.country, locale);
  return (
    <Box as="li" xcss={styles.item}>
      <Inline space="space.075" alignBlock="center" shouldWrap>
        <Text>{customer.name}</Text>
        <Text size="small" color="color.text.subtle">
          {country}
        </Text>
        {customer.contracts.map((contract) => (
          <Lozenge key={contract.id}>{C.notice(contract.noticeHours)}</Lozenge>
        ))}
      </Inline>
    </Box>
  );
}

/** The incident, what it touches, and through what (DESIGN.md S4). */
export function ImpactMap({
  view,
  impact,
}: {
  readonly view: ImpactView;
  readonly impact: IncidentImpact;
}) {
  const { locale } = usePlatformContext();
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const toggle = (id: string) => {
    setOpen((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  const named = impact.customers.filter((c) => c.namedOnIncident && c.viaServiceIds.length === 0);
  const entityName = (id: string) => impact.entities.find((e) => e.id === id)?.name ?? id;
  const serviceName = (id: string) => impact.services.find((s) => s.id === id)?.name ?? id;

  return (
    <Box as="section" aria-label={C.label}>
      <Stack space="space.150">
        <Text weight="bold">{view.issueKey}</Text>
        {impact.services.length > 0 && (
          <Branch title={C.services}>
            {impact.services.map((service) => {
              const customers = impact.customers.filter((c) =>
                c.viaServiceIds.includes(service.id),
              );
              const expanded = open.has(service.id);
              const listId = `cw-map-${service.id}`;
              return (
                <Box as="li" key={service.id} xcss={styles.item}>
                  <Stack space="space.075">
                    <Inline space="space.075" alignBlock="center" shouldWrap>
                      <Text weight="medium">{service.name}</Text>
                      <CriticalityLozenge criticality={service.criticality} />
                      {service.dataCategories.length > 0 && (
                        <Text size="small" color="color.text.subtle">
                          {service.dataCategories
                            .map((c) => DATA_CATEGORY_LABELS[c].label)
                            .join(' · ')}
                        </Text>
                      )}
                    </Inline>
                    {customers.length === 0 ? (
                      <Text size="small" color="color.text.subtle">
                        {C.noCustomers}
                      </Text>
                    ) : (
                      <Box>
                        <Button
                          appearance="subtle"
                          spacing="compact"
                          aria-expanded={expanded}
                          aria-controls={listId}
                          // Starts with the visible text (WCAG 2.5.3) and says which service.
                          aria-label={C.customersOf(customers.length, service.name)}
                          onClick={() => {
                            toggle(service.id);
                          }}
                        >
                          {C.customers(customers.length)}
                        </Button>
                      </Box>
                    )}
                    {expanded && (
                      <Box as="ul" id={listId} xcss={styles.branch}>
                        {customers.map((customer) => (
                          <CustomerItem key={customer.key} customer={customer} />
                        ))}
                      </Box>
                    )}
                  </Stack>
                </Box>
              );
            })}
          </Branch>
        )}
        {named.length > 0 && (
          <Branch title={C.named}>
            {named.map((customer) => (
              <CustomerItem key={customer.key} customer={customer} />
            ))}
          </Branch>
        )}
        <Branch title={C.entities}>
          {impact.entities.map((entity) => {
            const regulators = impact.regulators.filter((r) => r.entityIds.includes(entity.id));
            const reasons = entity.reasons.map((reason) => {
              switch (reason.kind) {
                case 'all_entities':
                  return C.allEntities;
                case 'provides':
                  return C.provides(listOf(reason.serviceIds.map(serviceName), locale));
                case 'parent_of':
                  return C.parentOf(listOf(reason.entityIds.map(entityName), locale));
              }
            });
            return (
              <Box as="li" key={entity.id} xcss={styles.item}>
                <Stack space="space.025">
                  <Inline space="space.075" alignBlock="center" shouldWrap>
                    <Text weight="medium">{entity.name}</Text>
                    {regulators.map((r) => (
                      <Lozenge key={`${r.regimeId}|${r.shortName}`}>
                        {r.shortName === r.regimeShortName
                          ? r.shortName
                          : `${r.shortName} · ${r.regimeShortName}`}
                      </Lozenge>
                    ))}
                  </Inline>
                  <Text size="small" color="color.text.subtle">
                    {reasons.join(' · ')}
                  </Text>
                </Stack>
              </Box>
            );
          })}
        </Branch>
      </Stack>
    </Box>
  );
}
