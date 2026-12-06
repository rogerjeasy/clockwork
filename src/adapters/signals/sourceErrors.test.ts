import { describe, expect, it } from 'vitest';
import {
  AppError,
  NotFoundError,
  PermissionError,
  UpstreamUnavailable,
} from '../../platform/errors';
import { SOURCE_REASONS, unavailable } from './sourceErrors';

describe('unavailable', () => {
  it.each([
    ['a permission error', new PermissionError(), SOURCE_REASONS.permission],
    ['a not-found error', new NotFoundError(), SOURCE_REASONS.notConnected],
    [
      'another error with the NOT_FOUND code',
      new AppError('NOT_FOUND', 'gone', false),
      SOURCE_REASONS.notConnected,
    ],
    ['an upstream failure', new UpstreamUnavailable(), SOURCE_REASONS.unreachable],
    ['an unexpected error', new Error('boom'), SOURCE_REASONS.unreachable],
    ['a thrown value that is not an error', 'boom', SOURCE_REASONS.unreachable],
  ])('answers every source with the reason %s gives', (_name, error, reason) => {
    expect(unavailable(['pull_request', 'deployment'], error)).toEqual([
      { source: 'pull_request', status: 'unavailable', reason },
      { source: 'deployment', status: 'unavailable', reason },
    ]);
  });

  it('answers nothing for no sources', () => {
    expect(unavailable([], new Error('boom'))).toEqual([]);
  });
});
