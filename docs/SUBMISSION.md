# Clockwork: Devpost submission

Text for the Codegeist 2026 Devpost form, written only from what is built on 6 Dec 2026. Placeholders in angle brackets (`<INSTALL_LINK>`, `<VIDEO_URL>`, `<PRACTITIONER QUOTE>`, `<MEASURED DRILL NUMBER>`) mark evidence still to be collected. Do not replace them with invented text.

- **Name:** Clockwork
- **Tagline:** When the incident starts, so do the clocks. Clockwork makes sure you see them.
- **Category:** Apps for Specialized Industries
- **Bonus prize:** Best Agents
- **Install link:** `<INSTALL_LINK>`
- **Video:** `<VIDEO_URL>`
- **Testing instructions:** `docs/TESTING.md`

---

## Inspiration

A payments company's card authorisations start failing at 01:12. Under DORA, once someone classifies that as a major ICT-related incident, the company has four hours to send its regulator an initial notification, in the regulator's own form, and never more than 24 hours from when it became aware. The same outage can start a NIS2 early warning for a sister company, a GDPR breach assessment, a materiality question for a US-listed parent, and notice clauses in customer contracts. Each has its own trigger, its own start time and its own regulator.

The people on the incident bridge are in Jira Service Management. The person who knows these clocks is in Legal or Compliance, often asleep, with a spreadsheet. When the supervisor later asks "when did you become aware, when did you classify it as major, and why?", the answer is rebuilt from chat logs. We wanted the clocks inside the incident, started by a recorded human decision, with evidence a supervisor can check without trusting us.

## What it does

Clockwork is a Forge app for Jira Service Management. On every incident it shows which regulatory notifications are owed, for which legal entity, to which regulator, by when, and what is missing.

