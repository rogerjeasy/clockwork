import { vi } from 'vitest';
import type { ResponseLike } from '../adapters/http';

/** A product response with a JSON body, as Forge's requestJira returns it. */
export function jsonResponse(status: number, body: unknown): ResponseLike {
  return {
    status,
    ok: status < 300,
    headers: { get: () => null },
    json: () => Promise.resolve(body),
  };
}

/** Retry options that never wait, for adapter tests. */
export function instantRetries() {
  return {
    sleep: () => Promise.resolve(),
    random: () => 0,
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  };
}
