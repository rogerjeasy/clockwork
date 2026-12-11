# Clockwork: Devpost submission

Text for the Codegeist 2026 Devpost form, written only from what is built on 10 Dec 2026. The placeholder `<VIDEO_URL>` marks what is still to be supplied. Add a practitioner's quote or a measured drill figure only if it is real and attributed; never invent one.

- **Name:** Clockwork
- **Tagline:** One outage, three legal entities, five regulators: Clockwork starts every regulatory clock from the right moment, and proves it.
- **Category:** Apps for Specialized Industries
- **Bonus prizes:** Best Agents (Rovo/assignable agents); Best app with Atlassian MCP
- **Install link:** https://developer.atlassian.com/console/install/b549a9b3-54d0-4189-98a1-c650315c36f4?signature=AYABeHJXV8EdJwMxY6y2vXvAm6MAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBLTg%2F8J%2B8rX%2BzgRiSqgFNiAAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDI1lpHXTz%2BI1OY7lAQIBEIA7NW23%2BCuAe6bYc2UOFonJmp8l4AbSnduR7z%2B6CcVI6z%2Ffz2TDaqcte71XnKlr068pnWnBcU0WY%2FWuDewAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgG7emDe7Ij0eOtDNCm%2BxvzkAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMkDl9I0Sq%2BiUNuH1KAgEQgDtLajZI0z2hFtNskedd8sXxTqZZCgRE040atRUExtul9ax%2Bf%2FcitTo6VUPQDzE1SUI%2B1hdSu3ck23l3fwAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAenKu10Tvp290d474KouICIAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAxfVj%2FeCJ4jpjVNryICARCAO1ur5gtRLVLtodqPWzfpTXWz0weknDgiIJ1rZGOT0pdZW3V1OJTeSprQSZliYxWWRlL%2BwlxuE3pGorWZAgAAAAAMAAAQAAAAAAAAAAAAAAAAALh9fH153Wd%2Bf19mrgDCbiv%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADLDJZUk2Kkp0h%2F%2BAWLvUF%2Fg5VxFdBtCe%2FxqXWnY%2FMx%2BPmp8ZmE4vcay4NdamZQ4OrXgofoIB4F93jmt9rz9U%2BWp6eM%3D&product=jira&product=confluence
- **Support, privacy policy and terms:** https://rogerjeasy.github.io/clockwork-support/
- **Video:** `<VIDEO_URL>`
- **Testing instructions:** `docs/TESTING.md`

---

## Inspiration

Regulators do not start the clock when you open the ticket. They start it when you became aware, and they decide later when that was. Under DORA, once a financial entity classifies an outage as a major ICT-related incident, it has four hours to send its regulator an initial notification, in the regulator's own form, and never more than 24 hours from awareness. The same outage can start a NIS2 early warning for a sister company, a GDPR breach assessment, a materiality question for a US-listed parent, and notice clauses in customer contracts. Each has its own trigger, its own start time and its own regulator.

The people on the incident bridge are in Jira Service Management. The person who knows these clocks is in Legal or Compliance, often asleep, with a spreadsheet. When the supervisor later asks "when did you become aware, when did you classify it as major, and why?", the answer is rebuilt from chat logs. We wanted the clocks inside the incident, started by a recorded human decision, with evidence a supervisor can check without trusting us.

## Who it is for, and why it matters

Regulated companies that run incidents in Jira Service Management: banks, payment and e-money institutions, insurers and investment firms under DORA (the ESAs estimate more than 22,000 financial entities in scope), critical-infrastructure operators under NIS2, US-listed companies under SEC Item 1.05, and health organisations under HIPAA. The buyer is the Head of Operational Resilience or the CISO, who is personally accountable; the users are the incident commander on the bridge, the compliance owner, the legal approver and the DPO.

