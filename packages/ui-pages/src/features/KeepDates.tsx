import { cssMap } from '@atlaskit/css';
import { Box } from '@atlaskit/primitives/compiled';

const styles = cssMap({ date: { whiteSpace: 'nowrap' } });

// An ISO date, as the regime library writes when a rule is in force.
const DATE = /(\d{4}-\d{2}-\d{2})/;

/**
 * Copy with ISO dates in it, as one line that may break between words but
 * never inside a date ("2025-01-" / "17" in a narrow column).
 */
export function KeepDates({ text }: { readonly text: string }) {
  return (
    <Box as="span">
      {text.split(DATE).map((part, index) =>
        // split() with a capture group puts each date at an odd index.
        index % 2 === 1 ? (
          <Box as="span" key={index} xcss={styles.date} data-date>
            {part}
          </Box>
        ) : (
          part
        ),
      )}
    </Box>
  );
}
