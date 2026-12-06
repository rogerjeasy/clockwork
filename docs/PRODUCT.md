# Clockwork — the regulatory clock for incidents

**Project description for Codegeist 2026.** Category: Apps for Specialized Industries (financial services, critical infrastructure, healthcare, listed companies). Bonus prize entered: Best Agents (a `rovo:agent` with nine actions, a `rovo:skill` and a `rovo:mcp` server). A submission can win one bonus prize, so this is the one Clockwork aims at.

Written 30 Oct 2026; revised 6 Dec 2026 so that every feature described matches what is built. Lines starting "As built" describe the shipped product. Anything not built is in the roadmap (section 14). Regulatory facts were checked against primary or law-firm sources on 30 Oct 2026; each is cited in section 18. Everything marked **[call]** is a design decision made for the user and can be changed.

---

## 1. One paragraph

Clockwork is a Forge app for Jira Service Management that turns a major incident into a managed set of legal obligations. The moment an incident crosses a regulatory threshold, Clockwork works out which regimes apply to this company and this incident, starts every statutory clock from its legally correct anchor, shows one countdown board inside the incident, drafts each regulator's notification in that regulator's structure from the live incident record, routes it to a named approver, and keeps an append-only evidence trail that an auditor or supervisor can read a year later. It knows what you owe because it reads the context around the incident: the legal entities in your entity profile, the affected services, the customers behind them, where those customers are, what data the services hold, and what you promised them in contracts. It runs entirely on Atlassian, with no egress.

**Tagline:** When the incident starts, so do the clocks. Clockwork makes sure you see them.

**The AI thesis:** Deadlines are law, so they are code. The model never sets a clock, never classifies, never files. Rovo explains, finds and proposes words; a person confirms. Clockwork calls no Forge LLM: Forge LLM tokens are billed to the app developer, and this project runs on free plans only (ARCHITECTURE ADR-26, ADR-29).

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

### 2.2 What exists today, and how Clockwork compares

The category is crowded. When this document was first written (30 Oct 2026), Marketplace searches for DORA, NIS2 and regulatory incident notification returned only generic incident add-ons. By 6 Dec 2026 that had changed. The scan below is from the public material we could read on that date (Marketplace listings, Devpost pages, vendor sites). We have not installed the rival apps, so the comparison covers what they publish, not what we have tested.

| Category                                     | Examples                                                                                                                                                                                                           | What they do well                                                                                                                                                                                                                                                                                                                                                                           |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Codegeist 2026 entries                       | _72 Hours_ (same category), _DORA Incident Desk_, two DORA entries called _Four Hours_                                                                                                                             | 72 Hours covers GDPR, UK GDPR, PH DPA, NIS2, HIPAA, SEC 8-K and SG PDPA, with Forge LLM drafting with citations, Teamwork Graph, a Rovo agent, MCP, Confluence drafts, a practice drill with a readiness score and a Marketplace edition in review. The DORA entries have clocks, Confluence drafts, Rovo, MCP tools and Teamwork Graph; one starts the 4-hour clock from a signed verdict. |
| Atlassian Marketplace apps (since July 2026) | _DORA Desk_ (Simplify), _Clearlane_ (GDPR, NIS2, DORA), _Vouchline_ (NIS2 and Polish KSC), _AiveryLabs Compliance Evidence_ (APRA, UK FCA/PRA), several EU Cyber Resilience Act Art. 14 clock apps                 | Clocks with bank holidays, accelerated drills, SHA-256 or hash-linked evidence, Rovo and MCP (DORA Desk), signed qualification and ready-to-paste texts (Clearlane). None had more than 14 installs on 6 Dec 2026.                                                                                                                                                                          |
| Enterprise regulatory and breach tools       | BreachRx (its "clock ledger" launched June 2026), ServiceNow Digital Resilience Incident Reporting, OneTrust Incident & Breach Response (templates for roughly 300 jurisdictions), RadarFirst (SEC and DORA packs) | Breadth of jurisdictions, privacy-law depth, enterprise workflow. They sit outside the Jira incident the responders work in, and are priced for large enterprises.                                                                                                                                                                                                                          |
| Incident tooling                             | JSM itself, incident.io, PagerDuty, ServiceNow ITSM                                                                                                                                                                | Run the response and stakeholder comms. incident.io's DORA guidance amounts to custom fields and an export; none of them computes regulatory obligations from the incident's context.                                                                                                                                                                                                       |
| GRC suites                                   | Vanta, Drata, ServiceNow IRM                                                                                                                                                                                       | Track controls and policies, not live incident clocks.                                                                                                                                                                                                                                                                                                                                      |

Hash-chained evidence, drills, Rovo agents, MCP servers and multi-regime clocks all exist in rival apps. A judge has likely seen them; a hash-chained ledger won a 2025 Codegeist bonus prize. Clockwork's case rests on what follows.

**What Clockwork does that, in the material we reviewed, the rivals do not:**

1. **One incident, several legal entities, 14 regimes evaluated together.** The entity profile holds several legal entities, each with its own sectors, jurisdictions and regulators. Every incident is evaluated for all of them at once, with DORA and NIS2 kept apart (NIS2 steps aside for financial entities that DORA covers) and SEC 8-K beside them. In the demo, one card-authorisation outage brings in three Northwind entities and four regulators in force (Central Bank of Ireland, Data Protection Commission, NCSC-IE, SEC), with the UK FCA shown as upcoming. We found no Atlassian app or Codegeist entry that combines DORA with SEC 8-K, or that evaluates several legal entities per incident. Enterprise tools such as RadarFirst cover SEC and DORA, outside Jira.
2. **A decision bound to its facts** (ARCHITECTURE ADR-27). Recording a classification or materiality decision binds it to a hash of the facts the person saw. If the facts changed since the dialog opened, the server refuses ("The facts changed since you opened this. Review them and confirm again."). Anyone can recompute the hash from the stored basis.
3. **Four-eyes approval bound to content hashes** (ADR-31). An approval binds to one saved version and its content hash. Nobody who wrote the text can approve it, and two required roles take two people. Filing without the approvals is allowed but recorded with a reason, and the board and the evidence say so.
4. **Notices in the regulator's own form.** The DORA initial, intermediate and final reports follow Commission Implementing Regulation 2025/302 Annex I and II field numbering (1.1 to 1.15, 2.1 to 2.10, 3.x and on). Other regimes follow their own forms: 45 CFR 164.404(c) for HIPAA, the NYDFS portal questions, GDPR Art. 33(3) and so on. Each field names its source.
5. **Closed-day relief beside the strict deadline** (ADR-19). Where the law lets a report that falls due on a closed day be filed later (for DORA, by noon of the next working day), the board shows both times. Ransomware payment clocks run from the stated payment time, not from when it was recorded (ADR-41, ADR-42).
6. **Awareness forensics** (F13, ADR-44). Most clocks run from awareness. Clockwork reads earlier signs as the user, in parallel, within 4 seconds: explicit zoned times in the description and comments, linked issues, JSM Operations alerts, Confluence pages, and the pull requests and deployments the Teamwork Graph links to the incident. It shows how many deadlines an earlier awareness would move. A person records awareness, bound to a hash of the signs they saw.
7. **A drill on the real engine.** Rivals offer drills too (72 Hours, DORA Desk, Vouchline). Clockwork's Drill Mode opens a real Jira incident marked DRILL whose clocks run on a virtual clock (15× to 720×), with real escalations, drafts, approvals, filings and evidence, and a report of met, late and missed deadlines, time to classify and approval latency.
8. **Evidence a supervisor can check without Clockwork.** The evidence pack carries `verify.html`, a self-contained page that loads and sends nothing. It recomputes every file digest and every event hash and link, names the first event that breaks, and replays the clocks as they stood after each event. A reference Python check is in `VERIFY.txt`.
9. **Portfolio figures derived from the evidence log, and a workflow validator** that refuses to close an incident that still owes a statutory decision or notice.

