import type { JiraPort } from '../../ports/jira';

/**
 * Names for the people who changed a setting. A courtesy: a page reads without
 * them when Jira will not say, so a refusal is never an error.
 */
export async function peopleNamed(
  jira: Pick<JiraPort, 'getUsers'>,
  accountIds: readonly (string | null)[],
): Promise<{ accountId: string; displayName: string }[]> {
  const ids = [...new Set(accountIds.filter((id) => id !== null))];
  if (ids.length === 0) return [];
  const users = await jira.getUsers(ids).catch(() => []);
  // Jira can hide a name as an empty string; the page then names nobody rather than failing.
  return users
    .filter(({ displayName }) => displayName.trim() !== '')
    .map(({ accountId, displayName }) => ({ accountId, displayName }));
}
