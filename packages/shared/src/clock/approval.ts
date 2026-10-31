import type { BoardObligation } from '../contracts/v1/board';
import type { Role } from '../schemas';

/**
 * Where an obligation's notice stands on approval, as the board or the wall
 * carries it (F6.2 R8): its latest saved version and the required roles still
 * to approve it; null when its rule asks for no approval, or the board
 * predates approvals. The server reads the same from the evidence with
 * `approvalProgress`.
 */
export function approvalNeeds(
  obligation: Pick<BoardObligation, 'approvals' | 'approval'>,
): { readonly version: number | null; readonly missing: readonly Role[] } | null {
  const { approvals, approval } = obligation;
  if (approvals.length === 0 || !approval) return null;
  const missing = approvals.filter((role) => !approval.approved.some((a) => a.role === role));
  return { version: approval.version, missing };
}
