# Clockwork — the regulatory clock for incidents

**Project description for Codegeist 2026.** Category: Apps for Specialized Industries (financial services, critical infrastructure, healthcare, listed companies). Bonus tracks: Best Agents (rovo:agent + rovo:action + rovo:skill), Best app with Atlassian MCP (rovo:mcp), Best Teamwork Graph integration (API), Best Marketplace published app.

Written 30 Oct 2026. Regulatory facts below were checked against primary or law-firm sources on that date; each is cited in section 17. Everything marked **[call]** is a design decision I made for you and can be changed.

---

## 1. One paragraph

Clockwork is a Forge app for Jira Service Management that turns a major incident into a managed set of legal obligations. The moment an incident crosses a regulatory threshold, Clockwork works out which regimes apply to this company and this incident, starts every statutory clock from its legally correct anchor, shows one countdown board inside the incident, drafts each regulator's notification in that regulator's structure from the live incident record, routes it to a named approver, and keeps an append-only evidence trail that an auditor or supervisor can read a year later. It knows what you owe because it reads the context around the incident: affected services, the customers behind them, where those customers are, what data the services hold, and what you promised them in contracts. It runs entirely on Atlassian.

**Tagline:** When the incident starts, so do the clocks. Clockwork makes sure you see them.

---

## 2. The problem

### 2.1 A patchwork of clocks that start at different moments

A single serious outage or breach at a regulated company triggers several reporting duties at once, each with its own definition of "serious", its own start event and its own deadline:

| Regime                                                                                                   | Who                                                                        | Trigger                                                                                                                                                        | Clocks                                                                                                                                                         | Anchor                                      |
| -------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| DORA (EU 2022/2554; CDR 2025/301)                                                                        | ~22,000 EU financial entities (secondary estimate)                         | ICT incident classified **major** (RTS 2024/1772: critical function affected plus either malicious unauthorised access or material impact on 2+ of 6 criteria) | Initial notification **4h from classification and no later than 24h from awareness**; intermediate **72h after initial**; final **1 month after intermediate** | Classification time; awareness time         |
| NIS2 (EU 2022/2555)                                                                                      | ~100,000–160,000 essential and important entities (secondary estimates)    | **Significant** incident                                                                                                                                       | Early warning **24h**; notification **72h**; final report **1 month** after notification                                                                       | Awareness                                   |
| GDPR Art. 33/34                                                                                          | Any controller                                                             | Personal data breach likely to risk rights                                                                                                                     | Supervisory authority **72h**; data subjects **without undue delay** if high risk                                                                              | Awareness                                   |
| SEC Form 8-K Item 1.05                                                                                   | US-listed registrants                                                      | Incident determined **material**                                                                                                                               | **4 business days** from the materiality determination (which must itself be made "without unreasonable delay")                                                | Materiality determination                   |
| NYDFS 23 NYCRR 500.17                                                                                    | NY-licensed financial companies                                            | Cybersecurity incident                                                                                                                                         | Notice **72h** from determination; extortion payment **24h**; written explanation **30 days**                                                                  | Determination; payment                      |
| HIPAA Breach Notification Rule                                                                           | US covered entities and business associates                                | Breach of unsecured PHI                                                                                                                                        | Individuals and HHS (500+) **60 calendar days**; <500 annual log by 1 March; media if 500+ in a state                                                          | Discovery                                   |
| UK FCA PS26/2 and PRA PS7/26 (effective **18 Mar 2027**)                                                 | UK regulated firms                                                         | Operational incident meets threshold                                                                                                                           | Initial **24h** from threshold determination (payment service providers keep **4h** from detection); intermediate; final **30 working days** after resolution  | Threshold determination; detection          |
| UK NIS Regulations 2018 reg. 11 and 12 (the Cyber Security and Resilience Bill would move to 24h/72h)    | UK operators of essential services; relevant digital service providers     | Significant impact on continuity (operators); substantial impact (digital services)                                                                            | **72h**                                                                                                                                                        | Awareness                                   |
| OSFI Advisory (Canada)                                                                                   | Federally regulated financial institutions                                 | Any one of OSFI's 15 characteristics                                                                                                                           | **24h** or sooner; regular updates                                                                                                                             | Not stated; Clockwork counts from awareness |
| MAS Notices FSM-N03 to N25 (Singapore; replaced Notice 644 on 10 May 2024) and Circular MAS/TCRS/2025/08 | MAS-regulated FIs                                                          | Relevant incident                                                                                                                                              | **1 hour**; Initial Incident Report **24h**; root-cause report **14 days**                                                                                     | Discovery                                   |
| CERT-In Directions 2022 (India)                                                                          | Any entity, including one outside India serving users there                | Listed cyber incident types (Annexure I)                                                                                                                       | **6 hours**                                                                                                                                                    | Noticing the incident                       |
| Australia SOCI Act Part 2B and Cyber Security Act 2024 Part 3                                            | Critical infrastructure; businesses over AUD 3m turnover that pay a ransom | Significant impact / other impact / ransom payment                                                                                                             | **12h** / **72h**; ransomware payment report **72h** to ASD                                                                                                    | Awareness; payment                          |
| US CIRCIA (final rule with OMB since 1 Oct 2026, publication expected by end 2026)                       | 16 critical infrastructure sectors                                         | Covered cyber incident / ransom payment                                                                                                                        | Expected **72h** / **24h**                                                                                                                                     | To be confirmed on publication              |
| Customer contracts                                                                                       | Everyone                                                                   | Contractual security-incident clause                                                                                                                           | Typically **24h–72h** to the customer                                                                                                                          | As written                                  |

The incident commander lives in Jira Service Management with the responders. The person who knows these clocks lives in Legal or Compliance with a spreadsheet, and is usually asleep when the incident starts. The classification decision, which is the anchor for most of the clocks, is rarely time-stamped at all. When the supervisor later asks "when did you classify this as major and why", the answer is reconstructed from Slack.

### 2.2 What exists today, and why it is not enough

- **Incident tooling** (JSM itself, incident.io, PagerDuty, ServiceNow ITSM) manages the response and stakeholder comms. incident.io's DORA guidance amounts to custom fields and an export. None computes jurisdiction-specific obligations or clocks from the incident's own context.
- **Privacy breach tools** (OneTrust Incident & Breach Response, with templates for roughly 300 jurisdictions) are built for personal-data breach law and sit outside the engineering incident. They do not speak DORA, NIS2, SEC, OSFI or MAS, and they are not where the responders are.
- **GRC suites** (Vanta, Drata, ServiceNow IRM) track controls and policies, not live incident clocks.
- **Atlassian Marketplace**: searches for DORA, NIS2, regulatory incident notification and deadline tracking return only generic incident add-ons (JSM Incident Timeline, System Alert Manager, AfterIncident). Nothing does this.

### 2.3 Why now

DORA has applied since 17 January 2025 and its reporting templates (ITS 2025/302) and time limits (CDR 2025/301) were only fixed in February 2025. NIS2 transposition is landing country by country through 2025–2026. The UK's unified regime takes effect 18 March 2027. CIRCIA's final rule is at the White House. OSFI shortened its window from 72 to 24 hours. Regulators are converging on "hours, not days", and the number of overlapping regimes a single company faces is growing every year. Compliance teams are buying now, and the Atlassian estate they already run incidents in has no answer.

---

## 3. Who it is for

### 3.1 Target segments (buyers)

1. **EU and UK financial entities**: banks, payment and e-money institutions, investment firms, insurers, crypto-asset service providers, trading venues, and the ICT providers that serve them. DORA plus NIS2 plus GDPR plus national regimes, with the FCA/PRA regime arriving in 2027.
2. **Critical infrastructure operators** under NIS2, UK NIS, SOCI and (soon) CIRCIA: energy, transport, water, health, digital infrastructure, managed service providers.
3. **US-listed companies** of any sector facing SEC Item 1.05, often with NYDFS and state breach laws on top.
4. **Healthcare organisations and health-tech vendors** under HIPAA and GDPR.
5. **Global companies** operating in Singapore, India, Canada or Australia, where clocks of 1, 6, 12 and 24 hours exist.

