# Clockwork

Clockwork is a Forge app for Jira Service Management that works out which regulatory notifications an incident owes (DORA, NIS2, GDPR, SEC Form 8-K and eleven more regimes), for each of your legal entities, and counts each deadline down from its legally correct start. It fills each notice in the regulator's own form, requires a second person to approve it, and keeps a hash-chained evidence trail that a supervisor can verify offline. Deadlines are law, so they are code. The model never sets a clock, never classifies, never files. Rovo explains, finds and proposes words and fact values, each fact quoted from the incident and checked by the server; a person confirms. Clockwork runs entirely on Atlassian: no egress, no web trigger.

Codegeist 2026 entry, category _Apps for Specialized Industries_. Bonus prizes entered: Best Agents; Best app with Atlassian MCP.

What only Clockwork does, all in the demo:

- **One incident, every legal entity.** The same outage is evaluated for each entity in the group against 15 regimes, so DORA, NIS2, EU and UK GDPR and the SEC question sit side by side, each with its own regulator and clock.
- **Awareness forensics.** Clockwork reads the earlier signs of an incident as the user and shows which deadlines would move if awareness were earlier. A person records it.
- **Legal actions bound to hashes.** A decision is bound to the facts the person saw; an approval to the notice's exact text, and never by its author.
- **Evidence checked without trusting us.** `verify.html` recomputes every hash offline and names the first event that was changed. The chain is tamper-evident within Clockwork's store; the Confluence record and exported packs are the copies outside it to compare against.
- **The incident on one timeline.** Each entity's obligations drawn from what starts them to their deadline, with the deadlines an earlier awareness would bring forward shown beside them.

It also works where the team already works: a Jira Automation action posts the regulatory brief on every new incident, and Clockwork's state is in JQL (`clockworkState = overdue`, `clockworkNextDue < 4h`).

## Try it in 90 seconds

You need a Jira site with Jira Service Management. Confluence is optional: with it, Clockwork also keeps a Regulatory Record page per incident.

1. Install Clockwork from its [installation link](https://developer.atlassian.com/console/install/b549a9b3-54d0-4189-98a1-c650315c36f4?signature=AYABeHJXV8EdJwMxY6y2vXvAm6MAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBLTg%2F8J%2B8rX%2BzgRiSqgFNiAAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDI1lpHXTz%2BI1OY7lAQIBEIA7NW23%2BCuAe6bYc2UOFonJmp8l4AbSnduR7z%2B6CcVI6z%2Ffz2TDaqcte71XnKlr068pnWnBcU0WY%2FWuDewAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgG7emDe7Ij0eOtDNCm%2BxvzkAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMkDl9I0Sq%2BiUNuH1KAgEQgDtLajZI0z2hFtNskedd8sXxTqZZCgRE040atRUExtul9ax%2Bf%2FcitTo6VUPQDzE1SUI%2B1hdSu3ck23l3fwAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAenKu10Tvp290d474KouICIAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAxfVj%2FeCJ4jpjVNryICARCAO1ur5gtRLVLtodqPWzfpTXWz0weknDgiIJ1rZGOT0pdZW3V1OJTeSprQSZliYxWWRlL%2BwlxuE3pGorWZAgAAAAAMAAAQAAAAAAAAAAAAAAAAALh9fH153Wd%2Bf19mrgDCbiv%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADLDJZUk2Kkp0h%2F%2BAWLvUF%2Fg5VxFdBtCe%2FxqXWnY%2FMx%2BPmp8ZmE4vcay4NdamZQ4OrXgofoIB4F93jmt9rz9U%2BWp6eM%3D&product=jira&product=confluence).
2. Open Clockwork's **Setup** page: in Jira, **Apps › Clockwork › Setup** (Setup is the last item in Clockwork's sidebar).
3. If the site has no incident project, choose **Create the project** under _Incident project_. Then, under _Northwind demo_, choose **Load the demo** and wait for "Demo loaded." The first load on a new site can take several seconds while Forge SQL provisions.
4. Open the live incident it lists: **[Demo] Card authorisation failures, EU**.
5. Find Clockwork on the incident, in either place:
   - **Regulatory clocks** in the issue's right-hand details (context) area, beside Status and Assignee; or
   - the **Clockwork** button under the issue title, which opens the same board as a panel.
6. The board asks "Is this notifiable? 5 decisions start the clocks". Choose **Classify now**, choose the regime DORA and the outcome "Major ICT-related incident" for Northwind Payments Ltd, write a one-line rationale and choose **Record decision**. Clockwork answers "Decision recorded. … clocks started. First: …, due …" and the 4-hour DORA initial notification clock is running.

The 5-minute judge path and the full walkthrough, with the result to expect at each step, are in [docs/TESTING.md](docs/TESTING.md).

## What is real and what is simulated

