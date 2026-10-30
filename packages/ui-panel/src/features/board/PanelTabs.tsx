import { Box } from '@atlaskit/primitives/compiled';
import Tabs, { Tab, TabList, TabPanel } from '@atlaskit/tabs';
import { cssMap } from '@atlaskit/css';
import { token } from '@atlaskit/tokens';
import { useState, type ReactNode } from 'react';
import { PANEL_COPY } from '../../copy';

const TABS = ['clocks', 'classify', 'impact'] as const;
export type PanelTab = (typeof TABS)[number];
// A per-viewer convenience only: storage can be missing or refused, so every
// access is guarded and the panel works the same without it.
export const PANEL_TAB_STORAGE_KEY = 'clockwork.panel.tab';
const STORAGE_KEY = PANEL_TAB_STORAGE_KEY;

const styles = cssMap({ panel: { paddingBlockStart: token('space.150'), minWidth: '0' } });

function rememberedTab(): number {
  try {
    const index = TABS.indexOf(localStorage.getItem(STORAGE_KEY) as PanelTab);
    return Math.max(index, 0);
  } catch {
    return 0;
  }
}

function remember(index: number) {
  try {
    localStorage.setItem(STORAGE_KEY, TABS[index] ?? 'clocks');
  } catch {
    // Not stored; the panel opens on Clocks next time.
  }
}

/** The panel's views, in DESIGN.md §3 order. Only built tabs are shown (F4 design D11). */
export function PanelTabs(props: {
  readonly clocks: ReactNode;
  readonly classify: ReactNode;
  readonly impact: ReactNode;
}) {
  const [selected, setSelected] = useState(rememberedTab);
  return (
    <Tabs
      id="cw-panel-tabs"
      selected={selected}
      onChange={(index) => {
        setSelected(index);
        remember(index);
      }}
    >
      <TabList>
        <Tab>{PANEL_COPY.tabs.clocks}</Tab>
        <Tab>{PANEL_COPY.tabs.classify}</Tab>
        <Tab>{PANEL_COPY.tabs.impact}</Tab>
      </TabList>
      <TabPanel>
        <Box xcss={styles.panel}>{props.clocks}</Box>
      </TabPanel>
      <TabPanel>
        <Box xcss={styles.panel}>{props.classify}</Box>
      </TabPanel>
      <TabPanel>
        <Box xcss={styles.panel}>{props.impact}</Box>
      </TabPanel>
    </Tabs>
  );
}