Entry wedge **[call]**: EU/UK financial services and fintech on JSM Premium. They have the sharpest clocks (4 hours), the most regimes at once, budget, and a named owner (Head of Operational Resilience or CISO) who is personally accountable.

### 3.2 Personas (users)

- **Maya, Incident Commander (SRE lead)** at a payments company. She declares and runs the incident in JSM. She must not become a lawyer at 02:00. She needs to see, inside the incident she is already looking at, that classifying it as "major" starts a four-hour clock, and who must act.
- **Tomasz, Head of Operational Resilience (compliance owner)**. He owns the regulatory relationship. He needs to be paged when a clock starts, to confirm the classification, to review drafts against the regulator's template, and to prove afterwards that everything was on time.
- **Priya, General Counsel / Legal approver**. Signs every outbound regulator or customer notification. Needs a side-by-side of the draft, the incident facts it was drawn from, and the redline since the last version.
- **Daniel, Data Protection Officer**. Decides whether personal data is involved and whether GDPR Art. 33/34 clocks run. Needs the data categories of affected services in front of him.
- **Elena, CISO / executive sponsor**. Wants a wall view of all open obligations across incidents, and metrics for the board.
- **Auditor / supervisor (read-only)**. Months later, needs the evidence pack: when was it classified, by whom, with what facts, what was sent to whom, when, and what changed between versions.

---

## 4. Product principles

1. **Clocks are code, drafts are AI.** Deadlines, anchors, business-day arithmetic and regime applicability are deterministic, versioned rules with citations. The language model never computes a deadline and never decides a classification. It drafts, summarises, cross-checks and explains.
2. **Humans anchor the clocks.** The classification or materiality decision is a human act, time-stamped, with the facts shown at the time. That timestamp is the legal anchor and is immutable. The awareness time may be edited freely before the first decision; afterwards only a Compliance Owner can change it, through an explicit "Correct anchor" action with a rationale that recomputes the affected clocks and leaves an evidence event.
3. **Fail closed.** If applicability cannot be determined, Clockwork shows the question, not silence. If a draft cannot be grounded in incident facts, it says which fields are missing.
4. **Evidence before everything.** Every clock event, draft version, approval, export and acknowledgement is an append-only, hash-chained record. The product is only as good as what it can prove later.
5. **Permission-aware by construction.** Graph queries and product reads run as the invoking user. Legal drafts are visible only to the roles that may see them. The Rovo agent and MCP tools inherit the caller's permissions.
6. **Runs on Atlassian.** No egress. Forge LLMs via Bedrock, Forge SQL, KVS, Realtime, Teamwork Graph. Regulator submission is by export, never by calling a third-party API from the app (v1). This is a feature for the buyer, not a limitation.
7. **Guidance, not legal advice.** Every rule shows its source article and version date. The UI says so. Customers can edit and extend rules.

---

## 5. Features

Grouped by the journey: configure, detect, decide, traverse, count down, draft, approve, prove, learn.

### F1. Entity Profile and Regime Library