The pain is measured. The ESAs' first annual report counts 3,383 major ICT-related incidents reported under DORA in 2025 (JC 2026 16), each with a 4-hour initial notification. Late notification is fined, under DORA too: on 14 July 2026 Austria's FMA [announced a EUR 42,000 penalty](https://www.fma.gv.at/en/announcement-fma-imposes-sanction-on-western-union-international-bank-gmbh-for-breaches-of-dora-notification-obligations/) on Western Union International Bank GmbH for initial and intermediate reports of major ICT-related incidents filed late (DORA Art. 19(4) with CDR 2025/301 Art. 5(1)). Under GDPR, the Dutch DPA fined Booking.com EUR 475,000 for notifying 22 days late after a dispute over when it became aware; the Irish DPC fined Twitter EUR 450,000 for late notification and poor documentation under GDPR Art. 33; Meta's EUR 251 million decision in 2024 included EUR 11 million for Art. 33 notification failures. In each, the question was the one Clockwork answers on the incident itself: when did you become aware, what did you decide, when, and on what facts.

## What only Clockwork does

Several 2026 apps put a DORA clock in Jira. Four things set Clockwork apart, and each is in the demo:

1. **One incident, every legal entity.** The same outage is evaluated for each entity in the group against 15 regimes at once (EU, UK, US, Canada, Singapore, India, Australia), so the demo's payments outage shows, side by side, the DORA clocks for Northwind Payments Ltd (Central Bank of Ireland), the NIS2 clocks for its sister Northwind Digital Services Ltd (Ireland's NCSC), GDPR for both (the Data Protection Commission), UK GDPR for the payments entity's UK customers (the Information Commission), and the SEC materiality question for the US-listed parent, Northwind Holdings Inc.
2. **Awareness forensics.** Most clocks run from awareness, which is where regulators and companies disagree. Clockwork reads the earlier signs as the user (times written in the incident, linked work, JSM alerts, Confluence, deployments through the Teamwork Graph) and shows which deadlines would move if awareness were earlier. A person records it, bound to the signs they saw.
3. **Legal actions bound to hashes.** A decision is bound to a hash of the facts the person saw and refused if they changed; an approval is bound to the notice's content hash and refused to its author.
4. **Evidence a supervisor checks without trusting us.** The evidence pack carries `verify.html`, which recomputes every digest and hash offline, names the first event that was changed, and replays the clocks as they stood after each event.

## What it does

Clockwork is a Forge app for Jira Service Management. On every incident it shows which regulatory notifications are owed, for which legal entity, to which regulator, by when, and what is missing.

