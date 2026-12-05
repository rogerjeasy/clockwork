import Button from '@atlaskit/button/new';
import Heading from '@atlaskit/heading';
import { Box, Grid, Stack, Text } from '@atlaskit/primitives/compiled';
import { cssMap } from '@atlaskit/css';
import SectionMessage from '@atlaskit/section-message';
import { token } from '@atlaskit/tokens';
import type { DrillsView } from '@clockwork/shared';
import { Card, useMutation } from '@clockwork/ui-shared';
import { useState } from 'react';
import { DRILLS_COPY } from '../../copy';
import { Choice } from '../fields';

const C = DRILLS_COPY.start;
const ALL = 'all';

const styles = cssMap({
  fields: {
    gridTemplateColumns: 'minmax(0, 1fr)',
    gap: token('space.200'),
    // ADS `media.above.xs`, written out: lint allows no computed keys in cssMap.
    '@media (min-width: 30rem)': { gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' },
  },
  text: { minWidth: '0', overflowWrap: 'anywhere' },
});

/** The start form (F10): scenario, legal entity, clock speed and project. */
export function StartDrill({
  view,
  onStarted,
}: {
  readonly view: DrillsView;
  readonly onStarted: () => Promise<void>;
}) {
  if (!view.canRun) {
    return (
      <SectionMessage appearance="information" title={C.noAccess.title} headingLevel="h2">
        <Text as="p">{C.noAccess.description}</Text>
      </SectionMessage>
    );
  }
  return <StartForm view={view} onStarted={onStarted} />;
}

function StartForm({
  view,
  onStarted,
}: {
  readonly view: DrillsView;
  readonly onStarted: () => Promise<void>;
}) {
  const [scenario, setScenario] = useState(view.scenarios[0]?.id ?? '');
  const [entityId, setEntityId] = useState(ALL);
  const [compression, setCompression] = useState(String(view.defaultCompression));
  const [projectKey, setProjectKey] = useState(view.projects[0]?.key ?? '');
  // One key per drill the person means to start, so a retried click never starts two.
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
  const [started, setStarted] = useState<string | null>(null);
  const { run, pending, error } = useMutation('v1.drills.start');
  const brief = view.scenarios.find((s) => s.id === scenario)?.brief;

  const start = async () => {
    setStarted(null);
    const envelope = await run({
      scenario,
      compression: Number(compression),
      projectKey,
      idempotencyKey,
      ...(entityId !== ALL && { entityId }),
    });
    if (!envelope.ok) return;
    setStarted(envelope.data.issueKey);
    setIdempotencyKey(crypto.randomUUID());
    await onStarted();
  };

  return (
    <Card label={C.heading}>
      <Stack space="space.200">
        <Heading size="small" as="h2">
          {C.heading}
        </Heading>
        <Grid xcss={styles.fields}>
          <Choice
            id="cw-drill-scenario"
            label={C.scenario}
            options={view.scenarios.map((s) => ({ value: s.id, label: s.title }))}
            value={scenario}
            onChange={setScenario}
            {...(brief !== undefined && { help: brief })}
          />
          <Choice
            id="cw-drill-entity"
            label={C.entity}
            options={[
              { value: ALL, label: C.allEntities },
              ...view.entities.map((e) => ({ value: e.id, label: e.name })),
            ]}
            value={entityId}
            onChange={setEntityId}
          />
          <Choice
            id="cw-drill-compression"
            label={C.compression}
            options={view.compressions.map((n) => ({
              value: String(n),
              label: C.compressionOption(n),
            }))}
            value={compression}
            onChange={setCompression}
          />
          <Choice
            id="cw-drill-project"
            label={C.project}
            help={C.projectHelp}
            options={view.projects.map((p) => ({ value: p.key, label: `${p.name} (${p.key})` }))}
            value={projectKey}
            onChange={setProjectKey}
          />
        </Grid>
        <Box>
          <Button
            appearance="primary"
            isLoading={pending}
            isDisabled={scenario === '' || projectKey === ''}
            onClick={() => void start()}
          >
            {C.button}
          </Button>
        </Box>
        {/* Live region stays mounted; only a message takes up space. */}
        <Box role="status" xcss={styles.text}>
          {started !== null && (
            <SectionMessage appearance="success">
              <Text as="p">{C.started(started)}</Text>
            </SectionMessage>
          )}
          {error !== null && (
            <SectionMessage appearance="error">
              <Text as="p">{error.message}</Text>
            </SectionMessage>
          )}
        </Box>
      </Stack>
    </Card>
  );
}
