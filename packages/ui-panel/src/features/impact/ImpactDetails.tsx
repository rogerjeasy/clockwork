import { cssMap } from '@atlaskit/css';
import { Box, Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import { token } from '@atlaskit/tokens';
import Tabs, { Tab, TabList, TabPanel } from '@atlaskit/tabs';
import type { Board, ImpactView, PanelDialog } from '@clockwork/shared';
import { DATA_CATEGORY_LABELS, type IncidentImpact } from '@clockwork/shared/impact';
import { Card, CriticalityLozenge, usePlatformContext } from '@clockwork/ui-shared';
import type { ReactNode } from 'react';
import { PANEL_COPY } from '../../copy';
import { ContractCard } from './ContractCard';
import { countryName, listOf, trackedContracts } from './model';

const D = PANEL_COPY.impact.details;

// Tab panels lay out as flex rows; the list takes the full width.
const styles = cssMap({
  list: { flexGrow: 1, minWidth: '0', paddingBlockStart: token('space.100') },
});

function List(props: { readonly empty: string; readonly children: ReactNode[] }) {
  return (
    <Box xcss={styles.list}>
      <Stack space="space.100">
        {props.children.length === 0 ? (
          <Text color="color.text.subtle">{props.empty}</Text>
        ) : (
          props.children
        )}
      </Stack>
    </Box>
  );
}

/** The map's equivalent as lists (DESIGN.md §8), with the contracts and their actions. */
export function ImpactDetails(props: {
  readonly view: ImpactView;
  readonly impact: IncidentImpact;
  readonly board: Board;
  readonly onDialog: (dialog: PanelDialog) => void;
}) {
  const { impact } = props;
  const { locale } = usePlatformContext();
  const entityName = (id: string) => impact.entities.find((e) => e.id === id)?.name ?? id;
  const serviceNames = (ids: readonly string[]) =>
    listOf(
      ids.map((id) => impact.services.find((s) => s.id === id)?.name ?? id),
      locale,
    );
  const tracked = trackedContracts(props.board);
  const contracts = impact.customers
    .flatMap((customer) => customer.contracts.map((contract) => ({ customer, contract })))
    .sort((a, b) => a.contract.dueAt.localeCompare(b.contract.dueAt));

  return (
    <Tabs id="cw-impact-details">
      <TabList>
        <Tab>{D.services}</Tab>
        <Tab>{D.customers}</Tab>
        <Tab>{D.data}</Tab>
        <Tab>{D.contracts}</Tab>
      </TabList>
      <TabPanel>
        <List empty={D.none}>
          {impact.services.map((service) => (
            <Card key={service.id} label={service.name}>
              <Stack space="space.050">
                <Inline space="space.075" alignBlock="center" shouldWrap>
                  <Text weight="medium">{service.name}</Text>
                  <CriticalityLozenge criticality={service.criticality} />
                </Inline>
                <Text size="small">
                  {D.providedBy(listOf(service.entityIds.map(entityName), locale))}
                </Text>
                <Text size="small">{D.usedBy(service.customerIds.length)}</Text>
              </Stack>
            </Card>
          ))}
        </List>
      </TabPanel>
      <TabPanel>
        <List empty={D.none}>
          {impact.customers.map((customer) => (
            <Card key={customer.key} label={customer.name}>
              <Stack space="space.050">
                <Text weight="medium">{customer.name}</Text>
                <Text size="small">
                  {customer.country === null
                    ? PANEL_COPY.impact.map.countryUnknown
                    : countryName(customer.country, locale)}
                </Text>
                {customer.viaServiceIds.length > 0 && (
                  <Text size="small">{D.via(serviceNames(customer.viaServiceIds))}</Text>
                )}
                {customer.namedOnIncident && <Text size="small">{D.named}</Text>}
              </Stack>
            </Card>
          ))}
        </List>
      </TabPanel>
      <TabPanel>
        <List empty={D.none}>
          {impact.dataCategories.map(({ category, serviceIds }) => (
            <Card key={category} label={DATA_CATEGORY_LABELS[category].label}>
              <Stack space="space.050">
                <Text weight="medium">{DATA_CATEGORY_LABELS[category].label}</Text>
                <Text size="small" color="color.text.subtle">
                  {DATA_CATEGORY_LABELS[category].basis}
                </Text>
                <Text size="small">{D.heldBy(serviceNames(serviceIds))}</Text>
              </Stack>
            </Card>
          ))}
        </List>
      </TabPanel>
      <TabPanel>
        <List empty={D.noContracts}>
          {contracts.map(({ customer, contract }) => (
            <ContractCard
              key={contract.id}
              customer={customer}
              contract={contract}
              trackedState={tracked.get(contract.id) ?? null}
              canTrack={props.view.access.canTrack}
              onDialog={props.onDialog}
            />
          ))}
        </List>
      </TabPanel>
    </Tabs>
  );
}
