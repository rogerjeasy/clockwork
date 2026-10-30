# Clockwork — working agreement

These rules and the three imported standards apply to every session and every change. They override the generic guidance that `forge create` writes (UI Kit only, vanilla JavaScript, verbose comments, puns). If a rule conflicts with `docs/ARCHITECTURE.md`, stop and ask instead of picking one silently.

@docs/standards/engineering.md
@docs/standards/api.md
@docs/standards/ui.md

## What this is

Clockwork is a Forge app for Jira Service Management. It works out which regulatory notification clocks an incident starts (DORA, NIS2, GDPR, SEC 8-K and others), counts them down, drafts the notices, and keeps a tamper-evident evidence trail. It is the Codegeist 2026 entry and is meant to be sold on the Atlassian Marketplace afterwards, so it is production code, not a demo.

Read the relevant section of `docs/PRODUCT.md`, `docs/DESIGN.md` and `docs/ARCHITECTURE.md` before building a feature. Do not work from memory of them.

## Fixed facts

- App id `ari:cloud:ecosystem::app/b549a9b3-54d0-4189-98a1-c650315c36f4`, runtime `nodejs24.x`, arm64.
- Dev site `rogerjeasy.atlassian.net` (JSM space `INC`). A second, judge-like site: `rogerjeasybavibidila.atlassian.net`.
- Free plans or no-payment trials only. Never add a payment method or start a paid plan.
- Judges install on a fresh site. Every feature must work with REST-only data and the demo seed. Teamwork Graph, Rovo and Forge LLMs are enhancements, each with a degraded mode (ADR-8).

## How every feature is built

1. Read the spec sections for the feature.
2. If the design is not settled, use `superpowers:brainstorming`, then `superpowers:writing-plans`.
3. Build test-first (`superpowers:test-driven-development`).
4. Run `npm run verify` and make it pass.
5. For UI, check the screen in real Jira at 360, 768, 1024 and 1440 px, light and dark.
6. Request review (`superpowers:requesting-code-review`), then commit when the user asks.

Never use `win-hackathon:*` skills or agents.

## Definition of done

A change is done only when all of these hold. Show the evidence; do not claim them.

- `npm run verify` passes (format, lint, typecheck, tests with coverage, build, bundle budget, e2e, `forge lint`).
- New domain and service code has tests written first. `domain/` keeps 100% branch coverage.
- Every new callable uses `defineHandler`, a `v1` contract in `shared/`, and a server-side capability check.
- Every new screen is built from `ui-shared`, has loading, empty, error, degraded and no-access states, passes the four-width overflow check and has zero axe violations.
- No duplicated schema, constant, colour or copy string that already exists elsewhere.
- Docs updated if behaviour, a contract or an ADR changed.

## Local commands

Use Node 24.22.2 (`nvm use`). The Forge CLI is a pinned dev dependency: run it as `npx forge …`.
`npm run verify` is the definition-of-done gate; `npm run verify:fast` is what the pre-commit hook runs; `npm run preview` serves every surface with a fake platform.

## Forge CLI

- Run `pwd` first; run every Forge command except `create`, `version` and `login` from the `clockwork/` root.
- Use `--non-interactive` with `deploy`, `environments` and `install`, and with no other command.
- Run `forge lint` after every `manifest.yml` change.
- Deploy with `forge deploy --non-interactive -e development` unless the user names another environment. Never use `--no-verify` unless asked. Ask before deploying to staging or production.
- Install with `forge install --non-interactive --site <site> --product jira --environment development`. Add `--upgrade` after any change to scopes, permissions or egress, and redeploy first.
- While tunnelling, code changes hot-reload. A `manifest.yml` change needs a redeploy and a tunnel restart. If the user closes a tunnel after changes, ask whether to redeploy.
- Debug with `forge logs -e development -n 100 --since 15m`.
- When a Forge command fails, show its output.
