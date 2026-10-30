/** Tells panels open on the current incident that its board changed. */
export interface BoardEventsPort {
  /**
   * Best effort: panels also poll slowly, so a failed publish is
   * logged, never raised. `by` lets the actor's own panel ignore the echo.
   */
  boardChanged(by: string): Promise<void>;
}
