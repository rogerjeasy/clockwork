import { cssMap } from '@atlaskit/css';
import { Anchor, Box, Stack, Text } from '@atlaskit/primitives/compiled';
import { token } from '@atlaskit/tokens';
import { setGlobalTheme } from '@atlaskit/tokens/set-global-theme';
import Heading from '@atlaskit/heading';
import { startSurface } from '@clockwork/ui-shared';
import { createFakePlatform } from '@clockwork/ui-shared/testing';
import { DRAFTS_OPEN_STORAGE_KEY, PANEL_TAB_STORAGE_KEY } from '@clockwork/ui-panel';
import { findScenario, SCENARIOS } from './scenarios';

// The preview renders the real surfaces with a fake platform: ?scenario=<id>&theme=light|dark.
const params = new URLSearchParams(window.location.search);
const colorMode = params.get('theme') === 'dark' ? 'dark' : 'light';
const scenario = findScenario(params.get('scenario'));

const styles = cssMap({
  page: { paddingBlock: token('space.300'), paddingInline: token('space.300') },
});

function Index() {
  return (
    <Box xcss={styles.page}>
      <Stack space="space.200">
        <Heading size="large" as="h1">
          Clockwork preview
        </Heading>
        <Text as="p">
          Each scenario renders a real surface against a fake platform. Resize the window to check
          responsive layout.
        </Text>
        <Stack space="space.100" as="ul">
          {SCENARIOS.map((s) => (
            <Box as="li" key={s.id}>
              <Text as="span">
                {s.label}: <Anchor href={`?scenario=${s.id}&theme=light`}>light</Anchor> ·{' '}
                <Anchor href={`?scenario=${s.id}&theme=dark`}>dark</Anchor>
              </Text>
            </Box>
          ))}
        </Stack>
      </Stack>
    </Box>
  );
}

const platform = createFakePlatform({
  ...scenario?.platform,
  enableTheme: () =>
    setGlobalTheme({ colorMode, light: 'light', dark: 'dark' }).then(() => undefined),
});

// Each scenario opens on its own tab, whatever the last one left in storage.
try {
  localStorage.setItem(PANEL_TAB_STORAGE_KEY, scenario?.tab ?? 'clocks');
  if (scenario?.draftsOpen) localStorage.setItem(DRAFTS_OPEN_STORAGE_KEY, scenario.draftsOpen);
  else localStorage.removeItem(DRAFTS_OPEN_STORAGE_KEY);
} catch {
  // Storage refused: the panel opens on Clocks.
}

void startSurface(scenario ? scenario.render() : <Index />, platform);
