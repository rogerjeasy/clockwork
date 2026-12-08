import { cssMap } from '@atlaskit/css';
import { Box, Stack, Text } from '@atlaskit/primitives/compiled';
import { PageShell, usePlatform } from '@clockwork/ui-shared';
import { useEffect, useRef, useState } from 'react';
import { SETTINGS_COPY } from '../../copy';
import { TextInput } from '../fields';

const C = SETTINGS_COPY.setup.automationConfig;

const styles = cssMap({
  text: { minWidth: '0', overflowWrap: 'anywhere' },
});

/** What the step saves: the inputs the manifest declares for the action, and no others. */
const inputsOf = (incident: string) => {
  const incidentKey = incident.trim();
  return incidentKey === '' ? {} : { incidentKey };
};

/**
 * The config form of the "Post the regulatory brief" Automation action
 * (ADR-46), in Jira's rule editor. The rule's author names the incident,
 * by default the work item that started the rule; Automation resolves the
 * smart value before it calls the action.
 */
export function AutomationConfig(props: { readonly inputs: Readonly<Record<string, unknown>> }) {
  const platform = usePlatform();
  const saved = props.inputs['incidentKey'];
  const [incident, setIncident] = useState(typeof saved === 'string' ? saved : C.incidentDefault);
  // The editor's submit event reads the latest value, without re-subscribing on each key.
  const latest = useRef(incident);

  const save = (value: string) => {
    latest.current = value;
    setIncident(value);
    void platform.submitConfig(inputsOf(value));
  };

  useEffect(() => {
    // A step saved without a touch still names its incident.
    void platform.submitConfig(inputsOf(latest.current));
    const stop = platform.watchAutomation({
      onSubmit: () => void platform.submitConfig(inputsOf(latest.current)),
    });
    return () => {
      void stop.then((unsubscribe) => {
        unsubscribe();
      });
    };
  }, [platform]);

  return (
    <PageShell title={C.title} density="compact">
      <Stack space="space.200">
        <Box xcss={styles.text}>
          <Text as="p">{C.intro}</Text>
        </Box>
        <TextInput
          id="cw-automation-incident"
          label={C.incident}
          help={C.incidentHelp}
          value={incident}
          onChange={save}
          error={incident.trim() === '' && C.incidentMissing}
        />
        <Box xcss={styles.text}>
          <Text as="p" size="small">
            {C.actor}
          </Text>
        </Box>
      </Stack>
    </PageShell>
  );
}