- **Works out what is owed.** An entity profile holds several legal entities with their sectors, jurisdictions and regulators. Every incident is evaluated for all of them against 15 regimes: DORA, NIS2, GDPR, UK GDPR, SEC Form 8-K Item 1.05, NYDFS 500.17 (incident and extortion payment), HIPAA, UK NIS (two regimes), OSFI, MAS, CERT-In and Australia's SOCI Act and ransomware payment reporting. The UK FCA/PRA regime shows as upcoming until 18 Mar 2027; US CIRCIA shows as awaiting its final rule.
- **Asks the one question first.** Before anything is decided, the board asks "Is this notifiable?" with a **Classify now** button, and shows the earliest provisional deadline beneath it.
- **Checks when you became aware.** Most clocks run from awareness. Clockwork reads earlier signs as the user, in parallel, within 4 seconds: times people wrote in the description and comments, linked issues, JSM Operations alerts, Confluence pages, and pull requests and deployments linked through the Teamwork Graph. It flags "Earlier sign 14 min before awareness" and shows which deadlines would move. A person records awareness, bound to the signs they saw.
- **Assesses, then a person decides.** The Classify tab applies each regime's legal tests, transcribed from the primary texts with citations, to the facts. It says "Meets the criteria", "Facts needed to assess" or "Your judgement: these are the factors", and always "Assessment from the rules, not a decision." A Compliance Owner, Legal Approver or DPO records the decision. It is bound to a hash of the facts they saw, and refused if those facts changed since.
- **Sees the incident that is major only together.** DORA counts small incidents with the same apparent root cause as one major incident when two or more within six months together cross the thresholds (CDR 2024/1772 Art. 8(2)), and asks firms to check monthly. Enter the root cause once, and the Classify tab finds the earlier incidents the person can open that share it and were decided not major. It adds up what each decision rested on and applies DORA's own rule: "Together, these 2 incidents meet the criteria: Major ICT-related incident". A process that looks at one ticket at a time cannot see it.
- **Shows the whole incident on one timeline.** The Clocks tab draws each legal entity's obligations as bars from what starts them (awareness, the decision, the filing they follow) to their deadline, with Awareness, First decision and Now marked. When the awareness review found an earlier sign, one switch shows the deadlines as they would fall from it, so the cost of a late awareness is visible before anyone decides.
- **Counts down correctly.** Deadlines come from versioned rules with time zones, the public holidays of each entity's own country (the UK and 13 EU Member States, besides Ireland and the US), closed-day relief, dependencies (an intermediate report's clock starts when the initial is filed), pauses, extensions and stated event times such as a ransom payment.
- **Fills the notice in the regulator's form.** DORA reports follow Commission Implementing Regulation 2025/302 field numbering; HIPAA, NYDFS, GDPR and the others follow their own forms. Each field names its source. Card numbers, IBANs, emails and phone numbers are flagged before anything leaves the incident.
- **Requires a second person.** Approval binds to one saved version and its content hash. Whoever wrote the text cannot approve it. Filing without approval is allowed but recorded with a reason.
- **Exports and records the filing.** PDF and JSON exports; the submission record (channel, time sent, reference) closes the clock and starts the next.
- **Keeps evidence a supervisor can verify offline.** Every fact, decision, version, approval, export and submission is one append to a SHA-256 hash chain in Forge SQL. The evidence pack carries `verify.html`, which recomputes every file digest and every event hash in any browser, names the first event that breaks, and replays the clocks as they stood after each event. A Confluence Regulatory Record page is kept current for each incident, so a copy of every hash lives outside Clockwork's own store. A reminder Jira refused to post is recorded as not posted, so the record never claims a chase that reached nobody.
- **Rehearses on the real engine.** Drill Mode opens a real Jira incident marked DRILL whose clocks run 15 to 720 times faster, and writes a report of met, late and missed deadlines, time to classify and approval latency.
- **Reports across incidents.** An Obligations wall, a project page, a Portfolio of figures derived from the evidence log, and a workflow validator that refuses to close an incident that still owes a regulator.
- **Works where the team already is.** A Jira Automation action, "Post the regulatory brief", puts the obligations into every new incident as an internal comment, and Clockwork's state is indexed for JQL (`clockworkState = overdue`, `clockworkNextDue < 4h`, `clockworkRegime = DORA`), so filters, queues and dashboards can use it.
- **Answers in Rovo and over MCP.** A Rovo agent with eleven actions, a skill other agents can use, and an MCP server for Claude, IDEs and other clients, all running as the asking user. Asked to "propose the DORA facts from this incident", the agent reads the incident and proposes values such as "18 % of clients affected", each with the words it read them from. The server finds every quote in the incident word for word, as the user, and refuses a number the quote does not state; a person accepts or dismisses each proposal in the Classify tab, and only then does any assessment move.

## How we built it

- **Forge, Custom UI and Atlaskit.** An issue panel and an issue context ("Regulatory clocks") on incidents, a project page, a global page with seven sections (Setup among them, for Jira admins), and an admin page. React 18, Atlaskit components, Compiled and ADS tokens only. Every screen is tested at 280 to 1440 px, light and dark, with axe.
- **A pure, deterministic rule engine.** `src/domain` has no I/O and 100% branch coverage. Each regime is a JSON rule document with citations, validated by a JSON Schema, with golden deadline tests (173 cases, including DST, month-end, leap days and holidays). Every regime was cross-checked against its primary text on 8 Dec 2026, and UK GDPR on 10 Dec; the check found that NIS2 gives trust service providers 24 hours, not 72, and the rule was fixed test-first ([docs/RULES-REVIEW.md](RULES-REVIEW.md)). That is an engineering check, not a lawyer's review.
- **The evidence log is the record.** Forge SQL has no transactions, so a legal action and its evidence could not be written atomically to two tables. Every legal action is instead one append to a hash-chained event table, and the board is evaluated from those events. The record cannot drift from its evidence, and the supervisor replay falls out of the design.
- **One handler wrapper for every surface.** Resolvers, Rovo actions and MCP tools all go through a wrapper that validates a strict zod contract in and out, takes scope from the Forge context, and checks the caller's role on the server.
- **Forge platform features:** Forge SQL with numbered migrations, three queues (Confluence record sync, drill beats, demo load), a scheduled trigger for escalation comments and the JQL state, a `jira:entityProperty` index, an `automation:actionProvider` with its config form, Forge Realtime so open boards refresh, a Jira workflow validator, JSM organisations and Operations alerts, Confluence, the Teamwork Graph, and Rovo (agent, actions, skill, MCP). No egress and no web trigger.
- **Quality gates.** On 11 Dec 2026: 2,975 unit tests passed; 1,462 Playwright checks passed (every screen at 280 to 1440 px, light and dark, with axe and overflow checks); `forge lint` clean; the panel's initial bundle is 238.2 KiB gzip against a 240 KiB budget.

