import { canonicalJson, type Hasher } from '../../domain/evidence/chain';
import { RuleError, ValidationError } from '../../platform/errors';
import type { SettingStore, SettingVersion } from '../../ports/settings';
import { withoutKey } from '../incident/appendOnce';

const KEY_REUSED =
  'This request was already used for a different change. Reload the page and try again.';
const CHANGED =
  'Someone changed this setting since you opened it. Reload the page to see their change, then make yours again.';

export interface SaveSettingDeps<T> {
  readonly store: SettingStore<T>;
  readonly sha256: Hasher;
  readonly now: () => string;
}

export interface SaveSettingRequest<T, R> {
  /** Names the change in its request hash, so one key cannot serve two kinds of change. */
  readonly action: string;
  readonly input: Readonly<Record<string, unknown>> & {
    readonly expectedVersion: number;
    readonly idempotencyKey: string;
  };
  readonly by: string;
  readonly reason: string | null;
  /** The new document, from the version the editor read; throws when a rule refuses it. */
  readonly build: (current: SettingVersion<T> | null) => Promise<T>;
  readonly answer: () => Promise<R>;
}

/**
 * One change to a site-wide setting (F1.1 P5), with the same guarantees as an
 * incident's evidence: the idempotency key is checked before any rule, so a
 * retry answers from the record; the change lands only on the version the
 * editor read, so nobody overwrites a change they never saw.
 */
export async function saveSetting<T, R>(
  deps: SaveSettingDeps<T>,
  request: SaveSettingRequest<T, R>,
): Promise<R> {
  const { input } = request;
  const requestHash = deps.sha256(canonicalJson(withoutKey(request.action, input)));
  const used = await deps.store.applied(input.idempotencyKey);
  if (used) {
    if (used.kind !== 'applied' || used.requestHash !== requestHash) {
      throw new ValidationError(KEY_REUSED);
    }
    return request.answer();
  }
  const current = await deps.store.current();
  if ((current?.version ?? 0) !== input.expectedVersion) throw new RuleError(CHANGED);
  const doc = await request.build(current);
  const outcome = await deps.store.save({
    doc,
    expectedVersion: input.expectedVersion,
    by: request.by,
    at: deps.now(),
    reason: request.reason,
    idempotencyKey: input.idempotencyKey,
    requestHash,
  });
  if (outcome.kind === 'conflict') throw new RuleError(CHANGED);
  if (outcome.kind === 'key_reused') throw new ValidationError(KEY_REUSED);
  return request.answer();
}
