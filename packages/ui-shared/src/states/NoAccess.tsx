import SectionMessage from '@atlaskit/section-message';
import { Text } from '@atlaskit/primitives/compiled';
import { COPY } from '../copy';

/**
 * Shown when Jira says the caller cannot see the resource; explains who can
 * grant access, in the screen's own words when it has a role to name.
 */
export function NoAccess(props: { body?: string }) {
  return (
    <SectionMessage appearance="information" title={COPY.noAccess.title} headingLevel="h3">
      <Text as="p">{props.body ?? COPY.noAccess.body}</Text>
    </SectionMessage>
  );
}
