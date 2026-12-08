import Button from '@atlaskit/button/new';
import { GLOBAL_PAGE, GLOBAL_ROUTES, usePlatform } from '@clockwork/ui-shared';
import { PAGES_COPY } from '../copy';

/** Moves the Jira page to Apps › Clockwork › Setup, where a Jira admin loads the demo. */
export function OpenSetup() {
  const platform = usePlatform();
  return (
    <Button
      onClick={() => {
        void platform.openPage(GLOBAL_PAGE, GLOBAL_ROUTES.setup);
      }}
    >
      {PAGES_COPY.openSetup}
    </Button>
  );
}
