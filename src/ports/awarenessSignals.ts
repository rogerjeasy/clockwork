import type { AwarenessSignal, SignalSource, SignalSourceCause } from '@clockwork/shared';

/** What every source is asked about one incident (F13). */
export interface SignalQuery {
  readonly issueId: string;
  readonly issueKey: string;
  readonly summary: string | null;
  readonly createdAt: string;
  /** The site's cloud id; sources addressed by it are unavailable without one. */
  readonly cloudId: string | null;
  /** The site's address, for links; null leaves signs without links. */
  readonly siteUrl: string | null;
  /** The affected services' names, which alerts and pages are matched on. */
  readonly serviceNames: readonly string[];
  /** The server clock. */
  readonly now: string;
}

/** One source's answer: its signs, or why it could not be read. */
export type SourceRead =
  | {
      readonly source: SignalSource;
      readonly status: 'ok';
      readonly signals: readonly AwarenessSignal[];
    }
  | {
      readonly source: SignalSource;
      readonly status: 'unavailable';
      readonly reason: string;
      /** Not available here (normal on a fresh site, or not allowed yet), or failed. */
      readonly cause: SignalSourceCause;
    };

/**
 * Reads signs from one system, as the calling user, so nobody sees a sign
 * they could not open themselves. A reader never throws: a source it cannot
 * read is answered as unavailable, and the others still count.
 */
export interface SignalReader {
  readonly sources: readonly SignalSource[];
  read(query: SignalQuery): Promise<readonly SourceRead[]>;
}
