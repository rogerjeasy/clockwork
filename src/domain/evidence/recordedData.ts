import { EVIDENCE_COPY } from '@clockwork/shared';
import { EVENT_TYPE } from './changes';
import type { StoredEvent } from './timeline';

const C = EVIDENCE_COPY;

/**
 * The event's payload as recorded, for the Evidence tab's "recorded data", with
 * a notice's field values withheld (F7 V3). A saved notice this version cannot
 * read is withheld whole, since its values cannot be told apart.
 */
export function recordedData(event: StoredEvent): Readonly<Record<string, unknown>> {
  const { change } = event;
  if (change?.kind !== 'draft') {
    return event.type === EVENT_TYPE.draft && change === null
      ? { withheld: C.withheld }
      : event.payload;
  }
  const fields = Object.fromEntries(
    Object.entries(change.draft.fields).map(([id, field]) => [id, { ...field, value: C.withheld }]),
  );
  return { ...change, draft: { ...change.draft, fields } };
}
