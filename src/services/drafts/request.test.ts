import type { InputOf } from '@clockwork/shared';
import { describe, expect, it } from 'vitest';
import { BUILTIN_TEMPLATES } from '../../domain/rules/builtin';
import { NotFoundError, RuleError } from '../../platform/errors';
import type { CommentBody } from '../../ports/comments';
import {
  approving,
  asDrill,
  completing,
  COMPLIANCE,
  DORA,
  key,
  NOW,
  save,
  savedForApproval,
  setup,
} from '../../testing/draftFixtures';
import { segmentText } from '../../testing/comments';

const requesting = (
  overrides: Partial<InputOf<'v1.drafts.requestApproval'>> = {},
): InputOf<'v1.drafts.requestApproval'> => ({
  obligationKey: DORA,
  version: 2,
  idempotencyKey: key(),
  ...overrides,
});

const text = (body: CommentBody) => body.flat().map(segmentText).join('');

describe('DraftService.requestApproval (F6.2 R2–R5)', () => {
  it('records the request, then @mentions everyone who could approve in an internal comment', async () => {
    const { service, incidents, comments } = await savedForApproval();
    const answer = await service.requestApproval('INC-412', 'acc-tomasz', requesting());
    expect(incidents.applied.at(-1)?.change).toMatchObject({
      kind: 'approval_requested',
      request: {
        obligationKey: DORA,
        version: 2,
        roles: ['legal'],
        // Tomasz wrote the text, so he cannot approve it and is not asked.
        mentioned: ['acc-priya', 'acc-ana'],
        by: 'acc-tomasz',
        at: NOW,
      },
    });
    expect(answer.notified).toBe(true);
    expect(comments).toHaveLength(1);
    expect(text(comments[0]?.body ?? [])).toBe(
      '📝 Approval requested: DORA · Initial notification to CBI, version 2 of the notice, needs Legal Approver. @acc-priya @acc-ana' +
        'Requested by @acc-tomasz. Open the Clockwork panel’s Drafts tab to review it.',
    );
    expect(answer.drafts.selected?.approval).toMatchObject({
      requested: { version: 2, by: 'acc-tomasz', at: NOW, mentioned: ['acc-priya', 'acc-ana'] },
      canRequest: false,
    });
  });

  it('marks the request DRILL on a drill’s incident (F10)', async () => {
    const { service, incidents, comments } = await savedForApproval();
    await asDrill(incidents);
    await service.requestApproval('INC-412', 'acc-tomasz', requesting());
    expect(text(comments[0]?.body ?? [])).toMatch(/^DRILL: /);
  });

  it('never puts draft text in the comment (ADR-7)', async () => {
    const { service, comments } = await savedForApproval();
    await service.requestApproval('INC-412', 'acc-tomasz', requesting());
    expect(text(comments[0]?.body ?? [])).not.toContain('Card authorisation');
  });

  it('offers a request to someone who may draft the notice, while approval is missing', async () => {
    const { service } = await savedForApproval();
    const view = await service.get('INC-412', 'acc-tomasz', DORA);
    expect(view.selected?.approval?.canRequest).toBe(true);
  });

  it('refuses when nobody else could approve, recording nothing (R5)', async () => {
    const { service, incidents, comments } = await savedForApproval(COMPLIANCE, {
      holders: ['acc-tomasz'],
    });
    const before = incidents.applied.length;
    const refused = service.requestApproval('INC-412', 'acc-tomasz', requesting());
    await expect(refused).rejects.toBeInstanceOf(RuleError);
    await expect(refused).rejects.toThrow(/No one else can approve this as Legal Approver/);
    expect(incidents.applied).toHaveLength(before);
    expect(comments).toHaveLength(0);
  });

  it('asks at most once every 10 minutes for the same version (R5)', async () => {
    const { service } = await savedForApproval();
    await service.requestApproval('INC-412', 'acc-tomasz', requesting());
    await expect(service.requestApproval('INC-412', 'acc-tomasz', requesting())).rejects.toThrow(
      /requested less than 10 minutes ago/,
    );
  });

  it('posts the comment once when the request is repeated (R4)', async () => {
    const { service, incidents, comments } = await savedForApproval();
    const input = requesting();
    await service.requestApproval('INC-412', 'acc-tomasz', input);
    const again = await service.requestApproval('INC-412', 'acc-tomasz', input);
    expect(again.notified).toBe(true);
    expect(incidents.applied.filter((r) => r.change.kind === 'approval_requested')).toHaveLength(1);
    expect(comments).toHaveLength(1);
  });

  it('records that Jira refused the comment, so nobody counts as asked and asking again is allowed (R4)', async () => {
    const { service, incidents } = await savedForApproval(COMPLIANCE, { commentsRefused: true });
    const input = requesting();
    const answer = await service.requestApproval('INC-412', 'acc-tomasz', input);
    expect(answer.notified).toBe(false);
    expect(incidents.applied.map((r) => r.change.kind).slice(-2)).toEqual([
      'approval_requested',
      'approval_request_unposted',
    ]);
    expect(answer.drafts.selected?.approval).toMatchObject({
      requested: { version: 2, notified: false },
      canRequest: true,
    });
    // A retry answers from the record: still not notified.
    const again = await service.requestApproval('INC-412', 'acc-tomasz', input);
    expect(again.notified).toBe(false);
  });

  it('posts once when the same request arrives twice at the same time (R4)', async () => {
    const { service, comments, incidents } = await savedForApproval();
    const input = requesting();
    const answers = await Promise.all([
      service.requestApproval('INC-412', 'acc-tomasz', input),
      service.requestApproval('INC-412', 'acc-tomasz', input),
    ]);
    expect(comments).toHaveLength(1);
    expect(incidents.applied.filter((r) => r.change.kind === 'approval_requested')).toHaveLength(1);
    expect(answers.map((a) => a.notified)).toEqual([true, true]);
  });

  it('answers a retry from the record without asking Jira who holds the roles again', async () => {
    let asked = 0;
    const { service } = await savedForApproval(COMPLIANCE, {
      holders: () => {
        asked += 1;
        return asked === 1
          ? Promise.resolve(['acc-priya'])
          : Promise.reject(new Error('Jira is down'));
      },
    });
    const input = requesting();
    await service.requestApproval('INC-412', 'acc-tomasz', input);
    await expect(service.requestApproval('INC-412', 'acc-tomasz', input)).resolves.toMatchObject({
      notified: true,
    });
    expect(asked).toBe(1);
  });

  it('refuses a version that cannot be approved yet, or is not the latest', async () => {
    const { service } = await setup();
    await service.save('INC-412', 'acc-tomasz', save());
    await expect(
      service.requestApproval('INC-412', 'acc-tomasz', requesting({ version: 1 })),
    ).rejects.toThrow(/Complete the required fields before approval/);
    const ready = await savedForApproval();
    await expect(
      ready.service.requestApproval('INC-412', 'acc-tomasz', requesting({ version: 1 })),
    ).rejects.toThrow(/newer version/);
  });

  it('refuses once every approval is given', async () => {
    const { service, hash } = await savedForApproval();
    await service.approve('INC-412', 'acc-priya', approving(hash));
    await expect(service.requestApproval('INC-412', 'acc-tomasz', requesting())).rejects.toThrow(
      /already has every approval/,
    );
  });

  it('mentions at most 10 people, so a comment stays readable', async () => {
    const holders = Array.from({ length: 14 }, (_, i) => `acc-${String(i)}`);
    const { service } = await savedForApproval(COMPLIANCE, { holders });
    const answer = await service.requestApproval('INC-412', 'acc-tomasz', requesting());
    expect(answer.drafts.selected?.approval?.requested?.mentioned).toHaveLength(10);
  });

  it('refuses a version that was never saved, and one saved on an earlier edition of the form', async () => {
    const { service, withTemplates } = await savedForApproval();
    await expect(
      service.requestApproval('INC-412', 'acc-tomasz', requesting({ version: 9 })),
    ).rejects.toBeInstanceOf(NotFoundError);
    const later = withTemplates(
      BUILTIN_TEMPLATES.map((t) => (t.regime === 'eu-dora' ? { ...t, version: '2026.11' } : t)),
    );
    await expect(later.requestApproval('INC-412', 'acc-tomasz', requesting())).rejects.toThrow(
      /earlier edition of the form/,
    );
  });

  it('names a party recipient, such as the affected data subjects', async () => {
    const SUBJECTS = 'northwind-payments:eu-gdpr:data_subjects';
    const { service, record, comments } = await setup();
    await record({
      kind: 'decision',
      rationale: 'Card data exposed',
      decision: {
        id: 'd-gdpr-high',
        regimeId: 'eu-gdpr',
        entityIds: ['northwind-payments'],
        kind: 'data_risk',
        outcome: 'high_risk',
        decidedAt: '2026-11-14T02:00:00.000Z',
        decidedBy: 'acc-tomasz',
      },
    });
    const first = await service.save(
      'INC-412',
      'acc-tomasz',
      save({ obligationKey: SUBJECTS, edits: {} }),
    );
    await service.save(
      'INC-412',
      'acc-tomasz',
      save({ obligationKey: SUBJECTS, basedOn: 1, edits: completing(first) }),
    );
    await service.requestApproval(
      'INC-412',
      'acc-tomasz',
      requesting({ obligationKey: SUBJECTS, version: 2 }),
    );
    expect(text(comments[0]?.body ?? [])).toContain(
      'GDPR · Communication to data subjects to Affected data subjects, version 2',
    );
  });
});
