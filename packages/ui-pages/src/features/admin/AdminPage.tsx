import Tabs, { Tab, TabList, TabPanel } from '@atlaskit/tabs';
import { LoadingSkeleton, PageShell } from '@clockwork/ui-shared';
import { lazy, Suspense, useState } from 'react';
import { SETTINGS_COPY } from '../../copy';

const SetupTab = lazy(() => import('./SetupTab').then((m) => ({ default: m.SetupTab })));
const RolesTab = lazy(() => import('./RolesTab').then((m) => ({ default: m.RolesTab })));

const C = SETTINGS_COPY.admin;

/**
 * Clockwork's admin page (F1.1 P1, DESIGN.md S11): the setup checklist and
 * role mapping, for Jira admins. Jira no longer lists app admin pages in its
 * settings; admins open it from Administration › Connected apps (Get started
 * or Configure) or by its URL, /jira/settings/apps/configure/{appId}/{envId}. Tabs, not subpages: Manage
 * apps opens this page as "Get started", which Forge allows no subpages.
 */
export function AdminPage() {
  const [tab, setTab] = useState(0);
  return (
    <PageShell title={C.title} density="comfortable">
      <Tabs id="admin-tabs" selected={tab} onChange={setTab} shouldUnmountTabPanelOnChange>
        <TabList>
          <Tab>{C.tabs.setup}</Tab>
          <Tab>{C.tabs.roles}</Tab>
        </TabList>
        <TabPanel>
          <Suspense fallback={<LoadingSkeleton lines={4} />}>
            <SetupTab
              onMapRoles={() => {
                setTab(1);
              }}
            />
          </Suspense>
        </TabPanel>
        <TabPanel>
          <Suspense fallback={<LoadingSkeleton lines={4} />}>
            <RolesTab />
          </Suspense>
        </TabPanel>
      </Tabs>
    </PageShell>
  );
}
