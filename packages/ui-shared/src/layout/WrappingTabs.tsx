import { cssMap, cx } from '@atlaskit/css';
import { Box, Pressable, Text } from '@atlaskit/primitives/compiled';
import { token } from '@atlaskit/tokens';
import { useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

const styles = cssMap({
  // Tabs that do not fit start a new row: a tab's label is never cut off, and
  // the list never scrolls sideways (docs/standards/ui.md).
  list: {
    display: 'flex',
    flexWrap: 'wrap',
    minWidth: '0',
    borderBlockEndWidth: token('border.width'),
    borderBlockEndStyle: 'solid',
    borderBlockEndColor: token('color.border'),
  },
  tab: {
    maxWidth: '100%',
    paddingBlock: token('space.075'),
    // Tighter below `xs` (ADS `media.above.xs`, written out: lint allows no
    // computed keys), so the panel's five tabs share one row at 300 px, the
    // issue panel's width on a phone.
    paddingInline: token('space.050'),
    '@media (min-width: 30rem)': { paddingInline: token('space.100') },
    color: token('color.text.subtle'),
    backgroundColor: token('color.background.neutral.subtle'),
    borderBlockEndWidth: token('border.width.selected'),
    borderBlockEndStyle: 'solid',
    borderBlockEndColor: 'transparent',
    borderRadius: token('radius.small'),
    overflowWrap: 'anywhere',
    textAlign: 'start',
    '&:hover': { borderBlockEndColor: token('color.border') },
  },
  selected: {
    color: token('color.text.selected'),
    borderBlockEndColor: token('color.border.selected'),
    '&:hover': { borderBlockEndColor: token('color.border.selected') },
  },
  panel: { minWidth: '0' },
});

/** One view behind a tab. */
export interface TabItem {
  readonly id: string;
  readonly label: string;
  readonly content: ReactNode;
}

export interface WrappingTabsProps {
  /** Prefixes the tab and panel element ids; unique on the page. */
  readonly id: string;
  /** Names the tab list for assistive technology. */
  readonly label: string;
  readonly tabs: readonly TabItem[];
  /** The selected tab's id; an id not offered selects the first tab. */
  readonly selected: string;
  readonly onChange: (id: string) => void;
}

const MOVES: Readonly<Record<string, (index: number, count: number) => number>> = {
  ArrowRight: (index, count) => (index + 1) % count,
  ArrowLeft: (index, count) => (index - 1 + count) % count,
  Home: () => 0,
  End: (_index, count) => count - 1,
};

/**
 * Tabs whose list wraps onto a second row when the labels do not fit, so every
 * label stays whole in a 300 px issue panel or a 280 px page. Atlaskit's tab
 * list cannot wrap and squeezes each label instead ("Impact" read "Impac").
 * The semantics are the WAI-ARIA tabs pattern, as Atlaskit's: one tab in the
 * Tab order, the arrow keys (wrapping at either end), Home and End select and
 * focus a tab, and a panel visited once stays mounted, hidden, so its state
 * survives a switch.
 */
export function WrappingTabs(props: WrappingTabsProps) {
  const { id, tabs } = props;
  const current = tabs.find((tab) => tab.id === props.selected)?.id ?? tabs[0]?.id;
  const [visited, setVisited] = useState<ReadonlySet<string>>(() => new Set());
  if (current !== undefined && !visited.has(current)) setVisited(new Set([...visited, current]));
  const refs = useRef(new Map<string, HTMLButtonElement>());
  const tabId = (tab: string) => `${id}-tab-${tab}`;
  const panelId = (tab: string) => `${id}-panel-${tab}`;

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const move = MOVES[event.key];
    const next = move && tabs[move(index, tabs.length)];
    if (!next) return;
    // The arrow keys would otherwise scroll the page.
    event.preventDefault();
    refs.current.get(next.id)?.focus();
    props.onChange(next.id);
  };

  return (
    <Box>
      <Box role="tablist" aria-label={props.label} xcss={styles.list}>
        {tabs.map((tab, index) => {
          const isSelected = tab.id === current;
          return (
            <Pressable
              key={tab.id}
              ref={(element: HTMLButtonElement | null) => {
                if (element) refs.current.set(tab.id, element);
                else refs.current.delete(tab.id);
              }}
              id={tabId(tab.id)}
              role="tab"
              aria-selected={isSelected}
              aria-controls={panelId(tab.id)}
              tabIndex={isSelected ? 0 : -1}
              xcss={cx(styles.tab, isSelected && styles.selected)}
              onClick={() => {
                props.onChange(tab.id);
              }}
              onKeyDown={(event: KeyboardEvent<HTMLButtonElement>) => {
                onKeyDown(event, index);
              }}
            >
              <Text weight="medium" color="inherit">
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </Box>
      {tabs
        .filter((tab) => visited.has(tab.id) || tab.id === current)
        .map((tab) => (
          // A plain element: Box does not take `hidden`, which keeps a visited panel mounted.
          <div
            key={tab.id}
            id={panelId(tab.id)}
            role="tabpanel"
            aria-labelledby={tabId(tab.id)}
            tabIndex={0}
            hidden={tab.id !== current}
          >
            <Box xcss={styles.panel}>{tab.content}</Box>
          </div>
        ))}
    </Box>
  );
}
