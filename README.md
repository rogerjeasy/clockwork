<div align="center">

# Clockwork

**Regulatory notification clocks for Jira Service Management**

Regulators start the clock when you became aware, not when you opened the ticket.<br>
Clockwork tells every incident which notifications it owes, for which legal entity, to which regulator and by when.<br>
It drafts each notice in the regulator's own form and keeps evidence that a supervisor can check without trusting us.

[![verify](https://github.com/rogerjeasy/clockwork/actions/workflows/verify.yml/badge.svg)](https://github.com/rogerjeasy/clockwork/actions/workflows/verify.yml)
[![release](https://img.shields.io/github/v/release/rogerjeasy/clockwork?label=release)](https://github.com/rogerjeasy/clockwork/releases/latest)
![Atlassian Forge](https://img.shields.io/badge/Atlassian-Forge-0052CC)
![Codegeist 2026](https://img.shields.io/badge/Codegeist-2026-6554C0)

[**Install**](https://rogerjeasy.github.io/clockwork-support/install/) ·
[Try it in 5 minutes](#try-it-in-5-minutes) ·
[How it works](#how-it-works) ·
[Architecture](#how-it-is-built) ·
[Docs](#documentation-map) ·
[Contributing](CONTRIBUTING.md) ·
[Support](https://rogerjeasy.github.io/clockwork-support/)

<img src="docs/images/05-decision-clock-starts.jpg" alt="Clockwork in a Jira incident: a person has recorded the DORA decision, and the 4-hour initial notification clock is running with 3h 59m left" width="900">

</div>

## Contents

- [Start here](#start-here)
- [The problem](#the-problem)
- [How it works](#how-it-works)
- [What only Clockwork does](#what-only-clockwork-does)
- [Code computes, AI proposes, people decide](#code-computes-ai-proposes-people-decide)
- [Try it in 5 minutes](#try-it-in-5-minutes)
- [What is real and what is simulated](#what-is-real-and-what-is-simulated)
- [Regimes covered](#regimes-covered)
- [How it compares](#how-it-compares)
- [How it is built](#how-it-is-built)
- [Quality evidence](#quality-evidence)
- [Developer quick start](#developer-quick-start)
- [Documentation map](#documentation-map)
- [Key terms](#key-terms)
- [Status and what's next](#status-and-whats-next)
- [Codegeist 2026](#codegeist-2026)
- [Support, privacy and licence](#support-privacy-and-licence)

## Start here

| You are…                                        | Start with                                                                          | Then read                                                                                                              |
| ----------------------------------------------- | ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| A judge or evaluator                            | [Try it in 5 minutes](#try-it-in-5-minutes)                                         | [docs/TESTING.md](docs/TESTING.md): the 5-minute path and the full walkthrough, with the result to expect at each step |
| Weighing Clockwork for your company             | [The problem](#the-problem) and [What is real](#what-is-real-and-what-is-simulated) | [docs/PRODUCT.md](docs/PRODUCT.md): who it is for, every feature and the market comparison                             |
| A developer joining the project                 | [CONTRIBUTING.md](CONTRIBUTING.md)                                                  | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [docs/standards/](docs/standards/)                                    |
| Connecting Claude, an IDE or another MCP client | [mcp/skill.md](mcp/skill.md)                                                        | [docs/TESTING.md §O](docs/TESTING.md#o-the-mcp-server)                                                                 |
| An AI coding agent                              | [AGENTS.md](AGENTS.md), then [CLAUDE.md](CLAUDE.md)                                 | The three standards that CLAUDE.md imports                                                                             |

## The problem

One outage can start several legal clocks at once, each with its own trigger, start time, regulator and form:

| Law                                        | What is owed                                         | Deadline                                                                          |
| ------------------------------------------ | ---------------------------------------------------- | --------------------------------------------------------------------------------- |
| DORA (EU financial firms)                  | Initial notification of a major ICT-related incident | 4 hours from classifying it as major, and never more than 24 hours from awareness |
| NIS2 (EU essential and important entities) | Early warning of a significant incident              | 24 hours from awareness                                                           |
| GDPR and UK GDPR                           | Personal data breach notification                    | 72 hours from awareness                                                           |
| SEC Form 8-K Item 1.05                     | Disclosure of a material cybersecurity incident      | 4 business days from determining it is material                                   |

The people on the incident bridge work in Jira Service Management. The person who knows these clocks is in Legal or Compliance, often asleep, with a spreadsheet. When the supervisor later asks _"when did you become aware, when did you classify it as major, and why?"_, the answer is rebuilt from chat logs.

Late notification is fined. On 14 July 2026, Austria's FMA [announced a EUR 42,000 penalty](https://www.fma.gv.at/en/announcement-fma-imposes-sanction-on-western-union-international-bank-gmbh-for-breaches-of-dora-notification-obligations/) for DORA incident reports filed late. [docs/PRODUCT.md §2](docs/PRODUCT.md) has the full problem statement and sources.

## How it works

Clockwork puts the clocks inside the incident. Each clock is started by a decision a person records, and every step lands in a tamper-evident log:

```mermaid
flowchart LR
    A["Earlier signs<br/>alerts, comments, linked work,<br/>Confluence, deployments"] --> B["Awareness<br/>recorded by a person"]
    B --> C["Classify<br/>the rules assess,<br/>a person decides"]
    C --> D["Clocks start<br/>deadlines computed by code"]
    D --> E["Draft<br/>in the regulator's own form"]
    E --> F["Approve<br/>by a second person"]
    F --> G["Export and record<br/>the submission"]
    G -->|"starts the next report's clock"| D
    B & C & F & G -.-> H[("Hash-chained<br/>evidence log")]
    H -.-> I["verify.html<br/>checks it offline"]
```

<table>
  <tr>
    <td width="50%"><img src="docs/images/03-one-outage-five-regulators.jpg" alt="One outage: 2 critical services, 12 customer organisations, 3 legal entities and 5 regulators"><br><b>One outage, every regulator.</b> 3 legal entities and 5 regulators, each fact with its source.</td>
    <td width="50%"><img src="docs/images/02-review-awareness.jpg" alt="Review awareness lists every earlier sign and each deadline that would move"><br><b>When did you know?</b> Every earlier sign, and each deadline that would move. Nothing moves until a person records it.</td>
  </tr>
  <tr>
    <td><img src="docs/images/04-mcp-proposal-quote.jpg" alt="Claude over MCP proposes a fact value, quoting the incident word for word"><br><b>AI proposes, with quotes it cannot fake.</b> The server finds every quote in the incident, or refuses the proposal.</td>
    <td><img src="docs/images/06-legal-approver.jpg" alt="The Legal Approver approves version 3 of the notice, bound to its content hash"><br><b>Four-eyes.</b> The notice's author cannot approve it. The approval is bound to the notice's content hash.</td>
  </tr>
  <tr>
    <td><img src="docs/images/07-mcp-same-answer.jpg" alt="Claude Code over MCP answers which notification is owed next"><br><b>The same answer over MCP.</b> Claude Code names the next deadline to the minute, as the asking user.</td>
    <td><img src="docs/images/09-tamper-detected.jpg" alt="verify.html reports Chain broken at event 6 after one character was changed"><br><b>Evidence checked without trusting us.</b> Change one character, and <code>verify.html</code> names the event.</td>
  </tr>
</table>

## What only Clockwork does

Hash chains, Rovo agents and DORA clocks exist in other apps. These are in no other app we reviewed, and each is in the demo:

- **One incident, every legal entity.** The same outage is evaluated for each entity in the group against 15 regimes. DORA, NIS2, EU and UK GDPR and the SEC question sit side by side, each with its own regulator and clock.
- **Awareness forensics.** Most clocks run from awareness. Clockwork reads the earlier signs of an incident as the user, and shows which deadlines would move if awareness were earlier. A person records it.
- **Legal actions bound to hashes.** A decision is bound to a hash of the facts the person saw, and is refused if those facts changed. An approval is bound to the notice's exact text, and is refused to its author.
- **Evidence a supervisor checks without trusting us.** The evidence pack carries `verify.html`, which recomputes every hash offline, names the first event that was changed and replays the clocks as they stood after each event.
- **Recurring DORA incidents.** Incidents that are not major alone, but share an apparent root cause within six months, are assessed together, as CDR (EU) 2024/1772 Art. 8(2) requires.

It also works where the team already works. A Jira Automation action posts the regulatory brief on every new incident, and Clockwork's state is in JQL (`clockworkState = overdue`, `clockworkNextDue < 4h`).

## Code computes, AI proposes, people decide

Deadlines are law, so they are code. A deadline computed by a model is a deadline nobody can defend to a supervisor.

| Step                           | Code (deterministic rules)             | Rovo agent or MCP client                       | A person                         |
| ------------------------------ | -------------------------------------- | ---------------------------------------------- | -------------------------------- |
| Compute every deadline         | **Does it**, from versioned rule files | Never                                          | Can pause or extend, with reason |
| Assess a regime's legal tests  | **Does it**, with citations            | Explains the result                            | Reads it                         |
| Fill in facts                  | Fills what Jira already knows          | Proposes values, each quoted from the incident | **Accepts or dismisses**         |
| Classify (is this notifiable?) | Never                                  | Never                                          | **Decides**                      |
| Draft the notice               | Fills the regulator's form             | Proposes words for free-text fields            | **Edits and accepts**            |
| Approve and file               | Refuses the author's own approval      | Never: no tool can approve or file             | **A second person approves**     |

Clockwork calls no Forge LLM. The Rovo agent uses the customer's own Rovo, and the agent and the MCP tools run as the asking user, never as the app.

## Try it in 5 minutes

You need a Jira site with Jira Service Management. Confluence is optional: with it, Clockwork also keeps a Regulatory Record page for each incident.

1. **Install** Clockwork from its [installation link](https://rogerjeasy.github.io/clockwork-support/install/).
2. Open Clockwork's **Setup** page: in Jira, **Apps › Clockwork › Setup** (Setup is the last item in Clockwork's sidebar).
3. If the site has no incident project, choose **Create the project** under _Incident project_. Then, under _Northwind demo_, choose **Load the demo** and wait for "Demo loaded." The first load on a new site can take several seconds while Forge SQL provisions.
4. Open the live incident it lists: **[Demo] Card authorisation failures, EU**.
5. Find Clockwork on the incident, in either place:
   - **Regulatory clocks** in the issue's right-hand details (context) area, beside Status and Assignee; or
   - the **Clockwork** button under the issue title, which opens the same board as a panel.
6. The board asks "Is this notifiable? 5 decisions start the clocks". Choose **Classify now**, choose the regime DORA and the outcome "Major ICT-related incident" for Northwind Payments Ltd, write a one-line rationale and choose **Record decision**. Clockwork answers "Decision recorded. … clocks started. First: …, due …", and the 4-hour DORA initial notification clock is running.

Next: the four-eyes refusal, the export, the next clock starting and the tamper check are in the [5-minute path](docs/TESTING.md#the-5-minute-path). The [full walkthrough](docs/TESTING.md) covers every feature, with a troubleshooting section at the end.

## What is real and what is simulated

| Simulated                                                                                                     | Real                                                                                                                                                        |
| ------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Northwind, its three legal entities, its 12 customers and its incidents are fictional.                        | The clocks: computed by the same deterministic engine for demo and real incidents, from rules transcribed from the primary texts, with citations.           |
| The LEIs (`DEMO…`) and the regulator contacts in the demo profile are made up.                                | The decisions, approvals, refusals, exports and submissions you record, each written to the hash-chained evidence log in Forge SQL.                         |
| Nothing is sent to any regulator. Clockwork has no egress; filing is by export, then recording what was sent. | The PDF and JSON notices, the evidence pack, `verify.html` and the Confluence Regulatory Record.                                                            |
| Every demo incident is labelled `clockwork-demo`, and its evidence and exports say "DEMO DATA".               | The Jira incidents, JSM organisations, internal comments and Confluence pages the demo creates on your site (Setup's **Remove demo data** takes them away). |

## Regimes covered

Fifteen regimes start clocks. Two more are tracked and shown before they apply. Each regime is a versioned JSON rule file in [`rules/regimes/`](rules/regimes/) with citations to the primary text, a notice template in [`rules/templates/`](rules/templates/) and golden deadline tests in [`rules/golden/`](rules/golden/).

| Jurisdiction | Regimes                                                                                                                                                                                        |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| EU           | DORA major ICT-related incident reporting · NIS2 significant incident reporting · GDPR personal data breach notification                                                                       |
| UK           | UK GDPR breach notification · UK NIS (operators of essential services) · UK NIS (relevant digital service providers) · FCA and PRA operational incident reporting (upcoming, from 18 Mar 2027) |
| US           | SEC Form 8-K Item 1.05 · NYDFS 500.17(a) incident notice · NYDFS 500.17(c) extortion payment · HIPAA Breach Notification Rule · CIRCIA (awaiting CISA's final rule)                            |
| Canada       | OSFI technology and cyber security incident reporting                                                                                                                                          |
| Singapore    | MAS technology risk management incident notification                                                                                                                                           |
| India        | CERT-In cyber incident reporting                                                                                                                                                               |
| Australia    | SOCI Act cyber security incident reporting · Cyber Security Act ransomware payment reporting                                                                                                   |

Closed days follow each legal entity's own country: the UK, Ireland, the US and 13 more EU Member States. Every regime was cross-checked against its primary text ([docs/RULES-REVIEW.md](docs/RULES-REVIEW.md)). That is an engineering check, not a lawyer's review.

## How it compares

In the public material we reviewed on 6 Dec 2026, covering Atlassian apps and other Codegeist 2026 entries:

| Clockwork                                                                                                                              | Atlassian apps and Codegeist entries we reviewed                                              |
| -------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| One incident evaluated for several legal entities at once, across 15 regimes including DORA, NIS2, EU and UK GDPR and SEC 8-K together | No multi-entity evaluation found; scopes are DORA-only, EU-only, or privacy laws without DORA |
| A decision bound to a hash of the facts the person saw; refused if the facts changed since                                             | No binding of a decision to its facts found                                                   |
| Four-eyes approval bound to the notice's content hash; the author is refused                                                           | No approval bound to a content hash found                                                     |
| DORA notices in ITS 2025/302 field numbering; HIPAA 164.404(c), NYDFS portal fields and others in their own forms                      | Drafted or ready-to-paste texts; no field-numbered regulator forms found                      |
| Awareness forensics: earlier signs from Jira, JSM alerts, Confluence and Teamwork Graph pull requests and deployments                  | No review of signs before the ticket found                                                    |
| An evidence pack with `verify.html`, which recomputes every digest and hash offline and names the first break                          | Hash chains; no offline verifier found                                                        |

Where others are ahead: some draft notices with a Forge LLM (Clockwork deliberately does not), some have a Marketplace listing (Clockwork does not yet), and enterprise breach tools cover far more privacy jurisdictions. [docs/PRODUCT.md §2.2](docs/PRODUCT.md) has the full comparison.

## How it is built

Clockwork is a Forge app: Custom UI in React with Atlaskit, TypeScript functions on Forge, and Forge SQL as the record. It runs entirely on Atlassian, with no egress and no web trigger.

```mermaid
flowchart TB
    subgraph Callers["Who calls Clockwork"]
        UI["Issue panel, issue context,<br/>project, global and admin pages"]
        AG["Rovo agent and actions,<br/>MCP tools"]
        PL["Triggers, queues,<br/>workflow validator"]
    end
    H["Handlers: defineHandler<br/>(zod contract, role check, one envelope)"]
    S["Services: one use case each"]
    D["Domain: pure rule engine, deadlines,<br/>drafts, evidence chain"]
    A["Adapters"]
    X[("Forge SQL<br/>hash-chained event log")]
    Y["Jira and JSM REST, Confluence,<br/>Teamwork Graph, Realtime, queues"]
    UI --> H
    AG --> H
    PL --> H
    H --> S --> D
    S --> A
    A --> X
    A --> Y
```

- **A deterministic core.** `src/domain` is pure TypeScript with no I/O and 100% branch coverage. Every deadline is computed from the versioned rule files.
- **The evidence log is the record.** Forge SQL has no transactions, so every legal action is one append to a SHA-256-chained table, and the board is evaluated from those events (ADR-20). A supervisor can replay the clocks as they stood after each event.
- **One handler wrapper for every surface.** Resolvers, Rovo actions and MCP tools all validate a strict zod contract in and out, take scope from the Forge context and check the caller's role on the server.
- **Rovo and MCP call the same services as the panel**, as the asking user, and never fall back to the app's identity.

The full design, with 54 architecture decision records, is in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

<details>
<summary><b>Forge modules</b> (from <code>manifest.yml</code>)</summary>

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

</details>

## Quality evidence

From the `npm run verify` gates on 11 Dec 2026:

- 2,977 unit tests passed; `src/domain` at 100% branch coverage.
- 173 golden deadline cases across the 15 clock-starting regimes, including DST, month-end, leap-day and holiday cases on the national calendars of 13 EU Member States (`npx vitest run --project backend src/domain/golden.test.ts`). Their expected instants were computed separately with Python's `zoneinfo`, not by this engine.
- Every regime cross-checked against its primary text on 8 Dec 2026 (UK GDPR on 10 Dec), with one rule error found and fixed: [docs/RULES-REVIEW.md](docs/RULES-REVIEW.md).
- 1,462 Playwright checks passed: every screen at 280 to 1440 px, light and dark, with axe and overflow checks.
- `forge lint`: no issues.
- Panel initial bundle within its 240 KiB gzip budget, checked on every build.

CI runs a lighter gate on every push and pull request ([verify.yml](.github/workflows/verify.yml)): format, lint, typecheck, unit tests, build and budget, and a Playwright smoke run.

## Developer quick start

You need Node.js 24.22.2 (`nvm use` reads `.nvmrc`) and, to deploy, an Atlassian developer account logged in with `npx forge login`.

```sh
nvm use
npm ci
npm run hooks:install   # pre-commit: format, lint, typecheck, unit tests
npm run preview         # every screen with a fake platform, at http://localhost:4173
npm run verify          # every gate; it must pass before any commit
```

You can work on every screen in `npm run preview` without a Jira site. [CONTRIBUTING.md](CONTRIBUTING.md) is the guide for new contributors: the repository map, where to make each kind of change, the workflow and the rules every change follows.

<details>
<summary><b>Repository layout</b></summary>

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
| `docs/`               | Product, design, architecture, standards, testing, submission and legal documents                                     |

</details>

<details>
<summary><b>Commands</b></summary>

| Command                    | What it does                                                                                                      |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `npm run verify`           | Every gate: format, lint, typecheck, unit tests with coverage, build, bundle budget, e2e, `forge lint`            |
| `npm run verify:ci`        | What CI runs: format, lint, typecheck, unit tests, build and budget, and a Playwright smoke run                   |
| `npm run verify:fast`      | Format, lint, typecheck, unit tests (what the pre-commit hook runs)                                               |
| `npm run preview`          | Every surface with a fake platform at http://localhost:4173                                                       |
| `npm run test:watch`       | Vitest in watch mode                                                                                              |
| `npm run e2e`              | Playwright: every preview scenario at 360, 768, 1024 and 1440 px (pages also at 280 px), light and dark, with axe |
| `npm run manifest:actions` | Regenerates the Rovo action and MCP tool input schemas in `manifest.yml` from the zod contracts                   |
| `npm run deploy:dev`       | Build the UI and deploy to the Forge `development` environment                                                    |

Install on a site after the first deploy, and again with `--upgrade` after any scope change:

```sh
npx forge install --non-interactive --site <site>.atlassian.net --product jira --environment development
```

</details>

## Documentation map

| Document                                                     | What is in it                                                                                  | Read it when                                 |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- | -------------------------------------------- |
| [docs/TESTING.md](docs/TESTING.md)                           | The 5-minute path and a step-by-step walkthrough of every feature, with what you should see    | You want to try Clockwork                    |
| [docs/PRODUCT.md](docs/PRODUCT.md)                           | The problem, who it is for, product principles, every feature (F1–F13), journeys and non-goals | You want to know what Clockwork does and why |
| [docs/DESIGN.md](docs/DESIGN.md)                             | UX: screens, the role matrix, clock states and their colours, copy rules                       | You build or change a screen                 |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)                 | Runtime, data model, rule engine, security, failure modes and the ADRs (§20)                   | You change how something works               |
| [docs/standards/](docs/standards/)                           | Engineering, API and UI standards that every change follows                                    | Before your first change                     |
| [docs/RULES-REVIEW.md](docs/RULES-REVIEW.md)                 | The primary-text review of every regime, and what it found                                     | You change or add a regime                   |
| [mcp/skill.md](mcp/skill.md)                                 | Connecting to the MCP server, and its nine tools                                               | You use Clockwork from Claude or an IDE      |
| [docs/SUBMISSION.md](docs/SUBMISSION.md)                     | The Codegeist submission text and the demo video's script                                      | You want the hackathon entry                 |
| [docs/legal/](docs/legal/)                                   | Privacy policy, terms and support                                                              | You install Clockwork for real               |
| [Releases](https://github.com/rogerjeasy/clockwork/releases) | What each production version changed                                                           | You want to know what is new                 |

## Key terms

| Term               | Meaning in Clockwork                                                                                                                |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| **Incident**       | A Jira Service Management issue in the incident project.                                                                            |
| **Legal entity**   | One company in the group, with its jurisdictions, sectors and regulators, kept in the entity profile.                               |
| **Regime**         | One law's notification rules, such as DORA or NIS2: a versioned rule file with citations.                                           |
| **Decision**       | A person's recorded answer to a regime's question ("Is this a major ICT-related incident?"), bound to a hash of the facts they saw. |
| **Obligation**     | One notification owed by one legal entity to one regulator, such as DORA's initial notification to the Central Bank of Ireland.     |
| **Clock**          | The countdown to an obligation's deadline.                                                                                          |
| **Anchor**         | The moment a clock runs from: awareness, a decision, an earlier submission or a stated event time such as a ransom payment.         |
| **Awareness**      | When the organisation became aware of the incident. A person records it, after reviewing the earlier signs.                         |
| **Four-eyes**      | Approval by someone other than the notice's author.                                                                                 |
| **Evidence event** | One append to the incident's hash-chained log: a fact, decision, version, approval, export or submission.                           |
| **Drill**          | A rehearsal on a real Jira incident marked DRILL, whose clocks run faster, ending in a report of met, late and missed deadlines.    |

The full domain glossary is in [docs/ARCHITECTURE.md §6–7](docs/ARCHITECTURE.md#6-domain-model-and-forge-sql-schema).

## Status and what's next

**Version 2.7.0 has been in Forge production since 11 Dec 2026.** Install it with the [installation link](https://rogerjeasy.github.io/clockwork-support/install/). [Releases](https://github.com/rogerjeasy/clockwork/releases) list what changed in each version.

What's next:

- A Marketplace listing after judging (a listed app can no longer be shared by installation link, which judging needs).
- Drills with practitioners, and a regulatory lawyer's review of every regime before the first paying customer.
- Richer impact sources: JSM Affected Services, Assets, Compass, and Teamwork Graph owners and runbooks.
- More regimes: US state breach laws, PSD3, Japan, Brazil, Hong Kong and the UAE.

## Codegeist 2026

Clockwork is an entry in [Codegeist 2026](https://codegeist.devpost.com/), in the category _Apps for Specialized Industries_, and is entered for the bonus prizes _Best Agents_ and _Best app with Atlassian MCP_. The submission text and the video script are in [docs/SUBMISSION.md](docs/SUBMISSION.md).

## Support, privacy and licence

- **Support:** [rogerjeasy.github.io/clockwork-support](https://rogerjeasy.github.io/clockwork-support/). Report a problem in the [support issue tracker](https://github.com/rogerjeasy/clockwork-support/issues).
- **Privacy and terms:** [docs/legal/PRIVACY.md](docs/legal/PRIVACY.md) and [docs/legal/TERMS.md](docs/legal/TERMS.md). Clockwork stores its data in your site's Forge storage and sends nothing outside Atlassian.
- **Licence:** Clockwork is not open source. The source is public so that anyone can read and evaluate it, but all rights are reserved (`UNLICENSED` in `package.json`). If you would like to work on Clockwork, read [CONTRIBUTING.md](CONTRIBUTING.md) and introduce yourself in an issue first.

Clockwork is a tool for teams that notify regulators. It does not give legal advice, and a person decides every notification.
