import { components, type MultiValueGenericProps } from '@atlaskit/select';

// Atlaskit's multi-select draws a "remove" cross on each chosen value that is
// smaller than WCAG 2.2's 24 × 24 px target. It is left out; a value is removed
// by choosing it again in the list, where chosen values stay shown, or with
// Backspace. A label of our own makes the select draw values with the parts
// passed here: with its default label it draws its own removable tag instead.
const NoRemove = () => null;
const Label = (props: MultiValueGenericProps) => <components.MultiValueLabel {...props} />;

/** Props every multi-select on these pages shares. */
export const MULTI_SELECT = {
  isMulti: true,
  hideSelectedOptions: false,
  closeMenuOnSelect: false,
  components: { MultiValueRemove: NoRemove, MultiValueLabel: Label },
} as const;
