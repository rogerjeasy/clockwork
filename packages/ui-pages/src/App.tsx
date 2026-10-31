import { LoadingSkeleton, PageShell, usePlatformContext } from '@clockwork/ui-shared';
import { lazy, Suspense } from 'react';

// One page renders per module, so each loads on its own (docs/standards/ui.md, "Performance").
const ProjectPage = lazy(() =>
  import('./features/project/ProjectPage').then((module) => ({ default: module.ProjectPage })),
);
const WallPage = lazy(() =>
  import('./features/wall/WallPage').then((module) => ({ default: module.WallPage })),
);

/**
 * Clockwork's full pages. Forge loads this one resource for the project page
 * and the global page; the module type says which (F4.4 D7).
 */
export function App() {
  const { moduleType } = usePlatformContext();
  return (
    <Suspense
      fallback={
        <PageShell density="comfortable">
          <LoadingSkeleton lines={4} />
        </PageShell>
      }
    >
      {moduleType === 'jira:projectPage' ? <ProjectPage /> : <WallPage />}
    </Suspense>
  );
}
