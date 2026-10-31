import Button from '@atlaskit/button/new';
import { cssMap } from '@atlaskit/css';
import DynamicTable from '@atlaskit/dynamic-table';
import { Box, Show, Stack, Text } from '@atlaskit/primitives/compiled';
import { token } from '@atlaskit/tokens';
import { useState, type ReactElement, type ReactNode } from 'react';
import { COPY } from '../copy';

export interface DataColumn<T> {
  readonly key: string;
  readonly label: string;
  readonly render: (item: T) => ReactNode;
  /** Share of the table's width, in percent; columns without one share the rest. */
  readonly width?: number;
}

export interface DataTableProps<T> {
  /** Names the table and the card list for assistive technology. */
  readonly label: string;
  readonly columns: readonly DataColumn<T>[];
  readonly items: readonly T[];
  readonly itemKey: (item: T) => string;
  /** Names each card, usually the item's first column as text. */
  readonly cardLabel: (item: T) => string;
  readonly empty: ReactElement;
  readonly rowsPerPage?: number;
}

const styles = cssMap({
  // Horizontal scrolling is allowed only inside a table container (docs/standards/ui.md).
  scroller: { overflowX: 'auto', minWidth: '0' },
  // The list lays itself out: a wrapper between <ul> and <li> breaks list semantics.
  cards: {
    display: 'flex',
    flexDirection: 'column',
    gap: token('space.100'),
    paddingInlineStart: token('space.0'),
    marginBlock: token('space.0'),
    listStyle: 'none',
  },
  card: {
    paddingBlock: token('space.150'),
    paddingInline: token('space.150'),
    borderRadius: token('radius.medium'),
    borderWidth: token('border.width'),
    borderStyle: 'solid',
    borderColor: token('color.border'),
    minWidth: '0',
    overflowWrap: 'anywhere',
  },
});

/**
 * The one table for dense lists (docs/standards/ui.md): Atlaskit's DynamicTable
 * from `xs` (480 px) up, and the same content as stacked cards below it, so a
 * narrow page never scrolls sideways.
 */
export function DataTable<T>(props: DataTableProps<T>) {
  const { columns, items } = props;
  const perPage = props.rowsPerPage ?? 50;
  // Cards page like the table does, so a phone never renders hundreds at once.
  const [cardCount, setCardCount] = useState(perPage);
  if (items.length === 0) return props.empty;
  const hidden = items.length - cardCount;
  return (
    <>
      <Show above="xs">
        <Box xcss={styles.scroller}>
          <DynamicTable
            label={props.label}
            head={{
              cells: columns.map(({ key, label, width }) => ({
                key,
                content: label,
                ...(width !== undefined && { width }),
              })),
            }}
            rows={items.map((item) => ({
              key: props.itemKey(item),
              cells: columns.map((column) => ({ key: column.key, content: column.render(item) })),
            }))}
            rowsPerPage={perPage}
          />
        </Box>
      </Show>
      <Show below="xs">
        <Box as="ul" xcss={styles.cards} aria-label={props.label}>
          {items.slice(0, cardCount).map((item) => (
            <Box
              as="li"
              key={props.itemKey(item)}
              xcss={styles.card}
              aria-label={props.cardLabel(item)}
            >
              <Stack space="space.100">
                {columns.map((column) => (
                  <Stack key={column.key} space="space.025">
                    <Text as="span" size="small" color="color.text.subtlest">
                      {column.label}
                    </Text>
                    {column.render(item)}
                  </Stack>
                ))}
              </Stack>
            </Box>
          ))}
        </Box>
        {hidden > 0 && (
          <Button
            onClick={() => {
              setCardCount((count) => count + perPage);
            }}
          >
            {COPY.table.showMore(Math.min(hidden, perPage))}
          </Button>
        )}
      </Show>
    </>
  );
}
