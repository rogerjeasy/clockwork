import type { JqlDocument } from '../domain/obligations/jql';

export type { JqlDocument };

/** Writes Clockwork's state onto an incident, where JQL can search it (ADR-46). */
export interface IssuePropertyWriter {
  /** Replaces the incident's `clockwork.state` property with this document. */
  writeState(issueId: string, document: JqlDocument): Promise<void>;
}

/**
 * The hash of the document last written to each incident, so a state that has
 * not changed is not written again. Bookkeeping only: a lost entry costs one
 * extra write.
 */
export interface JqlWriteLog {
  lastHash(issueId: string): Promise<string | null>;
  remember(issueId: string, hash: string): Promise<void>;
}
