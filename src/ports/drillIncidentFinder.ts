import type { DrillIssue } from './drillStore';

/**
 * Finds the incident Jira created for a drill by the stamp it was created with
 * (ADR-39), so a start whose answer was lost adopts that incident instead of
 * creating a second one. Implementations act as the app.
 */
export interface DrillIncidentFinder {
  /** The drill's incident in the project, or null when Jira has none. */
  find(projectKey: string, drillId: string): Promise<DrillIssue | null>;
}
