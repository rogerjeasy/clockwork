import { describe, expect, it, vi } from 'vitest';
import { consentRefusal, underConsentWatch, watchConsent } from './consent';
import { ConsentRequired } from './errors';

class NeedsAuth extends Error {}
const reply = (status: number) => Promise.resolve({ status });

function watched(...replies: (() => Promise<{ status: number }>)[]) {
  const send = vi.fn<(path: string) => Promise<{ status: number }>>();
  for (const next of replies) send.mockImplementationOnce(next);
  return { send, request: watchConsent(send, (error) => error instanceof NeedsAuth) };
}

describe('watchConsent inside an action', () => {
  it('reads a 401 or 403 on the first call as missing consent', async () => {
    for (const status of [401, 403]) {
      const { request } = watched(() => reply(status));
      await expect(underConsentWatch(() => request('/myself'))).rejects.toBeInstanceOf(
        ConsentRequired,
      );
    }
  });

  it('reads Forge’s authentication error as missing consent, on any call', async () => {
    const { request } = watched(
      () => reply(200),
      () => Promise.reject(new NeedsAuth()),
    );
    await expect(
      underConsentWatch(async () => {
        await request('/myself');
        return request('/issue/INC-1');
      }),
    ).rejects.toMatchObject({ code: 'CONSENT_REQUIRED', retryable: false });
  });

  it('keeps reading refusals as missing consent once the first call was refused', async () => {
    const { request } = watched(
      () => reply(401),
      () => reply(403),
    );
    const outcome = underConsentWatch(async () => {
      await request('/myself').catch(() => null);
      return request('/search');
    });
    await expect(outcome).rejects.toBeInstanceOf(ConsentRequired);
  });

  it('leaves a refusal after a granted first call to the usual mapping', async () => {
    const { request } = watched(
      () => reply(200),
      () => reply(403),
    );
    const statuses = await underConsentWatch(async () => [
      (await request('/myself')).status,
      (await request('/issue/INC-1')).status,
    ]);
    expect(statuses).toEqual([200, 403]);
  });

  it('passes other failures through', async () => {
    const { request } = watched(() => Promise.reject(new Error('socket hang up')));
    await expect(underConsentWatch(() => request('/myself'))).rejects.toThrow('socket hang up');
  });

  it('watches each action on its own', async () => {
    const { request } = watched(
      () => reply(200),
      () => reply(403),
    );
    await underConsentWatch(() => request('/myself'));
    await expect(underConsentWatch(() => request('/myself'))).rejects.toBeInstanceOf(
      ConsentRequired,
    );
  });
});

describe('watchConsent outside an action', () => {
  it('changes nothing for the panel and the pages', async () => {
    const { request } = watched(
      () => reply(403),
      () => Promise.reject(new NeedsAuth()),
    );
    await expect(request('/myself')).resolves.toEqual({ status: 403 });
    await expect(request('/myself')).rejects.toBeInstanceOf(NeedsAuth);
  });
});

describe('consentRefusal outside an action', () => {
  it('turns Forge’s authentication error into ConsentRequired, so it is not retried', async () => {
    const send = vi.fn<(path: string) => Promise<{ status: number }>>(() =>
      Promise.reject(new NeedsAuth()),
    );
    const request = consentRefusal(send, (error) => error instanceof NeedsAuth);
    await expect(request('/alerts')).rejects.toBeInstanceOf(ConsentRequired);
  });

  it('passes answers and other errors through unchanged', async () => {
    const boom = new Error('socket hang up');
    const send = vi
      .fn<(path: string) => Promise<{ status: number }>>()
      .mockResolvedValueOnce({ status: 403 })
      .mockRejectedValueOnce(boom);
    const request = consentRefusal(send, (error) => error instanceof NeedsAuth);
    await expect(request('/a')).resolves.toEqual({ status: 403 });
    await expect(request('/b')).rejects.toBe(boom);
  });
});