| Simulated                                                                                                     | Real                                                                                                                                                        |
| ------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Northwind, its three legal entities, its 12 customers and its incidents are fictional.                        | The clocks: computed by the same deterministic engine for demo and real incidents, from rules transcribed from the primary texts, with citations.           |
| The LEIs (`DEMO…`) and the regulator contacts in the demo profile are made up.                                | The decisions, approvals, refusals, exports and submissions you record, each written to the hash-chained evidence log in Forge SQL.                         |
| Nothing is sent to any regulator. Clockwork has no egress; filing is by export, then recording what was sent. | The PDF and JSON notices, the evidence pack, `verify.html` and the Confluence Regulatory Record.                                                            |
| Every demo incident is labelled `clockwork-demo`, and its evidence and exports say "DEMO DATA".               | The Jira incidents, JSM organisations, internal comments and Confluence pages the demo creates on your site (Setup's **Remove demo data** takes them away). |

## Why Clockwork is different

Hash-chained evidence, drills, Rovo agents, MCP servers and multi-regime clocks all exist in other apps, including other Codegeist 2026 entries. In the public material we reviewed on 6 Dec 2026, these were not:

| Clockwork                                                                                                                              | Atlassian apps and Codegeist entries we reviewed                                              |
| -------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| One incident evaluated for several legal entities at once, across 15 regimes including DORA, NIS2, EU and UK GDPR and SEC 8-K together | No multi-entity evaluation found; scopes are DORA-only, EU-only, or privacy laws without DORA |
| A decision bound to a hash of the facts the person saw; refused if the facts changed since                                             | No binding of a decision to its facts found                                                   |
| Four-eyes approval bound to the notice's content hash; the author is refused                                                           | No approval bound to a content hash found                                                     |
| DORA notices in ITS 2025/302 field numbering; HIPAA 164.404(c), NYDFS portal fields and others in their own forms                      | Drafted or ready-to-paste texts; no field-numbered regulator forms found                      |
| Awareness forensics: earlier signs from Jira, JSM alerts, Confluence and Teamwork Graph pull requests and deployments                  | No review of signs before the ticket found                                                    |
| An evidence pack with `verify.html`, which recomputes every digest and hash offline and names the first break                          | Hash chains; no offline verifier found                                                        |

Where rivals are ahead: some draft notices with a Forge LLM (Clockwork deliberately does not), some have a Marketplace listing (Clockwork does not yet), and enterprise breach tools cover far more privacy jurisdictions. [docs/PRODUCT.md §2.2](docs/PRODUCT.md) has the full comparison.

## Architecture

```
Jira incident ──► issue panel / issue context ──► resolvers (defineHandler: zod contract, role check)
                                                     │
Rovo agent, MCP tools ──► actions (as the user) ─────┤
                                                     ▼
                         services ──► pure domain: rule engine, deadlines, drafts, evidence chain
                                                     │
                         adapters ──► Forge SQL (hash-chained event log) · Jira and JSM REST ·
                                      Confluence · Teamwork Graph · Realtime · queues
```

- **Deterministic core.** `src/domain` is pure TypeScript with 100% branch coverage. Every deadline is computed from versioned rule files in `rules/regimes`, each with golden tests in `rules/golden`.
- **The evidence log is the record.** Every legal action is one append to a SHA-256-chained table, and the board is evaluated from those events (ADR-20), so a supervisor can replay the clocks as they stood after each one.
- **Rovo and MCP call the same services as the panel**, as the asking user, and never fall back to the app's identity.

Forge modules (`manifest.yml`):

| Module                                  | What it is                                                                                                                                           |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `jira:issuePanel`                       | **Clockwork**: Clocks, Classify, Impact, Drafts and Evidence tabs on incidents                                                                       |
| `jira:issueContext`                     | **Regulatory clocks**: the same board in the issue's context area                                                                                    |
| `jira:projectPage`                      | The Clock Board for one project, with a readiness card                                                                                               |
| `jira:globalPage`                       | Obligations, Entity profile, Services and customers, Regime library, Drills, Portfolio, Setup                                                        |
| `jira:adminPage`                        | Setup (readiness, Northwind demo, Confluence record, workflow guard, rules) and Roles, as Get started                                                |
| `jira:workflowValidator`                | "Clockwork – no open regulatory obligations": refuses to close an incident that still owes a decision or notice                                      |
| `jira:entityProperty`                   | Clockwork's state in JQL: `clockworkState`, `clockworkNextDue`, `clockworkRegime`, `clockworkOpen`                                                   |
| `sql`                                   | Forge SQL: evidence log, entity profile, catalogue, settings, drills, demo job                                                                       |
| `consumer` (3 queues)                   | Confluence Regulatory Record sync, drill beats, demo load and removal                                                                                |
| `scheduledTrigger`                      | Escalation comments and the JQL state every 5 minutes; migrations hourly                                                                             |
| `rovo:agent`, 11 `action`s              | The "Clockwork" agent: eight read actions, `cw-propose-text` and `cw-propose-facts` (proposals a person accepts) and `cw-post-brief`                 |
| `automation:actionProvider`, 1 `action` | "Post the regulatory brief" (`cw-post-brief-rule`) as a Jira Automation action, with its config form in `ui-pages`: a rule briefs every new incident |
| `rovo:skill`                            | `cw-regulatory-incident-clocks`, usable by other Rovo agents                                                                                         |
| `rovo:mcp`                              | `cw-mcp`: nine tools for Claude, IDEs and other MCP clients ([mcp/skill.md](mcp/skill.md))                                                           |

No `llm` module, no custom fields, no external egress.

## Evidence

From the `npm run verify` gates on 11 Dec 2026:

- 2,977 unit tests passed; `src/domain` at 100% branch coverage.
- 173 golden deadline cases (recounted 10 Dec 2026) across the 15 clock-starting regimes, including DST, month-end, leap-day and holiday cases on the national calendars of 13 EU Member States (`npx vitest run --project backend src/domain/golden.test.ts`).
- Every regime cross-checked against its primary text on 8 Dec 2026 (UK GDPR on 10 Dec), with one rule error found and fixed: [docs/RULES-REVIEW.md](docs/RULES-REVIEW.md). This is an engineering check, not a lawyer's review.
- 1,462 Playwright checks passed: every screen at 280 to 1440 px, light and dark, with axe and overflow checks.
- `forge lint`: no issues.
- Panel initial bundle 239.3 KiB gzip against a 240 KiB budget.

## Documents

- Judge testing instructions: [docs/TESTING.md](docs/TESTING.md)
- Submission text and video script: [docs/SUBMISSION.md](docs/SUBMISSION.md)
- Product: [docs/PRODUCT.md](docs/PRODUCT.md)
- UX design: [docs/DESIGN.md](docs/DESIGN.md)
- Architecture and ADRs: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- Engineering, API and UI standards: [docs/standards/](docs/standards/)
- MCP server: [mcp/skill.md](mcp/skill.md)

## For developers

### Requirements

- Node.js 24.22.2 (`nvm use` reads `.nvmrc`; Forge CLI 16 needs at least 24.22.1)
- An Atlassian developer account, logged in with `npx forge login`

### Getting started

```sh
nvm use
npm ci
npm run hooks:install   # pre-commit: format, lint, typecheck, unit tests
npm run preview         # every surface with a fake platform at http://localhost:4173
```

### Repository layout

| Path                  | What it is                                                                                                            |
| --------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `manifest.yml`        | Forge modules, resources and scopes                                                                                   |
| `src/`                | Backend (Forge functions): `handlers` → `services` → `domain`, with `ports`, `adapters`, `composition` and `platform` |
| `rules/`              | Regime rule files, notice templates, golden deadline tests, JSON Schemas and the Northwind demo data                  |
| `packages/shared`     | Versioned contracts (`v1.*`), the response envelope, error codes and the time helpers, shared by UI and backend       |
| `packages/ui-shared`  | Platform boundary, typed client, page shell, clock kit, state components and formatting used by every surface         |
| `packages/ui-panel`   | The incident issue panel and issue context (Custom UI)                                                                |
| `packages/ui-pages`   | The project, global and admin pages (Custom UI)                                                                       |
| `packages/ui-preview` | Local preview and the Playwright responsive and accessibility matrix; never deployed                                  |
| `prompts/`            | The Rovo agent's prompt                                                                                               |
| `skills/`             | The Rovo skill (`SKILL.md`)                                                                                           |
| `mcp/`                | `skill.md`: how to connect to and use the MCP server                                                                  |
| `static/`             | Icons                                                                                                                 |
| `config/`             | Shared Vite and Vitest configuration for UI packages                                                                  |
| `scripts/`            | Bundle budget check and git hook installer                                                                            |

### Commands

| Command                    | What it does                                                                                                      |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `npm run verify`           | Every gate: format, lint, typecheck, unit tests with coverage, build, bundle budget, e2e, `forge lint`            |
| `npm run verify:ci`        | What CI runs: format, lint, typecheck, unit tests, build and budget, and a Playwright smoke run                   |
| `npm run verify:fast`      | Format, lint, typecheck, unit tests (what the pre-commit hook runs)                                               |
| `npm run test:watch`       | Vitest in watch mode                                                                                              |
| `npm run e2e`              | Playwright: every preview scenario at 360, 768, 1024 and 1440 px (pages also at 280 px), light and dark, with axe |
| `npm run manifest:actions` | Regenerates the Rovo action and MCP tool input schemas in `manifest.yml` from the zod contracts                   |
| `npm run deploy:dev`       | Build the UI and deploy to the Forge `development` environment                                                    |

Install on a site after the first deploy, and again with `--upgrade` after any scope change:

```sh
npx forge install --non-interactive --site <site>.atlassian.net --product jira --environment development
```

### How a feature is added

1. Define its contract in `packages/shared/src/contracts/v1/<area>.ts` and register it in `contracts/index.ts`.
2. Write the service test-first against port interfaces; add or extend an adapter for any new Atlassian API.
3. Expose it with `defineHandler` in `src/handlers/`, naming the capability it requires.
4. Build the screen from `@clockwork/ui-shared` (`PageShell`, `QueryBoundary`, the state components) and add its states to `packages/ui-preview/src/scenarios.tsx`.
5. `npm run verify`, then check it in Jira at the four widths.

The standards in [docs/standards/](docs/standards/) are the full rules; lint enforces the layering and design-token ones.
