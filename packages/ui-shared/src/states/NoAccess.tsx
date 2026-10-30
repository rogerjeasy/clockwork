import SectionMessage from '@atlaskit/section-message';
import { Text } from '@atlaskit/primitives/compiled';
import { COPY } from '../copy';

/** Shown when Jira says the caller cannot see the resource; explains who can grant access. */
export function NoAccess() {
  return (
    <SectionMessage appearance="information" title={COPY.noAccess.title} headingLevel="h3">
      <Text as="p">{COPY.noAccess.body}</Text>
    </SectionMessage>
  );
}
