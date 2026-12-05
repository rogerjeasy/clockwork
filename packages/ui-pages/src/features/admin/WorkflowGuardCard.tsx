import { cssMap } from '@atlaskit/css';
import Heading from '@atlaskit/heading';
import { Box, Stack, Text } from '@atlaskit/primitives/compiled';
import { token } from '@atlaskit/tokens';
import { Card } from '@clockwork/ui-shared';
import { SETTINGS_COPY } from '../../copy';

const C = SETTINGS_COPY.setup.guard;

const styles = cssMap({
  steps: {
    marginBlock: token('space.0'),
    paddingInlineStart: token('space.300'),
    minWidth: '0',
    overflowWrap: 'anywhere',
  },
});

/** How a Jira admin adds the closing guard to the incident workflow (F11, DESIGN.md S11). */
export function WorkflowGuardCard() {
  return (
    <Card label={C.title}>
      <Stack space="space.150">
        <Heading size="xsmall" as="h2">
          {C.title}
        </Heading>
        <Text as="p" size="small">
          {C.intro}
        </Text>
        <Box as="ol" xcss={styles.steps} aria-label={C.stepsLabel}>
          {C.steps.map((step) => (
            <li key={step}>
              <Text as="span" size="small">
                {step}
              </Text>
            </li>
          ))}
        </Box>
        <Text as="p" size="small" color="color.text.subtle">
          {C.behaviour}
        </Text>
      </Stack>
    </Card>
  );
}
