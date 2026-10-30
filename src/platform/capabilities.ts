/** Who is calling, as established by the Forge invocation context. */
export interface Caller {
  readonly accountId: string;
}

/**
 * Every action a caller can be allowed to take (the matrix in DESIGN.md §4).
 * Each callable names exactly one.
 */
export type Capability = 'incident.view';

export type Policy = (caller: Caller, scope: unknown) => Promise<boolean>;

export interface Authorizer {
  can(capability: Capability, caller: Caller, scope: unknown): Promise<boolean>;
}

/** An authorizer that requires a policy for every capability, checked at compile time. */
export function createAuthorizer(policies: Record<Capability, Policy>): Authorizer {
  return { can: (capability, caller, scope) => policies[capability](caller, scope) };
}
