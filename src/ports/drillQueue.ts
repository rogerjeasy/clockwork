/** Drives running drills with chained, delayed events on the `drill` queue (F10, ADR-39). */
export interface DrillQueuePort {
  /** Schedules beat `beat` of a drill, after `delaySeconds` (at most 900). */
  beat(drillId: string, beat: number, delaySeconds: number): Promise<void>;
}
