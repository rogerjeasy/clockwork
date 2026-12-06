# API and security standards

## What "the API" is on Forge

Clockwork has no public HTTP endpoint. These are its callable surfaces:

| Surface                                                                   | Caller                                              | Identity comes from                            |
| ------------------------------------------------------------------------- | --------------------------------------------------- | ---------------------------------------------- |
| Resolvers (`invoke()` from Custom UI)                                     | Signed-in Jira user                                 | Forge invocation context (`context.accountId`) |
| Rovo actions, MCP tools                                                   | Rovo agent or external MCP client acting for a user | Forge invocation context                       |
| Product triggers, scheduled triggers, queue consumers, workflow validator | The platform                                        | No user; app identity                          |

Adding a `webtrigger` or any `external` egress needs a new ADR first (ADR-3, zero egress).

## Versioned contracts

- Every callable is named `v1.<area>.<action>`, for example `v1.clocks.listForIssue`. Its request and response schemas are zod schemas in `shared/src/contracts/v1/<area>.ts`, imported by both UI and backend.
- Within a version, changes are additive only: new optional fields. Readers are tolerant and drop fields they do not know, so adding a field never breaks a caller. A new value in an output enum is not additive, because an older reader rejects it; it is a breaking change. A breaking change gets a new `v2.*` key and schema, and `v1` stays until nothing calls it. UI and backend deploy together on Forge, so versioning mostly protects Rovo and MCP clients and stored data; it applies to every surface anyway so there is one rule.
- Rovo action and MCP tool input schemas are generated from the same zod schemas, never copied by hand.
- Every response uses one envelope: `{ ok: true, data }` or `{ ok: false, error: { code, message, retryable, requestId } }`. `code` comes from the error taxonomy. `message` is safe to show a user. Responses never contain stack traces, SQL or upstream response bodies.

## One handler wrapper for every surface

Every handler is built with `defineHandler`, which runs these steps in order:

1. Assign a `requestId` and start a timer.
2. Authenticate: require `context.accountId`, except for handlers declared as system kinds (triggers, consumers).
3. Validate input with a strict zod schema that rejects unknown keys and caps string and array sizes.
4. Take scope from the context, not the payload. The issue and project come from `context.extension`. If the payload names another resource, check the caller can see it with `asUser()` before using it.
5. Authorize: check the required capability (the role matrix in `DESIGN.md` §4) on the server, using the role service (Jira project roles and groups, cached for 5 minutes). Hiding a button in the UI is never the control.
6. Call one service.
7. Validate the output against the response schema, in every environment; a service result that breaks its contract becomes `INTERNAL` instead of reaching the caller.
8. Map errors to the envelope and write one structured log line.

A handler that bypasses `defineHandler` fails review.

## Identity and scopes

- Use `api.asUser()` by default. Use `api.asApp()` only for the operations listed in `ARCHITECTURE.md` §15, each behind an explicit permission check and a comment naming the row it relies on.
- Keep scopes minimal. Every scope in `manifest.yml` has a comment naming the API that needs it. Adding a scope means redeploy, then `forge install --upgrade`.

## Mutations and legal actions

- Every mutating call carries an idempotency key, checked before any business rule. A repeat with the same content on the same issue answers with the current result; the same key with other content, or on another issue, is refused. Consumers deduplicate by `requestId` in KVS.
- Legal actions (confirm classification, approve, record submission, pause or extend a clock) bind to a content hash and are written as their evidence event in a single statement (ADR-20; Forge SQL has no transactions). The server sets their time; a client never supplies a legal anchor. The one exception is a submission's time (ADR-22): the notice is filed with the regulator before it is recorded, so the caller states when it was sent, the server refuses a time in the future (beyond two minutes of skew) or before awareness or the report it follows, and it stores its own time beside it.

## Untrusted input and the LLM

- Incident text, comments, Confluence content and graph data are untrusted input.
- The LLM gets read-only tools and a strict output schema. Its output is validated and shown as a proposal, and it never changes state on its own.
- A per-installation daily LLM budget is kept in KVS.

## Resilience

- Adapters retry 429 and 5xx responses with exponential backoff and jitter, honour `Retry-After`, cap the number of attempts, then raise `RateLimited` or `UpstreamUnavailable`.
- Resolvers never call the LLM or the Teamwork Graph synchronously. They enqueue the work and return (`ARCHITECTURE.md` §4). The one exception is the awareness review (ADR-44), which reads its signs as the user, in parallel, within a 4-second budget, and reports a slow source as unavailable.
