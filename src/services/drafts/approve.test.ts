import { describe, expect, it } from 'vitest';
import { BUILTIN_TEMPLATES } from '../../domain/rules/builtin';
import { PermissionError, RuleError, ValidationError } from '../../platform/errors';
import {
  approving,
  asDemo,
  asDrill,
  COMPLIANCE,
  DORA,
  key,
  NOW,
  PEOPLE,
  save,
  savedForApproval as saved,
  setup,
} from '../../testing/draftFixtures';

describe('DraftService approval status (F6 A8)', () => {
  it('waits for a saved version, then for the required fields', async () => {
    const { service } = await setup(COMPLIANCE, { users: PEOPLE });
    const before = await service.get('INC-412', 'acc-priya', DORA);
    expect(before.selected?.approval).toMatchObject({
      required: ['legal'],
      approvals: [],
      canApproveAs: [],
      blocked: 'not_saved',
    });
    expect(before.obligations.find((o) => o.key === DORA)?.approval).toBe('awaiting');
    const first = await service.save('INC-412', 'acc-tomasz', save());
    expect(first.selected?.approval?.blocked).toBe('missing_required');
  });

  it('offers the role to a holder who did not save the version, and names four-eyes to the saver', async () => {
    const { service } = await saved();
    const forPriya = await service.get('INC-412', 'acc-priya', DORA);
    expect(forPriya.selected?.approval).toMatchObject({ canApproveAs: ['legal'], blocked: null });
    const forTomasz = await service.get('INC-412', 'acc-tomasz', DORA);
    expect(forTomasz.selected?.approval).toMatchObject({
      canApproveAs: [],
      blocked: 'four_eyes',
    });
  });
});

describe('DraftService.approve (F6 A1–A4, A10)', () => {
  it('records the approval as evidence bound to the version and its hash, and shows it', async () => {
    const { service, incidents, events, hash } = await saved();
    const announced = events.sent.length;
    const view = await service.approve('INC-412', 'acc-priya', approving(hash));
    expect(incidents.applied.at(-1)?.change).toEqual({
      kind: 'draft_approved',
      approval: {
        id: expect.stringMatching(/^draft-\d+$/) as unknown,
        obligationKey: DORA,
        version: 2,
        contentHash: hash,
        role: 'legal',
        by: 'acc-priya',
        at: NOW,
        comment: 'Checked against the CBI form.',
      },
    });
    expect(events.sent.length).toBe(announced + 1);
    expect(view.selected?.approval).toMatchObject({
      required: ['legal'],
      approvals: [
        {
          version: 2,
          role: 'legal',
          by: 'acc-priya',
          at: NOW,
          comment: 'Checked against the CBI form.',
        },
      ],
      canApproveAs: [],
      blocked: 'done',
    });
    expect(view.obligations.find((o) => o.key === DORA)?.approval).toBe('approved');
    expect(view.people).toContainEqual({ accountId: 'acc-priya', displayName: 'Priya Varga' });
  });

  it('answers a repeated approval with the current view, recording it once', async () => {
    const { service, incidents, hash } = await saved();
    const input = approving(hash);
    await service.approve('INC-412', 'acc-priya', input);
    await service.approve('INC-412', 'acc-priya', input);
    expect(incidents.applied.filter((r) => r.change.kind === 'draft_approved')).toHaveLength(1);
  });

  it('refuses whoever saved the version (four-eyes, A3)', async () => {
    const { service, hash } = await saved();
    const refused = service.approve('INC-412', 'acc-tomasz', approving(hash));
    await expect(refused).rejects.toBeInstanceOf(RuleError);
    await expect(refused).rejects.toThrow(/someone else must approve it/);
  });

  it('refuses a version someone has since replaced, and a hash that is not the version’s', async () => {
    const { service, hash } = await saved();
    await expect(
      service.approve('INC-412', 'acc-priya', approving('f'.repeat(64))),
    ).rejects.toBeInstanceOf(ValidationError);
    await service.save(
      'INC-412',
      'acc-tomasz',
      save({ basedOn: 2, edits: { '2.4': 'Card authorisation failing since 01:05.' } }),
    );
    await expect(service.approve('INC-412', 'acc-priya', approving(hash))).rejects.toThrow(
      /newer version/,
    );
  });

  it('refuses a version with a required field still empty', async () => {
    const { service } = await setup(COMPLIANCE, { users: PEOPLE });
    const first = await service.save('INC-412', 'acc-tomasz', save());
    const hash = first.selected?.version?.contentHash ?? '';
    await expect(
      service.approve('INC-412', 'acc-priya', approving(hash, { version: 1 })),
    ).rejects.toThrow(/^Complete the required fields before approval: /);
  });

  it('refuses a role the rule does not ask for, one already given, and one the caller does not hold', async () => {
    const { service, hash } = await saved();
    await expect(
      service.approve('INC-412', 'acc-priya', approving(hash, { role: 'compliance' })),
    ).rejects.toBeInstanceOf(ValidationError);
    await service.approve('INC-412', 'acc-priya', approving(hash));
    await expect(service.approve('INC-412', 'acc-daniel', approving(hash))).rejects.toThrow(
      /already approved as Legal Approver/,
    );
    const complianceOnly = await saved({ ...COMPLIANCE, roles: ['compliance'] });
    await expect(
      complianceOnly.service.approve('INC-412', 'acc-priya', approving(complianceOnly.hash)),
    ).rejects.toBeInstanceOf(PermissionError);
  });

  it('refuses the author even after someone else saves a further version, such as a mask (A3)', async () => {
    const { service } = await saved();
    const masked = await service.save(
      'INC-412',
      'acc-priya',
      save({ basedOn: 2, edits: { '2.10': 'Recovery under way.' } }),
    );
    const hash = masked.selected?.version?.contentHash ?? '';
    for (const author of ['acc-tomasz', 'acc-priya']) {
      await expect(
        service.approve('INC-412', author, approving(hash, { version: 3 })),
      ).rejects.toThrow(/someone else must approve it/);
    }
    await expect(
      service.approve('INC-412', 'acc-ana', approving(hash, { version: 3 })),
    ).resolves.toBeDefined();
  });

  it('refuses a version saved on an earlier edition of the form, until a refill saves it on the current one', async () => {
    const { withTemplates, hash } = await saved();
    const later = withTemplates(
      BUILTIN_TEMPLATES.map((t) => (t.regime === 'eu-dora' ? { ...t, version: '2026.11' } : t)),
    );
    await expect(later.approve('INC-412', 'acc-priya', approving(hash))).rejects.toThrow(
      /earlier edition of the form/,
    );
    const view = await later.get('INC-412', 'acc-priya', DORA);
    expect(view.selected?.approval?.blocked).toBe('earlier_edition');
  });

  it('keeps an approval in the record once a newer version replaces it, which then awaits approval (A1)', async () => {
    const { service, hash } = await saved();
    await service.approve('INC-412', 'acc-priya', approving(hash));
    const next = await service.save(
      'INC-412',
      'acc-tomasz',
      save({ basedOn: 2, edits: { '2.4': 'Card authorisation failing since 01:05.' } }),
    );
    expect(next.selected?.approval).toMatchObject({
      approvals: [{ version: 2, role: 'legal', by: 'acc-priya' }],
      blocked: 'four_eyes',
    });
    expect(next.obligations.find((o) => o.key === DORA)?.approval).toBe('awaiting');
  });
});

