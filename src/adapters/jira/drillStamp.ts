import { z } from 'zod';
import { DRILL_PROPERTY } from '../../domain/drill/scenarios';

export { DRILL_PROPERTY };

// An issue's `properties`, as Jira returns the keys a request names (IssueBean.properties).
export const issuePropertiesSchema = z.record(z.string(), z.unknown()).optional();

const stampSchema = z.object({ drillId: z.string().min(1).max(200) });

/**
 * The drill id stamped on a drill's incident as Jira created it (ADR-39), or
 * `{}` for any other issue: spread into a `JiraIssue`, so the field is absent,
 * not undefined, where there is none.
 */
export function drillStampOf(properties: Record<string, unknown> | undefined): {
  drillId?: string;
} {
  const stamp = stampSchema.safeParse(properties?.[DRILL_PROPERTY]);
  return stamp.success ? { drillId: stamp.data.drillId } : {};
}