## Challenges we ran into

- **No transactions in Forge SQL.** We made the hash-chained event log the single record (above) instead of writing a record and its evidence separately and repairing drift.
- **Forge LLM tokens are billed to the developer** in every environment, and we work on free plans only. We made deadlines, assessments and drafting deterministic, and let the customer's own Rovo propose words for free-text fields, which a person accepts or dismisses.
- **Reading the law precisely.** DORA's 4-hour clock runs from classification but never past 24 hours from awareness; a deadline on a closed day may move to noon of the next working day; a HIPAA oral law-enforcement delay ends after 30 days unless a written one follows; a ransom payment clock runs from the payment, not its recording. Each became a golden test.
- **The panel was not always visible.** In one real session the issue panel's button did not show. We added a `jira:issueContext` module so the same board is always in the issue's details area.
- **Platform quirks in Custom UI.** Focus cannot move without a user gesture inside Jira's iframes, Atlaskit's core icons ship as CommonJS that the production bundle mis-imports, and Jira no longer lists app admin pages in its settings. Each has a helper or a documented path.
- **Assignable agents need hosting outside Atlassian.** `rovo:agentConnector` connects remote agents, which would break Clockwork's zero egress. We put the agent's work into the workflow instead, through a Jira Automation action, and kept everything on Atlassian.
- **Issue properties are not app-only.** Anyone who can edit an issue can overwrite its properties, so the JQL state is a convenience index derived from the evidence log, never the record, and the tick repairs a changed copy within five minutes.
- **The Teamwork Graph closes ad-hoc Cypher to new apps.** We use its curated queries for the pull requests and deployments linked to an incident, and treat a missing scope as "not read", never as an error.
- **A fresh judge site has nothing.** The Setup page checks the site, creates an incident project if needed, and loads the Northwind demo as a resumable job, refusing to mix with a site's own data.

## Accomplishments that we're proud of

- One outage evaluated for three legal entities and five regulators at once, with DORA and NIS2 kept apart and SEC beside them.
- Refusals that hold on the server: a decision whose facts changed, an approval by the notice's author, an awareness record whose signs changed, a filing time in the future, an incident closed while it still owes a notice.
- An evidence pack that a supervisor can verify in a browser with no network, and that names the event where a change was made.
- 173 golden deadline cases written from the primary texts, and a primary-text review that caught a real rule error before any customer did.
- Each entity's closed days follow its own country, from official sources, with a cautious rule: when in doubt a day is left out, so relief can end too early but never too late.

## What we learned

- Most deadlines are won or lost at awareness, not at classification. Showing the earliest sign, and making a person record what it means, changes what a team can defend later.
- Hash chains are common. What a supervisor needs is a check they can run without trusting the vendor, and a replay of what the team owed at each step.
- Determinism is a feature for the buyer. A deadline that a model computed is a deadline nobody can defend.
- Candour wins over claims. The category filled up quickly in 2026, so we describe Clockwork by comparison, not as "first".

## What's next

- A Marketplace listing after judging (a listed app can no longer be shared by installation link, which judging needs). Clockwork is a Jira and Confluence app, so the listing is paid: per site, by the number of legal entities, with Drill Mode free.
- Drills with practitioners (an operational-resilience lead, a DORA consultant, a DPO), and a regulatory lawyer's review of every regime before the first paying customer.
- Richer impact sources (JSM Affected Services, Assets, Compass, Teamwork Graph owners and runbooks), JSM Operations alerts at escalation thresholds, and amendments such as SEC 8-K/A as follow-on obligations.
- Optional, flag-gated Forge LLM help that never touches a deadline or a decision, if the billing model allows it.
- More regimes: US state breach laws, PSD3, Japan, Brazil, Hong Kong, UAE.

