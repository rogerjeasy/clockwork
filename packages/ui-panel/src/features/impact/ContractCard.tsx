import Button from '@atlaskit/button/new';
import { Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import type { ObligationState, PanelDialog } from '@clockwork/shared';
import type { ImpactCustomer } from '@clockwork/shared/impact';
import { formatDual } from '@clockwork/shared/time';
import { Card, StateLozenge, usePlatformContext } from '@clockwork/ui-shared';
import { PANEL_COPY } from '../../copy';
import { noticePrefill } from './model';

const K = PANEL_COPY.impact.contract;

/**
 * A contract clause that may require a customer notice. It is never shown as
 * owed, only "if triggered" (D15); one click makes it a tracked clock (D8).
 */
export function ContractCard(props: {
  readonly customer: ImpactCustomer;
  readonly contract: ImpactCustomer['contracts'][number];
  /** The state of the obligation tracking it, or null when nothing does (D16). */
  readonly trackedState: ObligationState | null;
  readonly canTrack: boolean;
  readonly onDialog: (dialog: PanelDialog) => void;
}) {
  const { timezone: zone } = usePlatformContext();
  const { customer, contract } = props;
  return (
    <Card label={`${customer.name} · ${contract.reference}`}>
      <Stack space="space.075">
        <Text weight="medium">{`${customer.name} · ${contract.reference}`}</Text>
        <Text size="small">{`${K.trigger}: ${contract.trigger}`}</Text>
        <Text size="small">{`${K.channel}: ${contract.channel}`}</Text>
        <Text size="small" weight="medium">
          {K.due(formatDual(contract.dueAt, zone))}
        </Text>
        {props.trackedState !== null ? (
          <Inline space="space.075" alignBlock="center" shouldWrap>
            <StateLozenge state={props.trackedState} />
            <Text size="small">{K.tracked}</Text>
          </Inline>
        ) : (
          props.canTrack && (
            <Inline>
              <Button
                onClick={() => {
                  props.onDialog({ kind: 'manual', prefill: noticePrefill(customer, contract) });
                }}
              >
                {K.track}
              </Button>
            </Inline>
          )
        )}
      </Stack>
    </Card>
  );
}
