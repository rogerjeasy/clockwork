import Button from '@atlaskit/button/new';
import { cssMap } from '@atlaskit/css';
import Heading from '@atlaskit/heading';
import { Box, Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import { token } from '@atlaskit/tokens';
import { setupModalContextSchema, type SeedView } from '@clockwork/shared';
import { useMutation, usePlatform } from '@clockwork/ui-shared';
import { DialogFrame } from '@clockwork/ui-shared/legal';
import { SETTINGS_COPY } from '../../copy';

const D = SETTINGS_COPY.setup.demo;

const styles = cssMap({
  list: {
    display: 'flex',
    flexDirection: 'column',
    gap: token('space.050'),
    paddingInlineStart: token('space.250'),
    marginBlock: token('space.0'),
    minWidth: '0',
  },
  text: { minWidth: '0', overflowWrap: 'anywhere' },
});

function Listed(props: { readonly heading: string; readonly items: readonly string[] }) {
  return (
    <Stack space="space.075">
      <Heading size="xsmall" as="h2">
        {props.heading}
      </Heading>
      <Box as="ul" xcss={styles.list}>
        {props.items.map((item) => (
          <Box as="li" key={item} xcss={styles.text}>
            <Text>{item}</Text>
          </Box>
        ))}
      </Box>
    </Stack>
  );
}

function Remove(props: { readonly seed: SeedView }) {
  const platform = usePlatform();
  const remove = useMutation('v1.seed.remove');
  const keys = props.seed.incidents.filter((i) => i.present).map((i) => i.key);
  const cancel = () => {
    void platform.closeModal();
  };
  const confirm = () => {
    void remove.run({ idempotencyKey: crypto.randomUUID() }).then((envelope) => {
      if (envelope.ok) void platform.closeModal({ seed: envelope.data });
    });
  };
  return (
    <DialogFrame
      title={D.confirmTitle}
      onClose={cancel}
      busy={remove.pending}
      footer={
        <Inline space="space.100" alignInline="end" shouldWrap>
          <Button appearance="subtle" onClick={cancel} isDisabled={remove.pending}>
            {D.cancel}
          </Button>
          <Button appearance="danger" isLoading={remove.pending} onClick={confirm}>
            {D.confirm}
          </Button>
        </Inline>
      }
    >
      <Box xcss={styles.text}>
        <Text as="p">{D.removeIntro}</Text>
      </Box>
      <Listed
        heading={D.removedHeading}
        items={[
          D.removed.incidents(keys),
          D.removed.records,
          D.removed.organizations,
          D.removed.settings,
        ]}
      />
      <Listed heading={D.keptHeading} items={D.kept} />
      <div role="alert">
        {remove.error && (
          <Text as="p" color="color.text.danger">
            {remove.error.message}
          </Text>
        )}
      </div>
    </DialogFrame>
  );
}

/**
 * The Setup page's resource, loaded by Forge into a modal (docs/standards/ui.md):
 * confirms removing the demo, which deletes incidents (DESIGN.md §7). Once
 * removing has started it closes with the job, which the page shows.
 */
export default function SetupDialog({ modal }: { readonly modal: unknown }) {
  const platform = usePlatform();
  const context = setupModalContextSchema.safeParse(modal);
  if (context.success) return <Remove seed={context.data.seed} />;
  return (
    <DialogFrame
      title={D.confirmTitle}
      onClose={() => void platform.closeModal()}
      footer={
        <Inline alignInline="end">
          <Button onClick={() => void platform.closeModal()}>{D.close}</Button>
        </Inline>
      }
    >
      <Text as="p">{D.unreadable}</Text>
    </DialogFrame>
  );
}
