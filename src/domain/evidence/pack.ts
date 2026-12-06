import { GENESIS_HASH } from './chain';
import type { RecordChange } from './changes';
import type { ChainStatus } from './report';
import type { StoredEvent, TimelineEntry } from './timeline';

// The machine-readable half of the evidence pack (F7 P2): the log exactly as
// hashed, the decision records, and a manifest of every file's digest, so an
// auditor can check the pack without Clockwork.

/** How to recompute the chain by hand; shipped in the pack as VERIFY.txt. */
export const VERIFY_TEXT = `How to verify this evidence pack

The quickest way: open verify.html in any browser and choose this folder. It runs the checks below on your own computer, sends nothing anywhere, and then lets you step through the timeline and the clocks as they stood after each event. To check by hand instead:

1. Each file listed in manifest.json has the SHA-256 digest shown there. Recompute it with any SHA-256 tool (for example "shasum -a 256 <file>") and compare.

2. evidence-log.json holds every event of the incident, oldest first. For each event, take the object without its "hash" field, that is {seq, issue_key, type, payload, actor, at, prev_hash}, and write it as canonical JSON:
   - object keys sorted at every depth, by UTF-16 code unit (for these ASCII keys, plain alphabetical order);
   - no whitespace between tokens;
   - strings as JSON writes them, with non-ASCII characters left as they are (UTF-8), not escaped as \\uXXXX;
   - numbers as JavaScript writes them (3, not 3.0).
   Its SHA-256 over the UTF-8 bytes, in lower-case hex, must equal the event's "hash".

3. The first event's "prev_hash" is the genesis hash given in the log (64 zeros). Each later event's "prev_hash" must equal the "hash" of the event before it, and "seq" must count up from 1 without a gap.

If every check holds, no event has been changed, removed or reordered since it was recorded. The last event's hash is the chain head stated in manifest.json and on every page of evidence-record.pdf.

A reference check in Python 3 (run from the unpacked folder):

    import hashlib, json
    log = json.load(open("evidence-log.json", encoding="utf-8"))
    prev = log["genesisHash"]
    for n, event in enumerate(log["events"], 1):
        stated = event.pop("hash")
        text = json.dumps(event, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
        assert event["seq"] == n and event["prev_hash"] == prev, f"broken link at {n}"
        assert hashlib.sha256(text.encode("utf-8")).hexdigest() == stated, f"altered at {n}"
        prev = stated
    print("chain intact:", len(log["events"]), "events, head", prev)
`;

/** The event log as the pack ships it: field names as hashed (ARCHITECTURE.md §11). */
export function evidenceLog(issueKey: string, events: readonly StoredEvent[]) {
  return {
    format: 'clockwork.evidence-log.v1',
    issueKey,
    algorithm: 'sha256(canonical_json({seq, issue_key, type, payload, actor, at, prev_hash}))',
    genesisHash: GENESIS_HASH,
    events: events.map((event) => ({
      seq: event.seq,
      issue_key: event.issueKey,
      type: event.type,
      payload: event.payload,
      actor: event.actor,
      at: event.at,
      prev_hash: event.prevHash,
      hash: event.hash,
    })),
  };
}

/** Every decision record, oldest first, with its rationale and basis. */
export function decisionsFile(issueKey: string, changes: readonly RecordChange[]) {
  return {
    format: 'clockwork.decisions.v1',
    issueKey,
    decisions: changes.flatMap((change) =>
      change.kind === 'decision' ? [{ ...change.decision, rationale: change.rationale }] : [],
    ),
  };
}

export interface PackFile {
  readonly path: string;
  readonly bytes: Uint8Array;
}

export interface ManifestInput {
  readonly issueKey: string;
  readonly generatedAt: string;
  /** The account the pack was exported by. */
  readonly generatedBy: string;
  readonly chain: ChainStatus;
  readonly files: readonly PackFile[];
}

/** What the pack holds, each file with its size and SHA-256. */
export function packManifest(input: ManifestInput, sha256: (bytes: Uint8Array) => string) {
  return {
    format: 'clockwork.evidence-pack.v1',
    issueKey: input.issueKey,
    generatedAt: input.generatedAt,
    generatedBy: input.generatedBy,
    chain: input.chain,
    files: input.files.map((file) => ({
      path: file.path,
      bytes: file.bytes.byteLength,
      sha256: sha256(file.bytes),
    })),
  };
}

/** The record as a reader follows it: each event in words, who acted, and its hash. */
export function timelineFile(
  issueKey: string,
  entries: readonly TimelineEntry[],
  nameOf: (accountId: string) => string,
) {
  return {
    format: 'clockwork.timeline.v1',
    issueKey,
    entries: entries.map((entry) => ({
      seq: entry.seq,
      at: entry.at,
      title: entry.title,
      by: nameOf(entry.actor ?? 'system'),
      hash: entry.hash,
    })),
  };
}
