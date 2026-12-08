import Button from '@atlaskit/button/new';
import { Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import { projectKeySchema, type SetupView } from '@clockwork/shared';
import { useMutation } from '@clockwork/ui-shared';
import { useState } from 'react';
import { SETTINGS_COPY } from '../../copy';
import { TextInput } from '../fields';
import { Item } from './SetupItem';

const P = SETTINGS_COPY.setup.site;
const R = SETTINGS_COPY.setup.rovo;
const A = SETTINGS_COPY.setup.automation;

type Site = NonNullable<SetupView['site']>;

function summary(site: Site): string {
  if (site.projects === 'unavailable') return P.unavailable;
  if (site.incidentProjects.length === 0) return P.none;
  return P.found(site.incidentProjects.map((p) => `${p.name} (${p.key})`));
}

/**
 * The incident project item (F12, DESIGN.md S11): the JSM projects with an
 * Incident work type, or a way to create one and check again.
 */
export function IncidentProjectItem(props: {
  readonly site: Site;
  readonly onRecheck: () => void;
  readonly onUpdated: (view: SetupView) => void;
}) {
  const { site } = props;
  const none = site.projects === 'read' && site.incidentProjects.length === 0;
  return (
    <Item
      title={P.title}
      ok={site.incidentProjects.length > 0}
      body={summary(site)}
      action={
        site.incidentProjects.length > 0 ? undefined : (
          <Stack space="space.150">
            {none && <CreateProject onUpdated={props.onUpdated} />}
            <Inline>
              <Button onClick={props.onRecheck}>{P.recheck}</Button>
            </Inline>
          </Stack>
        )
      }
    />
  );
}

/** Creates an IT service management project with the admin as its lead. */
function CreateProject(props: { readonly onUpdated: (view: SetupView) => void }) {
  const create = useMutation('v1.setup.createIncidentProject');
  const [name, setName] = useState<string>(P.defaultName);
  const [key, setKey] = useState<string>(P.defaultKey);
  const keyValid = projectKeySchema.safeParse(key).success;
  const nameValid = name.trim().length >= 2;
  return (
    <Stack space="space.100">
      <TextInput id="cw-project-name" label={P.name} value={name} onChange={setName} />
      <TextInput
        id="cw-project-key"
        label={P.key}
        help={P.keyHelp}
        value={key}
        onChange={(value) => {
          setKey(value.toUpperCase());
        }}
        error={!keyValid && P.keyHelp}
      />
      <Inline>
        <Button
          appearance="primary"
          isDisabled={!keyValid || !nameValid}
          isLoading={create.pending}
          onClick={() => {
            void create
              .run({ name: name.trim(), key, idempotencyKey: crypto.randomUUID() })
              .then((envelope) => {
                if (envelope.ok) props.onUpdated(envelope.data);
              });
          }}
        >
          {P.create}
        </Button>
      </Inline>
      <div role="alert">
        {create.error && (
          <Text as="p" color="color.text.danger">
            {create.error.message}
          </Text>
        )}
      </div>
    </Stack>
  );
}

/** Rovo cannot be detected from inside Jira, so the item informs: no ready or missing mark. */
export function RovoItem() {
  return <Item title={R.title} body={R.body} />;
}

/** A rule is the customer's to create and Forge cannot read rules, so the item informs (ADR-46). */
export function AutomationItem() {
  return <Item title={A.title} body={A.body} />;
}
