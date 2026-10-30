import { describe, expect, it } from 'vitest';
import { createFakePlatform } from '../testing/fakePlatform';
import type { Platform } from '../platform/types';
import { CLIENT_REQUEST_ID, createClient } from './client';

const SUMMARY = {
  issueKey: 'INC-7',
  awareness: { at: '2026-11-14T04:44:00.000Z', source: 'created' as const },
};

describe('createClient', () => {
  it('returns the parsed envelope for a valid response', async () => {
    const platform = createFakePlatform({
      handlers: { 'v1.incident.getSummary': () => ({ ok: true, data: SUMMARY }) },
    });
    await expect(createClient(platform).invoke('v1.incident.getSummary', {})).resolves.toEqual({
      ok: true,
      data: SUMMARY,
    });
  });

  it('passes backend errors through unchanged', async () => {
    const error = {
      code: 'NOT_FOUND',
      message: 'Gone',
      retryable: false,
      requestId: 'r9',
    } as const;
    const platform = createFakePlatform({
      handlers: { 'v1.incident.getSummary': () => ({ ok: false, error }) },
    });
    await expect(createClient(platform).invoke('v1.incident.getSummary', {})).resolves.toEqual({
      ok: false,
      error,
    });
  });

  it('turns a response that breaks the contract into INTERNAL', async () => {
    const platform: Platform = {
      ...createFakePlatform(),
      invoke: () => Promise.resolve({ ok: true, data: { issueKey: 42 } }),
    };
    await expect(
      createClient(platform).invoke('v1.incident.getSummary', {}),
    ).resolves.toMatchObject({
      ok: false,
      error: { code: 'INTERNAL', retryable: true, requestId: CLIENT_REQUEST_ID },
    });
  });

  it('turns a failed bridge call into a retryable UPSTREAM_UNAVAILABLE', async () => {
    const platform: Platform = {
      ...createFakePlatform(),
      invoke: () => Promise.reject(new Error('offline')),
    };
    await expect(
      createClient(platform).invoke('v1.incident.getSummary', {}),
    ).resolves.toMatchObject({
      ok: false,
      error: { code: 'UPSTREAM_UNAVAILABLE', retryable: true },
    });
  });
});
