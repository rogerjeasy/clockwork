import { Checkbox } from '@atlaskit/checkbox';
import { CharacterCounter, HelperMessage, Label } from '@atlaskit/form';
import { Stack, Text } from '@atlaskit/primitives/compiled';
import TextArea from '@atlaskit/textarea';
import Textfield from '@atlaskit/textfield';
import type { ImpactView } from '@clockwork/shared';
import { CRITICALITY_LABELS, DATA_CATEGORY_LABELS } from '@clockwork/shared/impact';
import { useMutation } from '@clockwork/ui-shared';
import { ConfirmLegalAction } from '@clockwork/ui-shared/legal';
import { useState } from 'react';
import { IMPACT_COPY, PANEL_COPY } from '../../copy';

const D = IMPACT_COPY.dialog;

/**
 * Records which services the incident affects (design D3, D4). The whole set
 * is saved each time; removing a service asks why, so the record explains
 * itself to a reviewer later.
 */
export default function ServicesDialog(props: {
  readonly view: ImpactView;
  readonly onClose: () => void;
  readonly onDone: (view: ImpactView, notice: string) => void;
}) {
  const { catalogue, impact } = props.view;
  // Services recorded but since removed from the catalogue count as recorded:
  // leaving them out is a removal, which needs its reason like any other.
  const unknown = (impact?.gaps ?? []).flatMap((gap) =>
    gap.kind === 'unknown_service' ? [{ id: gap.serviceId, name: gap.name }] : [],
  );
  const recorded = new Set([
    ...(impact?.services.map((service) => service.id) ?? []),
    ...unknown.map((service) => service.id),
  ]);
  // Only catalogue services can be ticked, so the selection starts from those.
  const [selected, setSelected] = useState<ReadonlySet<string>>(
    () => new Set(impact?.services.map((service) => service.id) ?? []),
  );
  const [filter, setFilter] = useState('');
  const [reason, setReason] = useState('');
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const { run } = useMutation('v1.impact.setServices');

  const nameOf = (id: string) =>
    [...catalogue.services, ...unknown].find((s) => s.id === id)?.name ?? id;
  const removed = [...recorded].filter((id) => !selected.has(id));
  const changed = removed.length > 0 || [...selected].some((id) => !recorded.has(id));
  const shown = catalogue.services.filter((service) =>
    service.name.toLowerCase().includes(filter.trim().toLowerCase()),
  );
  const toggle = (id: string) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  // In catalogue order, so the record reads the same however it was ticked.
  const serviceIds = catalogue.services.map((s) => s.id).filter((id) => selected.has(id));

  return (
    <ConfirmLegalAction
      title={D.title}
      confirmLabel={D.confirm}
      canConfirm={changed && (removed.length === 0 || reason.trim() !== '')}
      onClose={props.onClose}
      onConfirm={async () => {
        const envelope = await run({
          serviceIds,
          reason: removed.length > 0 ? reason.trim() : null,
          idempotencyKey,
        });
        if (!envelope.ok) return envelope.error;
        props.onDone(envelope.data, PANEL_COPY.done.services);
        return null;
      }}
      record={[
        { label: D.affected, value: serviceIds.map(nameOf).join(', ') || D.nothing },
        ...(removed.length > 0
          ? [{ label: D.removed, value: removed.map(nameOf).join(', ') }]
          : []),
      ]}
    >
      <Stack space="space.200">
        <Stack space="space.050">
          <Label htmlFor="cw-services-filter">{D.filter}</Label>
          <Textfield
            id="cw-services-filter"
            value={filter}
            onChange={(event) => {
              setFilter(event.currentTarget.value);
            }}
          />
        </Stack>
        <Stack space="space.100">
          {shown.length === 0 ? (
            <Text color="color.text.subtle">{D.none}</Text>
          ) : (
            shown.map((service) => (
              <Stack key={service.id} space="space.025">
                <Checkbox
                  label={service.name}
                  isChecked={selected.has(service.id)}
                  onChange={() => {
                    toggle(service.id);
                  }}
                />
                <Text size="small" color="color.text.subtle">
                  {[
                    CRITICALITY_LABELS[service.criticality],
                    ...service.dataCategories.map((c) => DATA_CATEGORY_LABELS[c].label),
                  ].join(' · ')}
                </Text>
              </Stack>
            ))
          )}
        </Stack>
        {removed.length > 0 && (
          <Stack space="space.050">
            <Label htmlFor="cw-services-reason">{D.reason}</Label>
            <TextArea
              id="cw-services-reason"
              value={reason}
              onChange={(event) => {
                setReason(event.currentTarget.value);
              }}
            />
            <CharacterCounter
              currentValue={reason}
              maxCharacters={2000}
              inputId="cw-services-reason"
            />
            <HelperMessage>{D.reasonHelp}</HelperMessage>
          </Stack>
        )}
      </Stack>
    </ConfirmLegalAction>
  );
}
