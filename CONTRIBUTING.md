# Contributing to Clockwork

Welcome. This guide takes you from a fresh clone to your first merged change. It explains where things live, where to make each kind of change, and the rules every change follows.

Clockwork is production code that will be sold on the Atlassian Marketplace, and it computes legal deadlines. A wrong deadline can cost a customer a fine. So the bar is high, and most of it is enforced by tools rather than by memory.

## Contents

- [Before you start](#before-you-start)
- [Set up](#set-up)
- [How the code is organised](#how-the-code-is-organised)
- [Where to make a change](#where-to-make-a-change)
- [How a change is made](#how-a-change-is-made)
- [Definition of done](#definition-of-done)
- [Rules the tools enforce](#rules-the-tools-enforce)
- [Commits and pull requests](#commits-and-pull-requests)
- [Working with AI coding agents](#working-with-ai-coding-agents)
- [Getting help](#getting-help)

## Before you start

Clockwork is not open source: the source is public to read and evaluate, and all rights are reserved. If you would like to work on it, open an issue to introduce yourself and say what you would like to work on, before writing code.

Read these, in this order. Together they give you the whole picture:

1. [README.md](README.md): what Clockwork does, and the [key terms](README.md#key-terms).
2. [docs/PRODUCT.md](docs/PRODUCT.md) §1 to §4: the problem, who it is for and the product principles.
3. [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) §1 to §6: goals, runtime, repository layout and the data model. Skim the ADR list in §20, so you know which decisions exist.
4. [docs/standards/](docs/standards/): [engineering](docs/standards/engineering.md), [API](docs/standards/api.md) and [UI](docs/standards/ui.md). Every change follows them.
5. [docs/TESTING.md](docs/TESTING.md): the 5-minute path. Doing it once in real Jira is the fastest way to learn the product.

Read the section of the spec that covers a feature before you change it. The docs, not memory, are the source of truth.

## Set up

You need:

- Node.js 24.22.2. Run `nvm use`, which reads `.nvmrc`; Forge CLI 16 needs at least 24.22.1.
- For deploying only: an Atlassian developer account, logged in with `npx forge login`, and access to the Clockwork app (ask the maintainer).

```sh
git clone https://github.com/rogerjeasy/clockwork.git
cd clockwork
nvm use
npm ci
npm run hooks:install   # pre-commit runs format, lint, typecheck and unit tests
npm run preview         # every screen with a fake platform, at http://localhost:4173
```

`npm run preview` serves every surface (the issue panel and every page) in every state, against a fake platform, with no Jira site. You can build and test almost every change there. The Forge CLI is a pinned dev dependency, so always run it as `npx forge …`, from the repository root.

To try a change in real Jira, deploy to the `development` environment and install it on your own test site:

```sh
npm run deploy:dev
npx forge install --non-interactive --site <site>.atlassian.net --product jira --environment development
```

Add `--upgrade` to the install after any change to scopes, permissions or egress, and redeploy first. Never deploy to staging or production without the maintainer's agreement.

## How the code is organised

Dependencies point inward. A lint rule enforces each arrow below, so a wrong import fails `npm run lint`.

```mermaid
flowchart LR
    subgraph Backend["Backend (src/)"]
        H["handlers"] --> S["services"] --> D["domain<br/>(pure)"]
        S --> P["ports<br/>(interfaces)"]
        A["adapters"] -. implement .-> P
        C["composition"] --> S
        C --> A
        H --> C
    end
    subgraph Shared["packages/shared"]
        K["v1 contracts, envelope,<br/>error codes, time helpers"]
    end
    subgraph UI["Custom UI"]
        UP["ui-panel"] --> US["ui-shared"]
        UG["ui-pages"] --> US
        PR["ui-preview<br/>(never deployed)"] --> UP
        PR --> UG
    end
    H --> K
    US --> K
```

| Layer                           | What lives there                                                                                                      | Rule                                                                                                         |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `src/domain/`                   | The rule engine, deadlines, drafts, the evidence chain: pure functions                                                | No I/O, no `@forge/*`, no `Date.now()`, no `Math.random()`. Time and ids are passed in. 100% branch coverage |
| `src/services/`                 | One use case each, such as recording a decision                                                                       | Depends on port interfaces, never on concrete adapters                                                       |
| `src/ports/`                    | Interfaces the services need, such as `incidentStore`                                                                 | Types only                                                                                                   |
| `src/adapters/`                 | One module per external system (Jira, Confluence, Forge SQL, Realtime…)                                               | The only code that imports `@forge/api`, `@forge/sql` and the like. Validate payloads with zod at the edge   |
| `src/handlers/`                 | Resolvers, Rovo actions, MCP tools, triggers, consumers, the workflow validator                                       | Thin: parse, authorize, call one service, map the result. Always built with `defineHandler`                  |
| `src/composition/`              | Wires services to adapters, for handlers that share them                                                              | Only handlers import it                                                                                      |
| `src/platform/`                 | `defineHandler`, errors, the logger                                                                                   | Other layers may import only `errors` and `logger`                                                           |
| `packages/shared`               | Versioned contracts (`v1.*`), the response envelope, error codes, fact vocabulary, time helpers                       | Shared by UI and backend; neither imports the other                                                          |
| `packages/ui-shared`            | Every app-level component: `PageShell`, the clock kit, state components, `DataTable`, `DialogFrame`, the typed client | Surfaces compose these; they never restyle Atlaskit locally                                                  |
| `packages/ui-panel`, `ui-pages` | The issue panel and issue context; the project, global and admin pages                                                | Built from `ui-shared`, styled with ADS tokens only                                                          |
| `packages/ui-preview`           | The local preview and the Playwright matrix                                                                           | Never deployed                                                                                               |
| `rules/`                        | Regime rule files, notice templates, golden tests, JSON Schemas, the Northwind demo                                   | Data, validated by schemas and tests                                                                         |

## Where to make a change

| I want to…                                       | Change these                                                                                                                                                                                                                                                                       |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fix or change a deadline rule                    | The regime in `rules/regimes/<id>.json` (bump its `version`), and a golden case in `rules/golden/<id>.golden.json` that fails first. Cite the primary text.                                                                                                                        |
| Add a regime                                     | `rules/regimes/<id>.json`, its notice template in `rules/templates/<id>.json`, its golden file in `rules/golden/`, and register both in `src/domain/rules/builtin.ts` (or `builtinInternational.ts`). Record the primary-text check in `docs/RULES-REVIEW.md`.                     |
| Change a notice's fields                         | Its template in `rules/templates/<id>.json`                                                                                                                                                                                                                                        |
| Add a fact the rules can test                    | The fact vocabulary in `packages/shared/src/rules/` (`facts.ts`, `incidentFacts.ts`)                                                                                                                                                                                               |
| Add a callable (resolver, Rovo action, MCP tool) | A `v1` contract in `packages/shared/src/contracts/v1/<area>.ts`, registered in `contracts/registry.ts`; the service in `src/services/<area>/`, test-first; the handler in `src/handlers/` with `defineHandler` and a capability. For Rovo and MCP, run `npm run manifest:actions`. |
| Call a new Atlassian API                         | A port in `src/ports/`, an adapter in `src/adapters/<system>/` with contract tests against recorded responses in a `fixtures/` folder beside it, and a scope in `manifest.yml` with a comment naming the API                                                                       |
| Change the issue panel                           | `packages/ui-panel/src/features/<tab>/`; its copy in `packages/ui-panel/src/copy/`                                                                                                                                                                                                 |
| Change a page                                    | `packages/ui-pages/src/features/<page>/`; its copy in `packages/ui-pages/src/copy/`                                                                                                                                                                                                |
| Add or change a shared component                 | `packages/ui-shared/src/`. Search there first: extend what exists instead of adding a near-duplicate.                                                                                                                                                                              |
| Show a screen's states in the preview and tests  | `packages/ui-preview/src/scenarios.tsx`                                                                                                                                                                                                                                            |
| Change the database                              | A new numbered migration in `src/adapters/sql/migrations.ts`. Never edit one that has been applied.                                                                                                                                                                                |
| Change the Northwind demo                        | `rules/demo/northwind-*.json`                                                                                                                                                                                                                                                      |
| Change what the Rovo agent says or does          | `prompts/agent.md` and `skills/regulatory-incident-clocks/SKILL.md`; for MCP clients, `mcp/skill.md`                                                                                                                                                                               |
| Make a design decision                           | Add an ADR to [docs/ARCHITECTURE.md §20](docs/ARCHITECTURE.md#20-architecture-decision-records). If a change would contradict an ADR, raise it first instead of picking one silently.                                                                                              |

## How a change is made

1. **Read the spec** for the feature: its sections in `PRODUCT.md`, `DESIGN.md` and `ARCHITECTURE.md`.
2. **Agree the design** in the issue if it is not settled yet.
3. **Write the failing test first.** Domain and service code is test-driven. Tests are deterministic: a fake clock, no network, no real Forge calls.
4. **Make it pass**, in the smallest change that does.
5. **Run `npm run verify`** and make it pass. It runs format, lint, typecheck, unit tests with coverage, the builds, the bundle budget, the Playwright matrix and `forge lint`.
6. **For UI, check the screen in real Jira** at 360, 768, 1024 and 1440 px, in light and dark.
7. **Update the docs** if behaviour, a contract or an ADR changed.
8. **Open a pull request.**

## Definition of done

A change is done only when all of these hold. Show the evidence in the pull request; do not just claim it.

- `npm run verify` passes.
- New domain and service code has tests written first, and `src/domain` keeps 100% branch coverage.
- Every new callable uses `defineHandler`, a `v1` contract in `shared/`, and a server-side capability check.
- Every new screen is built from `ui-shared`, has loading, empty, error, degraded and no-access states, passes the four-width overflow check and has zero axe violations.
- No duplicated schema, constant, colour or copy string that already exists elsewhere.
- The docs are updated if behaviour, a contract or an ADR changed.

## Rules the tools enforce

You do not need to memorise these: the gates catch them. Knowing them saves a round trip.

- **TypeScript, strict.** No `any`, no `@ts-ignore`.
- **Layering.** The import rules in the diagram above (`no-restricted-imports` in `eslint.config.mjs`).
- **Design tokens only.** No hex or rgb values, no raw pixel spacing, no `style` props, no `zIndex`. Style with `token()`, `cssMap` and the Compiled primitives.
- **No overflow at any width.** Playwright checks every scenario at 280 to 1440 px, in light and dark: nothing may overflow the viewport, and no button, tab or link may clip its own label.
- **Accessibility.** Zero axe violations in every scenario.
- **Bundle budget.** The panel's initial JavaScript must stay under its budget (`npm run size`).
- **Contracts.** Every response is validated against its schema in every environment.

Some rules no tool can check, and review does: deadlines never come from a model (ADR-4), legal actions are bound to a content hash, the server sets legal times, and a mutation carries an idempotency key. The [API standard](docs/standards/api.md) explains each.

## Commits and pull requests

- Use [Conventional Commits](https://www.conventionalcommits.org/): `feat:`, `fix:`, `refactor:`, `test:`, `docs:`, `chore:`. Make one logical change per commit, and say why in the body.
- Never add a `Co-Authored-By` trailer or a "Generated with" line.
- Never commit `.env`, tokens or site credentials, or anything in `docs/superpowers/` (it is gitignored, and the pre-commit hook refuses it).
- CI ([verify.yml](.github/workflows/verify.yml)) runs on every pull request: format, lint, typecheck, unit tests, build and budget, and a Playwright smoke run. Run the full `npm run verify` locally before you push.

## Working with AI coding agents

Clockwork was built with AI coding agents under the same rules as people. If you use one:

- [AGENTS.md](AGENTS.md) points an agent at the working agreement, [CLAUDE.md](CLAUDE.md), which imports the three standards.
- CLAUDE.md overrides the generic guidance that `forge create` writes: Clockwork uses Custom UI with Atlaskit and TypeScript, not UI Kit and plain JavaScript.
- The agent's work meets the same definition of done, with the same evidence.

## Getting help

- Questions about the code or a change you want to make: open an issue in this repository.
- Problems using Clockwork on a Jira site: the [support page](https://rogerjeasy.github.io/clockwork-support/) and its [issue tracker](https://github.com/rogerjeasy/clockwork-support/issues).
- Something that looks like a security problem: do not describe it in a public issue. Open an issue asking for a private contact, and the maintainer will reach you.
