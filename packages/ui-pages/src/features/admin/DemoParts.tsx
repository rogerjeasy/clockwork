import Button from '@atlaskit/button/new';
import { cssMap } from '@atlaskit/css';
import Heading from '@atlaskit/heading';
import Lozenge from '@atlaskit/lozenge';
import { Box, Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import { token } from '@atlaskit/tokens';
import type { SeedView, SetupView } from '@clockwork/shared';
import { SETTINGS_COPY } from '../../copy';
import { IssueLink } from '../cells';
import { Choice } from '../fields';

const D = SETTINGS_COPY.setup.demo;

const styles = cssMap({
  list: {
    paddingInlineStart: token('space.0'),
    marginBlock: token('space.0'),
    listStyle: 'none',
    minWidth: '0',
  },
  steps: {
    display: 'flex',
    flexDirection: 'column',
    gap: token('space.100'),
    paddingInlineStart: token('space.0'),
    marginBlock: token('space.0'),
    listStyle: 'none',
    minWidth: '0',
  },
  text: { minWidth: '0', overflowWrap: 'anywhere' },
  grow: { flexGrow: 1, minWidth: '0' },
  confirm: {
    borderColor: token('color.border.warning'),
    borderStyle: 'solid',
    borderWidth: token('border.width'),
    borderRadius: token('radius.medium'),
    padding: token('space.150'),
  },
});

type Step = SeedView['steps'][number];
export type IncidentProjects = NonNullable<SetupView['site']>['incidentProjects'];

// Text and colour together, never colour alone (docs/standards/ui.md).
const APPEARANCE = {
  pending: 'default',
  running: 'inprogress',
  done: 'success',
  skipped: 'default',
  attention: 'moved',
  failed: 'removed',
} as const satisfies Record<Step['status'], string>;

/** Each step of the job, its state and, when there is one, what it means for the person. */
export function Steps(props: { readonly steps: readonly Step[] }) {
  return (
    // The list itself is the column, so every item is a direct child of the ul.
    <Box as="ul" xcss={styles.steps} aria-label={D.title}>
      {props.steps.map((step) => (
        <Box as="li" key={step.id} xcss={styles.text}>
          <Stack space="space.025">
            <Inline space="space.100" alignBlock="center" shouldWrap>
              <Text as="span">{D.steps[step.id]}</Text>
              <Lozenge appearance={APPEARANCE[step.status]}>{D.stepStatus[step.status]}</Lozenge>
            </Inline>
            {step.note !== null && (
              <Text as="p" size="small" color="color.text.subtle">
                {D.notes[step.note]}
              </Text>
            )}
          </Stack>
        </Box>
      ))}
    </Box>
  );
}

/** The demo's incidents still in Jira, each a link to it. */
export function DemoIncidents(props: { readonly incidents: SeedView['incidents'] }) {
  const present = props.incidents.filter((incident) => incident.present);
  if (present.length === 0) return null;
  return (
    <Stack space="space.050">
      <Heading size="xxsmall" as="h3">
        {D.incidents}
      </Heading>
      <Box as="ul" xcss={styles.list}>
        {present.map((incident) => (
          <Box as="li" key={incident.id} xcss={styles.text}>
            <Inline space="space.100" shouldWrap>
              <IssueLink issueKey={incident.key} />
              <Text as="span" color="color.text.subtle">
                {D.incidentRole[incident.role]}
              </Text>
            </Inline>
          </Box>
        ))}
      </Box>
    </Stack>
  );
}

/** Where the demo goes: the one incident project, or a choice among several. */
export function ProjectChoice(props: {
  readonly projects: IncidentProjects;
  readonly value: string | null;
  readonly onChange: (key: string) => void;
}) {
  if (props.projects.length === 0) return <Text as="p">{D.needsProject}</Text>;
  return (
    <Box xcss={styles.grow}>
      <Choice
        id="cw-demo-project"
        label={D.project}
        options={props.projects.map((p) => ({ value: p.key, label: `${p.name} (${p.key})` }))}
        value={props.value ?? ''}
        onChange={props.onChange}
      />
    </Box>
  );
}

/** Removing the demo is confirmed in place: it says what goes and what stays. */
export function RemoveConfirm(props: {
  readonly pending: boolean;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
}) {
  return (
    <Box xcss={styles.confirm}>
      <Stack space="space.100">
        <Heading size="xxsmall" as="h3">
          {D.confirmTitle}
        </Heading>
        <Box xcss={styles.text}>
          <Text as="p">{D.removeIntro}</Text>
        </Box>
        <Inline space="space.100" shouldWrap>
          <Button appearance="danger" isLoading={props.pending} onClick={props.onConfirm}>
            {D.confirm}
          </Button>
          <Button appearance="subtle" onClick={props.onCancel}>
            {D.cancel}
          </Button>
        </Inline>
      </Stack>
    </Box>
  );
}
