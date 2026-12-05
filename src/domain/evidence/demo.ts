import type { DemoMark, RecordChange } from './changes';

/**
 * The demo mark of an incident the demo seed created (F12, ADR-38), or null
 * for a real incident. Read from the chain, never from a Jira label, which
 * anyone may add or take off.
 */
export function demoMarkOf(
  events: readonly { readonly change: RecordChange | null }[],
): DemoMark | null {
  for (const { change } of events) {
    if (change?.kind === 'demo_marked') return change.demo;
  }
  return null;
}
