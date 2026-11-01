import { Box } from '@atlaskit/primitives/compiled';
import Tabs, { Tab, TabList, TabPanel } from '@atlaskit/tabs';
import { cssMap } from '@atlaskit/css';
import { token } from '@atlaskit/tokens';
import { useState, type ReactNode } from 'react';
import { PANEL_COPY } from '../../copy';

const TABS = ['clocks', 'classify', 'impact', 'drafts', 'evidence'] as const;
export type PanelTab = (typeof TABS)[number];
// A per-viewer convenience only: storage can be missing or refused, so every
// access is guarded and the panel works the same without it.
export const PANEL_TAB_STORAGE_KEY = 'clockwork.panel.tab';
const STORAGE_KEY = PANEL_TAB_STORAGE_KEY;

const styles = cssMap({ panel: { paddingBlockStart: token('space.150'), minWidth: '0' } });

function rememberedTab(): PanelTab {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return TABS.find((tab) => tab === stored) ?? 'clocks';
  } catch {
    return 'clocks';
  }
}

function remember(tab: PanelTab) {
  try {
    localStorage.setItem(STORAGE_KEY, tab);
  } catch {
    // Not stored; the panel opens on Clocks next time.
  }
}

/**
 * The panel's views, in DESIGN.md §3 order. Only built tabs are shown (F4
 * design D11), Drafts only to those who may draft (F5 D6), and Evidence only
 * to the evidence roles (F7 V1).
 */
export function PanelTabs(props: {
  readonly clocks: ReactNode;
  readonly classify: ReactNode;
  readonly impact: ReactNode;
  /** Absent for a caller who may not draft. */
  readonly drafts?: ReactNode;
  /** Absent for a caller without an evidence role. */
  readonly evidence?: ReactNode;
}) {
  const content: Record<PanelTab, ReactNode> = {
    clocks: props.clocks,
    classify: props.classify,
    impact: props.impact,
    drafts: props.drafts,
    evidence: props.evidence,
  };
  const visible = TABS.filter((tab) => content[tab] !== undefined);
  const [selected, setSelected] = useState<PanelTab>(rememberedTab);
  const index = Math.max(visible.indexOf(selected), 0);
  return (
    <Tabs
      id="cw-panel-tabs"
      selected={index}
      onChange={(next) => {
        const tab = visible[next] ?? 'clocks';
        setSelected(tab);
        remember(tab);
      }}
    >
      <TabList>
        {visible.map((tab) => (
          <Tab key={tab}>{PANEL_COPY.tabs[tab]}</Tab>
        ))}
      </TabList>
      {visible.map((tab) => (
        <TabPanel key={tab}>
          <Box xcss={styles.panel}>{content[tab]}</Box>
        </TabPanel>
      ))}
    </Tabs>
  );
}