Where rivals are ahead, plainly: 72 Hours drafts with a Forge LLM and Clockwork deliberately does not; several rivals have a Marketplace listing and Clockwork does not yet (section 11); OneTrust covers far more privacy jurisdictions; and Clockwork has no evidence from real users yet.

### 2.3 Why now

DORA has applied since 17 January 2025 and its reporting templates (ITS 2025/302) and time limits (CDR 2025/301) were only fixed in February 2025. NIS2 transposition is landing country by country through 2025–2026. The UK's unified regime takes effect 18 March 2027. CIRCIA's final rule is at the White House. OSFI shortened its window from 72 to 24 hours. Regulators are converging on "hours, not days", and the number of overlapping regimes a single company faces is growing every year. Compliance teams are buying now, and a growing number of tools (section 2.2) are trying to answer them inside the Atlassian estate where incidents already run.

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

1. **Clocks are code; words may be proposed.** Deadlines, anchors, business-day arithmetic and regime applicability are deterministic, versioned rules with citations. No language model computes a deadline, classifies an incident or files a notice. The Rovo agent explains, finds and proposes words for free-text notice fields; a person accepts or dismisses them.
2. **Humans anchor the clocks.** The classification or materiality decision is a human act, time-stamped, with the facts shown at the time. That timestamp is the legal anchor and is immutable. The awareness time may be edited freely before the first decision; afterwards only a Compliance Owner can change it, through an explicit "Correct anchor" action with a rationale that recomputes the affected clocks and leaves an evidence event.
3. **Fail closed.** If applicability cannot be determined, Clockwork shows the question, not silence. If a draft cannot be grounded in incident facts, it says which fields are missing.
4. **Evidence before everything.** Every fact, decision, awareness record, draft version, approval, export and submission is an append-only, hash-chained record. The product is only as good as what it can prove later.
5. **Permission-aware by construction.** Graph queries and product reads run as the invoking user. Legal drafts are visible only to the roles that may see them. The Rovo agent and MCP tools inherit the caller's permissions.
6. **Runs on Atlassian.** No egress and no web trigger. Forge SQL, queues, scheduled triggers, Realtime, Confluence, Rovo and the Teamwork Graph. Regulator submission is by export, never by calling a third-party API from the app (v1). This is a feature for the buyer, not a limitation.
7. **Guidance, not legal advice.** Every rule shows its source article and version date. The UI says so. Customers can edit and extend rules.

---

## 5. Features

Grouped by the journey: configure, detect, decide, traverse, count down, draft, approve, prove, learn.

### F1. Entity Profile and Regime Library

