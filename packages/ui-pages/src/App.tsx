import {
  ErrorBoundary,
  GLOBAL_ROUTES,
  LoadingSkeleton,
  PageShell,
  usePlatformContext,
  useRoute,
} from '@clockwork/ui-shared';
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
const PortfolioPage = lazy(() =>
  import('./features/portfolio/PortfolioPage').then((module) => ({
    default: module.PortfolioPage,
  })),
);
const AdminPage = lazy(() =>
  import('./features/admin/AdminPage').then((module) => ({ default: module.AdminPage })),
);
// Loaded only in Jira Automation's rule editor (ADR-46).
const AutomationConfig = lazy(() =>
  import('./features/automation/AutomationConfig').then((module) => ({
    default: module.AutomationConfig,
  })),
);
// Loaded only inside the Forge modal the Setup page opens.
const SetupDialog = lazy(() => import('./features/admin/SetupDialog'));

const loading = (
  <PageShell density="comfortable">
    <LoadingSkeleton lines={4} />
  </PageShell>
);

/**
 * The global page's sidebar (F1.1 P1, F1.2 C1, F1.3 L1, F10, F11): the wall, the
 * profile, the catalogue, the regimes, the drills, the portfolio and Setup.
 */
function GlobalPage() {
  const route = useRoute();
  if (route === null) return loading;
  // The admin page's own Setup and Roles: Jira no longer lists app admin pages in its settings.
  if (route === GLOBAL_ROUTES.setup) return <AdminPage />;
  if (route === 'profile') return <ProfilePage />;
  if (route === 'regimes') return <RegimesPage />;
  if (route === 'drills') return <DrillsPage />;
  if (route === 'portfolio') return <PortfolioPage />;
  return route === 'catalogue' ? <CataloguePage /> : <WallPage />;
}

/**
 * Clockwork's full pages. Forge loads this one resource for the project page,
 * the global page and the admin page; the module type says which (F4.4 D7).
 * It loads it into a modal too, for the Setup page's dialog (F12), whichever
 * of the two pages that show Setup opened it, and into Automation's rule
 * editor as the brief action's config form (ADR-46).
 */
export function App() {
  const { moduleType, modal, automation } = usePlatformContext();
  if (automation !== undefined) {
    return (
      <Suspense fallback={loading}>
        <AutomationConfig inputs={automation.inputs} />
      </Suspense>
    );
  }
  if (modal !== undefined) {
    return (
      <ErrorBoundary>
        <Suspense fallback={<LoadingSkeleton lines={4} />}>
          <SetupDialog modal={modal} />
        </Suspense>
      </ErrorBoundary>
    );
  }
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
