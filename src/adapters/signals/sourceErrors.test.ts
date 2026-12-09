import { describe, expect, it } from 'vitest';
import {
  AppError,
  ConsentRequired,
  NotFoundError,
  PermissionError,
  RateLimited,
  UpstreamUnavailable,
} from '../../platform/errors';
import { SOURCE_REASONS, unavailable } from './sourceErrors';

describe('unavailable', () => {
  // Not available here: no access or consent granted, product not connected, feature off. Failed: try again.
  it.each([
    ['a permission error', new PermissionError(), SOURCE_REASONS.permission, 'not_on_site'],
    [
      'a scope the person has not allowed yet',
      new ConsentRequired(),
      SOURCE_REASONS.consent,
      'not_on_site',
    ],
    ['a not-found error', new NotFoundError(), SOURCE_REASONS.notConnected, 'not_on_site'],
    [
      'another error with the NOT_FOUND code',
      new AppError('NOT_FOUND', 'gone', false),
      SOURCE_REASONS.notConnected,
      'not_on_site',
    ],
    [
      'a request the source refuses for good (400)',
      new UpstreamUnavailable(undefined, { retryable: false, status: 400 }),
      SOURCE_REASONS.notConnected,
      'not_on_site',
    ],
    ['an upstream failure', new UpstreamUnavailable(), SOURCE_REASONS.unreachable, 'failed'],
    [
      'a server error',
      new UpstreamUnavailable(undefined, { retryable: true, status: 503 }),
      SOURCE_REASONS.unreachable,
      'failed',
    ],
    [
      'an answer Clockwork could not read',
      new UpstreamUnavailable(undefined, { retryable: false }),
      SOURCE_REASONS.unreachable,
      'failed',
    ],
    ['a rate limit', new RateLimited(), SOURCE_REASONS.unreachable, 'failed'],
    ['an unexpected error', new Error('boom'), SOURCE_REASONS.unreachable, 'failed'],
    ['a thrown value that is not an error', 'boom', SOURCE_REASONS.unreachable, 'failed'],
  ])('answers every source with the reason and cause %s gives', (_name, error, reason, cause) => {
    expect(unavailable(['pull_request', 'deployment'], error)).toEqual([
      { source: 'pull_request', status: 'unavailable', reason, cause },
      { source: 'deployment', status: 'unavailable', reason, cause },
    ]);
  });

  it('answers nothing for no sources', () => {
    expect(unavailable([], new Error('boom'))).toEqual([]);
  });
});
