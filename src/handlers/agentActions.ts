import type { AgentContractKey } from '@clockwork/shared';

/**
 * One Rovo action (F8), and, with `mcp`, one tool of the MCP server (F9); with
 * `automation`, one Jira Automation action instead (ADR-46).
 * manifest.yml declares each from this list: `npm run manifest:actions`
 * writes the action modules, and agentManifest.test.ts fails when the
 * manifest drifts from it or from the contracts' input schemas.
 */
export interface AgentAction {
  /** The action module's key, which Rovo and MCP clients see as the tool name. */
  readonly key: `cw-${string}`;
  readonly contract: AgentContractKey;
  /** The export of src/handlers/agent.ts that runs it. */
  readonly handler: string;
  /** The function module's key: Forge allows at most 23 characters. */
  readonly fn: `agent-${string}`;
  readonly name: string;
  /**
   * The read actions save, approve and file nothing, so each is GET and an
   * agent run by an automation may call it too (ADR-37). Proposing words and
   * posting the brief are CREATE, so Rovo asks the person first (ADR-45,
   * ADR-46), and so is proposing facts (ADR-49).
   */
  readonly verb: 'GET' | 'CREATE';
  /** What the model reads to decide when to call it. */
  readonly description: string;
  /** Exposed as a tool of the MCP server; the evidence pack stays inside Jira (F9). */
  readonly mcp: boolean;
  /**
   * Offered to Jira Automation rules through `automation:actionProvider`
   * instead of to the agent, with its config form (ADR-46). A rule's call
   * gets its own action, so the evidence says truly where a brief came from.
   */
  readonly automation?: true;
}

export const AGENT_ACTIONS = [
  {
    key: 'cw-list-obligations',
    contract: 'v1.agent.listObligations',
    handler: 'listObligations',
    fn: 'agent-obligations',
    name: 'List obligations',
    verb: 'GET',
    description:
      'Lists the regulatory notification obligations (DORA, NIS2, GDPR, SEC 8-K and others) of one incident, or the open ones across every incident the user can see, with each deadline, its state, owner and approvals, and the next action and who owns it.',
    mcp: true,
  },
  {
    key: 'cw-explain-regime',
    contract: 'v1.agent.explainRegime',
    handler: 'explainRegime',
    fn: 'agent-regime',
    name: 'Explain regime',
    verb: 'GET',
    description:
      'Explains a regulatory regime as Clockwork models it: whom it applies to here, who decides, its classification tests with their legal citations, each notice and its clock. With an incident key, also says where that incident stands against it.',
    mcp: true,
  },
  {
    key: 'cw-classification-status',
    contract: 'v1.agent.classificationStatus',
    handler: 'classificationStatus',
    fn: 'agent-classification',
    name: 'Classification status',
    verb: 'GET',
    description:
      'Says where an incident stands against each regime: decisions recorded and by whom, each test met, not met or unknown, the facts still missing, and what each outcome would start. Call it before answering whether an incident must be reported.',
    mcp: true,
  },
  {
    key: 'cw-impact-summary',
    contract: 'v1.agent.impactSummary',
    handler: 'impactSummary',
    fn: 'agent-impact',
    name: 'Impact summary',
    verb: 'GET',
    description:
      'Summarises what an incident touches: affected services, customers and their countries, contractual notice duties, data categories, legal entities and their regulators, and what Clockwork could not establish.',
    mcp: true,
  },
  {
    key: 'cw-what-changed',
    contract: 'v1.agent.whatChanged',
    handler: 'whatChanged',
    fn: 'agent-changes',
    name: 'What changed since filing',
    verb: 'GET',
    description:
      'Lists, field by field, what changed in a notice since the version last filed with the regulator (or, for a follow-up report, since the notice it follows), and which facts moved since the draft was saved.',
    mcp: true,
  },
  {
    key: 'cw-draft-notification',
    contract: 'v1.agent.draftNotification',
    handler: 'draftNotification',
    fn: 'agent-draft',
    name: 'Draft notification',
    verb: 'GET',
    description:
      'Shows a regulatory notice prefilled from the incident facts: each field with its value and source, the required fields still missing and where to supply them, and where to open it. Saves nothing and changes nothing.',
    mcp: true,
  },
  {
    key: 'cw-evidence-pack',
    contract: 'v1.agent.evidencePack',
    handler: 'evidencePack',
    fn: 'agent-evidence',
    name: 'Evidence pack status',
    verb: 'GET',
    description:
      "Verifies an incident's tamper-evident evidence chain now and says where the evidence pack is downloaded and where its Confluence regulatory record is. Does not build the pack.",
    mcp: false,
  },
  {
    key: 'cw-awareness-check',
    contract: 'v1.agent.awarenessCheck',
    handler: 'awarenessCheck',
    fn: 'agent-awareness',
    name: 'Awareness check',
    verb: 'GET',
    description:
      'When the organisation became aware of an incident as its clocks count it, who recorded it, the earliest earlier signs (alerts, comments, linked issues, pages, code) and the deadlines they would move. Read-only.',
    mcp: true,
  },
  {
    key: 'cw-propose-text',
    contract: 'v1.agent.proposeText',
    handler: 'proposeText',
    fn: 'agent-propose',
    name: 'Propose notice text',
    verb: 'CREATE',
    description:
      'Proposes words for one free-text notice field (proposable: true in cw-draft-notification). Records a proposal a person accepts or dismisses in the Drafts tab; changes no value, deadline or clock.',
    mcp: true,
  },
  {
    key: 'cw-propose-facts',
    contract: 'v1.agent.proposeFacts',
    handler: 'proposeFacts',
    fn: 'agent-propose-facts',
    name: 'Propose incident facts',
    verb: 'CREATE',
    description:
      'Proposes values for Classify facts (cw-classification-status facts.proposable), each with the words of the incident description or a comment that state it, copied exactly. Clockwork checks each quote and records proposals a person accepts or dismisses in the Classify tab; no fact, decision or clock changes.',
    mcp: true,
  },
  {
    key: 'cw-post-brief',
    contract: 'v1.agent.postBrief',
    handler: 'postBrief',
    fn: 'agent-brief',
    name: 'Post the regulatory brief',
    verb: 'CREATE',
    description:
      "Posts Clockwork's current obligations for an incident as an internal comment: due times, states, owners, decisions needed and the next action. Changes no clock, decision or notice.",
    // An external client never writes into a Jira incident (F9).
    mcp: false,
  },
  {
    key: 'cw-post-brief-rule',
    contract: 'v1.agent.postBrief',
    handler: 'postBriefFromRule',
    fn: 'agent-brief-rule',
    name: 'Post the regulatory brief',
    verb: 'CREATE',
    description:
      "Posts Clockwork's current obligations for the incident as an internal comment: due times, states, owners, decisions needed and the next action. Changes no clock, decision or notice.",
    mcp: false,
    automation: true,
  },
] as const satisfies readonly AgentAction[];
