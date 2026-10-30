// The evidence log is append-only and hash-chained per incident (ARCHITECTURE.md
// §11), so any edit, removal or reordering is detectable offline from an exported
// pack. The hash function is injected to keep the domain free of I/O and Node APIs.

/** SHA-256 of a string, as lower-case hex. */
export type Hasher = (input: string) => string;

/** The `prev_hash` of the first event in every chain. */
export const GENESIS_HASH = '0'.repeat(64);

/** What a caller supplies; sequence and hashes are derived. */
export interface EvidenceDraft {
  readonly issueKey: string;
  readonly type: string;
  readonly payload: Readonly<Record<string, unknown>>;
  /** An Atlassian account id, or `system`. */
  readonly actor: string;
  readonly at: string;
}

export interface EvidenceEvent extends EvidenceDraft {
  readonly seq: number;
  readonly prevHash: string;
  readonly hash: string;
}

export type ChainVerdict =
  | { readonly valid: true }
  | {
      readonly valid: false;
      readonly brokenAt: number;
      readonly reason: 'sequence_gap' | 'broken_link' | 'hash_mismatch';
    };

/**
 * JSON with keys sorted at every depth and no whitespace, so the same content
 * always produces the same bytes. Values JSON would silently change (undefined,
 * NaN, Infinity) are refused rather than hashed.
 */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') {
    return JSON.stringify(value);
  }
  if (typeof value === 'number' && Number.isFinite(value)) return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .toSorted(([a], [b]) => (a < b ? -1 : 1))
      .map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`);
    return `{${entries.join(',')}}`;
  }
  throw new TypeError(`Evidence cannot hold a value of type ${typeof value}`);
}

// The hashed field names are part of the export format: auditors recompute
// them, so they never change within a schema version.
function hashOf(event: Omit<EvidenceEvent, 'hash'>, sha256: Hasher): string {
  return sha256(
    canonicalJson({
      seq: event.seq,
      issue_key: event.issueKey,
      type: event.type,
      payload: event.payload,
      actor: event.actor,
      at: event.at,
      prev_hash: event.prevHash,
    }),
  );
}

/** The next event of a chain, given its current last event (null for a new chain). */
export function nextEvent(
  last: Pick<EvidenceEvent, 'seq' | 'hash'> | null,
  draft: EvidenceDraft,
  sha256: Hasher,
): EvidenceEvent {
  const unhashed = {
    ...draft,
    seq: (last?.seq ?? 0) + 1,
    prevHash: last?.hash ?? GENESIS_HASH,
  };
  return { ...unhashed, hash: hashOf(unhashed, sha256) };
}

/** Recomputes a chain, ordered by `seq`, and reports the first event that breaks it. */
export function verifyChain(events: readonly EvidenceEvent[], sha256: Hasher): ChainVerdict {
  let previousHash = GENESIS_HASH;
  for (const [index, event] of events.entries()) {
    if (event.seq !== index + 1)
      return { valid: false, brokenAt: event.seq, reason: 'sequence_gap' };
    if (event.prevHash !== previousHash) {
      return { valid: false, brokenAt: event.seq, reason: 'broken_link' };
    }
    if (hashOf(event, sha256) !== event.hash) {
      return { valid: false, brokenAt: event.seq, reason: 'hash_mismatch' };
    }
    previousHash = event.hash;
  }
  return { valid: true };
}