describe('DraftService.export with approvals (F6 A6)', () => {
  it('states who approved the version in the file', async () => {
    const { service, hash } = await saved();
    await service.approve('INC-412', 'acc-priya', approving(hash));
    const file = await service.export('INC-412', 'acc-tomasz', {
      obligationKey: DORA,
      version: 2,
      format: 'json',
      idempotencyKey: key(),
    });
    expect(JSON.parse(Buffer.from(file.base64, 'base64').toString())).toMatchObject({
      approvalsRequired: ['legal'],
      approvals: [{ role: 'legal', by: 'acc-priya', byName: 'Priya Varga', at: NOW }],
    });
  });
});

describe('DraftService.approve with four-eyes waived on demo data (ADR-52)', () => {
  it('offers the author the waiver on the demo, and records the approval as waived', async () => {
    const { service, incidents, hash } = await saved();
    await asDemo(incidents);
    const view = await service.get('INC-412', 'acc-tomasz', DORA);
    expect(view.selected?.approval).toMatchObject({
      canApproveAs: [],
      blocked: 'four_eyes',
      demoWaiver: ['legal'],
    });
    const after = await service.approve(
      'INC-412',
      'acc-tomasz',
      approving(hash, { waiveFourEyes: true }),
    );
    expect(incidents.applied.at(-1)?.change).toMatchObject({
      kind: 'draft_approved',
      approval: { by: 'acc-tomasz', role: 'legal', fourEyesWaived: 'demo' },
    });
    expect(after.selected?.approval).toMatchObject({
      blocked: 'done',
      approvals: [{ by: 'acc-tomasz', fourEyesWaived: 'demo' }],
    });
  });

  it('offers no waiver on a real incident and refuses one asked for', async () => {
    const { service, hash } = await saved();
    const view = await service.get('INC-412', 'acc-tomasz', DORA);
    expect(view.selected?.approval?.demoWaiver).toEqual([]);
    const refused = service.approve(
      'INC-412',
      'acc-tomasz',
      approving(hash, { waiveFourEyes: true }),
    );
    await expect(refused).rejects.toBeInstanceOf(ValidationError);
    await expect(refused).rejects.toThrow(/only on Clockwork's demo data/);
  });

  it('refuses the waiver on a drill, which rehearses the real control', async () => {
    const { service, incidents, hash } = await saved();
    await asDemo(incidents);
    await asDrill(incidents);
    const view = await service.get('INC-412', 'acc-tomasz', DORA);
    expect(view.selected?.approval?.demoWaiver).toEqual([]);
    await expect(
      service.approve('INC-412', 'acc-tomasz', approving(hash, { waiveFourEyes: true })),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('records no waiver for an approver four-eyes never stopped', async () => {
    const { service, incidents, hash } = await saved();
    await asDemo(incidents);
    await service.approve('INC-412', 'acc-priya', approving(hash, { waiveFourEyes: true }));
    const change = incidents.applied.at(-1)?.change;
    expect(change).toMatchObject({ kind: 'draft_approved', approval: { by: 'acc-priya' } });
    expect(change?.kind === 'draft_approved' && 'fourEyesWaived' in change.approval).toBe(false);
  });
});
