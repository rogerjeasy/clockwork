import { describe, expect, it } from 'vitest';
import { NotFoundError, ValidationError } from '../../platform/errors';
import { DORA, key, save, setup } from '../../testing/draftFixtures';

// F5.3, ADR-45: an agent proposes the words of a narrative field; a person
// accepts or dismisses them, and only a person's save changes the notice.

const words = {
  fieldId: '3.34',
  text: 'Rolled back the gateway change at 05:05 CET. The first alert fired at 00:10 UTC.',
  basis: 'The incident comments',
};

async function proposed() {
  const ready = await setup();
  const { proposal, awarenessAt } = await ready.service.propose(
    'INC-412',
    'acc-tomasz',
    DORA,
    words,
  );
  return { ...ready, proposal, awarenessAt };
}

const fieldOf = async (ready: Awaited<ReturnType<typeof setup>>, id: string) =>
  (await ready.service.get('INC-412', 'acc-tomasz', DORA)).selected?.fields.find(
    (f) => f.id === id,
  );

describe('DraftService.propose (F5.3)', () => {
  it('records the words beside the field, never in it, with the times they state checked', async () => {
    const ready = await proposed();
    expect(ready.proposal).toMatchObject({ fieldId: '3.34', via: 'agent', by: 'acc-tomasz' });
    const field = await fieldOf(ready, '3.34');
    expect(field?.value).toBeNull();
    expect(field?.proposable).toBe(true);
    expect(field?.proposal).toMatchObject({ text: words.text, basis: words.basis });
    expect(field?.proposal?.times).toEqual([
      expect.objectContaining({ at: '2026-11-14T04:05:00.000Z', beforeAwareness: false }),
      expect.objectContaining({ at: '2026-11-14T00:10:00.000Z', beforeAwareness: true }),
    ]);
    expect((await fieldOf(ready, '2.3'))?.proposable).toBe(false);
  });

  it('answers a retry with the same proposal, and keeps only the latest per field', async () => {
    const ready = await proposed();
    const again = await ready.service.propose('INC-412', 'acc-tomasz', DORA, words);
    expect(again.proposal.id).toBe(ready.proposal.id);
    await ready.service.propose('INC-412', 'acc-tomasz', DORA, { ...words, text: 'Newer words.' });
    expect((await fieldOf(ready, '3.34'))?.proposal?.text).toBe('Newer words.');
  });

  it('refuses a field Clockwork fills, a time, and a field the notice lacks', async () => {
    const ready = await setup();
    const propose = (fieldId: string) =>
      ready.service.propose('INC-412', 'acc-tomasz', DORA, { ...words, fieldId });
    await expect(propose('2.1')).rejects.toBeInstanceOf(ValidationError);
    await expect(propose('2.3')).rejects.toBeInstanceOf(ValidationError);
    await expect(propose('9.99')).rejects.toThrow('This notice has no field 9.99.');
  });

  it('takes the words in when a person saves them, naming the proposal', async () => {
    const ready = await proposed();
    const view = await ready.service.save(
      'INC-412',
      'acc-tomasz',
      save({ edits: { '3.34': words.text }, accepted: [ready.proposal.id] }),
    );
    const field = view.selected?.fields.find((f) => f.id === '3.34');
    expect(field).toMatchObject({ value: words.text, origin: 'person' });
    expect(field?.proposal).toBeUndefined();
    const saved = (await ready.incidents.load('10042')).drafts.at(-1);
    expect(saved?.accepted).toEqual([ready.proposal.id]);
  });

  it('refuses to accept without the field, a proposal no longer waiting, or the same words', async () => {
    const ready = await proposed();
    const accept = (edits: Record<string, string>, id = ready.proposal.id) =>
      ready.service.save('INC-412', 'acc-tomasz', save({ edits, accepted: [id] }));
    await expect(accept({ '2.4': 'x' })).rejects.toBeInstanceOf(ValidationError);
    await expect(accept({ '3.34': 'x' }, 'nothing')).rejects.toBeInstanceOf(NotFoundError);
    await ready.service.save('INC-412', 'acc-tomasz', save({ edits: { '3.34': words.text } }));
    const again = await ready.service.propose('INC-412', 'acc-tomasz', DORA, words);
    await expect(
      ready.service.save(
        'INC-412',
        'acc-tomasz',
        save({ basedOn: 1, edits: { '3.34': words.text }, accepted: [again.proposal.id] }),
      ),
    ).rejects.toThrow('The notice already holds these words.');
  });

  it('dismisses a waiting proposal as evidence, once', async () => {
    const ready = await proposed();
    const dismiss = () =>
      ready.service.dismissProposal('INC-412', 'acc-tomasz', {
        obligationKey: DORA,
        proposalId: ready.proposal.id,
        idempotencyKey: key(),
      });
    const view = await dismiss();
    expect(view.selected?.fields.find((f) => f.id === '3.34')?.proposal).toBeUndefined();
    await expect(dismiss()).rejects.toBeInstanceOf(NotFoundError);
    const kinds = (await ready.incidents.load('10042')).dismissals;
    expect(kinds).toEqual([expect.objectContaining({ proposalId: ready.proposal.id })]);
  });
});
