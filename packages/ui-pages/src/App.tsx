import { LoadingSkeleton, PageShell, usePlatformContext, useRoute } from '@clockwork/ui-shared';
import { lazy, Suspense } from 'react';

// One page renders per module, so each loads on its own (docs/standards/ui.md, "Performance").
const ProjectPage = lazy(() =>
  import('./features/project/ProjectPage').then((module) => ({ default: module.ProjectPage })),
);
const WallPage = lazy(() =>
  import('./features/wall/WallPage').then((module) => ({ default: module.WallPage })),
);
const ProfilePage = lazy(() =>
  import('./features/profile/ProfilePage').then((module) => ({ default: module.ProfilePage })),
);
const CataloguePage = lazy(() =>
  import('./features/catalogue/CataloguePage').then((module) => ({
    default: module.CataloguePage,
  })),
);
const RegimesPage = lazy(() =>
  import('./features/regimes/RegimesPage').then((module) => ({ default: module.RegimesPage })),
);
const DrillsPage = lazy(() =>
  import('./features/drills/DrillsPage').then((module) => ({ default: module.DrillsPage })),
);
const AdminPage = lazy(() =>
  import('./features/admin/AdminPage').then((module) => ({ default: module.AdminPage })),
);

const loading = (
  <PageShell density="comfortable">
    <LoadingSkeleton lines={4} />
  </PageShell>
);

/** The global page's sidebar (F1.1 P1, F1.2 C1, F1.3 L1, F10): the wall, the profile, the catalogue, the regimes, the drills. */
function GlobalPage() {
  const route = useRoute();
  if (route === null) return loading;
  if (route === 'profile') return <ProfilePage />;
  if (route === 'regimes') return <RegimesPage />;
  if (route === 'drills') return <DrillsPage />;
  return route === 'catalogue' ? <CataloguePage /> : <WallPage />;
}

/**
 * Clockwork's full pages. Forge loads this one resource for the project page,
 * the global page and the admin page; the module type says which (F4.4 D7).
 */
export function App() {
  const { moduleType } = usePlatformContext();
  return (
    <Suspense fallback={loading}>
      {moduleType === 'jira:projectPage' ? (
        <ProjectPage />
      ) : moduleType === 'jira:adminPage' ? (
        <AdminPage />
      ) : (
        <GlobalPage />
      )}
    </Suspense>
  );
}
