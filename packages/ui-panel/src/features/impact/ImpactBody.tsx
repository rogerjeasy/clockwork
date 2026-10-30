import Button from '@atlaskit/button/new';
import { Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import type { Board, ErrorBody, ImpactView, PanelDialog } from '@clockwork/shared';
import { ErrorState } from '@clockwork/ui-shared';
import { PANEL_COPY } from '../../copy';
import { Notice } from '../board/Notice';
import { EmptyCatalogue } from './EmptyCatalogue';
import { ImpactDetails } from './ImpactDetails';
import { ImpactGaps } from './ImpactGaps';
import { ImpactMap } from './ImpactMap';
import { ImpactSummary } from './ImpactSummary';

const C = PANEL_COPY.impact;

export interface ImpactBodyProps {
  readonly view: ImpactView;
  readonly board: Board;
  readonly notice: string | null;
  readonly refreshing: boolean;
  /** Why the last refresh someone asked for failed; the view shown stays. */
  readonly refreshError: ErrorBody | null;
  readonly onRefresh: () => void;
  readonly onDismissNotice: () => void;
  readonly onEditServices: (view: ImpactView) => void;
  readonly onReplaced: (view: ImpactView, notice: string) => void;
  readonly onDialog: (dialog: PanelDialog) => void;
}

/** What the incident touches: sources, gaps, summary, map and details (DESIGN.md S4). */
export function ImpactBody(props: ImpactBodyProps) {
  const { view } = props;
  const empty = view.catalogue.services.length === 0 && view.catalogue.customers === 0;
  const canEdit = view.access.canEdit && view.catalogue.services.length > 0;
  return (
    <Stack space="space.200">
      <Inline space="space.100" alignBlock="center" spread="space-between" shouldWrap>
        <Text size="small" color="color.text.subtle">
          {C.sources}
        </Text>
        <Inline space="space.100" shouldWrap>
          <Button appearance="subtle" onClick={props.onRefresh} isLoading={props.refreshing}>
            {C.refresh}
          </Button>
          {canEdit && (
            <Button
              onClick={() => {
                props.onEditServices(view);
              }}
            >
              {C.edit}
            </Button>
          )}
        </Inline>
      </Inline>
      {props.refreshError && <ErrorState error={props.refreshError} onRetry={props.onRefresh} />}
      {props.notice !== null && <Notice text={props.notice} onDismiss={props.onDismissNotice} />}
      {empty || view.impact === null ? (
        <EmptyCatalogue view={view} onLoaded={props.onReplaced} />
      ) : (
        <>
          <ImpactGaps view={view} />
          <ImpactSummary view={view} />
          <ImpactMap view={view} impact={view.impact} />
          <ImpactDetails
            view={view}
            impact={view.impact}
            board={props.board}
            onDialog={props.onDialog}
          />
        </>
      )}
    </Stack>
  );
}
