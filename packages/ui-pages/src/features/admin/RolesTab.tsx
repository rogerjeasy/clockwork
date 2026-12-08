import Button from '@atlaskit/button/new';
import { cssMap } from '@atlaskit/css';
import { HelperMessage, Label } from '@atlaskit/form';
import Heading from '@atlaskit/heading';
import Lozenge from '@atlaskit/lozenge';
import { Box, Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import { token } from '@atlaskit/tokens';
import SectionMessage from '@atlaskit/section-message';
import { AsyncSelect } from '@atlaskit/select';
import {
  MAX_PRINCIPALS,
  type MappableRole,
  type PrincipalRef,
  type RolesView,
} from '@clockwork/shared';
import { formatDual } from '@clockwork/shared/time';
import {
  Card,
  QueryBoundary,
  useClient,
  useLiveView,
  useMutation,
  usePlatformContext,
} from '@clockwork/ui-shared';
import { useState } from 'react';
import { SETTINGS_COPY } from '../../copy';
import { MULTI_SELECT } from '../multiSelect';

const C = SETTINGS_COPY.roles;
const LABELS = SETTINGS_COPY.roleLabels;

const styles = cssMap({
  tab: { paddingBlockStart: token('space.200') },
  text: { minWidth: '0', overflowWrap: 'anywhere' },
  list: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: token('space.100'),
    paddingInlineStart: token('space.0'),
    marginBlock: token('space.0'),
    listStyle: 'none',
  },
});

type Holding = RolesView['roles'][number];
type Principal = Holding['principals'][number];

/** One choice in the picker: a group or a project role, by id, with the name shown. */
interface Choice {
  readonly value: string;
  readonly label: string;
  readonly ref: PrincipalRef;
}

const refOf = (principal: Principal): PrincipalRef =>
  principal.kind === 'group'
    ? { kind: 'group', groupId: principal.groupId }
    : { kind: 'project_role', roleId: principal.roleId };
const choiceOf = (principal: Principal): Choice => ({
  value:
    principal.kind === 'group' ? `group:${principal.groupId}` : `role:${String(principal.roleId)}`,
  label: principal.kind === 'group' ? C.group(principal.name) : C.projectRole(principal.name),
  ref: refOf(principal),
});

/** Role mapping (F1.1 P3): who holds each Clockwork role, edited one role at a time. */
export function RolesTab() {
  const live = useLiveView('v2.roles.get', {}, 0);
  return (
    <Box xcss={styles.tab}>
      <QueryBoundary query={live.query} noAccessBody={SETTINGS_COPY.admin.noAccess}>
        {() =>
          live.view && (
            <Roles
              view={live.view}
              notice={live.notice}
              onSaved={(view) => {
                live.replace(view, C.saved);
              }}
            />
          )
        }
      </QueryBoundary>
    </Box>
  );
}

function Roles(props: {
  readonly view: RolesView;
  readonly notice: string | null;
  readonly onSaved: (view: RolesView) => void;
}) {
  const { view } = props;
  const { timezone } = usePlatformContext();
  const [editing, setEditing] = useState<MappableRole | null>(null);
  const who =
    view.people.find((person) => person.accountId === view.changed?.by)?.displayName ?? C.someone;
  return (
    <Stack space="space.200">
      <Text as="p">{C.intro}</Text>
      <SectionMessage appearance="information">
        <Stack space="space.050">
          <Text as="p">{C.fourEyes}</Text>
          <Text as="p">{C.delay}</Text>
        </Stack>
      </SectionMessage>
      {props.notice !== null && (
        <SectionMessage appearance="success">
          <Text as="p">{props.notice}</Text>
        </SectionMessage>
      )}
      {view.changed && (
        <Text as="p" size="small" color="color.text.subtle">
          {C.changed(who, formatDual(view.changed.at, timezone))}
        </Text>
      )}
      {view.roles.map((holding) =>
        editing === holding.role ? (
          <RoleEditor
            key={holding.role}
            view={view}
            holding={holding}
            onCancel={() => {
              setEditing(null);
            }}
            onSaved={(next) => {
              setEditing(null);
              props.onSaved(next);
            }}
          />
        ) : (
          <RoleCard
            key={holding.role}
            holding={holding}
            onEdit={
              editing === null
                ? () => {
                    setEditing(holding.role);
                  }
                : null
            }
          />
        ),
      )}
    </Stack>
  );
}

