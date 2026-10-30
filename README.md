# Clockwork

Regulatory notification clocks for Jira Service Management incidents. Clockwork works out which regulators an incident obliges you to notify (DORA, NIS2, GDPR, SEC 8-K and others), counts down each deadline from its legally correct start, drafts the notices and keeps a tamper-evident evidence trail. It is a Forge app that runs entirely on Atlassian: no data leaves the site.

- Product: [docs/PRODUCT.md](docs/PRODUCT.md)
- UX design: [docs/DESIGN.md](docs/DESIGN.md)
- Architecture and ADRs: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- Engineering, API and UI standards: [docs/standards/](docs/standards/)

## Requirements

- Node.js 24.22.2 (`nvm use` reads `.nvmrc`; Forge CLI 15 needs at least 24.22.1)
- An Atlassian developer account, logged in with `npx forge login`

## Getting started

```sh
nvm use
npm ci
npm run hooks:install   # pre-commit: format, lint, typecheck, unit tests
npm run preview         # every surface with a fake platform at http://localhost:4173
```

## Repository layout

| Path                  | What it is                                                                                                      |
| --------------------- | --------------------------------------------------------------------------------------------------------------- |
| `manifest.yml`        | Forge modules, resources and scopes                                                                             |
| `src/`                | Backend (Forge functions): `handlers` → `services` → `ports`, with `adapters` and `platform` at the edges       |
| `packages/shared`     | Versioned contracts (`v1.*`), the response envelope, error codes and the time helpers, shared by UI and backend |
| `packages/ui-shared`  | Platform boundary, typed client, page shell, state components and formatting used by every surface              |
| `packages/ui-panel`   | The incident issue panel (Custom UI)                                                                            |
| `packages/ui-preview` | Local preview and the Playwright responsive and accessibility matrix; never deployed                            |
| `config/`             | Shared Vite and Vitest configuration for UI packages                                                            |
| `scripts/`            | Bundle budget check and git hook installer                                                                      |

## Commands

| Command               | What it does                                                                                           |
| --------------------- | ------------------------------------------------------------------------------------------------------ |
| `npm run verify`      | Every gate: format, lint, typecheck, unit tests with coverage, build, bundle budget, e2e, `forge lint` |
| `npm run verify:ci`   | Everything in `verify` except `forge lint` (what CI runs without Forge credentials)                    |
| `npm run verify:fast` | Format, lint, typecheck, unit tests (what the pre-commit hook runs)                                    |
| `npm run test:watch`  | Vitest in watch mode                                                                                   |
| `npm run e2e`         | Playwright: every preview scenario at 360, 768, 1024 and 1440 px, light and dark, with axe             |
| `npm run deploy:dev`  | Build the UI and deploy to the Forge `development` environment                                         |

Install on a site after the first deploy, and again with `--upgrade` after any scope change:

```sh
npx forge install --non-interactive --site <site>.atlassian.net --product jira --environment development
```

## How a feature is added

1. Define its contract in `packages/shared/src/contracts/v1/<area>.ts` and register it in `contracts/index.ts`.
2. Write the service test-first against port interfaces; add or extend an adapter for any new Atlassian API.
3. Expose it with `defineHandler` in `src/handlers/`, naming the capability it requires.
4. Build the screen from `@clockwork/ui-shared` (`PageShell`, `QueryBoundary`, the state components) and add its states to `packages/ui-preview/src/scenarios.tsx`.
5. `npm run verify`, then check it in Jira at the four widths.

The standards in [docs/standards/](docs/standards/) are the full rules; lint enforces the layering and design-token ones.
