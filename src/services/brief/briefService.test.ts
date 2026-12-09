import type { AwarenessView } from '@clockwork/shared';
import { describe, expect, it, vi } from 'vitest';
import { BUILTIN_REGIMES } from '../../domain/rules/builtin';
import type { CommentBody } from '../../ports/comments';
import { agentSetup } from '../../testing/agentFixtures';
import { segmentText } from '../../testing/comments';
import { COMPLIANCE, ISSUE, NOW } from '../../testing/draftFixtures';
import { createBriefService } from './briefService';

const SITE = { cloudId: 'cloud-1', siteUrl: 'https://northwind.atlassian.net' };
const TOMASZ = 'acc-tomasz';

const AWARENESS = {
  awarenessAt: ISSUE.createdAt,
  verdict: 'earlier_sign',
  earliest: {
    id: 'alert:1',
    source: 'alert',
    kind: 'alert.created',
    strength: 'system',
    at: '2026-11-14T00:40:00.000Z',
    who: null,
    summary: 'Payments API 5xx above threshold, paged Priya Shah',
    link: null,
  },
} as unknown as AwarenessView;

async function harness(
  options: {
    readonly awareness?: () => Promise<AwarenessView>;
    readonly refuse?: boolean;
    readonly profile?: null;
    readonly mayComment?: boolean;
  } = {},
) {
  const ready = await agentSetup(
    COMPLIANCE,
    options.profile === undefined ? {} : { profile: options.profile },
  );
  const posted: { issueId: string; body: CommentBody }[] = [];
  let ids = 0;
  const comments = {
    addInternal: vi.fn((issueId: string, body: CommentBody) => {
      if (options.refuse) return Promise.reject(new Error('Jira refused the comment'));
      posted.push({ issueId, body });
      return Promise.resolve(`1030${String(posted.length)}`);
    }),
  };
  const awareness = { get: vi.fn(options.awareness ?? (() => Promise.resolve(AWARENESS))) };
  const service = createBriefService({
    jira: ready.deps.jira,
    clocks: ready.clocks,
    awareness,
    profiles: ready.deps.profiles,
    incidents: ready.deps.incidents,
    events: ready.deps.events,
    comments,
    mayComment: vi.fn(() => Promise.resolve(options.mayComment ?? true)),
    regimes: BUILTIN_REGIMES,
    sha256: ready.deps.sha256,
    newId: () => `brief-${String((ids += 1))}`,
    now: () => NOW,
  });
  const post = (source: 'agent' | 'automation' = 'automation') =>
    service.post({ issueKey: ISSUE.key, actor: TOMASZ, source, site: SITE });
  const text = (i = 0) => (posted[i]?.body ?? []).map((p) => p.map(segmentText).join(''));
  const briefs = () =>
    ready.incidents.applied.filter((request) => request.change.kind === 'brief_posted');
  return { ...ready, service, post, posted, text, comments, awareness, briefs };
}

describe('BriefService.post (ADR-46)', () => {
  it('posts nothing for a caller Jira would not let comment, since the app posts it for them', async () => {
    const h = await harness({ mayComment: false });
    await expect(h.post()).rejects.toMatchObject({
      code: 'PERMISSION',
      message: 'You cannot comment on this incident, so Clockwork will not post the brief for you.',
    });
    expect(h.comments.addInternal).not.toHaveBeenCalled();
    expect(h.briefs()).toEqual([]);
  });

  it('posts the board as one internal comment and records that it did', async () => {
    const h = await harness();
    const answer = await h.post();
    expect(answer).toMatchObject({
      issueKey: 'INC-412',
      posted: true,
      commentId: '10301',
      headline: expect.stringMatching(/^INC-412 owes \d+ regulatory notifications; first due /),
      nextAction: { owner: expect.any(String) },
    });
    expect(h.posted).toHaveLength(1);
    expect(h.posted[0]?.issueId).toBe(ISSUE.id);
    const lines = h.text();
    expect(lines[0]).toMatch(/^Clockwork regulatory brief, as of /);
    expect(lines).toContain(answer.headline);
    expect(lines.some((line) => line.startsWith('DORA · Initial notification · '))).toBe(true);
    expect(lines.some((line) => line.startsWith('Next: '))).toBe(true);
    expect(lines.at(-1)).toMatch(/^Guidance, not legal advice/);
    const [recorded] = h.briefs();
    expect(recorded).toMatchObject({
      issueId: ISSUE.id,
      actor: TOMASZ,
      change: {
        kind: 'brief_posted',
        brief: { id: 'brief-1', commentId: '10301', source: 'automation', by: TOMASZ, at: NOW },
      },
    });
  });

  it('names an earlier sign by its kind and time only, never the words of it or the incident', async () => {
    const h = await harness();
    await h.post();
    const text = h.text().join('\n');
    expect(text).toContain('Earlier sign: Alert opened at 2026-11-14 00:40 GMT (00:40 UTC)');
    expect(text).not.toContain('Priya');
    expect(text).not.toContain(ISSUE.summary);
  });

  it('reads the signs as the caller, on the site the request came from', async () => {
    const h = await harness();
    await h.post('agent');
    expect(h.awareness.get).toHaveBeenCalledWith(ISSUE.key, TOMASZ, SITE);
  });

  it('does not post a brief that says nothing new, and says why', async () => {
    const h = await harness();
    await h.post();
    const again = await h.post('agent');
    expect(again).toMatchObject({ posted: false, reason: 'unchanged' });
    expect(again).not.toHaveProperty('commentId');
    expect(h.posted).toHaveLength(1);
    expect(h.briefs()).toHaveLength(1);
  });

  it('posts again once the brief would say something else', async () => {
    let sign = true;
    const h = await harness({
      awareness: () =>
        Promise.resolve(sign ? AWARENESS : { ...AWARENESS, verdict: 'consistent', earliest: null }),
    });
    await h.post();
    sign = false;
    expect(await h.post()).toMatchObject({ posted: true, commentId: '10302' });
    expect(h.text(1).join('\n')).not.toContain('Earlier sign');
    expect(h.briefs()).toHaveLength(2);
  });

  it('still posts when the signs cannot be read, without an earlier sign', async () => {
    const h = await harness({ awareness: () => Promise.reject(new Error('budget spent')) });
    expect(await h.post()).toMatchObject({ posted: true });
    expect(h.text().join('\n')).not.toContain('Earlier sign');
  });

  it('records nothing when Jira refuses the comment, so a retry posts it', async () => {
    const h = await harness({ refuse: true });
    await expect(h.post()).rejects.toThrow('Jira refused the comment');
    expect(h.briefs()).toHaveLength(0);
  });

  it('records nothing new when another call recorded the same brief meanwhile', async () => {
    const h = await harness();
    // The first post records its brief after commenting; a second call that
    // loaded before that record lands posts too, and then finds it on record.
    h.comments.addInternal.mockImplementationOnce(async (issueId: string, body: CommentBody) => {
      h.posted.push({ issueId, body });
      await h.post();
      return '10399';
    });
    expect(await h.post()).toMatchObject({ posted: true, commentId: '10399' });
    expect(h.briefs()).toHaveLength(1);
  });

  it('asks for the entity profile first on a site without one, with times in UTC', async () => {
    const h = await harness({ profile: null });
    const answer = await h.post();
    expect(answer.headline).toBe('INC-412 owes no open regulatory notification now.');
    expect(answer.nextAction.action).toMatch(/^Set up the entity profile/);
    expect(h.text()[0]).toBe('Clockwork regulatory brief, as of 2026-11-14 04:50 UTC');
  });
});
