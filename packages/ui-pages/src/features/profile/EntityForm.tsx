import Button from '@atlaskit/button/new';
import { Checkbox } from '@atlaskit/checkbox';
import { ErrorMessage, Fieldset, HelperMessage, Label } from '@atlaskit/form';
import Heading from '@atlaskit/heading';
import { Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import SectionMessage from '@atlaskit/section-message';
import Select from '@atlaskit/select';
import Textfield from '@atlaskit/textfield';
import type { EntityReadinessView, ProfileView } from '@clockwork/shared';
import {
  CALENDAR_LABELS,
  COUNTRY_CODES,
  JURISDICTIONS,
  SECTOR_TAG_GROUPS,
  SECTOR_TAGS,
  sectorTagLabel,
  type CalendarId,
  type EntityProfile,
} from '@clockwork/shared/rules';
import { Card, usePlatformContext } from '@clockwork/ui-shared';
import { useMemo, useState } from 'react';
import { SETTINGS_COPY } from '../../copy';
import {
  childrenOf,
  entityFrom,
  hasProblems,
  newEntityId,
  problemsOf,
  regimeNames,
  slotsFor,
  withEntity,
  withoutEntity,
  type EntityDraft,
  type RegulatorDraft,
} from './model';
import { MULTI_SELECT } from '../multiSelect';
import { RegulatorFields } from './RegulatorFields';

const C = SETTINGS_COPY.profile.form;

interface Option<T extends string = string> {
  readonly value: T;
  readonly label: string;
}

/** Every IANA zone the browser knows, so a profile never names one Clockwork cannot count in. */
export function zoneOptions(): Option[] {
  return Intl.supportedValuesOf('timeZone').map((zone) => ({ value: zone, label: zone }));
}

/** One legal entity, edited (F1.1 P6, P8): its facts, sector and regulators, then a review. */
export function EntityForm(props: {
  readonly view: ProfileView;
  readonly entityId: string | null;
  readonly draft: EntityDraft;
  /** A first profile's name, kept by the page so a review and back keeps it. */
  readonly groupName: string;
  readonly reviewed: readonly EntityReadinessView[];
  readonly onChange: (draft: EntityDraft) => void;
  readonly onGroupName: (name: string) => void;
  readonly onCancel: () => void;
  readonly onReview: (next: EntityProfile) => void;
}) {
  const { view, draft, entityId } = props;
  const profile = view.profile;
  const { locale } = usePlatformContext();
  const [tried, setTried] = useState(false);
  const { groupName } = props;
  const problems = problemsOf(draft);
  const show = (field: keyof typeof problems) => (tried ? problems[field] : undefined);
  const existing = profile?.entities.find((e) => e.id === entityId);
  const children = profile && entityId !== null ? childrenOf(profile, entityId) : [];
  const set = (patch: Partial<EntityDraft>) => {
    props.onChange({ ...draft, ...patch });
  };

  const countries = useMemo(() => {
    const names = new Intl.DisplayNames([locale], { type: 'region' });
    return COUNTRY_CODES.map((code) => ({ value: code, label: names.of(code) ?? code })).toSorted(
      (a, b) => a.label.localeCompare(b.label, locale),
    );
  }, [locale]);
  const zones = useMemo(() => zoneOptions(), []);
  const calendars = (Object.keys(CALENDAR_LABELS) as CalendarId[]).map((id) => ({
    value: id,
    label: CALENDAR_LABELS[id],
  }));
  // Tags stored before the vocabulary listed them are kept and offered as written.
  const unknownTags = draft.sectorTags.filter((tag) => !SECTOR_TAGS.some((t) => t.id === tag));
  const sectors = [
    ...Object.entries(SECTOR_TAG_GROUPS).map(([group, label]) => ({
      label,
      options: SECTOR_TAGS.filter((tag) => tag.group === group).map((tag) => ({
        value: tag.id,
        label: tag.label,
      })),
    })),
    ...(unknownTags.length > 0
      ? [{ label: '', options: unknownTags.map((tag) => ({ value: tag, label: tag })) }]
      : []),
  ];
  const jurisdictions = [
    ...JURISDICTIONS.map((j) => ({ value: j.id, label: j.label })),
    ...draft.jurisdictions
      .filter((j) => !JURISDICTIONS.some((known) => known.id === j))
      .map((j) => ({ value: j, label: j })),
  ];
  const parents = [
    { value: '', label: C.parentNone },
    ...(profile?.entities ?? [])
      .filter((e) => e.id !== entityId)
      .map((e) => ({ value: e.id, label: e.name })),
  ];
  const slots = slotsFor(
    entityId,
    profile?.entities.map((e) => e.id) ?? [],
    [view.readiness, props.reviewed],
    draft,
  );
  const first = profile === null;

  function review() {
    setTried(true);
    if (hasProblems(problems) || (first && groupName.trim() === '')) return;
    const id = entityId ?? newEntityId(draft.name, profile?.entities.map((e) => e.id) ?? []);
    props.onReview(withEntity(profile, entityFrom(draft, id), groupName.trim()));
  }

  const title = existing ? C.titleEdit(existing.name) : C.titleAdd;
  return (
    <Card label={title}>
      <Stack space="space.200">
        <Heading size="small" as="h3">
          {title}
        </Heading>
        {first && (
          <TextInput
            id="profile-group"
            label={SETTINGS_COPY.profile.groupName}
            help={SETTINGS_COPY.profile.groupHelp}
            value={groupName}
            onChange={props.onGroupName}
            error={tried && groupName.trim() === '' ? C.required : undefined}
          />
        )}
        <TextInput
          id="entity-name"
          label={C.name}
          value={draft.name}
          onChange={(name) => {
            set({ name });
          }}
          error={show('name') && C.required}
        />
        <Choice
          id="entity-country"
          label={C.country}
          options={countries}
          value={draft.country}
          onChange={(country) => {
            set({ country });
          }}
          error={show('country') && C.required}
        />
        <Choice
          id="entity-zone"
          label={C.zone}
          options={zones}
          value={draft.zone}
          onChange={(zone) => {
            set({ zone });
          }}
          error={show('zone') && C.required}
        />
        <Choice
          id="entity-calendar"
          label={C.calendar}
          help={C.calendarHelp}
          options={calendars}
          value={draft.calendar}
          onChange={(calendar) => {
            set({ calendar: calendar as CalendarId });
          }}
          error={show('calendar') && C.required}
        />
        <Stack space="space.050">
          <Label htmlFor="entity-sector">{C.sector}</Label>
          <Select<Option, true>
            inputId="entity-sector"
            {...MULTI_SELECT}
            options={sectors}
            value={draft.sectorTags.map((tag) => ({ value: tag, label: sectorTagLabel(tag) }))}
            noOptionsMessage={() => C.noMatch}
            onChange={(next) => {
              set({ sectorTags: next.map((option) => option.value) });
            }}
          />
          <HelperMessage>{`${C.sectorHelp} ${SETTINGS_COPY.chooseAgain}`}</HelperMessage>
        </Stack>
        <Fieldset legend={C.jurisdictions}>
          <Inline space="space.200" shouldWrap>
            {jurisdictions.map((j) => (
              <Checkbox
                key={j.value}
                label={j.label}
                isChecked={draft.jurisdictions.includes(j.value)}
                onChange={(event) => {
                  const on = event.currentTarget.checked;
                  set({
                    jurisdictions: on
                      ? [...draft.jurisdictions, j.value]
                      : draft.jurisdictions.filter((x) => x !== j.value),
                  });
                }}
              />
            ))}
          </Inline>
        </Fieldset>
        {parents.length > 1 && (
          <Choice
            id="entity-parent"
            label={C.parent}
            help={C.parentHelp}
            options={parents}
            value={draft.parentId}
            onChange={(parentId) => {
              set({ parentId });
            }}
          />
        )}
        <TextInput
          id="entity-turnover"
          label={C.turnover}
          help={C.turnoverHelp}
          value={draft.turnover}
          inputMode="decimal"
          onChange={(turnover) => {
            set({ turnover });
          }}
          error={show('turnover') && C.turnoverInvalid}
        />
        <RegulatorFields
          slots={slots.map((slot) => ({
            key: slot.key,
            // A regulator no built-in regime names, kept from an earlier profile, reads by its key.
            regime: regimeNames(view, slot.regimeIds) || slot.key.toUpperCase(),
          }))}
          regulators={draft.regulators}
          defaultZone={draft.zone}
          zones={zones}
          problems={tried ? (problems.regulators ?? {}) : {}}
          onChange={(regulators: Readonly<Record<string, RegulatorDraft>>) => {
            set({ regulators });
          }}
        />
        {children.length > 0 && tried && (
          <SectionMessage appearance="warning">
            <Text as="p">{C.parentOfOthers(children.map((c) => c.name).join(', '))}</Text>
          </SectionMessage>
        )}
        <Inline space="space.100" spread="space-between" shouldWrap>
          <Inline space="space.100">
            <Button appearance="primary" onClick={review}>
              {C.review}
            </Button>
            <Button appearance="subtle" onClick={props.onCancel}>
              {C.cancel}
            </Button>
          </Inline>
          {profile && existing && profile.entities.length > 1 && (
            <Button
              appearance="danger"
              onClick={() => {
                setTried(true);
                if (children.length === 0) props.onReview(withoutEntity(profile, existing.id));
              }}
            >
              {C.remove}
            </Button>
          )}
        </Inline>
      </Stack>
    </Card>
  );
}

/** The profile's name, edited on its own (F1.1 P6). */
export function RenameForm(props: {
  readonly name: string;
  readonly onChange: (name: string) => void;
  readonly onCancel: () => void;
  readonly onReview: (name: string) => void;
}) {
  const [tried, setTried] = useState(false);
  const empty = props.name.trim() === '';
  return (
    <Card label={SETTINGS_COPY.profile.rename}>
      <Stack space="space.150">
        <TextInput
          id="profile-name"
          label={SETTINGS_COPY.profile.groupName}
          help={SETTINGS_COPY.profile.groupHelp}
          value={props.name}
          onChange={props.onChange}
          error={tried && empty ? C.required : undefined}
        />
        <Inline space="space.100">
          <Button
            appearance="primary"
            onClick={() => {
              setTried(true);
              if (!empty) props.onReview(props.name.trim());
            }}
          >
            {C.review}
          </Button>
          <Button appearance="subtle" onClick={props.onCancel}>
            {C.cancel}
          </Button>
        </Inline>
      </Stack>
    </Card>
  );
}

function TextInput(props: {
  readonly id: string;
  readonly label: string;
  readonly help?: string;
  readonly value: string;
  readonly inputMode?: 'decimal';
  readonly onChange: (value: string) => void;
  readonly error?: string | false | undefined;
}) {
  const error = props.error === false ? undefined : props.error;
  return (
    <Stack space="space.050">
      <Label htmlFor={props.id}>{props.label}</Label>
      <Textfield
        id={props.id}
        value={props.value}
        isInvalid={error !== undefined}
        aria-describedby={`${props.id}-help`}
        {...(props.inputMode && { inputMode: props.inputMode })}
        onChange={(event) => {
          props.onChange(event.currentTarget.value);
        }}
      />
      <span id={`${props.id}-help`}>
        {error !== undefined ? (
          <ErrorMessage>{error}</ErrorMessage>
        ) : (
          props.help !== undefined && <HelperMessage>{props.help}</HelperMessage>
        )}
      </span>
    </Stack>
  );
}

function Choice(props: {
  readonly id: string;
  readonly label: string;
  readonly help?: string;
  readonly options: readonly Option[];
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly error?: string | false | undefined;
}) {
  const error = props.error === false ? undefined : props.error;
  const selected = props.options.find((option) => option.value === props.value) ?? null;
  return (
    <Stack space="space.050">
      <Label htmlFor={props.id}>{props.label}</Label>
      <Select<Option>
        inputId={props.id}
        options={props.options}
        value={selected}
        isInvalid={error !== undefined}
        noOptionsMessage={() => C.noMatch}
        onChange={(option) => {
          props.onChange(option?.value ?? '');
        }}
      />
      {error !== undefined ? (
        <ErrorMessage>{error}</ErrorMessage>
      ) : (
        props.help !== undefined && <HelperMessage>{props.help}</HelperMessage>
      )}
    </Stack>
  );
}
