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
const AdminPage = lazy(() =>
  import('./features/admin/AdminPage').then((module) => ({ default: module.AdminPage })),
);

const loading = (
  <PageShell density="comfortable">
    <LoadingSkeleton lines={4} />
  </PageShell>
);

/** The global page's sidebar (F1.1 P1): the Obligations wall, and the Entity profile. */
function GlobalPage() {
  const route = useRoute();
  if (route === null) return loading;
  return route === 'profile' ? <ProfilePage /> : <WallPage />;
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
