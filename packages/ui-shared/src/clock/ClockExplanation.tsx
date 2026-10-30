import { cssMap } from '@atlaskit/css';
import { Anchor, Box, Stack, Text } from '@atlaskit/primitives/compiled';
import { token } from '@atlaskit/tokens';
import type { ExplanationLine } from './explain';

const styles = cssMap({
  indented: { paddingInlineStart: token('space.200'), minWidth: '0', overflowWrap: 'anywhere' },
  line: { minWidth: '0', overflowWrap: 'anywhere' },
});

/** Renders "Explain this clock" lines; steps indent under their clock, sources link out. */
export function ClockExplanation({ lines }: { lines: readonly ExplanationLine[] }) {
  return (
    <Stack space="space.050">
      {lines.map((line, index) => {
        const key = `${String(index)}-${line.kind}`;
        switch (line.kind) {
          case 'clock':
            return (
              <Box key={key} xcss={styles.line}>
                <Text as="p" weight="medium">
                  {line.text}
                </Text>
              </Box>
            );
          case 'source':
            return (
              <Box key={key} xcss={styles.indented}>
                <Text as="p" size="small">
                  <Anchor href={line.href ?? ''} target="_blank">
                    {line.text}
                  </Anchor>
                </Text>
              </Box>
            );
          case 'note':
            return (
              <Box key={key} xcss={styles.line}>
                <Text as="p" color="color.text.subtle">
                  {line.text}
                </Text>
              </Box>
            );
          case 'anchor':
          case 'step':
            return (
              <Box key={key} xcss={styles.indented}>
                <Text as="p">{line.text}</Text>
              </Box>
            );
        }
      })}
    </Stack>
  );
}
