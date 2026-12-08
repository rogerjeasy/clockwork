import Tabs, { Tab, TabList, TabPanel } from '@atlaskit/tabs';
import { LoadingSkeleton, PageShell } from '@clockwork/ui-shared';
import { lazy, Suspense, useState } from 'react';
import { SETTINGS_COPY } from '../../copy';

const SetupTab = lazy(() => import('./SetupTab').then((m) => ({ default: m.SetupTab })));
const RolesTab = lazy(() => import('./RolesTab').then((m) => ({ default: m.RolesTab })));

const C = SETTINGS_COPY.admin;

/**
 * Clockwork's Setup (F1.1 P1, DESIGN.md S11): the setup checklist and role
 * mapping, for Jira admins. Two pages show it: the global page's Setup subpage
 * (Apps › Clockwork › Setup), where an admin finds it, because Jira no longer
 * lists app admin pages in its settings; and the admin page, which Manage apps
 * opens as Get started and Configure. Tabs, not subpages: Forge allows the
 * Get started page none.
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