- **Entity Profile** (admin, once): legal entity (or several), jurisdictions of incorporation and operation, sector tags (credit institution, PSP, insurer, essential entity, covered entity, SEC registrant, NY-licensed), supervisory authorities and their contact channels, business calendars (SEC business days with US federal holidays; UK working days), time zone of record, data residency notes.
- **Regime Library**: each regime is a versioned rule document with: applicability predicate over the entity profile and incident facts, trigger definition, clock definitions (duration, anchor event, calendar type, dependency on another submission, pause/extension rules such as law-enforcement delay under HIPAA or the SEC's Attorney General national-security delay), required content fields (mapped to the regulator's template, e.g. DORA ITS 2025/302 Annex I fields, GDPR Art. 33(3) items, SEC Item 1.05 elements, HIPAA 45 CFR 164.404(c) content), submission channel (portal, email, form) and citations.
- v1 ships 14 regimes (table in section 2.1) plus **Contractual notification** rules read from customer records. Rules are data, editable in the admin UI with a change log; Clockwork ships updates as app versions.
- **Readiness check**: a dashboard showing which regimes the profile activates, which have missing contacts or calendars, and when rules were last updated.
- As built (F1.1, ARCHITECTURE ADR-33): Clockwork's admin page holds the **Setup** checklist. Jira no longer lists app admin pages in its settings (ECO-1592), so admins open it from Administration › Connected apps ("Get started" or "Configure"), or at `/jira/settings/apps/configure/{appId}/{envId}`. Setup is a checklist of the entity profile, the roles, the services and customers, and the rule library with each regime's version and dates in force, each with where to fix it. Its **Roles** tab maps Compliance Owner, Legal Approver, DPO and Account Owner to Jira groups and project roles; a role with nothing mapped stays with project administrators (Compliance, Legal, DPO), so mapping one role never locks a team out. Apps › Clockwork gains an **Entity profile** page beside the Obligations wall: everyone reads it; Jira admins and Compliance Owners granted through a group edit it, one legal entity at a time. Each edit is reviewed first: what changes, which regimes apply, which regulators are still to name, and which obligations of open incidents it adds, removes or moves; removing one that has a decision, draft or submission needs a reason. Every change to the profile or the roles is a version in a hash-chained log with who, when and why, and the profile page shows its history. Editing calendars comes with onboarding (F12).
- As built (F1.2): Apps › Clockwork › **Services and customers** describes what Jira does not hold (ARCHITECTURE ADR-24): services (criticality, data held, the legal entities that provide them, the customers who use them), customers (country, linked JSM organisation) and the notice clauses of their contracts (within how many hours, what triggers it, how to notify). Jira admins, and Compliance Owners and Account Owners granted through a group, add, change or remove one item at a time; a customer leaves every service that lists it and cannot go while a contract names it; ids are fixed once saved, so incidents that recorded a service and notices tracked from a clause keep their references. Every change is a version with who and when, and the page lists them. The Impact tab reads it on every incident.
- As built (reporting details, 6 Dec 2026, ARCHITECTURE ADR-43): each legal entity in the profile may hold its **LEI** (ISO 17442, checked with its ISO 7064 check digits), its **reporting currency** (ISO 4217) and two **regulator contacts** (primary and second: name, email, phone with its international prefix), all optional. Notices start from them: DORA's 1.3, 1.7–1.12, 1.14 (the ultimate parent's LEI) and 1.15, and the single contact field of GDPR, SOCI, UK NIS (digital service providers), NYDFS and contractual notices ("Name, email, phone"); each says "From …" and stays editable, and while the profile lacks the value the field is "To be written" as before. Fields that ask for more than the profile holds (CERT-In's reporter and address, HIPAA's address, MAS's two numbers, the Australian ransomware report's ABN) show the primary contact beside them instead. Contacts are personal data: only people who may edit the profile see them on the profile page, and they are never logged. The Northwind demo fills them with plainly fictional values. Product calls (6 Dec 2026): a field the profile fills is still a person's field that starts from the profile, so nothing reads "missing" where a person has always written it; template versions are not bumped, because their version names the edition of the regulator's form (labels, choices, required fields), which did not change.
- As built (F1.3): Apps › Clockwork › **Regime library** lists every regime this version ships (jurisdiction, rule version, dates in force, and which of the site's entities it applies to now or from when) and shows one in plain words: when it applies, the decision that starts it and its outcomes, the law's tests, each notice with its recipient, owner, approvals and clocks ("4 hours from the decision", backstops, soft targets, closed-day relief), reminders and every source, with the rule document itself on request. It is read-only: a custom or edited rule would start legal deadlines without the golden tests every rule change ships with, and a regime stops applying when the entity profile says so, not through a switch. Custom regimes stay on the roadmap.
- As built (international regimes, ARCHITECTURE ADR-42): the library adds the UK NIS Regulations (operators of essential services, 72 hours to the sector regulator; relevant digital service providers, 72 hours to the Information Commission, with its published thresholds as the tests), OSFI (Canada: any one of 15 characteristics, a 24-hour report and a first update a day later as a target), MAS (Singapore, Notice FSM-N05 and its sister notices: 1 hour, the 24-hour Initial Incident Report of the 2025 circular, and the 14-day root cause and impact analysis), CERT-In (India: 6 hours for every Annexure I type, for any entity with Indian users) and Australia (SOCI Part 2B: 12 hours for a significant impact on availability, 72 hours for another relevant impact; Cyber Security Act Part 3: a ransomware payment report 72 hours from the payment). Each has its law's tests on the Classify tab, a notice template with the regulator's fields, cited sources and Clockwork's reading of every ambiguity on its card. A ransomware payment is recorded with the time it was made, or became known, and its clock runs from that time, not from when it is recorded. Until a payment is recorded the report asks for nothing, so incidents without one never wait on a "no payment" decision; the earliest time stated governs, so a correction to an earlier time moves the deadline and a later one never does, and the clock explanation says so. Laws not yet in force (the UK Cyber Security and Resilience Bill, MAS's 2026 consultation, India's DPDP breach rule) are named in the notes and ship as new rule versions when they apply. These regimes apply only to entities the profile places there; the Northwind demo has none.

### F2. Classification Assistant

- Lives in the incident. Shows the active regimes' trigger tests as a checklist with the facts needed (duration so far, clients affected and %, transactions, geography, data categories, criticality of service, malicious access confirmed?).
- Pre-fills facts from the incident: start time, affected services, linked customer organisations and their countries, Assets data classification tags.
- As built (F2): a **deterministic assessment** applies each regime's tests, transcribed from the primary texts with their articles, to the facts, and says "Meets the criteria", "Facts needed to assess" (with the facts that could change it) or, for GDPR and SEC, "Your judgement: these are the factors". Forge LLM proposals are deferred: Forge LLMs bill every token to the developer with no free allowance (ARCHITECTURE ADR-26). The original design follows.
- Forge LLMs **propose** a classification per regime with reasoning that cites the facts; a Compliance Owner, a Legal Approver or, for data-risk decisions, the DPO **confirms** with one click. The modal lists the legal entities the decision applies to, defaulting to every entity the Impact Graph marks as affected. The confirmation writes an immutable **Decision Record** (who, when, which facts, which rule version). For SEC, the same flow records the **materiality determination** meeting and outcome.
- Reclassification and de-classification are first-class, with reason and evidence (DORA requires justification when downgrading).
- Workflow guard: a Forge `jira:workflowValidator` blocks transitions to Resolved/Closed while any obligation is open or unacknowledged **[call]**. Four-eyes before "Mark submitted" is enforced inside the app, since recording a submission is a Clockwork action, not a Jira transition.

### F3. Impact Graph

- One panel answering: what does this incident touch, and therefore whom do we owe?
- Traversal: incident → affected services (JSM Affected Services API, Compass components) → customer organisations and their countries (JSM organisations, Assets) → data categories held by those services (Assets attributes or Confluence data inventory) → contracts with notification clauses (Assets or Jira "Contract" issues) → regulators from the Entity Profile.
- Teamwork Graph API (Cypher) adds relationships the REST APIs do not expose directly: related work items, linked Confluence runbooks and decisions, people and teams who own the services, deployments and pull requests in the window before the incident (for the root-cause section of final reports).
- Output: a visual graph plus a plain-language summary ("Affects 2 critical services, 14 EU customer organisations in 5 member states, cardholder data in scope, 3 contracts with 24h clauses"). Every statement links to its source object.

### F4. Obligation Engine and Clock Board

- On classification, the engine instantiates **Obligations** (one per regime per required submission) and **Clocks** with absolute due times computed from the anchor, calendar and dependency (an intermediate report's clock starts when the initial is marked submitted).
- Clock Board in the incident (issue panel) and across incidents (project page and global page; as built in F4.4: an Obligations wall with saved views and one row per undecided incident, and a project page with one row per incident and a readiness card): countdowns, owner, state (needs decision, not started, running, due soon, overdue, paused, submitted, amended, closed), the anchor event with its evidence link, and the next action.
- Escalation ladder: at configurable thresholds (e.g. 50%, 75%, 90%, overdue) Clockwork posts an internal comment that @mentions the owner, which makes Jira notify them by email and in-product; raising a JSM Operations alert to on-call responders is a stretch item pending scope verification. Realtime updates the board for everyone watching without refresh.
- Soft clocks: obligations with no fixed statutory period (GDPR Art. 34 "without undue delay", the SEC's pre-determination period, OSFI's "or sooner") run as soft clocks with a target and a `Target` state; they never become overdue.
- Manual obligations: anything the library does not cover can be added by hand (counterpart, due time, owner) and is tracked, drafted and evidenced like any other.
- Regimes carry effective dates; a regime that is not yet in force (UK FCA/PRA before 18 Mar 2027) is shown as upcoming and starts no clocks.
- Business-day and time-zone correctness: SEC uses US business days; UK uses working days; others are calendar hours. The due time is shown in the regulator's time zone and the user's.
- Dependent and conditional clocks: ransom-payment clocks start only when a payment is recorded; data-subject notification runs only if the DPO marks high risk; HIPAA media notice only when 500+ in one state.
- **Pause and extension** records with justification (law-enforcement request, regulator-granted extension), shown on the timeline.
- As built (US regimes, ARCHITECTURE ADR-41): the library ships **NYDFS 23 NYCRR 500.17** (a cybersecurity-incident notice 72 hours after the determination, with the three limbs of 500.1(g) as its checklist; a separate "NYDFS ransom" regime for an extortion payment: a notice within 24 hours and a written explanation within 30 days, both counted from when the payment was made), the **HIPAA Breach Notification Rule** (individuals within 60 calendar days of discovery; HHS at the same time for 500 or more, otherwise on the annual log within 60 days after the end of the calendar year; prominent media for more than 500 residents of one State; a business associate's notice to its covered entity; the 164.412 law-enforcement delay as a pause with its reason and statement: an oral statement's pause ends by itself after 30 days unless a written one replaces it for its stated period, and every running notice of the breach can be paused and resumed together) and **US CIRCIA**, shown as awaiting its final rule and starting no clocks (CISA sent the final rule for OMB review on 1 Oct 2026; nothing was in the Federal Register on 5 Dec 2026). Recording the determination or the payment asks when it was made, with the stated event time of ADR-42; until a payment is stated, the payment regime owes and asks nothing. Each notice has a template with the regulator's fields (the DFS Portal's incident and extortion-payment questions, 164.404(c), the HHS breach portal). Entities opt in through sector tags (NYDFS covered entity, HIPAA covered entity or business associate, CIRCIA covered entity).

### F5. Notification Composer

- One draft per obligation, structured field-by-field to the regulator's template (DORA ITS Annex I fields; NIS2 early-warning minimal set: suspected malicious cause, cross-border impact; GDPR Art. 33(3) list; SEC Item 1.05 elements; HIPAA content; contractual letter).
- As built (F5.1): drafting is deterministic (ARCHITECTURE ADR-29, the user's decision of 31 Oct 2026): fields fill from the incident's facts, its impact, its decisions and earlier submissions, each naming its source; narrative fields are written by people with the law's wording, guidance and the relevant facts beside them. The original LLM design follows.
- Forge LLMs (Claude via Bedrock, default `claude-sonnet-5` **[call]**) fill fields only from incident facts, the Impact Graph summary and prior submissions, with each field showing its sources. Missing facts are flagged, not invented. Tone and length rules per regulator.
- PII and secrets redaction pass before anything leaves the incident view; reviewer sees redactions.
- Versioning with diff; the intermediate and final drafts inherit from earlier submissions and highlight what changed, as the regulations expect.
- Export: PDF and structured JSON for every draft; DORA exports follow the ITS field list so compliance staff can paste or upload into the national portal. Submission is recorded manually (channel, timestamp, regulator reference number, who submitted) and that record closes the clock.
- As built (F5.2): a saved version exports as PDF or JSON from the Drafts tab, with flagged details masked, once every required field has a value; each export is evidence of who took which version. A submission recorded from the draft names the version that was filed.
- As built (F5.3, narrative proposals): the Clockwork agent in Rovo, or an MCP client acting for the person, may propose the words of a notice's free-text fields (`cw-propose-text`, a CREATE action, so Rovo asks the person first). Only long free-text fields a person writes, with nothing Clockwork fills or prefills, take a proposal; times, numbers, choices and every filled field are refused, so no proposal can reach a deadline or a clock. Each proposal is evidence (`draft.proposed`: the words, what they were written from, who ran the agent); it waits beside its field in the Drafts tab, marked as a proposal, with every zoned time it states checked against awareness and flagged when it is earlier. A person accepts it, which saves a new version naming the proposal, or dismisses it (`draft.proposal_dismissed`). Only the person with the role that may write the notice can do either, and only that role may run the action. The proposal runs on the customer's Rovo credits; Clockwork itself still calls no LLM (ADR-29).
- Amendments: SEC 8-K/A, DORA reclassification, GDPR phased notification are modelled as follow-on obligations.

### F6. Approval Workflow

- Roles mapped to Jira groups or project roles: Compliance Owner, Legal Approver, DPO, Executive, Account Owner (owns contractual customer notices). Each regime declares which roles must approve.
- Approval is a signed action with the draft hash. Any edit after approval invalidates it and says so. Four-eyes enforced by validator before "Mark submitted".
- Side-by-side review: draft, source facts, previous version diff, regulator checklist.
- As built (F6.1, ARCHITECTURE ADR-31): an approval binds to one saved version and its content hash, in one of the roles the regime's rule names; a newer save leaves it in the record but no longer applying, and the Drafts tab says what changed since. Four-eyes: no one who wrote the text (saved any version since the last fully approved one) may approve it, and two required roles take two people. Approval waits for every required field and for the text to be on the current edition of the form. Recording a submission needs the approvals on the version filed; without them the person gives a reason, and the board and the evidence say the notice was filed without them. When an approved version and a newer one exist, the person says which was sent. Exports state who approved the version, or that it awaits approval. As built (F6.2): "Request approval" posts an internal comment that @mentions everyone who could approve (never the draft text); an approver may withdraw their approval, with a reason, before filing; the Obligations wall has an _Awaiting approval_ view; reminder comments say where each notice's approval stands. Role mapping is built (F1.1): a Jira admin maps each role to groups or project roles on the Roles tab of Clockwork's settings.

### F7. Evidence Vault

- Append-only event log per incident (hash-chained; each entry includes previous hash), covering: facts captured, classification proposals and decisions, clock creation and state changes, drafts and versions, approvals, exports, submissions, acknowledgements, pauses.
- A Confluence **Regulatory Record** page per incident, generated and kept current, with the timeline and links. Permission-restricted to the compliance space.
- **Evidence Pack** export (ZIP: PDF timeline, all submitted documents, decision records, JSON log) for supervisors and auditors.
- Auditors work from the restricted Confluence Regulatory Records space and the exported Evidence Pack. Clockwork never shows a user data about an incident they cannot open in Jira.
- As built (F7.1, F7.2): the incident panel's Evidence tab shows the chain in words, expands each event, copies hashes and verifies the chain on the server; Executive and Auditor are mappable roles that see it. The Evidence Pack is a ZIP downloaded from the tab and recorded as evidence: the record as a PDF (obligations and outcomes, decision records with their facts, the timeline), every filed notice, the decision records and the log as JSON, a manifest of SHA-256 digests and instructions for verifying the chain with any SHA-256 tool. As built (F7.3): Clockwork creates a restricted Confluence space "Regulatory Records" the first time an incident records evidence and keeps one page per incident current with the record, its evidence pack attached; the incident gets a link comment only. Its readers are the groups mapped to the evidence roles; a Jira admin can give themselves access from the Setup page. Clockwork is therefore a Jira and Confluence app (ARCHITECTURE ADR-36).
- As built (F7.4, supervisor view): a supervisor, auditor or internal reviewer can check the record without trusting Clockwork and without a Jira account. The Evidence tab's Replay rebuilds the clocks exactly as they stood right after each recorded event, from the chain alone, with the deterministic engine (ADR-4): what was owed, to whom, by when, and what changed at that step. The evidence pack carries the same replay (`replay.json`), the timeline in words (`timeline.json`) and `verify.html`, a self-contained page that runs in any browser from the unpacked folder: it recomputes every file digest against the manifest and every event hash and link (the checks VERIFY.txt describes), names the first event that breaks, and then lets the reader step through the timeline and the replay. It loads nothing, sends nothing (a `default-src 'none'` policy), writes pack content as text only, and its SHA-256 is written out in the file so it depends on no library. The replay uses the entity profile and rules in force when it is built, and says so.

### F8. Rovo agent "Clockwork"

- Conversational access for every persona, grounded in the engine, never free-form legal opinion.
- Actions (rovo:action, also used by MCP): `list_open_obligations(incidentKey?)`, `explain_regime(regimeId, incidentKey)`, `classification_status(incidentKey)`, `impact_summary(incidentKey)`, `draft_notification(obligationId)`, `what_changed_since(obligationId)`, `evidence_pack(incidentKey)`, `simulate(scenario)`.
- Conversation starters: "What do we owe and when for INC-412?", "Which notification is due first and who must approve it?", "Does this incident meet DORA's major criteria yet?", "Which customers have contractual 24-hour clauses here?", "Draft the NIS2 early warning", "What changed since the initial notification?", "Show me everything overdue across all incidents", "Run a tabletop for a ransomware scenario at our Irish entity".
- rovo:skill `regulatory-incident-clocks` (SKILL.md) so other Rovo agents, including an incident-management agent, can invoke the actions with correct usage guidance.
- As built (F8, ARCHITECTURE ADR-37): the agent "Clockwork" has seven read-only actions, `cw-list-obligations`, `cw-explain-regime`, `cw-classification-status`, `cw-impact-summary`, `cw-what-changed`, `cw-draft-notification` and `cw-evidence-pack`, each run as the asking user through the same services as the incident panel, so it never says what the panel would not show them. Answers give every time in the user's Jira time zone with UTC, and the regulator's zone beside it; every answer ends with the next action, its owner and where to take it. "Draft the NIS2 early warning" shows the notice as Clockwork fills it now, each field with its source and the required fields still missing, and saves nothing: people edit, save and approve in the Drafts tab. "What changed since the initial notification?" compares with the version filed, or for a follow-up report with the filed notice it follows, and lists facts that moved since the save. The evidence action verifies the chain and says where the pack and the Confluence record are; the pack is downloaded in the Evidence tab, where the download is recorded. With no incident named, the actions use the one in view; the obligations list covers every incident the user can see. Drill incidents are marked DRILL in every answer; a drill is an incident whose evidence records Drill Mode's start, never one that only carries the `clockwork-drill` label. `simulate` arrives with Drill Mode (F10).

### F9. MCP server (rovo:mcp)

- Exposes the six read and draft actions as tools at `mcp.atlassian.com/forge/<appId>` so a Slack incident bot, Claude or Cursor used by the response team can ask "what do we owe" during the bridge, with the invoking user's permissions. The drill and evidence-pack triggers are not exposed, so an external agent can never create incidents. Ships an open-source `skill.md` describing safe use.
- As built (F9): the `cw-mcp` server exposes `cw-list-obligations`, `cw-explain-regime`, `cw-classification-status`, `cw-impact-summary`, `cw-what-changed` and `cw-draft-notification`; the evidence pack stays in Jira. Their input schemas are generated from the contracts' zod schemas (`npm run manifest:actions`, checked by a test). `mcp/skill.md` explains how an admin enables the server, how a client connects with OAuth 2.1, what each tool answers and how to use it safely. A tool that cannot act as the user answers with a permission error; it never falls back to the app's identity.

### F10. Drill Mode (tabletop)

- Run a simulated incident against the real Entity Profile and regimes: the clocks run on a virtual timeline (default 60×, so a four-hour clock elapses in four minutes) driven by chained async events, which means escalations, drafts, approvals and evidence events really fire, all marked DRILL, and a drill report is written. DORA (Art. 24–26) and NIS2 expect resilience testing; this makes the test a button. It is also the safest live demo.
- As built (F10, ARCHITECTURE ADR-39): Apps › Clockwork › **Drills** starts a drill from one of three scenarios (DORA payments outage; ransomware at a hospital group in the US and EU; SEC materiality at a US-listed company), for one legal entity or all of them, at 15×, 60× (default), 240× or 720×, in a project the person picks. Jira admins and Compliance Owners start and end drills; everyone who can open the incident follows it. Each drill is a real Jira incident labelled `clockwork-drill` with a `DRILL · ` summary, whose clocks, escalations, comments, drafts, approvals, filings, exports and evidence run on its virtual clock and say DRILL; real incidents are untouched, and the wall shows drills only behind its Drills toggle. A drill ends when a person ends it, when every obligation is closed, or 1.5 real hours after it started. Its report (met, late or missed against each virtual deadline, time to classify, time to first notice, approval latency, escalations fired) is on the Drills page and downloads as PDF or JSON. Drills never get a Confluence record.

### F11. Portfolio and Metrics

- Global page: all incidents with open obligations, time-to-classify, time-to-first-notification versus deadline, overdue count, regimes most triggered, approval latency. Exportable for board reporting.
- As built (F11, ARCHITECTURE ADR-40): Apps › Clockwork › **Portfolio** reports a chosen period (last 30 or 90 days, last 12 months, this or last quarter, this or last year; last 90 days by default, in the user's own zone) across the incidents created in it that the user can open in Jira. It shows incidents with open obligations; time to classify (awareness to the first decision; median and longest); the first notification against its deadline (on time or late, median time after awareness and median margin); statutory deadlines met on time, late or missed, and overdue now (counted per notice; soft targets have no deadline to meet); the regimes most triggered (found notifiable), as bar meters; approval latency (request to full approval; median, longest, and notices still waiting); and notices filed without approval. Every figure is derived from the evidence log, evaluated now, and lists the incidents behind it in the table below. Drill incidents (by their evidence, not by the `clockwork-drill` label, which anyone who edits an issue can add) are left out and counted in a note; demo incidents (`clockwork-demo`) are counted and marked Demo. Compliance Owners, Executives, Auditors and Jira admins may read it; a role held only through a project role covers that project's incidents. A report covers at most 500 incidents and says when it was cut. CSV and JSON exports (figures with their incidents, one row per incident, the disclaimer) are built in the browser from the report on screen.
- As built (workflow guard, ADR-40): Clockwork ships a Jira workflow validator, "Clockwork – no open regulatory obligations". Added by a Jira admin to the transitions into Done statuses (the Setup page says how), it refuses to close an incident while it owes a statutory deadline now (a decision needed, or a notice running, due soon or overdue), naming up to five of them and pointing to the Clockwork panel. Reports that wait on an earlier one, soft targets, paused, filed and not-required obligations pass, as do drill incidents (by their evidence; the `clockwork-drill` label alone does not make one). An incident nobody has decided yet is held like any other, since its provisional clocks run from awareness. If Clockwork cannot read its data within five seconds, the transition goes through and the error is logged. Without the validator, the issue panel warns, by the same rule, when an incident already sits in a Done status.

### F12. Zero-config onboarding and demo seed

- On install, Clockwork provisions: the JSM fields it needs (Regulatory classification, Awareness time, Classification time), the roles, a Confluence space "Regulatory Records", and, if the admin opts in, a demo Entity Profile (the Northwind group: an Irish payment institution with a UK branch, its NIS2-covered ICT services subsidiary and its SEC-listed parent) with 12 customer organisations across 6 countries, 4 services with data tags, 3 contracts and 2 historical incidents, created as real JSM organisations, Assets objects where Assets is available (otherwise Clockwork's own service records), Confluence pages and Jira issues. Judges can run the full flow in two minutes.
- As built (F12, ARCHITECTURE ADR-38): the admin page's **Setup** checklist starts with the site's readiness: the incident project (the Jira Service Management projects with an `Incident` or `[System] Incident` work type; with none, the admin creates an IT service management project there, as its lead, or creates one in Jira and checks again), the Northwind demo, the Confluence record and Rovo (which Clockwork cannot detect from inside Jira, so the item informs, with no ready or missing mark). **Load the demo** runs as a job, step by step, with progress on the page: the entity profile, the services and customers with the customers as JSM organisations on the project's service desk, the Account Owner, Executive and Auditor roles mapped to the project's Administrators where nothing is mapped (so one person can try everything but approving their own notice), the live Journey A incident ("[Demo] Card authorisation failures, EU": auth-gateway and card-vault affected, Acme Ltd named, awareness at creation), two past incidents decided and filed by the real engine and resolved (a DORA major incident with its three reports, and one that needed no notice), and the Confluence record. Every incident it creates is labelled `clockwork-demo`; its evidence opens with a demo mark, its events are recorded by Clockwork at the time the demo ran, and the Evidence tab, the PDF, the Confluence page and every notice exported from it (PDF and JSON: "DEMO DATA — not a real filing") say it is demo data, not a legal record. If the project requires a field the demo cannot fill, the step says which, in Jira's words. It refuses a site with its own entity profile or catalogue, and the card says so before anyone presses anything, with no start button (product call of 5 Dec 2026), is safe to run twice, and a failed or stalled run resumes where it stopped; a load after a removal creates a fresh live incident and leaves any incident the removal kept to the person (product call of 6 Dec 2026). **Remove demo data**, confirmed in a modal that lists what goes and what stays, deletes only the incidents the demo created, that still carry the stamp it set when it created them, and that nobody has edited, commented on, given sub-tasks or recorded anything on in Clockwork (a label alone proves nothing: anyone can add it, so a lookalike is never adopted or deleted), trashes their record pages, deletes the organisations it created unless customers, another service desk or other requests use them, and puts back the catalogue and role mapping if nobody saved them since; it keeps the entity profile, and says what it left and why. Jira fields provisioned on install, Assets objects and contracts are not part of it.

### F13. Awareness forensics

- Most notification clocks run from awareness, and a supervisor's first question after a late notice is "when did you become aware, and how do you know?". Until a person records otherwise, Clockwork takes awareness from the incident's creation, which is often later than the organisation knew.
- As built (F13, ARCHITECTURE ADR-44): the summary card of the Clocks tab carries an **awareness line**: the awareness every clock runs from, how it was set (incident created, corrected by, kept after review by), and whether anything says the organisation knew earlier. When opened, the panel reads the incident's signs as the viewer, in parallel, within a 4-second budget: times people wrote in the description and comments (only explicit, zoned times; a time without a zone is never guessed), issues linked to it and raised in the day before, JSM Operations alerts in the day before that name the issue or an affected service (opened, and acknowledged by a person), Confluence pages naming them, and the pull requests and deployments the Teamwork Graph links to it. Each sign has a strength: a person acting (an acknowledged alert, a written time, a fix, revert or rollback), a system knowing (an alert, a linked ticket), or context (a page, an ordinary pull request), which never raises the flag. A credible sign more than 5 minutes before awareness flags **"Earlier sign 14 min before awareness"** with the sign, the person's own words, and how many deadlines an earlier awareness would move. **Review awareness** opens a Forge modal with every sign, earliest first, the sources it could not read, and each deadline before and after. The person records awareness as the earliest sign, another time, or kept, with a reason, as a legal action bound to the signs they saw: if a sign changed since, the server refuses and the person looks again. Clockwork never moves a clock on its own. Before the first decision anyone who may edit the incident can record it; after a decision or filing, and for any time later than the ticket, only a Compliance Owner. It cannot be stated after the first decision or filing that rested on it, in the future, or more than a day before the earliest sign, and a correction that would take out of scope a regime with a decision, notice or filing is refused. Decisions stand as recorded. The evidence records the statement (time, previous time, reason, the signs cited by kind, time and link, never their words, and the sources that could not be read); the board, wall, escalations, drafts, closing guard and portfolio all count from it. The Rovo agent and MCP clients ask the same question with `cw-awareness-check`, read-only. The demo's live incident carries a responder's note that the on-call engineer was paged 14 minutes before the ticket; the past DORA incident shows awareness corrected to its page before its first decision.

### Out of scope for v1 (non-goals)

- Direct API submission to regulator portals.
- Legal advice or jurisdictional completeness beyond the shipped regimes.
- Replacing JSM incident management, Statuspage or customer comms tooling.
- Personal-data discovery or DSAR handling.

---

## 6. User journeys

### Journey A: DORA payments outage (the demo)

1. 01:12 Maya declares INC-412 "Card authorisation failures, EU" in JSM, links affected service `auth-gateway`.
2. Clockwork's panel appears: "No obligations yet. Awareness recorded 01:12. DORA major test: critical function yes; duration 0h; clients affected unknown." It asks for clients affected and whether malicious access is suspected.
3. 01:40 Facts fill in (Impact Graph: 14 EU customer organisations, 5 member states, cardholder data in scope). The assistant proposes "DORA: major (material impact on clients and geography; critical function affected)". Tomasz, notified by Clockwork's @mention, confirms at 01:44. Decision Record written.
4. Clocks start: DORA initial due 05:44 (4h from classification), NIS2 early warning due 01:12 next day, GDPR assessment pending DPO, SEC materiality meeting requested, 3 contractual notices due within 24h. The UK FCA/PRA regime appears as upcoming (effective 18 Mar 2027) with no clock.
5. 01:50 The DORA initial notification draft is ready, field by field, with sources. Priya approves at 02:30 after one edit. Export; Tomasz submits on the national portal at 02:41 and records the reference. The clock closes; the intermediate clock starts (due 02:41 + 72h).
6. Rovo: "What do we owe next?" → "NIS2 early warning in 22h 10m (owner Tomasz); contractual notices to Acme, Globex, Initech in 21h; GDPR decision pending Daniel."
7. Day 30: final report draft inherits from the intermediate and highlights changes; evidence pack exported for the supervisor.

### Journey B: Ransomware at a hospital group (US + EU)

HIPAA breach presumption, 60-day individual notices and HHS portal; GDPR 72h for the EU clinic; NYDFS 24h extortion-payment notice when a payment is recorded; CIRCIA placeholder. The DPO panel shows data categories per service; the Impact Graph shows which clinics' systems were touched.

### Journey C: SEC materiality at a US-listed SaaS

No fixed clock until the materiality determination; Clockwork tracks the "without unreasonable delay" expectation, schedules the determination meeting, records the outcome, then runs the 4-business-day clock with the US holiday calendar, and drafts Item 1.05 content (nature, scope, timing, material impact or reasonably likely impact), with an 8-K/A follow-on if facts change.

---

## 7. Architecture

### 7.1 Forge modules (manifest sketch)

```yaml
modules:
  jira:issuePanel:        # Clock Board + Classification Assistant + Composer (Custom UI)
  jira:projectPage:       # Incident portfolio for the JSM project
  jira:globalPage:        # Org-wide obligations wall, Regime Library, Entity Profile, Drill Mode
  jira:adminPage:         # Setup, roles, calendars, demo seed
  jira:customField:       # Regulatory classification, Awareness time, Classification time (string/datetime)
  jira:workflowValidator: # Block resolve/close while obligations open (four-eyes is enforced in the app)
  trigger:                # avi:forge:installed:app, avi:jira:created:issue, avi:jira:updated:issue (incident projects)
  scheduledTrigger:       # every 5 min: clock evaluation + escalations; nightly: regime rule sanity
  consumer:               # async events: draft generation, impact traversal, evidence pack build
  sql:                    # Forge SQL: regimes, obligations, clocks, decisions, drafts, evidence log
  llm:                    # Forge LLMs (claude)
  rovo:agent / action / skill / mcp
  confluence:contentAction or REST usage: Regulatory Record pages
permissions:
  scopes: read:jira-work, write:jira-work, read:incident:jira-service-management,
          write:incident:jira-service-management, read:servicedesk-request, read:cmdb-object:jira (Assets),
          read:confluence-content.all, write:confluence-content,
          read:graph:issue:jira, read:graph:user:atlassian, read:graph:team:atlassian,
          read:graph:page:confluence, read:graph:pull-request:external, read:graph:deployment:external,
          storage:app
  # Forge Realtime needs no module; confirm any scope requirement in the spike.
  # No external egress declared → eligible for Runs on Atlassian.
```

### 7.2 Components

- **Rule Engine** (TypeScript, pure functions, 100% unit-tested): evaluates applicability predicates, instantiates obligations, computes due times with calendars and time zones, handles dependencies, pauses and amendments. Rules stored in Forge SQL as versioned JSON with citations; a JSON Schema validates them.
- **Context Resolver**: gathers incident facts from Jira/JSM REST (fields, affected services, organisations, Assets objects) and Teamwork Graph API (Cypher neighbourhoods) and produces a normalised **Incident Context** document with provenance per fact. Falls back gracefully when the graph is unavailable (preview) and says so.
- **Classification Service**: runs rule tests over the context; asks Forge LLMs for a proposal with reasons when facts are ambiguous; writes Decision Records.
- **Composer Service**: per-regime templates; Forge LLMs `chat()` with tools (`get_fact`, `list_sources`) so every field is grounded; redaction pass; versioning and diff.
- **Evidence Service**: append-only `evidence_event` table with SHA-256 chaining; Confluence page renderer; ZIP pack builder (async).
- **Notifier**: internal Jira comments with @mentions (which trigger Jira notifications), Forge Realtime channel per incident and per project; JSM Operations alerts are a stretch item pending scope verification.
- **UI**: Custom UI (React) with Atlassian Design System; Atlaskit DynamicTable for the portfolio and regime tables (ADR-28); the Clock Board uses live countdowns and a timeline component.
- **Rovo layer**: actions call the same services; agent prompt restricts answers to engine output and cites objects.

### 7.3 Data model (Forge SQL)

- `entity_profile(id, name, legal_entities[], jurisdictions[], sector_tags[], regulators[], calendars, tz)`
- `incident(issue_key, entity_ids[], is_drill, awareness_at)`
- `regime(id, version, name, citation, applicability_json, trigger_json, clocks_json, content_schema_json, channel, active)`
- `incident_context(incident_key, captured_at, facts_json, provenance_json)`
- `decision_record(id, incident_key, regime_id, type[classification|materiality|reclassification|data_risk], outcome, decided_by, decided_at, facts_hash, rule_version)`
- `obligation(id, incident_key, regime_id, kind[initial|intermediate|final|early_warning|notice|customer], owner_role, state)`
- `clock(id, obligation_id, anchor_event, anchor_at, duration, calendar, due_at, paused_at, resumed_at, extension_json, closed_at)`
- `draft(id, obligation_id, version, fields_json, sources_json, redactions_json, created_by, created_at, hash)`
- `approval(id, draft_id, role, approver, approved_at, hash)`
- `submission(id, obligation_id, channel, submitted_by, submitted_at, regulator_ref, draft_id)`
- `evidence_event(seq, incident_key, type, payload_json, actor, at, prev_hash, hash)`
- `contract_clause(id, org_id, hours, channel, source_ref)`

### 7.4 Teamwork Graph usage (API path)

Graph reads the Context Resolver runs as the user (persisted Cypher, or a curated field where one exists):

- Incident → linked work items → owning teams and people (for the "who to involve" and final-report root-cause sections).
- Service → Confluence pages (runbooks, data inventory, prior decisions about the service).
- Window before incident → deployments and pull requests touching the service (root cause and "measures taken").
  Per Atlassian's current docs the app uses the API path only (not a connector) **[call]**; access needs an org-admin install and one `read:graph:*` scope per object type read; there is no allowlisting since the API entered preview on 15 Oct 2026. Ad-hoc runtime Cypher is closed to new apps, so each traversal is registered as a persisted query. All graph reads degrade to REST when unavailable.

### 7.5 Security and trust model

- All product reads `asUser`; app-level writes only for its own fields, comments and evidence pages.
- Drafts and evidence restricted by role (Jira project roles mapped in admin); the Regulatory Records space has restricted permissions set by the app on creation.
- Forge LLMs keep data inside Atlassian; prompts contain only the Incident Context and templates; no training; moderation per Atlassian.
- Hash-chained evidence; export includes the chain so integrity can be verified offline.
- Clear disclaimer and per-rule citations; rule edits are logged.

---

## 8. Why Forge and Atlassian specifically

The incident already lives in JSM; the services, customers and data tags already live in JSM, Assets and Confluence; the people and the history already live in the Teamwork Graph. Clockwork does not need an integration project because the context it needs is the customer's existing Atlassian estate. Forge gives it a security story the buyer can approve in one meeting (Runs on Atlassian, no egress, Atlassian-hosted Claude), and Rovo plus MCP give every responder and every external agent the same grounded answers. No standalone RegTech tool can say any of that.

---

## 9. Mapping to the judging criteria

- **Technological Implementation (20%)**: deep, non-trivial use of JSM (incidents, affected services, organisations, Assets), Forge SQL, scheduled and async execution, workflow validators, custom fields, Realtime, Forge LLMs with tool-grounded drafting, Teamwork Graph API, Rovo agent/actions/skill, MCP. Deterministic rule engine with full test coverage.
- **Design (20%)**: a complete product with onboarding, admin, roles, approvals, exports, auditor view and drill mode; native ADS UI; zero-config seed.
- **Potential Impact (20%)**: a named, regulated, paying audience with statutory deadlines measured in hours and fines measured in percent of turnover; cited regimes and dates; no Marketplace competitor.
- **Innovation (20%)**: first product to derive regulatory obligations from incident context, anchor clocks on recorded human decisions, and make the evidence trail the product; first regulatory tool inside the responders' incident; agent and MCP surfaces nobody in RegTech has.
- **Presentation (20%)**: the demo has a visible moment of truth (clocks start) and a human story (Maya and Tomasz), under three minutes.

Bonus tracks: Rovo agent + skill + actions (Best Agents), rovo:mcp with skill.md (Best MCP), Teamwork Graph API (Best TWG), Marketplace submission (Best Marketplace).

---

## 10. Demo video script (2:45)

1. 0:00–0:20 Hook: "At 01:12 a payments outage starts. By 05:44 you must have told your regulator, in their format, or face a fine. Nobody on the bridge knows that." One real number on screen: DORA 4 hours.
2. 0:20–0:50 Declare INC-412 in JSM. Clockwork panel: awareness recorded; Impact Graph fills: 14 EU customers, 5 member states, cardholder data. Assistant proposes "DORA major", Tomasz confirms. Clocks start.
3. 0:50–1:30 Clock Board: DORA 4h, NIS2 24h, GDPR pending DPO, SEC materiality meeting, 3 contractual 24h notices. Open the DORA draft: fields with sources; approve; export; record submission; intermediate clock starts.
4. 1:30–1:55 Rovo: "What do we owe next and who approves?" Then in Claude (MCP): same question from the bridge.
5. 1:55–2:20 Evidence Pack and Confluence Regulatory Record; drill mode in 10 seconds.
6. 2:20–2:45 Architecture card (Forge modules on screen, Runs on Atlassian), bonus tracks named, who buys it, Marketplace listing.

---

## 11. Go-to-market

- **Marketplace listing**: the hackathon build is listed free with licensing disabled, so installs from the judges' sharing link are never gated **[call]**; paid tiers (by regulated entities and regimes, per site per month, with a free Drill Mode tier) follow in a later version. JSM Premium is required for Assets-based features; Standard is supported with a reduced Impact Graph.
- **Channels**: Atlassian Solution Partners in financial services (DACH, Benelux, Nordics, UK, Ireland); operational-resilience consultancies who run DORA programmes; Atlassian's own FS vertical team.
- **Design partners**: three EU fintechs or payment institutions already on JSM for incidents; offer free during the hackathon in exchange for a quote in the video.
- **Expansion**: regime packs sold as add-ons (APAC, LATAM), connector to regulator portals once APIs exist, customer status-page integration.

---

## 12. Success metrics

- Time from classification to first approved draft under 30 minutes in drills.
- 100% of clocks with a time-stamped human anchor and evidence.
- Zero overdue regulator submissions for design partners over 6 months.
- Evidence pack accepted by a supervisor without follow-up questions.

---

## 13. Risks and mitigations

- **Rule correctness**: encode from primary texts with citations and version dates; show "guidance, verify with counsel"; make rules editable; ship a test suite per regime; pay a regulatory lawyer for a two-hour review before submission **[call]**.
- **Teamwork Graph preview**: no allowlisting since 15 Oct 2026, but the admin grants each `read:graph:*` scope and a missing scope returns empty results, not an error; every graph read has a REST fallback; the video shows the graph path.
- **Marketplace listing as an individual**: Atlassian support confirmed (ECOHELP-179580, 30 Oct 2026) that an individual can register a developer space and publish a free app without a business entity; listing questions go to the Marketplace support form.
- **JSM feature availability** (Major incident, Assets need Premium): support plain fields and a "Part" of the flow without Assets; detect edition at install.
- **LLM hallucination in drafts**: tool-grounded generation only, missing facts flagged, human approval mandatory, hashes on approved text.
- **Forge execution limits**: heavy work (impact traversal, pack build, drafts) runs on async events; UI never waits on an LLM call longer than its timeout, Realtime pushes completion.
- **Scope creep**: v1 is the 14 regimes plus contracts, one demo profile, one incident type. Everything else is roadmap.

---

## 14. Roadmap after the hackathon

- Regulator portal connectors where APIs exist; email submission with receipts.
- More regimes (state breach laws, PSD3, Japan FSA, Brazil LGPD/BCB, Hong Kong HKMA, UAE).
- Statuspage and customer-notification automation driven by contractual clocks.
- Post-incident review integration: feed JSM PIR into the final report.
- Agent connector so Clockwork can be assigned follow-up obligations as work items and chase approvers.

---

## 15. Scope tiers and the cut line **[call]**

The plan assumes judges install Clockwork from the sharing link onto their own site, where no Assets schema, services, organisations or Confluence space exist and the Teamwork Graph holds only what the seed creates, and only if the judge grants the graph scopes. The REST-only path with the seeded demo is therefore the primary judged path; the Teamwork Graph path is demonstrated in the video on the builder's site.

- **Tier 1, must ship:** Journey A end to end; DORA, NIS2, GDPR and SEC with full composer templates and golden tests; Entity Profile and Regime Library; Classification Assistant with Decision Records; Impact Graph (REST sources); Clock Board with escalations and Realtime; Composer with approvals, exports and submission records; Evidence Vault with Confluence record and pack; Rovo agent with the eight actions; rovo:mcp; admin wizard and demo seed; Marketplace submission.
- **Tier 2, ship if time allows:** the remaining ten regimes as active clocks with the generic notice template (full templates later); Drill Mode on the virtual clock; portfolio metrics; Teamwork Graph API enrichment behind a flag; workflow validator.
- **Tier 3, roadmap:** JSM Operations alerts, dashboard gadget, portal connectors.

A regime shipped with applicability and clocks but only the generic template counts as active and is labelled "generic template" in the UI.

## 16. Build plan outline (for the implementation plan that follows)

1. Forge scaffold, Forge SQL schema, rule engine with tests (DORA, NIS2, GDPR, SEC first).
2. Context Resolver (JSM REST, Assets, organisations) and Impact Graph UI; Teamwork Graph API behind a feature flag.
3. Classification Assistant with Decision Records; workflow validator.
4. Obligation Engine, Clock Board, scheduled evaluation, escalations, Realtime.
5. Composer with Forge LLMs tool-grounding, versioning, approvals, exports.
6. Evidence Vault, Confluence record, Evidence Pack.
7. Rovo agent, actions, skill; rovo:mcp; skill.md.
8. Remaining regimes, Drill Mode, portfolio metrics, demo seed, admin.
9. Marketplace listing, video, Devpost submission.

---

## 17. Decisions made for you (change any)

- Name "Clockwork"; Specialized Industries category; four bonus tracks.
- Teamwork Graph via the API path only; no connector in v1.
- Zero egress in v1; submissions recorded manually after export.
- Default model `claude-sonnet-5` for drafting, `claude-haiku-4-5` for summaries; no temperature parameters (required for Sonnet 5).
- Workflow validator blocks resolution while obligations are open.
- Custom UI with Atlassian Design System and Atlaskit DynamicTable for tables.
- Demo group "Northwind" (an Irish payment institution with a UK branch, a NIS2-covered ICT services subsidiary, and a US-listed parent) so DORA, NIS2, GDPR and SEC fire in one incident without double-counting DORA and NIS2, and the UK regime shows as upcoming.
- Multiple legal entities per Entity Profile; every incident evaluates all entities unless the Classify tab narrows "Entities affected".
- Licensing disabled in the hackathon build; nothing is gated for judges.
- Draft exports and evidence packs attach to the restricted Confluence Regulatory Record, never to the Jira issue; the issue gets a link comment only.
- Drills run on a virtual clock through chained async events so real escalations and evidence fire in compressed time.

---

## 18. Sources

- Codegeist 2026 overview and rules: https://codegeist2026.devpost.com , https://codegeist2026.devpost.com/rules
- DORA time limits (CDR 2025/301): https://advisera.com/cdr-2025-301/time-limits-for-the-initial-notification-and-for-the-intermediate-and-final-reports/ ; reporting template (ITS 2025/302): https://www.springlex.eu/en/packages/dora/its-ir-regulation/article-1/ ; ESMA operational instructions (Sept 2026): https://www.esma.europa.eu/sites/default/files/2026-09/DORA_Incident_reporting_-_Operational_instructions.pdf ; classification (RTS 2024/1772) summary: https://www.cm-alliance.com/cybersecurity-blog/how-to-classify-a-major-ict-related-incident-under-dora and https://www.fma.gv.at/en/dora-ict-related-incidents/ ; DORA entity count (secondary): https://sbs-software.com/fr/insights/risque-regulation-reporting/registre-dora-conformite-reglementaire-europe/
- NIS2 timelines: https://timelex.eu/fr/node/635 ; entity estimates (secondary): https://b2b-europe.telekom.com/fileadmin/user_upload/downloads/NIS2_ePaper.pdf , https://www.ey.com/en_ie/are-you-ready-for-nis2-how-will-it-impact-your-organisation-are-you-prepared
- SEC Form 8-K Item 1.05: https://www.mofo.com/resources/insights/240625-u-s-sec-issues-updated-guidance-on-cybersecurity-disclosure ; https://hunton.com/insights/legal/sec-finalizes-cybersecurity-disclosure-requirements
- NYDFS 500.17: https://www.law.cornell.edu/regulations/new-york/23-NYCRR-500.17 ; https://www.bakerlaw.com/insights/nydfs-significantly-amends-cybersecurity-regulation/
- HIPAA Breach Notification Rule: https://www.accountablehq.com/post/hipaa-breach-notification-rule-60-day-deadline-and-hhs-ocr-requirements
- UK FCA PS26/2 and PRA PS7/26: https://www.sidley.com/en/insights/newsupdates/2026/04/uk-operational-incident-and-third-party-reporting ; https://www.cov.com/en/news-and-insights/insights/2026/04/uk-regulators-finalise-unified-operational-incident-and-third-party-reporting-regime ; UK NIS and the Cyber Security and Resilience Bill: https://www.traverssmith.com/knowledge/knowledge-container/the-uk-s-new-cyber-security-and-resilience-bill/
- OSFI advisory: https://www.osfi-bsif.gc.ca/en/guidance/guidance-library/technology-cyber-security-incident-reporting ; report instructions: https://www.osfi-bsif.gc.ca/en/guidance/guidance-library/osfi-technology-cyber-incident-report-detailed-instructions
- MAS Notice FSM-N05: https://www.mas.gov.sg/regulation/notices/notice-fsm-n05 ; Circular MAS/TCRS/2025/08: https://www.mas.gov.sg/-/media/mas/regulations-and-financial-stability/regulatory-and-supervisory-framework/risk-management/trs-circulars/mas-tcrs-2025-08-circular-on-financial-institution-incident-reporting.pdf ; CERT-In Directions of 28 Apr 2022: https://www.cert-in.org.in/PDF/CERT-In_Directions_70B_28.04.2022.pdf and FAQ: https://www.cert-in.org.in/PDF/FAQs_on_CyberSecurityDirections_May2022.pdf
- Australia SOCI Act 2018: https://www.legislation.gov.au/C2018A00029/latest/text ; Cyber Security Act 2024: https://www.legislation.gov.au/C2024A00098/latest/text ; Ransomware Payment Reporting Rules 2025: https://www.legislation.gov.au/F2025L00278/latest/text ; UK NIS Regulations 2018: https://www.legislation.gov.uk/uksi/2018/506 ; Cyber Security and Resilience Bill: https://bills.parliament.uk/bills/4035
- CIRCIA status: https://www.hunton.com/privacy-and-cybersecurity-law-blog/cisa-plans-to-finalize-cyber-incident-reporting-regulations-in-september-2026 ; https://www.paubox.com/blog/circia-final-rule-white-house-deadlines-set-scope-open
- Competitors: incident.io DORA post https://incident.io/blog/dora-compliance-incident-management ; OneTrust Incident & Breach Response https://aem-int.onetrust.com/products/privacy-incident-management ; Marketplace searches (JSM Incident Timeline https://marketplace.atlassian.com/apps/1234673 , System Alert Manager https://marketplace.atlassian.com/apps/2245091284 , AfterIncident https://marketplace.atlassian.com/apps/155684436 )
- Forge platform: Forge LLMs models https://developer.atlassian.com/platform/forge/runtime-reference/forge-llms-models/ ; @forge/llm reference https://developer.atlassian.com/platform/forge/runtime-reference/forge-llms-api-reference/ ; llm module https://developer.atlassian.com/platform/forge/manifest-reference/modules/llm/ ; workflow validator https://developer.atlassian.com/platform/forge/manifest-reference/modules/jira-workflow-validator/ ; JSM Affected Services API https://developer.atlassian.com/cloud/incidents/rest/api-group-affected-services/ ; Jira events https://developer.atlassian.com/platform/forge/events-reference/jira ; rovo:mcp https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-mcp/ ; rovo:skill https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-skill/ ; Teamwork Graph API https://developer.atlassian.com/platform/teamwork-graph/call-the-teamwork-graph-api/ and limitations https://developer.atlassian.com/platform/teamwork-graph/limitations-and-considerations/ ; Forge Realtime https://developer.atlassian.com/platform/forge/realtime/ ; JSM major incidents https://support.atlassian.com/jira-service-management-cloud/docs/what-are-major-incidents/