function RoleCard(props: { readonly holding: Holding; readonly onEdit: (() => void) | null }) {
  const { holding } = props;
  const label = LABELS[holding.role];
  return (
    <Card label={label}>
      <Stack space="space.100">
        <Inline space="space.100" spread="space-between" alignBlock="center" shouldWrap>
          <Heading size="xsmall" as="h2">
            {label}
          </Heading>
          {props.onEdit && (
            <Button aria-label={C.editLabel(label)} onClick={props.onEdit}>
              {C.edit}
            </Button>
          )}
        </Inline>
        <Box xcss={styles.text}>
          <Text as="p" size="small">
            {C.can[holding.role]}
          </Text>
        </Box>
        <Text as="p" size="small" weight="medium">
          {C.heldBy}
        </Text>
        {holding.holding === 'mapped' ? (
          <Box as="ul" xcss={styles.list}>
            {holding.principals.map((principal) => (
              <Box as="li" key={choiceOf(principal).value} xcss={styles.text}>
                <Inline space="space.050" alignBlock="center">
                  <Text as="span">{choiceOf(principal).label}</Text>
                  {!principal.found && <Lozenge appearance="removed">{C.gone}</Lozenge>}
                </Inline>
              </Box>
            ))}
          </Box>
        ) : (
          <Text as="p">
            {holding.holding === 'project_admins' ? C.projectAdmins : C.nobody[holding.role]}
          </Text>
        )}
      </Stack>
    </Card>
  );
}

function RoleEditor(props: {
  readonly view: RolesView;
  readonly holding: Holding;
  readonly onCancel: () => void;
  readonly onSaved: (view: RolesView) => void;
}) {
  const { view, holding } = props;
  const label = LABELS[holding.role];
  const client = useClient();
  const save = useMutation('v2.roles.save');
  const [chosen, setChosen] = useState<readonly Choice[]>(holding.principals.map(choiceOf));
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const inputId = `roles-${holding.role}`;

  async function search(query: string) {
    const envelope = await client.invoke('v1.roles.searchPrincipals', { query });
    if (!envelope.ok) return [];
    return [
      {
        label: C.picker.groups,
        options: envelope.data.groups.map((group): Choice => ({
          value: `group:${group.groupId}`,
          label: C.group(group.name),
          ref: { kind: 'group', groupId: group.groupId },
        })),
      },
      {
        label: C.picker.projectRoles,
        options: envelope.data.projectRoles.map((role): Choice => ({
          value: `role:${String(role.roleId)}`,
          label: C.projectRole(role.name),
          ref: { kind: 'project_role', roleId: role.roleId },
        })),
      },
    ];
  }

  return (
    <Card label={label}>
      <Stack space="space.150">
        <Heading size="xsmall" as="h2">
          {label}
        </Heading>
        <Stack space="space.050">
          <Label htmlFor={inputId}>{C.picker.label(label)}</Label>
          <AsyncSelect<Choice, true>
            inputId={inputId}
            {...MULTI_SELECT}
            defaultOptions
            cacheOptions
            loadOptions={search}
            value={chosen}
            noOptionsMessage={() => C.picker.noOptions}
            isOptionDisabled={() => chosen.length >= MAX_PRINCIPALS}
            onChange={(next) => {
              setChosen(next);
            }}
          />
          <HelperMessage>
            {`${C.picker.placeholder}. ${C.picker.max(MAX_PRINCIPALS)} ${SETTINGS_COPY.chooseAgain}`}
          </HelperMessage>
        </Stack>
        {save.error && (
          <SectionMessage appearance="error">
            <Text as="p">{save.error.message}</Text>
          </SectionMessage>
        )}
        <Inline space="space.100">
          <Button
            appearance="primary"
            isLoading={save.pending}
            onClick={() => {
              const roles = Object.fromEntries(
                view.roles.map((other) => [
                  other.role,
                  other.role === holding.role
                    ? chosen.map((choice) => choice.ref)
                    : other.principals.map(refOf),
                ]),
              );
              void save
                .run({ roles, expectedVersion: view.changed?.version ?? 0, idempotencyKey })
                .then((envelope) => {
                  if (envelope.ok) props.onSaved(envelope.data);
                });
            }}
          >
            {C.save}
          </Button>
          <Button appearance="subtle" onClick={props.onCancel}>
            {C.cancel}
          </Button>
        </Inline>
      </Stack>
    </Card>
  );
}