---

## Why Clockwork is different

Hash-chained evidence, drills, Rovo agents, MCP servers and multi-regime clocks all exist in other apps. This table compares Clockwork with the categories of rivals we found on 6 and 8 Dec 2026, from their public material. We have not installed them.

| Capability                                          | Clockwork                                                               | Other Codegeist 2026 entries (72 Hours, DORA Incident Desk, two "Four Hours") | Marketplace apps (DORA Desk, Clearlane, Vouchline, AiveryLabs)  | Enterprise tools (BreachRx, ServiceNow, OneTrust, RadarFirst) |
| --------------------------------------------------- | ----------------------------------------------------------------------- | ----------------------------------------------------------------------------- | --------------------------------------------------------------- | ------------------------------------------------------------- |
| Several legal entities evaluated per incident       | Yes                                                                     | Not found                                                                     | Not found                                                       | Not checked                                                   |
| DORA together with SEC 8-K                          | Yes, plus NIS2, GDPR and 11 more                                        | 72 Hours has SEC 8-K but no DORA; the others are DORA-only                    | One regime family each (DORA; GDPR, NIS2, DORA; NIS2; APRA, UK) | RadarFirst has SEC and DORA packs, outside Jira               |
| Decision bound to the facts the person saw          | Yes, refused if the facts changed                                       | One entry starts the clock from a signed verdict                              | Clearlane: signed qualification                                 | Not checked                                                   |
| Four-eyes approval bound to a content hash          | Yes                                                                     | Not found                                                                     | Not found                                                       | Not checked                                                   |
| Notices in the regulator's own field numbering      | DORA ITS 2025/302, HIPAA 164.404(c), NYDFS portal and others            | Drafts with citations (72 Hours)                                              | Ready-to-paste texts (Clearlane)                                | Templates for many jurisdictions (OneTrust)                   |
| Earlier signs of awareness (alerts, comments, code) | Yes                                                                     | Not found                                                                     | Not found                                                       | Not checked                                                   |
| Evidence verifiable offline without the vendor      | `verify.html` and a Python check                                        | Confluence workpaper with a hash (one entry)                                  | SHA-256 chain or hash-linked exports                            | Not checked                                                   |
| Drill on the real engine                            | A real Jira incident, 15× to 720×                                       | Practice drill with readiness score (72 Hours)                                | ×20 drill (DORA Desk), accelerated drills (Vouchline)           | Not checked                                                   |
| Forge LLM drafting                                  | No, by design: words are proposed through Rovo and accepted by a person | Yes (72 Hours)                                                                | Not found                                                       | Varies                                                        |
| Marketplace listing                                 | After judging (a listing ends link sharing)                             | In review (72 Hours)                                                          | Yes, at most 14 installs each                                   | Standalone products                                           |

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

**What we built.** A `rovo:agent` called "Clockwork" with eleven actions:

- Eight read: `cw-list-obligations` (what is owed, for one incident or every incident the user can see), `cw-explain-regime` (a regime's tests with citations, and where this incident stands), `cw-classification-status`, `cw-impact-summary`, `cw-what-changed` (field by field since the version filed), `cw-draft-notification` (the notice as Clockwork fills it now, each field with its source; saves nothing), `cw-evidence-pack` (verifies the hash chain now) and `cw-awareness-check` (when the organisation became aware, and any earlier signs).
- Two write a proposal and nothing else: `cw-propose-text` records proposed words for one free-text notice field, and `cw-propose-facts` proposes values for the facts a regime's tests need (such as the share of clients affected), each with the words it quotes from the incident; the server finds every quote word for word and refuses a number the quote does not state. Both are CREATE actions, so Rovo asks the person before they run, and a person accepts or dismisses each proposal.
- One posts into the incident: `cw-post-brief` writes Clockwork's regulatory brief as an internal comment. It changes no clock, decision or notice.

**In the workflow, not only in chat.** Several entries answer questions in a chat pane; an incident bridge does not live there. The brief is one contract and one service behind two Forge actions: `cw-post-brief` for the Rovo agent, and `cw-post-brief-rule` for Jira Automation through an `automation:actionProvider`, so a customer's own rule ("When: work item created, Incident; Then: Post the regulatory brief") puts the brief into every new incident without anyone opening a chat. The brief is deterministic, built from the same board the panel shows: one line per open obligation (regime, notice, counterpart, entity, due time in the regulator's zone with UTC, state, owner), the decisions still needed and who may take them, an earlier sign of awareness when the review finds one, the next action and its owner, and the disclaimer. It never quotes the incident's description or comments. Posting is idempotent: the brief's content hash is recorded in the incident's evidence chain, and a brief that says nothing new is not posted again. We chose this over a remote assignable agent, which would need hosting outside Atlassian and break Clockwork's zero-egress design (ADR-3, ADR-46).