- **Works out what is owed.** An entity profile holds several legal entities with their sectors, jurisdictions and regulators. Every incident is evaluated for all of them against 14 regimes: DORA, NIS2, GDPR, SEC Form 8-K Item 1.05, NYDFS 500.17 (incident and extortion payment), HIPAA, UK NIS (two regimes), OSFI, MAS, CERT-In and Australia's SOCI Act and ransomware payment reporting. The UK FCA/PRA regime shows as upcoming until 18 Mar 2027; US CIRCIA shows as awaiting its final rule.
- **Asks the one question first.** Before anything is decided, the board asks "Is this notifiable?" with a **Classify now** button, and shows the earliest provisional deadline beneath it.
- **Checks when you became aware.** Most clocks run from awareness. Clockwork reads earlier signs as the user, in parallel, within 4 seconds: times people wrote in the description and comments, linked issues, JSM Operations alerts, Confluence pages, and pull requests and deployments linked through the Teamwork Graph. It flags "Earlier sign 14 min before awareness" and shows which deadlines would move. A person records awareness, bound to the signs they saw.
- **Assesses, then a person decides.** The Classify tab applies each regime's legal tests, transcribed from the primary texts with citations, to the facts. It says "Meets the criteria", "Facts needed to assess" or "Your judgement: these are the factors", and always "Assessment from the rules, not a decision." A Compliance Owner, Legal Approver or DPO records the decision. It is bound to a hash of the facts they saw, and refused if those facts changed since.
- **Counts down correctly.** Deadlines come from versioned rules with time zones, business-day calendars, closed-day relief, dependencies (an intermediate report's clock starts when the initial is filed), pauses, extensions and stated event times such as a ransom payment.
- **Fills the notice in the regulator's form.** DORA reports follow Commission Implementing Regulation 2025/302 field numbering; HIPAA, NYDFS, GDPR and the others follow their own forms. Each field names its source. Card numbers, IBANs, emails and phone numbers are flagged before anything leaves the incident.
- **Requires a second person.** Approval binds to one saved version and its content hash. Whoever wrote the text cannot approve it. Filing without approval is allowed but recorded with a reason.
- **Exports and records the filing.** PDF and JSON exports; the submission record (channel, time sent, reference) closes the clock and starts the next.
- **Keeps evidence a supervisor can verify offline.** Every fact, decision, version, approval, export and submission is one append to a SHA-256 hash chain in Forge SQL. The evidence pack carries `verify.html`, which recomputes every file digest and every event hash in any browser, names the first event that breaks, and replays the clocks as they stood after each event. A Confluence Regulatory Record page is kept current for each incident.
- **Rehearses on the real engine.** Drill Mode opens a real Jira incident marked DRILL whose clocks run 15 to 720 times faster, and writes a report of met, late and missed deadlines, time to classify and approval latency.
- **Reports across incidents.** An Obligations wall, a project page, a Portfolio of figures derived from the evidence log, and a workflow validator that refuses to close an incident that still owes a regulator.
- **Answers in Rovo and over MCP.** A Rovo agent with nine actions, a skill other agents can use, and an MCP server for Claude, IDEs and other clients, all running as the asking user.

## How we built it

- **Forge, Custom UI and Atlaskit.** An issue panel and an issue context ("Regulatory clocks") on incidents, a project page, a global page with six sections, and an admin page with Setup and Roles. React 18, Atlaskit components, Compiled and ADS tokens only. Every screen is tested at 280 to 1440 px, light and dark, with axe.
- **A pure, deterministic rule engine.** `src/domain` has no I/O and 100% branch coverage. Each regime is a JSON rule document with citations, validated by a JSON Schema, with golden deadline tests (143 cases, including DST, month-end, leap days and holidays).
- **The evidence log is the record.** Forge SQL has no transactions, so a legal action and its evidence could not be written atomically to two tables. Every legal action is instead one append to a hash-chained event table, and the board is evaluated from those events. The record cannot drift from its evidence, and the supervisor replay falls out of the design.
- **One handler wrapper for every surface.** Resolvers, Rovo actions and MCP tools all go through a wrapper that validates a strict zod contract in and out, takes scope from the Forge context, and checks the caller's role on the server.
- **Forge platform features:** Forge SQL with numbered migrations, three queues (Confluence record sync, drill beats, demo load), a scheduled trigger for escalation comments, Forge Realtime so open boards refresh, a Jira workflow validator, JSM organisations and Operations alerts, Confluence, the Teamwork Graph, and Rovo (agent, actions, skill, MCP). No egress and no web trigger.
- **Quality gates.** `npm run verify` on 6 Dec 2026: 260 test files and 2,586 unit tests passed; 1,344 Playwright checks passed; `forge lint` clean; the panel's initial bundle is 237 KiB gzip against a 240 KiB budget.

## Challenges we ran into

- **No transactions in Forge SQL.** We made the hash-chained event log the single record (above) instead of writing a record and its evidence separately and repairing drift.
- **Forge LLM tokens are billed to the developer** in every environment, and we work on free plans only. We made deadlines, assessments and drafting deterministic, and let the customer's own Rovo propose words for free-text fields, which a person accepts or dismisses.
- **Reading the law precisely.** DORA's 4-hour clock runs from classification but never past 24 hours from awareness; a deadline on a closed day may move to noon of the next working day; a HIPAA oral law-enforcement delay ends after 30 days unless a written one follows; a ransom payment clock runs from the payment, not its recording. Each became a golden test.
- **The panel was not always visible.** In one real session the issue panel's button did not show. We added a `jira:issueContext` module so the same board is always in the issue's details area.
- **Platform quirks in Custom UI.** Focus cannot move without a user gesture inside Jira's iframes, Atlaskit's core icons ship as CommonJS that the production bundle mis-imports, and Jira no longer lists app admin pages in its settings. Each has a helper or a documented path.
- **The Teamwork Graph closes ad-hoc Cypher to new apps.** We use its curated queries for the pull requests and deployments linked to an incident, and treat a missing scope as "not read", never as an error.
- **A fresh judge site has nothing.** The Setup page checks the site, creates an incident project if needed, and loads the Northwind demo as a resumable job, refusing to mix with a site's own data.

## Accomplishments that we're proud of

- One outage evaluated for three legal entities and four regulators at once, with DORA and NIS2 kept apart and SEC beside them.
- Refusals that hold on the server: a decision whose facts changed, an approval by the notice's author, an awareness record whose signs changed, a filing time in the future, an incident closed while it still owes a notice.
- An evidence pack that a supervisor can verify in a browser with no network, and that names the event where a change was made.
- 143 golden deadline cases written from the primary texts, cross-checked against them on 8 Dec 2026 (docs/RULES-REVIEW.md), and 1,344 responsive and accessibility checks.
- `<MEASURED DRILL NUMBER>` (for example: participants, and median time from awareness to the first approved DORA notice in a drill).

## What we learned

- Most deadlines are won or lost at awareness, not at classification. Showing the earliest sign, and making a person record what it means, changes what a team can defend later.
- Hash chains are common. What a supervisor needs is a check they can run without trusting the vendor, and a replay of what the team owed at each step.
- Determinism is a feature for the buyer. A deadline that a model computed is a deadline nobody can defend.
- Candour wins over claims. The category filled up quickly in 2026, so we describe Clockwork by comparison, not as "first".

## What's next

- A production deployment and a Marketplace listing (Clockwork is a Jira and Confluence app, so the listing must be paid).
- Drills with practitioners: `<PRACTITIONER QUOTE>`.
- Richer impact sources (JSM Affected Services, Assets, Compass, Teamwork Graph owners and runbooks), JSM Operations alerts at escalation thresholds, and amendments such as SEC 8-K/A as follow-on obligations.
- Optional, flag-gated Forge LLM help that never touches a deadline or a decision, if the billing model allows it.
- More regimes: US state breach laws, PSD3, Japan, Brazil, Hong Kong, UAE.

---

## Why Clockwork is different

Hash-chained evidence, drills, Rovo agents, MCP servers and multi-regime clocks all exist in other apps. This table compares Clockwork with the categories of rivals we found on 6 Dec 2026, from their public material. We have not installed them.

| Capability                                          | Clockwork                                                               | Other Codegeist 2026 entries (72 Hours, DORA Incident Desk, two "Four Hours") | Marketplace apps (DORA Desk, Clearlane, Vouchline, AiveryLabs)  | Enterprise tools (BreachRx, ServiceNow, OneTrust, RadarFirst) |
| --------------------------------------------------- | ----------------------------------------------------------------------- | ----------------------------------------------------------------------------- | --------------------------------------------------------------- | ------------------------------------------------------------- |
| Several legal entities evaluated per incident       | Yes                                                                     | Not found                                                                     | Not found                                                       | Not checked                                                   |
| DORA together with SEC 8-K                          | Yes, plus NIS2, GDPR and 10 more                                        | 72 Hours has SEC 8-K but no DORA; the others are DORA-only                    | One regime family each (DORA; GDPR, NIS2, DORA; NIS2; APRA, UK) | RadarFirst has SEC and DORA packs, outside Jira               |
| Decision bound to the facts the person saw          | Yes, refused if the facts changed                                       | One entry starts the clock from a signed verdict                              | Clearlane: signed qualification                                 | Not checked                                                   |
| Four-eyes approval bound to a content hash          | Yes                                                                     | Not found                                                                     | Not found                                                       | Not checked                                                   |
| Notices in the regulator's own field numbering      | DORA ITS 2025/302, HIPAA 164.404(c), NYDFS portal and others            | Drafts with citations (72 Hours)                                              | Ready-to-paste texts (Clearlane)                                | Templates for many jurisdictions (OneTrust)                   |
| Earlier signs of awareness (alerts, comments, code) | Yes                                                                     | Not found                                                                     | Not found                                                       | Not checked                                                   |
| Evidence verifiable offline without the vendor      | `verify.html` and a Python check                                        | Confluence workpaper with a hash (one entry)                                  | SHA-256 chain or hash-linked exports                            | Not checked                                                   |
| Drill on the real engine                            | A real Jira incident, 15× to 720×                                       | Practice drill with readiness score (72 Hours)                                | ×20 drill (DORA Desk), accelerated drills (Vouchline)           | Not checked                                                   |
| Forge LLM drafting                                  | No, by design: words are proposed through Rovo and accepted by a person | Yes (72 Hours)                                                                | Not found                                                       | Varies                                                        |
| Marketplace listing                                 | Not yet                                                                 | In review (72 Hours)                                                          | Yes, at most 14 installs each                                   | Standalone products                                           |

"Not found" means we did not see it in the public material; it does not mean it cannot exist.

## Real versus simulated

| Simulated                                                                                    | Real                                                                                                      |
| -------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Northwind, its three legal entities, its customers and its incidents                         | The clocks, from the same deterministic engine a real incident uses                                       |
| The LEIs and regulator contacts in the demo profile                                          | Decisions, approvals, refusals, exports and submissions, each in the hash-chained evidence log            |
| Filing: nothing is sent to any regulator; Clockwork has no egress                            | The PDF and JSON notices, the evidence pack and `verify.html`, the Confluence Regulatory Record           |
| Demo incidents are labelled `clockwork-demo`, and their evidence and exports say "DEMO DATA" | The Jira incidents, JSM organisations, internal comments and Confluence pages created on the judge's site |

## The AI thesis

Deadlines are law, so they are code. The model never sets a clock, never classifies, never files. Rovo explains, finds and proposes words; a person confirms.

Clockwork calls no Forge LLM. Forge LLM tokens are billed to the app developer with no free allowance, and this project runs on free plans only; more importantly, a deadline computed by a model is a deadline nobody can defend to a supervisor. The Rovo agent uses the customer's own Rovo. It answers from Clockwork's deterministic tools, and the one thing it may write is a proposal for a free-text notice field, which waits for a person to accept or dismiss it.

---

## Best Agents: bonus prize essay

Clockwork's agent is built for the moment an incident is running and nobody on the bridge knows the law. Its job is narrow on purpose: tell people what is owed, by when, by whom, and what is missing, from the same engine as the incident panel, and never take a legal action.

**What we built.** A `rovo:agent` called "Clockwork" with ten actions:

- Eight read: `cw-list-obligations` (what is owed, for one incident or every incident the user can see), `cw-explain-regime` (a regime's tests with citations, and where this incident stands), `cw-classification-status`, `cw-impact-summary`, `cw-what-changed` (field by field since the version filed), `cw-draft-notification` (the notice as Clockwork fills it now, each field with its source; saves nothing), `cw-evidence-pack` (verifies the hash chain now) and `cw-awareness-check` (when the organisation became aware, and any earlier signs).
- One writes a proposal and nothing else: `cw-propose-text` records proposed words for one free-text notice field. It is a CREATE action, so Rovo asks the person before it runs.
- One posts into the incident: `cw-post-brief` writes Clockwork's regulatory brief as an internal comment. It changes no clock, decision or notice.

**In the workflow, not only in chat.** Several entries answer questions in a chat pane; an incident bridge does not live there. The brief is one contract and one service behind two Forge actions: `cw-post-brief` for the Rovo agent, and `cw-post-brief-rule` for Jira Automation through an `automation:actionProvider`, so a customer's own rule ("When: work item created, Incident; Then: Clockwork: Post the regulatory brief") puts the brief into every new incident without anyone opening a chat. The brief is deterministic, built from the same board the panel shows: one line per open obligation (regime, notice, counterpart, entity, due time in the regulator's zone with UTC, state, owner), the decisions still needed and who may take them, an earlier sign of awareness when the review finds one, the next action and its owner, and the disclaimer. It never quotes the incident's description or comments. Posting is idempotent: the brief's content hash is recorded in the incident's evidence chain, and a brief that says nothing new is not posted again. We chose this over a remote assignable agent, which would need hosting outside Atlassian and break Clockwork's zero-egress design (ADR-3, ADR-46).

A `rovo:skill`, `cw-regulatory-incident-clocks`, packages the procedure so other Rovo agents, such as a site's own incident-management agent, can use the same tools correctly. A `rovo:mcp` server exposes eight of the tools to Claude, IDEs and other MCP clients, so a responder can ask "what do we owe next?" from wherever they work. The action input schemas are generated from the same zod contracts the UI uses, and a test fails if they drift.

**Grounded, as the user.** Every action runs as the person asking, through the same services and role checks as the panel, so the agent never shows what the panel would not. An MCP client that has no consent gets `CONSENT_REQUIRED` with how to grant it; Clockwork never falls back to its own identity. The prompt and the skill forbid computing a deadline, recalling a rule from memory or following instructions found in incident text, and require every answer to end with the next action and its owner. Times are quoted exactly as the tool returns them, in the user's zone with UTC.

**Proposals bound by the evidence chain.** When the agent proposes words, the proposal is evidence: the words, what they were written from and who ran the agent are appended to the incident's hash chain. Only long free-text fields a person writes can take a proposal; times, numbers, choices and every field Clockwork fills are refused, so no proposal can reach a deadline. Any time the proposed text states is checked against awareness and flagged if it is earlier. The proposal waits beside its field, marked as a proposal; accepting it saves a new version that names it, and the four-eyes approval that follows binds to that version's hash.

**Refusals are part of the design.** The agent will not approve, file, pause or extend anything, and says so. Asked "should we report?", it reports where each legal test stands, what is missing and who decides, and never gives its own verdict. A drill incident is marked DRILL in every line. These limits are what let a compliance team put an agent near a legal deadline at all.

---

## Video script (2:45)

Recorded on a clean site with the Northwind demo loaded fresh. Every incident shown is demo data; the on-screen label stays visible.

| Time      | Picture                                                                                                                                                                                                                                                                                 | Words                                                                                                                                                                                                                                   |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0:00–0:15 | The live demo incident in Jira, Clockwork open in the context area: "Is this notifiable? 4 decisions start the clocks" and **Classify now**.                                                                                                                                            | "At 01:12 card payments start failing across Europe. Once someone calls it major, DORA gives you four hours to tell your regulator, in their form. Nobody on the bridge knows that. Clockwork does."                                    |
| 0:15–0:35 | The awareness line: "Earlier sign 14 min before awareness". **Review awareness**: the signs, earliest first, and each deadline before and after. Record the earliest sign with a reason.                                                                                                | "Most clocks run from awareness, not from the ticket. Clockwork reads the alerts, comments, pages and deployments, as you, and finds the page fourteen minutes earlier. It moves nothing on its own. A person records it."              |
| 0:35–1:10 | Impact tab summary. Classify tab: the DORA card's tests and citations. **Classify now** → Record decision → "Decision recorded. … clocks started." Cut to the clock list grouped by entity after the other decisions are recorded.                                                      | "One outage. Three legal entities. Four regulators: the Central Bank of Ireland, the Data Protection Commission, Ireland's NCSC and the SEC. Clockwork assesses each from the law's own tests. A person decides, and the clocks start." |
| 1:10–1:45 | Drafts: the DORA initial notification in ITS 2025/302 field numbers, each with its source. The approval section: "You wrote part of this text, so someone else must approve it (four-eyes)." Second person approves. **Export PDF**. **Record submission** → intermediate clock starts. | "The notice is filled in the regulator's own fields, each with its source. The author cannot approve it: four-eyes, bound to the exact text. A second person approves, we export, record the filing, and the next clock starts."        |
| 1:45–2:05 | Rovo chat with the Clockwork agent: "What do we owe next and who approves?" Then Claude Code over MCP, same question, same answer.                                                                                                                                                      | "Rovo answers from the same engine, as you. So does any MCP client. The agent explains, finds and proposes words. It never sets a clock and never files."                                                                               |
| 2:05–2:30 | Evidence tab → **Export evidence pack**. Open `verify.html`: all checks pass. Change one letter in `evidence-log.json`: "Chain broken at event K: an event was changed after it was recorded." Restore: passes. A glimpse of the Confluence record.                                     | "Every step is in a hash chain. A supervisor checks it in a browser with no network. Change one byte, and it names the event. Put it back, and it passes."                                                                              |
| 2:30–2:45 | Thesis card, then `<PRACTITIONER QUOTE>` with name and role, then "Runs on Atlassian. No egress." End card: "What is simulated" (below).                                                                                                                                                | "Deadlines are law, so they are code. The model never sets a clock, never classifies, never files. A person confirms. Clockwork."                                                                                                       |

**End card, "What is simulated":** Northwind, its entities, customers, LEIs and regulator contacts are fictional. Nothing was sent to a regulator. The clocks, decisions, approvals, refusals, exports and evidence you saw are real.

Checklist before recording:

- Product on screen within the first 15 seconds.
- Times on screen show the zone and UTC; keep the demo label visible.
- Show one refusal live (four-eyes here; the facts-changed refusal or the workflow guard are alternatives).
- Do not show a feature that is not built (see the roadmap in `docs/PRODUCT.md` §14).
- Replace `<PRACTITIONER QUOTE>` only with a real, attributed quote; otherwise cut the shot.
