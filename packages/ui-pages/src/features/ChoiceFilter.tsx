import Button from '@atlaskit/button/new';
import { Inline, Text } from '@atlaskit/primitives/compiled';

export interface Choice {
  readonly id: string;
  readonly label: string;
}

/** The choice that filters nothing. */
export const ALL = 'all';

/**
 * A filter as a labelled group of toggle buttons: every choice is visible and
 * one click away, and the pressed one is announced as pressed.
 */
export function ChoiceFilter(props: {
  readonly label: string;
  readonly choices: readonly Choice[];
  readonly value: string;
  readonly onChange: (id: string) => void;
}) {
  return (
    <Inline space="space.075" alignBlock="center" shouldWrap role="group" aria-label={props.label}>
      <Text as="span" size="small" color="color.text.subtle">
        {props.label}
      </Text>
      {props.choices.map((choice) => (
        <Button
          key={choice.id}
          spacing="compact"
          isSelected={choice.id === props.value}
          aria-pressed={choice.id === props.value}
          onClick={() => {
            props.onChange(choice.id);
          }}
        >
          {choice.label}
        </Button>
      ))}
    </Inline>
  );
}
