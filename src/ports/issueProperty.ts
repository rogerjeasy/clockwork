import type { JqlDocument } from '../domain/obligations/jql';

export type { JqlDocument };

/** Writes Clockwork's state onto an incident, where JQL can search it (ADR-48). */
export interface IssuePropertyWriter {
  /** Replaces the incident's `clockwork.state` property with this document. */
  writeState(issueId: string, document: JqlDocument): Promise<void>;
}
