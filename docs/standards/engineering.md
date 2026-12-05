# Engineering standards

## Language and tooling

- TypeScript with `strict`, `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes` in every package (backend, shared, rules, ui-*). No `any`; use `unknown` and narrow at boundaries. No `@ts-ignore`. `@ts-expect-error` is allowed only in tests, with a reason.
- ESM on Node 24.22 (`.nvmrc`). npm workspaces with one lockfile at the root. Vite for UI builds, vitest for tests, ESLint (`typescript-eslint` strict-type-checked) and Prettier. TypeScript stays on 6.0 until `typescript-eslint` supports 7.
- Stable releases only. The scaffold pins `-next` prereleases of `@forge/*`; replace them with the latest stable versions. Pin exact versions (`save-exact=true`).
- Add a dependency only when it replaces a meaningful amount of code and nothing in the platform or Atlaskit already does the job. Licences: MIT, Apache-2.0, BSD or ISC.

## Layering (enforced by lint rules, not by convention)

Dependencies point inward: handlers → services → domain. Adapters implement ports that services define. `eslint.config.mjs` enforces every rule below with `no-restricted-imports`; `platform/errors` and `platform/logger` are the only parts of `platform/` other layers may import.

- `domain/` is pure. No I/O, no `@forge/*`, no `Date.now()`, no `Math.random()`. Time and ids are passed in. Keep 100% branch coverage.
- `services/` run one use case each. They depend on port interfaces, never on concrete adapters.
- `adapters/` hold one module per external system and are the only code that imports `@forge/api`, `@forge/sql`, `@forge/kvs`, `@forge/llm` or `@forge/realtime`. They convert external payloads to domain types at the edge and validate them with zod.
- Handlers (resolvers, Rovo actions, MCP tools, triggers, consumers, validators) are thin: parse, authorize, call one service, map the result. No business logic. A handler never imports another handler; services two surfaces share are built in `composition/`, which only handlers import.
- `shared/` holds the contracts and types that both UI and backend use. UI code never imports backend code, and backend code never imports UI code.

## DRY and reuse, without premature abstraction

- Each concept has one source of truth. Schemas are defined once in `shared/` with zod, and TypeScript types are inferred from them. Rule facts are defined once in the fact vocabulary. Copy lives in one catalogue per package. Clock-state colours, icons and labels live in one map in `ui-shared`.
- Before writing a helper, component or type, search `shared/`, `ui-shared/`, `domain/` and `adapters/` for one that exists. Extend it instead of adding a near-duplicate.
- Extract shared code when the second real duplicate appears and both copies would change for the same reason. Leave coincidental similarity alone.
- Prefer composition and small pure functions. Inject dependencies through factory or constructor arguments; no DI container.

## Code shape

- Aim for files under about 300 lines and functions under about 40. Split when a file or function grows past that.
- Name things in the domain's words: incident, regime, obligation, clock, anchor, decision record, evidence event (glossary: `ARCHITECTURE.md` §6–7).
- Comments explain why: the regulatory source, a Forge platform quirk, a non-obvious trade-off. Do not narrate what the code does. Exported functions in `domain/`, `services/` and `shared/` get TSDoc.
- No dead code, no commented-out code, and no TODO without a reference to a plan item.
- Data is immutable by default (`readonly`, `as const`).

## Errors, logging and configuration

- Use the error taxonomy from `ARCHITECTURE.md` §18: `ConfigError`, `PermissionError`, `ValidationError`, `NotFoundError`, `UpstreamUnavailable`, `RateLimited`, `RuleError`, `IntegrityError`. Throw typed errors and map them once, at the handler edge. `src/platform/errors.ts` defines a class only for codes something throws today; add the class with the first feature that needs it.
- Log through one structured logger with the fields `level, component, requestId, issueKey, durationMs, outcome`. Never log incident text, draft content, personal data or tokens.
- Model ids, thresholds and feature flags live in one typed config module backed by KVS. No magic values in code.

## Time and correctness

- Instants cross boundaries as UTC ISO-8601 strings. Luxon is the one time-zone library; `@clockwork/shared/time` wraps it and is the only code that imports it.
- Deadlines are deterministic, and no LLM is involved in computing them (ADR-4). Every regime or calendar change ships with golden tests, including DST, month-end and holiday cases.

## Data

- Forge SQL schema changes go only through numbered migrations. Never edit a migration that has been applied.
- Stored records carry a `schemaVersion`. Regimes carry a `version`, and obligations keep the `regime_version` they were created with.
- Every mutation is idempotent (request id or idempotency key), because async events are delivered at least once.

## Testing

- Write the failing test first for domain and service code.
- Use vitest unit tests for `domain/` and `services/`; contract tests for adapters against recorded responses in a `fixtures/` folder beside the adapter; golden tests per regime; Testing Library tests for `ui-shared` components; and Playwright for the responsive and accessibility checks.
- Tests are deterministic: fake clock, no network, no real Forge calls.
- `npm run verify` runs format, lint, typecheck, tests with coverage thresholds, builds, the bundle budget, the Playwright matrix and `forge lint`. It must pass before any commit or any claim that work is done, and its output is shown as evidence.

## Git

- Conventional Commits (`feat:`, `fix:`, `refactor:`, `test:`, `docs:`, `chore:`), one logical change per commit. Commit only when the user asks. Never commit `docs/superpowers/` (gitignored; the pre-commit hook also refuses it).
- Never add a `Co-Authored-By` trailer or a "Generated with" line (global rule).
- Never commit `.env`, tokens or site credentials.
