import SectionMessage from '@atlaskit/section-message';
import { Text } from '@atlaskit/primitives/compiled';

/** A source is unavailable; say what still works so people keep going. */
export function DegradedBanner(props: { title: string; body: string }) {
  return (
    <SectionMessage appearance="warning" title={props.title} headingLevel="h3">
      <Text as="p">{props.body}</Text>
    </SectionMessage>
  );
}