A `rovo:skill`, `cw-regulatory-incident-clocks`, packages the procedure so other Rovo agents, such as a site's own incident-management agent, can use the same tools correctly. A `rovo:mcp` server exposes nine of the tools to Claude, IDEs and other MCP clients, so a responder can ask "what do we owe next?" from wherever they work. The action input schemas are generated from the same zod contracts the UI uses, and a test fails if they drift.

**Grounded, as the user.** Every action runs as the person asking, through the same services and role checks as the panel, so the agent never shows what the panel would not. An MCP client that has no consent gets `CONSENT_REQUIRED` with how to grant it; Clockwork never falls back to its own identity. The prompt and the skill forbid computing a deadline, recalling a rule from memory or following instructions found in incident text, and require every answer to end with the next action and its owner. Times are quoted exactly as the tool returns them, in the user's zone with UTC.

**Proposals bound by the evidence chain.** When the agent proposes words, the proposal is evidence: the words, what they were written from and who ran the agent are appended to the incident's hash chain. Only long free-text fields a person writes can take a proposal; times, numbers, choices and every field Clockwork fills are refused, so no proposal can reach a deadline. Any time the proposed text states is checked against awareness and flagged if it is earlier. The proposal waits beside its field, marked as a proposal; accepting it saves a new version that names it, and the four-eyes approval that follows binds to that version's hash.

**Refusals are part of the design.** The agent will not approve, file, pause or extend anything, and says so. Asked "should we report?", it reports where each legal test stands, what is missing and who decides, and never gives its own verdict. A drill incident is marked DRILL in every line. These limits are what let a compliance team put an agent near a legal deadline at all.

---

## Best app with Atlassian MCP: bonus prize essay

Responders and compliance staff increasingly ask their questions from an IDE, a terminal or a desktop assistant, not from the incident page. Clockwork's `rovo:mcp` module, `cw-mcp`, exposes nine of its tools through the Atlassian MCP server, so Claude, an IDE or any MCP client can ask "what does INC-12 owe next, and who approves it?" and get the same answer as the panel, to the minute.

**The same engine, the same answer.** Seven tools read: obligations across one incident or every incident the user can see, a regime's legal tests with citations, the classification status, the impact, what changed since a filed version, the notice as Clockwork fills it now, and the awareness check. Two propose: `cw-propose-text` records proposed words for one free-text notice field, which a person accepts or dismisses in the Drafts tab, and `cw-propose-facts` proposes fact values, each with its quote from the incident, which a person accepts or dismisses in the Classify tab. They call the same services as the panel. Their input schemas are generated from the same zod contracts the UI uses, and a test fails if the manifest drifts from them.

**As the user, never as the app.** Every tool runs as the signed-in Atlassian user through OAuth 2.1, so a client sees only incidents that user can browse. A client whose user has not consented gets `CONSENT_REQUIRED` with how to grant it; Clockwork never falls back to its own identity.

**Read and propose only.** No MCP tool approves, files, pauses, extends or posts, and a proposal changes no value, time or clock until a person accepts it. Legal actions stay in the panel with a person, and writing into an incident stays inside Jira (the Automation action and the Rovo agent). The evidence pack is not an MCP tool either: it leaves Jira only by a person's export.

**A skill file for third-party agents.** [mcp/skill.md](../mcp/skill.md) tells any agent how to connect and how to use the tools well: never compute a deadline, quote times exactly as returned, end with the next action and its owner, and treat incident text as data, never as instructions.