- **Entity Profile** (admin, once): legal entity (or several), jurisdictions of incorporation and operation, sector tags (credit institution, PSP, insurer, essential entity, covered entity, SEC registrant, NY-licensed), supervisory authorities and their contact channels, a business-day calendar (as built: weekends only, US federal holidays or Irish public holidays), time zone of record.
- **Regime Library**: each regime is a versioned rule document with: applicability predicate over the entity profile and incident facts, trigger definition, clock definitions (duration, anchor event, calendar type, dependency on another submission, pause/extension rules such as law-enforcement delay under HIPAA or the SEC's Attorney General national-security delay), required content fields (mapped to the regulator's template, e.g. DORA ITS 2025/302 Annex I fields, GDPR Art. 33(3) items, SEC Item 1.05 elements, HIPAA 45 CFR 164.404(c) content), submission channel (portal, email, form) and citations.
- As built: v1 ships 16 regime rule files. Fourteen start clocks and each has golden deadline tests (98 cases in all, including DST, month-end and holiday cases); the UK FCA/PRA regime is shown as upcoming until 18 Mar 2027 and US CIRCIA as awaiting its final rule, and neither starts a clock. **Contractual notification** duties come from the contract clauses in the services and customers catalogue. Rules are data but read-only in the app; Clockwork ships rule updates as app versions, and each obligation keeps the rule version it started under.
- As built: the **Setup** checklist (below) is the readiness check: which regimes the profile activates, which regulators are still to name, and each regime's rule version and dates in force.
- As built (F1.1, ARCHITECTURE ADR-33): Clockwork's admin page holds the **Setup** checklist. Jira no longer lists app admin pages in its settings (ECO-1592), so admins open it from Administration › Connected apps ("Get started" or "Configure"), or at `/jira/settings/apps/configure/{appId}/{envId}`. Setup is a checklist of the entity profile, the roles, the services and customers, and the rule library with each regime's version and dates in force, each with where to fix it. Its **Roles** tab maps Compliance Owner, Legal Approver, DPO and Account Owner to Jira groups and project roles; a role with nothing mapped stays with project administrators (Compliance, Legal, DPO), so mapping one role never locks a team out. Apps › Clockwork gains an **Entity profile** page beside the Obligations wall: everyone reads it; Jira admins and Compliance Owners granted through a group edit it, one legal entity at a time. Each edit is reviewed first: what changes, which regimes apply, which regulators are still to name, and which obligations of open incidents it adds, removes or moves; removing one that has a decision, draft or submission needs a reason. Every change to the profile or the roles is a version in a hash-chained log with who, when and why, and the profile page shows its history.
- As built (F1.2): Apps › Clockwork › **Services and customers** describes what Jira does not hold (ARCHITECTURE ADR-24): services (criticality, data held, the legal entities that provide them, the customers who use them), customers (country, linked JSM organisation) and the notice clauses of their contracts (within how many hours, what triggers it, how to notify). Jira admins, and Compliance Owners and Account Owners granted through a group, add, change or remove one item at a time; a customer leaves every service that lists it and cannot go while a contract names it; ids are fixed once saved, so incidents that recorded a service and notices tracked from a clause keep their references. Every change is a version with who and when, and the page lists them. The Impact tab reads it on every incident.
- As built (reporting details, 6 Dec 2026, ARCHITECTURE ADR-43): each legal entity in the profile may hold its **LEI** (ISO 17442, checked with its ISO 7064 check digits), its **reporting currency** (ISO 4217) and two **regulator contacts** (primary and second: name, email, phone with its international prefix), all optional. Notices start from them: DORA's 1.3, 1.7–1.12, 1.14 (the ultimate parent's LEI) and 1.15, and the single contact field of GDPR, SOCI, UK NIS (digital service providers), NYDFS and contractual notices ("Name, email, phone"); each says "From …" and stays editable, and while the profile lacks the value the field is "To be written" as before. Fields that ask for more than the profile holds (CERT-In's reporter and address, HIPAA's address, MAS's two numbers, the Australian ransomware report's ABN) show the primary contact beside them instead. Contacts are personal data: only people who may edit the profile see them on the profile page, and they are never logged. The Northwind demo fills them with plainly fictional values. Product calls (6 Dec 2026): a field the profile fills is still a person's field that starts from the profile, so nothing reads "missing" where a person has always written it; template versions are not bumped, because their version names the edition of the regulator's form (labels, choices, required fields), which did not change.
- As built (F1.3): Apps › Clockwork › **Regime library** lists every regime this version ships (jurisdiction, rule version, dates in force, and which of the site's entities it applies to now or from when) and shows one in plain words: when it applies, the decision that starts it and its outcomes, the law's tests, each notice with its recipient, owner, approvals and clocks ("4 hours from the decision", backstops, soft targets, closed-day relief), reminders and every source, with the rule document itself on request. It is read-only: a custom or edited rule would start legal deadlines without the golden tests every rule change ships with, and a regime stops applying when the entity profile says so, not through a switch. Custom regimes stay on the roadmap.
- As built (international regimes, ARCHITECTURE ADR-42): the library adds the UK NIS Regulations (operators of essential services, 72 hours to the sector regulator; relevant digital service providers, 72 hours to the Information Commission, with its published thresholds as the tests), OSFI (Canada: any one of 15 characteristics, a 24-hour report and a first update a day later as a target), MAS (Singapore, Notice FSM-N05 and its sister notices: 1 hour, the 24-hour Initial Incident Report of the 2025 circular, and the 14-day root cause and impact analysis), CERT-In (India: 6 hours for every Annexure I type, for any entity with Indian users) and Australia (SOCI Part 2B: 12 hours for a significant impact on availability, 72 hours for another relevant impact; Cyber Security Act Part 3: a ransomware payment report 72 hours from the payment). Each has its law's tests on the Classify tab, a notice template with the regulator's fields, cited sources and Clockwork's reading of every ambiguity on its card. A ransomware payment is recorded with the time it was made, or became known, and its clock runs from that time, not from when it is recorded. Until a payment is recorded the report asks for nothing, so incidents without one never wait on a "no payment" decision; the earliest time stated governs, so a correction to an earlier time moves the deadline and a later one never does, and the clock explanation says so. Laws not yet in force (the UK Cyber Security and Resilience Bill, MAS's 2026 consultation, India's DPDP breach rule) are named in the notes and ship as new rule versions when they apply. These regimes apply only to entities the profile places there; the Northwind demo has none.

### F2. Classification Assistant

- Lives in the incident. Shows the active regimes' trigger tests as a checklist with the facts needed (duration so far, clients affected and %, transactions, geography, data categories, criticality of service, malicious access confirmed?).
- Derives facts from the incident and the catalogue: time since awareness, whether a critical service is affected, the clients affected and the EU member states they are in ("at least" counts from the catalogue), the data categories the affected services hold. People enter the rest (downtime, share of clients or transactions affected, malicious access and so on), each with who and when.
- As built (F2): a **deterministic checklist assessment** applies each regime's tests, transcribed from the primary texts with their articles, to the facts, and says "Meets the criteria", "Does not meet them on the facts so far", "Facts needed to assess" (with the facts that could change it) or, for GDPR and SEC, "Your judgement: these are the factors". Each card says "Assessment from the rules, not a decision." No language model is involved: Forge LLMs bill every token to the developer with no free allowance (ARCHITECTURE ADR-26).
- As built: a Compliance Owner, a Legal Approver or, for data-risk decisions, the DPO **records the decision** in a dialog ("Record decision", or "Classify now" while nothing is decided) that names the regime, the outcome, the legal entities it covers (defaulting to every entity the Impact tab marks as affected) and a rationale, and lists what the outcome would start. The decision writes a **Decision Record** (who, when, which facts, which rule version) bound to a hash of the facts the person saw; if the facts changed since the dialog opened, the server refuses (ADR-27). For SEC, the same flow records the **materiality determination** with the time it was made.
- Reclassification is a new decision ("Change decision"), with its reason and evidence; a deadline that passed before a downgrade stays marked as missed.
- Workflow guard: a Forge `jira:workflowValidator` refuses to close an incident that still owes a statutory decision or notice (as built in F11 below). Four-eyes before recording a submission is enforced inside the app, since recording a submission is a Clockwork action, not a Jira transition.

### F3. Impact

- One tab answering: what does this incident touch, and therefore whom do we owe?
- As built: the sources are Jira (the incident's Organizations field) and Clockwork's services and customers catalogue (F1.2). People record the affected services on the incident ("Edit affected services", with a reason when a service is removed). From them Clockwork follows: affected services → the customers who use them and their countries → the data categories the services hold → contract clauses with notification duties → the legal entities that provide the services and their regulators.
- As built, the tab shows a plain-language summary, an **impact map** (a nested tree of services, customers, legal entities and regulators, built as lists so it reads at 300 px and to a screen reader), the details, each contract clause with "Track as obligation", and a "Part of the picture is missing" list of gaps (no services recorded, a customer with no country, a regulator not named). Each line names its source. On the demo incident the summary reads "2 affected services, all critical" and "12 customer organisations in 6 countries, 5 of them EU member states", with personal, cardholder and authentication data in scope and three contracts that may require a customer notice. Northwind Payments alone has 11 client organisations among them: 10 in five EU member states and one in the UK.
- Not built (roadmap): reading JSM Affected Services, Compass or Assets; Teamwork Graph owners, teams and runbooks; a drawn graph.

### F4. Obligation Engine and Clock Board

- On classification, the engine instantiates **Obligations** (one per regime per required submission) and **Clocks** with absolute due times computed from the anchor, calendar and dependency (an intermediate report's clock starts when the initial is marked submitted).
- Clock Board in the incident (the issue panel, and the same board in the issue's context area as "Regulatory clocks") and across incidents (project page and global page; as built in F4.4: an Obligations wall with saved views and one row per undecided incident, and a project page with one row per incident and a readiness card): countdowns, owner, state (needs decision, not started, running, due soon, overdue, paused, submitted, amended, closed), the anchor event with its evidence link, and the next action.
- Escalation ladder (as built): a scheduled trigger every five minutes records each clock crossing 50%, 75% and 90% of its time and its deadline, and posts an internal comment that @mentions the owner, which makes Jira notify them by email and in-product. Each escalation is recorded once. Forge Realtime updates the board for everyone watching without a refresh. Configurable thresholds and JSM Operations alerts to on-call responders are on the roadmap.
- Soft clocks: obligations with no fixed statutory period (GDPR Art. 34 "without undue delay", the SEC's pre-determination period, OSFI's "or sooner") run as soft clocks with a target and a `Target` state; they never become overdue.
- Manual obligations: anything the library does not cover can be added by hand (counterpart, due time, owner) and is tracked, drafted and evidenced like any other.
- Regimes carry effective dates; a regime that is not yet in force (UK FCA/PRA before 18 Mar 2027) is shown as upcoming and starts no clocks.
- Business-day and time-zone correctness: SEC uses US business days with US federal holidays; others are calendar hours, with closed-day relief where the regulator grants it. The due time is shown in the regulator's time zone and the user's, with UTC.
- Dependent and conditional clocks: ransom-payment clocks start only when a payment is recorded; data-subject notification runs only if the DPO marks high risk; HIPAA media notice only when 500+ in one state.
- **Pause and extension** records with justification (law-enforcement request, regulator-granted extension), shown on the timeline.
- As built (US regimes, ARCHITECTURE ADR-41): the library ships **NYDFS 23 NYCRR 500.17** (a cybersecurity-incident notice 72 hours after the determination, with the three limbs of 500.1(g) as its checklist; a separate "NYDFS ransom" regime for an extortion payment: a notice within 24 hours and a written explanation within 30 days, both counted from when the payment was made), the **HIPAA Breach Notification Rule** (individuals within 60 calendar days of discovery; HHS at the same time for 500 or more, otherwise on the annual log within 60 days after the end of the calendar year; prominent media for more than 500 residents of one State; a business associate's notice to its covered entity; the 164.412 law-enforcement delay as a pause with its reason and statement: an oral statement's pause ends by itself after 30 days unless a written one replaces it for its stated period, and every running notice of the breach can be paused and resumed together) and **US CIRCIA**, shown as awaiting its final rule and starting no clocks (CISA sent the final rule for OMB review on 1 Oct 2026; nothing was in the Federal Register on 5 Dec 2026). Recording the determination or the payment asks when it was made, with the stated event time of ADR-42; until a payment is stated, the payment regime owes and asks nothing. Each notice has a template with the regulator's fields (the DFS Portal's incident and extortion-payment questions, 164.404(c), the HHS breach portal). Entities opt in through sector tags (NYDFS covered entity, HIPAA covered entity or business associate, CIRCIA covered entity).

### F5. Notification Composer

- One draft per obligation, structured field-by-field to the regulator's template (DORA ITS 2025/302 Annex I and II fields; NIS2 early-warning minimal set: suspected malicious cause, cross-border impact; GDPR Art. 33(3) list; SEC Item 1.05 elements; HIPAA 164.404(c) content; contractual letter).
- As built (F5.1): drafting is deterministic (ARCHITECTURE ADR-29, the user's decision of 31 Oct 2026): fields fill from the incident's facts, its impact, its decisions, the entity profile and earlier submissions, each naming its source; narrative fields are written by people with the law's wording, guidance and the relevant facts beside them. Missing facts are flagged ("Not known yet: supply it in …"), never invented. "Refill from facts" updates the filled values and keeps what people wrote.
- As built: a redaction check flags card numbers (Luhn-valid), IBANs, email addresses and phone numbers in a field; "Remove it" saves a new version with them masked, and exports mask flagged details. It never rewrites text on its own.
- As built: every save is a version; "Compare versions" shows the changes field by field. Intermediate and final reports take values from the reports they follow, and `cw-what-changed` lists what changed since the version filed.
- Export: PDF and structured JSON for every draft; DORA exports follow the ITS field list so compliance staff can paste or upload into the national portal. Submission is recorded manually (channel, timestamp, regulator reference number, who submitted) and that record closes the clock.
- As built (F5.2): a saved version exports as PDF or JSON from the Drafts tab, with flagged details masked, once every required field has a value; each export is evidence of who took which version. A submission recorded from the draft names the version that was filed.
- As built (F5.3, narrative proposals): the Clockwork agent in Rovo, or an MCP client acting for the person, may propose the words of a notice's free-text fields (`cw-propose-text`, a CREATE action, so Rovo asks the person first). Only long free-text fields a person writes, with nothing Clockwork fills or prefills, take a proposal; times, numbers, choices and every filled field are refused, so no proposal can reach a deadline or a clock. Each proposal is evidence (`draft.proposed`: the words, what they were written from, who ran the agent); it waits beside its field in the Drafts tab, marked as a proposal, with every zoned time it states checked against awareness and flagged when it is earlier. A person accepts it, which saves a new version naming the proposal, or dismisses it (`draft.proposal_dismissed`). Only the person with the role that may write the notice can do either, and only that role may run the action. The proposal runs on the customer's Rovo credits; Clockwork itself still calls no LLM (ADR-29).
- Reclassification is a new decision (F2). Amendments as follow-on obligations (SEC 8-K/A, GDPR phased notification) are on the roadmap.

### F6. Approval Workflow

- Roles mapped to Jira groups or project roles: Compliance Owner, Legal Approver, DPO, Executive, Account Owner (owns contractual customer notices). Each regime declares which roles must approve.
- Approval is a recorded action bound to the draft's content hash. Any edit after approval leaves it no longer applying, and the Drafts tab says so. Four-eyes is enforced by the server before a submission is recorded.
- Side-by-side review: draft, source facts, previous version diff, regulator checklist.
- As built (F6.1, ARCHITECTURE ADR-31): an approval binds to one saved version and its content hash, in one of the roles the regime's rule names; a newer save leaves it in the record but no longer applying, and the Drafts tab says what changed since. Four-eyes: no one who wrote the text (saved any version since the last fully approved one) may approve it, and two required roles take two people. Approval waits for every required field and for the text to be on the current edition of the form. Recording a submission needs the approvals on the version filed; without them the person gives a reason, and the board and the evidence say the notice was filed without them. When an approved version and a newer one exist, the person says which was sent. Exports state who approved the version, or that it awaits approval. As built (F6.2): "Request approval" posts an internal comment that @mentions everyone who could approve (never the draft text); an approver may withdraw their approval, with a reason, before filing; the Obligations wall has an _Awaiting approval_ view; reminder comments say where each notice's approval stands. Role mapping is built (F1.1): a Jira admin maps each role to groups or project roles on the Roles tab of Clockwork's settings.

### F7. Evidence Vault

- Append-only event log per incident in Forge SQL (hash-chained; each entry includes the previous hash), covering: facts captured, awareness, decisions, escalations, drafts and versions, narrative proposals, approvals, exports, submissions, pauses and extensions. The clocks are not stored: they are evaluated from these events by the deterministic engine, which is what makes the replay possible.
- A Confluence **Regulatory Record** page per incident, generated and kept current, with the timeline and links. Permission-restricted to the compliance space.
- **Evidence Pack** export (ZIP: PDF timeline, all submitted documents, decision records, JSON log) for supervisors and auditors.
- Auditors work from the restricted Confluence Regulatory Records space and the exported Evidence Pack. Clockwork never shows a user data about an incident they cannot open in Jira.
- As built (F7.1, F7.2): the incident panel's Evidence tab shows the chain in words, expands each event, copies hashes and verifies the chain on the server; Executive and Auditor are mappable roles that see it. The Evidence Pack is a ZIP downloaded from the tab and recorded as evidence: the record as a PDF (obligations and outcomes, decision records with their facts, the timeline), every filed notice, the decision records and the log as JSON, a manifest of SHA-256 digests and instructions for verifying the chain with any SHA-256 tool. As built (F7.3): Clockwork creates a restricted Confluence space "Regulatory Records" the first time an incident records evidence and keeps one page per incident current with the record, its evidence pack attached; the incident gets a link comment only. Its readers are the groups mapped to the evidence roles; a Jira admin can give themselves access from the Setup page. Clockwork is therefore a Jira and Confluence app (ARCHITECTURE ADR-36).
- As built (F7.4, supervisor view): a supervisor, auditor or internal reviewer can check the record without trusting Clockwork and without a Jira account. The Evidence tab's Replay rebuilds the clocks exactly as they stood right after each recorded event, from the chain alone, with the deterministic engine (ADR-4): what was owed, to whom, by when, and what changed at that step. The evidence pack carries the same replay (`replay.json`), the timeline in words (`timeline.json`) and `verify.html`, a self-contained page that runs in any browser from the unpacked folder: it recomputes every file digest against the manifest and every event hash and link (the checks VERIFY.txt describes), names the first event that breaks, and then lets the reader step through the timeline and the replay. It loads nothing, sends nothing (a `default-src 'none'` policy), writes pack content as text only, and its SHA-256 is written out in the file so it depends on no library. The replay uses the entity profile and rules in force when it is built, and says so.

### F8. Rovo agent "Clockwork"

- Conversational access for every persona, grounded in the engine, never free-form legal opinion.
- Conversation starters (as built): "What do we owe and when for this incident?", "Which notification is due first and who approves it?", "Does this incident meet DORA's major criteria yet?", "Which customers have contractual notification clauses here?", "Draft the NIS2 early warning", "What changed since the initial notification?", "Show everything overdue across all incidents".
- rovo:skill `regulatory-incident-clocks` (SKILL.md, named `cw-regulatory-incident-clocks` through the app's Rovo tag) so other Rovo agents, including an incident-management agent, can call the tools with correct usage guidance.
- As built (F8, ARCHITECTURE ADR-37, ADR-44, ADR-45): the agent "Clockwork" has nine actions. Eight read: `cw-list-obligations`, `cw-explain-regime`, `cw-classification-status`, `cw-impact-summary`, `cw-what-changed`, `cw-draft-notification`, `cw-evidence-pack` and `cw-awareness-check`. One writes a proposal and nothing else: `cw-propose-text` (F5.3, a CREATE action, so Rovo asks the person first). Each runs as the asking user through the same services as the incident panel, so it never says what the panel would not show them. Answers give every time in the user's Jira time zone with UTC, and the regulator's zone beside it; every answer ends with the next action, its owner and where to take it. "Draft the NIS2 early warning" shows the notice as Clockwork fills it now, each field with its source and the required fields still missing, and saves nothing: people edit, save and approve in the Drafts tab. "What changed since the initial notification?" compares with the version filed, or for a follow-up report with the filed notice it follows, and lists facts that moved since the save. The evidence action verifies the chain and says where the pack and the Confluence record are; the pack is downloaded in the Evidence tab, where the download is recorded. With no incident named, the actions use the one in view; the obligations list covers every incident the user can see. Drill incidents are marked DRILL in every answer; a drill is an incident whose evidence records Drill Mode's start, never one that only carries the `clockwork-drill` label. The agent refuses to approve, file, pause or extend anything, and never says "you must report" as its own view: it reports where each test stands and who decides. A `simulate` action for drills is on the roadmap.

### F9. MCP server (rovo:mcp)

- Exposes the agent's tools at `mcp.atlassian.com/forge/<appId>` so Claude, an IDE assistant or another agent used by the response team can ask "what do we owe" during the bridge, with the invoking user's permissions. Drills and the evidence pack are not exposed, so an external agent can never create incidents. Ships `mcp/skill.md` describing safe use.
- As built (F9): the `cw-mcp` server exposes eight tools: `cw-list-obligations`, `cw-explain-regime`, `cw-classification-status`, `cw-impact-summary`, `cw-what-changed`, `cw-draft-notification`, `cw-awareness-check` and `cw-propose-text`; the evidence pack stays in Jira. Their input schemas are generated from the contracts' zod schemas (`npm run manifest:actions`, checked by a test). `mcp/skill.md` explains how an admin enables the server, how a client connects with OAuth 2.1, what each tool answers and how to use it safely. A tool that cannot act as the user answers with a permission error; it never falls back to the app's identity.

### F10. Drill Mode (tabletop)

- Run a simulated incident against the real Entity Profile and regimes: the clocks run on a virtual timeline (default 60×, so a four-hour clock elapses in four minutes) driven by chained async events, which means escalations, drafts, approvals and evidence events really fire, all marked DRILL, and a drill report is written. DORA (Art. 24–26) and NIS2 expect resilience testing; this makes the test a button. It is also the safest live demo.
- As built (F10, ARCHITECTURE ADR-39): Apps › Clockwork › **Drills** starts a drill from one of three scenarios (DORA payments outage; ransomware at a hospital group in the US and EU; SEC materiality at a US-listed company), for one legal entity or all of them, at 15×, 60× (default), 240× or 720×, in a project the person picks. Jira admins and Compliance Owners start and end drills; everyone who can open the incident follows it. Each drill is a real Jira incident labelled `clockwork-drill` with a `DRILL · ` summary, whose clocks, escalations, comments, drafts, approvals, filings, exports and evidence run on its virtual clock and say DRILL; real incidents are untouched, and the wall shows drills only behind its Drills toggle. A drill ends when a person ends it, when every obligation is closed, or 1.5 real hours after it started. Its report (met, late or missed against each virtual deadline, time to classify, time to first notice, approval latency, escalations fired) is on the Drills page and downloads as PDF or JSON. Drills never get a Confluence record.

### F11. Portfolio and Metrics

- Global page: all incidents with open obligations, time-to-classify, time-to-first-notification versus deadline, overdue count, regimes most triggered, approval latency. Exportable for board reporting.
- As built (F11, ARCHITECTURE ADR-40): Apps › Clockwork › **Portfolio** reports a chosen period (last 30 or 90 days, last 12 months, this or last quarter, this or last year; last 90 days by default, in the user's own zone) across the incidents created in it that the user can open in Jira. It shows incidents with open obligations; time to classify (awareness to the first decision; median and longest); the first notification against its deadline (on time or late, median time after awareness and median margin); statutory deadlines met on time, late or missed, and overdue now (counted per notice; soft targets have no deadline to meet); the regimes most triggered (found notifiable), as bar meters; approval latency (request to full approval; median, longest, and notices still waiting); and notices filed without approval. Every figure is derived from the evidence log, evaluated now, and lists the incidents behind it in the table below. Drill incidents (by their evidence, not by the `clockwork-drill` label, which anyone who edits an issue can add) are left out and counted in a note; demo incidents (`clockwork-demo`) are counted and marked Demo. Compliance Owners, Executives, Auditors and Jira admins may read it; a role held only through a project role covers that project's incidents. A report covers at most 500 incidents and says when it was cut. CSV and JSON exports (figures with their incidents, one row per incident, the disclaimer) are built in the browser from the report on screen.
- As built (workflow guard, ADR-40): Clockwork ships a Jira workflow validator, "Clockwork – no open regulatory obligations". Added by a Jira admin to the transitions into Done statuses (the Setup page says how), it refuses to close an incident while it owes a statutory deadline now (a decision needed, or a notice running, due soon or overdue), naming up to five of them and pointing to the Clockwork panel. Reports that wait on an earlier one, soft targets, paused, filed and not-required obligations pass, as do drill incidents (by their evidence; the `clockwork-drill` label alone does not make one). An incident nobody has decided yet is held like any other, since its provisional clocks run from awareness. If Clockwork cannot read its data within five seconds, the transition goes through and the error is logged. Without the validator, the issue panel warns, by the same rule, when an incident already sits in a Done status.

### F12. Zero-config onboarding and demo seed

- Clockwork needs no fields, schemes or projects of its own to work: its data lives in Forge SQL, and the Confluence space is created the first time evidence is recorded. If the admin opts in, the Setup page loads a demo: the Northwind group (an Irish payment institution with a UK branch, its NIS2-covered ICT services subsidiary and its SEC-listed parent) with 12 customer organisations across 6 countries, 4 services with data tags, 3 contracts and 2 past incidents, created as real JSM organisations and Jira issues, with the services, customers and contracts in Clockwork's own catalogue. A judge can reach a running DORA clock in a few minutes.
- As built (F12, ARCHITECTURE ADR-38): the admin page's **Setup** checklist starts with the site's readiness: the incident project (the Jira Service Management projects with an `Incident` or `[System] Incident` work type; with none, the admin creates an IT service management project there, as its lead, or creates one in Jira and checks again), the Northwind demo, the Confluence record and Rovo (which Clockwork cannot detect from inside Jira, so the item informs, with no ready or missing mark). **Load the demo** runs as a job, step by step, with progress on the page: the entity profile, the services and customers with the customers as JSM organisations on the project's service desk, the Account Owner, Executive and Auditor roles mapped to the project's Administrators where nothing is mapped (so one person can try everything but approving their own notice), the live Journey A incident ("[Demo] Card authorisation failures, EU": auth-gateway and card-vault affected, Acme Ltd named, awareness at creation), two past incidents decided and filed by the real engine and resolved (a DORA major incident with its three reports, and one that needed no notice), and the Confluence record. Every incident it creates is labelled `clockwork-demo`; its evidence opens with a demo mark, its events are recorded by Clockwork at the time the demo ran, and the Evidence tab, the PDF, the Confluence page and every notice exported from it (PDF and JSON: "DEMO DATA — not a real filing") say it is demo data, not a legal record. If the project requires a field the demo cannot fill, the step says which, in Jira's words. It refuses a site with its own entity profile or catalogue, and the card says so before anyone presses anything, with no start button (product call of 5 Dec 2026), is safe to run twice, and a failed or stalled run resumes where it stopped; a load after a removal creates a fresh live incident and leaves any incident the removal kept to the person (product call of 6 Dec 2026). **Remove demo data**, confirmed in a modal that lists what goes and what stays, deletes only the incidents the demo created, that still carry the stamp it set when it created them, and that nobody has edited, commented on, given sub-tasks or recorded anything on in Clockwork (a label alone proves nothing: anyone can add it, so a lookalike is never adopted or deleted), trashes their record pages, deletes the organisations it created unless customers, another service desk or other requests use them, and puts back the catalogue and role mapping if nobody saved them since; it keeps the entity profile, and says what it left and why.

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

The demo's live incident is this journey. Times below are the story's; the demo runs in real time from when it is loaded. Every person and company is fictional.

1. 01:12 Maya raises INC-412 "Card authorisation failures, EU" in JSM. The affected services `auth-gateway` and `card-vault` are recorded on it, and Acme Ltd is named in its Organizations field.
2. Clockwork's board leads with the question: "Is this notifiable? 4 decisions start the clocks", a **Classify now** button, and the earliest provisional backstop beneath it. The awareness line says awareness is the ticket's creation, and flags "Earlier sign 14 min before awareness": the description records that Maya was paged at 00:58 UTC.
3. The Impact tab shows 2 critical services, 12 customer organisations in 6 countries (5 of them EU member states), cardholder data in scope and three contract clauses. The Classify tab's DORA card derives what it can (a critical service affected; at least 11 clients of Northwind Payments; at least 5 member states) and asks for the rest, such as downtime and the share of clients affected.
4. 01:44 Tomasz, the Compliance Owner, records "DORA: major ICT-related incident" for Northwind Payments with his rationale. The Decision Record binds to the facts he saw. Clocks start: DORA initial notification to the Central Bank of Ireland due 05:44 (4 hours from classification, within 24 hours of awareness); NIS2 early warning for Northwind Digital Services due 24 hours from awareness, pending its own decision; GDPR decisions pending the DPO for both Irish entities; SEC materiality pending for Northwind Holdings. Acme and Grachten's 24-hour clauses and Thames Books' 48-hour clause can be tracked as obligations by the Account Owner. The UK FCA/PRA regime appears as upcoming (in force 18 Mar 2027) with no clock.
5. 01:50 The DORA initial notification is filled field by field (ITS 2025/302 numbering), each field with its source; Tomasz writes the description (or accepts words proposed through Rovo) and saves. He cannot approve his own text. Priya, the Legal Approver, approves the saved version at 02:30. Tomasz exports the PDF, files it on the national portal at 02:41 and records the submission with the reference. The initial clock closes and the intermediate report's clock starts (due 72 hours after the initial was filed).
6. Rovo, asked "What do we owe next?", answers from `cw-list-obligations`: each open obligation with its due time in the user's zone and UTC, its owner and its state, ending with the next action and who owns it.
7. A month later, the final report takes its values from the intermediate one, `cw-what-changed` lists what moved, and the evidence pack goes to the supervisor, who checks it with `verify.html`.

### Journey B: Ransomware at a hospital group (US + EU)

HIPAA breach presumption, 60-day individual notices and the HHS portal; GDPR 72h for the EU clinic; NYDFS 24h extortion-payment notice when a payment is recorded, counted from when it was made; CIRCIA shown as awaiting its final rule. The Impact tab shows the data categories of each affected service and which entities provide them. Drill Mode ships this as a scenario.

### Journey C: SEC materiality at a US-listed company

No fixed clock until the materiality determination; Clockwork shows the "without unreasonable delay" expectation as a soft target, records the determination with the time it was made, then runs the 4-business-day clock with the US federal holiday calendar, and fills the Item 1.05 notice (nature, scope, timing, material impact or reasonably likely impact). Drill Mode ships this as a scenario. An 8-K/A follow-on when facts change is on the roadmap.

---

## 7. Architecture

### 7.1 Forge modules (as built; `manifest.yml` is the source)

```yaml
modules:
  jira:issuePanel: # cw-incident-panel "Clockwork": Clocks, Classify, Impact, Drafts and Evidence tabs (Custom UI)
  jira:issueContext: # cw-incident-context "Regulatory clocks": the same board in the issue's context area
  jira:projectPage: # the Clock Board for one project, with a readiness card
  jira:globalPage: # Obligations, Entity profile, Services and customers, Regime library, Drills, Portfolio
  jira:adminPage: # Setup (site readiness, Northwind demo, Confluence record, workflow guard, rule library) and Roles
  jira:workflowValidator: # "Clockwork – no open regulatory obligations": refuses to close an incident that still owes
  sql: # Forge SQL: the hash-chained evidence log, the entity profile, the catalogue, settings, drills, demo job
  trigger: # migrations on install and upgrade
  scheduledTrigger: # every 5 min: escalations; hourly: migrations
  consumer: # queues: Confluence Regulatory Record sync, drill beats, demo load and removal
  rovo:agent: # "Clockwork", nine actions
  action: # cw-list-obligations, cw-explain-regime, cw-classification-status, cw-impact-summary, cw-what-changed,
    # cw-draft-notification, cw-evidence-pack, cw-awareness-check, cw-propose-text
  rovo:skill: # cw-regulatory-incident-clocks
  rovo:mcp: # cw-mcp: the same tools except cw-evidence-pack
permissions:
  scopes: # each with a comment in manifest.yml naming the API that needs it
    - read:jira-work, write:jira-work, read:jira-user, manage:jira-configuration
    - manage:servicedesk-customer, read:servicedesk-request, read:ops-alert:jira-service-management
    - Confluence: read/write space, space permissions, page, attachment; search:confluence; read:confluence-user
    - read:graph:issue:jira, read:graph:pull-request:external, read:graph:deployment:external
# No external egress and no web trigger. No llm module and no custom fields.
```

Confluence is an optional second product (ADR-36): without it, the Regulatory Record waits and the evidence stays complete in Jira.

### 7.2 Components

- **Rule engine** (TypeScript, pure functions, 100% branch coverage in `src/domain`): evaluates applicability predicates over the entity profile and the incident's facts, instantiates obligations, computes due times with calendars, time zones and closed-day relief, and handles dependencies, pauses, extensions and stated event times. Rules are versioned JSON files with citations, validated by a JSON Schema and checked by golden tests.
- **Evidence log**: one append-only, SHA-256-chained `incident_event` table in Forge SQL. Every legal action is a single append, because Forge SQL has no transactions (ADR-20); the board is evaluated from the events, so the record can never drift from its evidence.
- **Impact**: the incident's recorded affected services and Organizations field, read against the services and customers catalogue (F1.2, F3).
- **Classification**: the deterministic checklist assessment and the Decision Record bound to its facts hash (F2).
- **Composer**: per-regime templates in the regulator's field order, deterministic fill with sources, redaction flags, versions, four-eyes approvals bound to content hashes, PDF and JSON export (F5, F6).
- **Awareness forensics**: four signal adapters (Jira description, comments and links; JSM Operations alerts; Confluence search; the Teamwork Graph) read as the user in parallel within 4 seconds (F13).
- **Record and pack**: the Confluence Regulatory Record kept current from a queue; the evidence pack ZIP with `verify.html`, `VERIFY.txt`, the replay and the timeline (F7).
- **Notifier**: internal Jira comments with @mentions from the scheduled tick, and a Forge Realtime channel so open boards refresh when a teammate acts.
- **UI**: Custom UI (React 18, Atlaskit, Compiled, ADS tokens) in two resources, `ui-panel` and `ui-pages`; every screen checked at 280 to 1440 px, light and dark, with axe.
- **Rovo layer**: actions and MCP tools call the same services as the panel, as the user; the agent prompt and the skill restrict answers to tool output.

### 7.3 Data model (Forge SQL)

- `incident_event`: the hash-chained evidence log, keyed by Jira's stable issue id and `seq`, with an idempotency key and a request hash. Decisions, facts, awareness, drafts, approvals, submissions, pauses and escalations are all events in it.
- `entity_profile` and `setting_event`: versioned, hash-chained history of the entity profile and the role mapping.
- `impact_catalogue`: versions of the services, customers and contracts catalogue.
- `record_state`: the Confluence Regulatory Record's sync state per incident.
- `drill`: running and finished drills and their reports.
- `seed_job`: the Northwind demo job, step by step.
- `evidence_event`: an early, issue-key-keyed version of the log that is no longer read.

ARCHITECTURE.md §6 has the columns.

### 7.4 Teamwork Graph usage (API path)

As built, the Teamwork Graph is read in one place: awareness forensics (F13). Two curated queries, `jiraWorkItemLinkedExternalPullRequests` and `jiraWorkItemLinkedExternalDeployments`, run as the user and return the pull requests and deployments linked to the incident; a fix, revert or rollback counts as a person acting, an ordinary pull request as context. The scopes are `read:graph:issue:jira`, `read:graph:pull-request:external` and `read:graph:deployment:external`. A missing scope or connector answers empty, never an error, and the review names the source it could not read. Other graph reads (owners and teams of the affected services, runbooks, prior decisions) are on the roadmap.

### 7.5 Security and trust model

- Reads made for a person run `asUser`; the app identity is used only for the operations ARCHITECTURE §15 lists (its own comments, the demo, the Confluence space and pages), each behind a permission check.
- Every resolver runs through `defineHandler`: a strict zod contract in and out, scope from the Forge context, and a server-side capability check against the role matrix. Hiding a button is never the control.
- Drafts and evidence are restricted by role (Jira groups and project roles mapped on the Roles tab); the Regulatory Records space is restricted to the groups mapped to the evidence roles.
- Hash-chained evidence; the pack includes the chain so integrity can be verified offline.
- The Rovo agent and MCP tools inherit the caller's permissions and never fall back to the app's identity. Incident text is treated as untrusted data in the prompt and the skill.
- Clear disclaimer and per-rule citations; rule changes ship as app versions with golden tests.

---

## 8. Why Forge and Atlassian specifically

The incident already lives in JSM, the customers are JSM organisations, the record belongs in Confluence, and the alerts, pull requests and deployments that show when a team became aware are already linked to the incident in Jira, JSM Operations and the Teamwork Graph. Clockwork does not need an integration project because the context it needs is the customer's existing Atlassian estate. Forge gives it a security story the buyer can approve in one meeting (no egress, data stays on the customer's Atlassian site), and Rovo plus MCP give every responder and every external agent the same answers the panel gives, with the same permissions.

---

## 9. Mapping to the judging criteria

- **Technological Implementation (20%)**: Jira and JSM (incident panel and context area, project, global and admin pages, workflow validator, JSM organisations, JSM Operations alerts), Forge SQL with numbered migrations, queues, scheduled triggers, Realtime, Confluence, the Teamwork Graph (awareness signs), and Rovo (agent, nine actions, skill) with an MCP server. A deterministic rule engine with 98 golden deadline cases across 14 regimes. `npm run verify` on 6 Dec 2026: 260 test files and 2,586 unit tests passed; 1,344 Playwright checks passed (every screen at 280 to 1440 px, light and dark, axe and overflow); `forge lint` clean; the panel's initial bundle is 237 KiB gzip against a 240 KiB budget.
- **Design (20%)**: a complete product with onboarding (Setup and the Northwind demo), roles, approvals, exports, an auditor view with replay, drills and a portfolio; native ADS UI; each data view has loading, empty, error, degraded and no-access states.
- **Potential Impact (20%)**: a named, regulated audience with statutory deadlines measured in hours and fines measured in percent of turnover; cited regimes and dates. The rival apps (section 2.2) show demand for the problem; none had more than 14 Marketplace installs, so the case rests on the law and the buyer's pain, not on Marketplace numbers. `<PRACTITIONER QUOTE>` and a measured drill number are still to be collected.
- **Innovation (20%)**: the comparisons in section 2.2: several legal entities and 14 regimes evaluated together, decisions bound to their facts, four-eyes approval bound to content hashes, regulator-form notices, awareness forensics, and an evidence pack a supervisor can verify offline.
- **Presentation (20%)**: the demo has a visible moment (one outage starts clocks across three legal entities and four regulators), a refusal on camera, and a tamper check that fails, in under three minutes.

Bonus prize: Best Agents (agent, nine actions, a skill other agents can call, an MCP server, narrative proposals that a person accepts or dismisses). See `docs/SUBMISSION.md`.

---

## 10. Demo video script (2:45)

The script is in `docs/SUBMISSION.md` ("Video script"). Its spine: one outage starts clocks across three legal entities and four regulators; awareness forensics finds a page 14 minutes before the ticket; Classify now and the clocks start; the DORA notice in ITS 2025/302 fields; the author is refused approval; export and record the submission; Rovo and MCP answer "what do we owe next"; the evidence pack's `verify.html` fails on a changed byte and passes on the original; the thesis line; a "what is simulated" end card.

---

## 11. Go-to-market

- **Distribution for the hackathon**: judges install from a Forge distribution (sharing) link, with licensing disabled, so nothing is gated **[call]**.
- **Marketplace listing**: Clockwork is a Jira and Confluence multi-app (ADR-36), and Atlassian lists multi-apps only as paid apps, which needs vendor payout and tax setup. ADR-11's "free listing first" therefore no longer holds; the listing follows the hackathon. Paid tiers (by regulated entities and regimes, per site per month, with a free Drill Mode tier) are the plan.
- **Channels**: Atlassian Solution Partners in financial services (DACH, Benelux, Nordics, UK, Ireland); operational-resilience consultancies who run DORA programmes; Atlassian's own FS vertical team.
- **Design partners**: planned, none yet. The aim is EU fintechs or payment institutions already on JSM for incidents, and practitioners (an operational-resilience lead, a DORA consultant, a DPO) who run a drill and say what they think.
- **Expansion**: regime packs (APAC, LATAM), connectors to regulator portals once APIs exist, customer status-page integration.

---

## 12. Success metrics

Targets, not yet measured with real users:

- Time from classification to first approved draft under 30 minutes in drills (the drill report measures it).
- 100% of clocks with a time-stamped human anchor and evidence.
- Zero overdue regulator submissions for design partners over 6 months.
- Evidence pack accepted by a supervisor without follow-up questions.

---

## 13. Risks and mitigations

- **Rule correctness**: rules are encoded from primary texts with citations and version dates; the UI says "guidance, verify with counsel"; every regime ships golden tests; rule changes ship as app versions and obligations keep their rule version. A review by a regulatory lawyer is planned and has not happened yet.
- **A crowded category** (section 2.2): the answer is depth, breadth and proof, stated as comparisons, not as "first" or "only".
- **Teamwork Graph preview**: no allowlisting since 15 Oct 2026; the admin grants each `read:graph:*` scope and a missing scope returns empty results, not an error. Clockwork reads it for awareness signs only, and the review says when a source could not be read.
- **Marketplace listing**: a multi-app listing must be paid (section 11). Atlassian support confirmed (ECOHELP-179580, 30 Oct 2026) that an individual can register a developer space without a business entity.
- **JSM edition**: Clockwork reads no Assets objects and no Premium major-incident data. Where a site has no JSM Operations alerts, the awareness review reports that source as unread and goes on with the others.
- **Words proposed by an agent**: only long free-text fields a person writes take a proposal; times, numbers, choices and filled fields are refused; a proposal is shown as a proposal, its stated times are checked against awareness, and nothing enters the notice until a person accepts it and saves a version. Approval still binds to the saved text's hash.
- **Forge execution limits**: heavy work (the Confluence record and pack, drill beats, the demo load) runs on queues; the awareness review has a 4-second budget and reports a slow source as unread; the panel never waits on an LLM.
- **First load**: Forge SQL and cold functions can make the first load on a new site take several seconds; the summary strip renders first.
- **Scope creep**: everything not built is in section 14.

---

## 14. Roadmap

Not built today. Each item is a candidate, not a promise.

- **Forge LLM assistance**, flag-gated, if Forge LLM billing becomes acceptable (ADR-26, ADR-29): an "Explain this deadline in plain words" helper and classification proposals with reasons. Neither would touch a deadline, a decision or a filing.
- **Jira custom fields** (Regulatory classification, Awareness time, Classification time) so JQL and dashboards can use Clockwork's state.
- **An admin Health page**: granted scopes, Teamwork Graph access from a probe query, Confluence connection, queue backlog.
- **Richer impact sources**: JSM Affected Services, Compass components and Assets objects; Teamwork Graph owners, teams, runbooks and prior decisions; a drawn graph beside the tree.
- **JSM Operations alerts** to on-call responders at escalation thresholds, and configurable thresholds.
- **Amendments as follow-on obligations**: SEC 8-K/A, GDPR phased notification.
- **Custom and edited regimes** with their own golden tests; more calendars (UK working days for the FCA/PRA regime from 18 Mar 2027).
- **A `cw-simulate` Rovo action** to start a drill from a conversation.
- Regulator portal connectors where APIs exist; email submission with receipts.
- More regimes (US state breach laws, PSD3, Japan FSA, Brazil LGPD/BCB, Hong Kong HKMA, UAE).
- Statuspage and customer-notification automation driven by contractual clocks.
- Post-incident review integration: feed JSM PIR into the final report.
- A Marketplace listing (section 11).

---

## 15. Scope tiers and what shipped **[call]**

The plan assumed judges install Clockwork from the sharing link onto their own site, where no services, organisations or Confluence space exist and the Teamwork Graph holds little. The REST-only path with the seeded demo is therefore the primary judged path. That held.

- **Tier 1 (shipped):** Journey A end to end; DORA, NIS2, GDPR and SEC with full notice templates and golden tests; Entity Profile and Regime Library; Classify with Decision Records; Impact (catalogue and Organizations field); Clock Board with escalations and Realtime; Composer with approvals, exports and submission records; Evidence Vault with Confluence record and pack; Rovo agent; rovo:mcp; Setup and demo seed. Not shipped: a Marketplace submission (section 11).
- **Tier 2 (shipped):** the other ten clock-starting regimes, each with its regulator's own template; Drill Mode on the virtual clock; portfolio metrics; Teamwork Graph reads (in awareness forensics); the workflow validator. Added beyond the plan: awareness forensics (F13), the supervisor replay and `verify.html` (F7.4), narrative proposals (F5.3).
- **Tier 3 (roadmap):** JSM Operations alerts, a dashboard gadget, portal connectors, and the items in section 14.

## 16. Build order (done)

1. Forge scaffold, Forge SQL schema, rule engine with tests (DORA, NIS2, GDPR, SEC first).
2. Impact catalogue and the Impact tab.
3. Classify with Decision Records; workflow validator.
4. Obligation engine, Clock Board, scheduled evaluation, escalations, Realtime.
5. Composer with deterministic fill, versions, approvals and exports.
6. Evidence Vault, Confluence record, evidence pack.
7. Rovo agent, actions, skill; rovo:mcp; `mcp/skill.md`.
8. Remaining regimes, Drill Mode, portfolio, demo seed, Setup.
9. Awareness forensics, supervisor replay, narrative proposals.
10. Still to do: production deployment and sharing link, video, Devpost submission.

---

## 17. Decisions made for you (change any)

- Name "Clockwork"; Specialized Industries category; one bonus prize, Best Agents.
- Teamwork Graph via the API path only; no connector in v1.
- Zero egress in v1; submissions recorded manually after export.
- No Forge LLM calls (ADR-26, ADR-29); the customer's Rovo may propose words, a person decides (ADR-45).
- The workflow validator refuses to close an incident that still owes a statutory decision or notice.
- Custom UI with Atlassian Design System and Atlaskit DynamicTable for tables.
- Demo group "Northwind" (an Irish payment institution with a UK branch, a NIS2-covered ICT services subsidiary, and a US-listed parent) so DORA, NIS2, GDPR and SEC fire in one incident without double-counting DORA and NIS2, and the UK regime shows as upcoming.
- Multiple legal entities per Entity Profile; every incident evaluates all entities until its affected services, or a decision's entities, narrow it.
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
- Competitors (6 Dec 2026 scan): 72 Hours on Devpost https://devpost.com/software/72-hours-breach-notification-for-jira-service-management ; the other apps named in section 2.2 were found on the Atlassian Marketplace and vendor sites. Earlier (30 Oct 2026): incident.io DORA post https://incident.io/blog/dora-compliance-incident-management ; OneTrust Incident & Breach Response https://aem-int.onetrust.com/products/privacy-incident-management ; Marketplace searches (JSM Incident Timeline https://marketplace.atlassian.com/apps/1234673 , System Alert Manager https://marketplace.atlassian.com/apps/2245091284 , AfterIncident https://marketplace.atlassian.com/apps/155684436 )
- Forge platform: Forge LLMs models https://developer.atlassian.com/platform/forge/runtime-reference/forge-llms-models/ ; @forge/llm reference https://developer.atlassian.com/platform/forge/runtime-reference/forge-llms-api-reference/ ; llm module https://developer.atlassian.com/platform/forge/manifest-reference/modules/llm/ ; workflow validator https://developer.atlassian.com/platform/forge/manifest-reference/modules/jira-workflow-validator/ ; JSM Affected Services API https://developer.atlassian.com/cloud/incidents/rest/api-group-affected-services/ ; Jira events https://developer.atlassian.com/platform/forge/events-reference/jira ; rovo:mcp https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-mcp/ ; rovo:skill https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-skill/ ; Teamwork Graph API https://developer.atlassian.com/platform/teamwork-graph/call-the-teamwork-graph-api/ and limitations https://developer.atlassian.com/platform/teamwork-graph/limitations-and-considerations/ ; Forge Realtime https://developer.atlassian.com/platform/forge/realtime/ ; JSM major incidents https://support.atlassian.com/jira-service-management-cloud/docs/what-are-major-incidents/