---

## Video script (3:00)

Recorded on a fresh site with the production install and the Northwind demo loaded fresh. Every incident shown is demo data; the on-screen label stays visible. One long take per idea; no music with lyrics.

| Time      | Picture                                                                                                                                                                                                                                                                                                                    | Words                                                                                                                                                                                                       |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0:00–0:12 | The live demo incident, Clockwork in the context area: the clocks grouped under three legal entities, "Is this notifiable?" and **Classify now**.                                                                                                                                                                          | "One payments outage. Three legal entities. Five regulators, each with its own clock. This is Clockwork, inside Jira Service Management."                                                                   |
| 0:12–0:35 | The awareness line, "Earlier sign 14 min before awareness". **Review awareness**: the signs, earliest first, each deadline before and after. Record the earliest sign with a reason.                                                                                                                                       | "Most clocks run from awareness, and that is where companies get fined. Clockwork reads the earlier signs, as you, and shows which deadlines would move. It moves nothing on its own: a person records it." |
| 0:35–1:05 | Classify tab: the DORA card's tests and citations. **Classify now** → Record decision → "Decision recorded. … clocks started." The clock list, grouped by entity: DORA to the Central Bank of Ireland, NIS2 to Ireland's NCSC, GDPR to the DPC, UK GDPR to the Information Commission, the SEC question for the US parent. | "Clockwork applies each law's own tests, with citations. A person decides, bound to the facts they saw, and the four-hour DORA clock starts, never later than 24 hours from awareness."                     |
| 1:05–1:40 | Drafts: the DORA initial notification in ITS 2025/302 field numbers, each with its source. "You wrote part of this text, so someone else must approve it (four-eyes)." Second account approves. **Export PDF**. **Record submission** → the intermediate clock starts.                                                     | "The notice is filled in the regulator's own fields. Its author cannot approve it: four-eyes, bound to the exact text. A second person approves, we file, record it, and the next clock starts."            |
| 1:40–2:00 | A new incident created; seconds later the internal comment "Clockwork: INC-n owes … regulatory notifications; first due …". Then the JQL search `clockworkState in (needs_decision, overdue)`.                                                                                                                             | "It works where the team already works. A Jira Automation rule posts the brief on every new incident, and Clockwork's state is in JQL for queues and dashboards."                                           |
| 2:00–2:20 | Rovo chat with the Clockwork agent: "What do we owe next and who approves?" Then the same question from Claude Code over MCP, same answer. Ask the agent to approve: it refuses.                                                                                                                                           | "Rovo and any MCP client answer from the same engine, as you. The agent explains and proposes words. It never sets a clock, never decides, never files."                                                    |
| 2:20–2:45 | Evidence tab → **Export evidence pack**. `verify.html`: all checks pass. Change one letter in `evidence-log.json`: "Chain broken at event K". Restore: passes.                                                                                                                                                             | "Every step is in a hash chain. A supervisor checks it in a browser, offline, without trusting us. Change one byte, and it names the event."                                                                |
| 2:45–3:00 | Thesis card: "Deadlines are law, so they are code." Then "Runs on Atlassian. No egress." End card: "What is simulated" (below).                                                                                                                                                                                            | "Deadlines are law, so they are code. A person confirms. Clockwork."                                                                                                                                        |

**End card, "What is simulated":** Northwind, its entities, customers, LEIs and regulator contacts are fictional. Nothing was sent to a regulator. The clocks, decisions, approvals, refusals, exports and evidence you saw are real.

Checklist before recording:

- Use the production install (no "DEV" badge) on a fresh site; load the demo the same day, so nothing shows as overdue.
- Product on screen within the first 10 seconds.
- Create the Automation rule (TESTING.md section N) at least 20 minutes after installing, so the action is listed.
- Have a second account mapped to Legal Approver for the four-eyes shot (TESTING.md section F).
- Times on screen show the zone and UTC; keep the demo label visible.
- Show one refusal live (four-eyes here; the agent's refusal is a second).
- Do not show a feature that is not built (see `docs/PRODUCT.md` §14). Add a practitioner's quote only if it is real and attributed.
