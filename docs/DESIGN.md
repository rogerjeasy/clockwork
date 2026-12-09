# Clockwork — Product and UX Design

Version 1.0, 30 Oct 2026. Companion to `PRODUCT.md` (project description) and `ARCHITECTURE.md` (technical architecture). This document describes what people see and do. Anything marked **[call]** is a decision made for you that can be changed.

---

## 1. Design intent

Clockwork is used at the worst moment of someone's week. The design goal is calm certainty: in one glance, inside the incident they are already looking at, a responder sees what the company owes, to whom, by when, who must act, and what to do next. Everything else is one click deeper.

Five principles drive every screen:

1. **Native, not bolted on.** Clockwork looks and behaves like Jira Service Management. It uses the Atlassian Design System (ADS) components and tokens, Jira's lozenges, avatars and date formats, and the incident's own layout rhythm. Judges and buyers must feel it is part of the product.
2. **One glance, then one click.** Every surface has a summary strip that answers "are we fine?" before any detail. Detail is progressive.
3. **Time is the hero.** Countdowns are large, legible, dual-format (relative and absolute), and state-colored with icons and text, never color alone.
4. **Evidence is visible.** Every fact shows where it came from. Every clock shows its anchor. Every draft field shows its sources. Nothing appears without provenance.
5. **Humans decide, the UI makes deciding easy.** Classification, approval and submission are explicit, confirmable actions with a preview of the record they create. AI proposals are clearly labelled as proposals.

---

## 2. Design system

- **Foundation:** Atlassian Design System via `@atlaskit/*` React components inside Forge Custom UI. Design tokens only (`color.text`, `color.background.danger`, `space.200`, etc.); no raw hex. Dark mode comes free from tokens.
- **Typography:** ADS defaults (Atlassian Sans). Countdown numerals use the ADS heading scale with `font-variant-numeric: tabular-nums` so digits do not jitter.
- **Components used:** `Lozenge` (states), `Badge` (counts), `Tag` (fact chips with source), `Avatar`/`AvatarGroup` (owners), `Button`/`SplitButton` (actions), Forge `Modal` from `@forge/bridge` (confirmations, over the whole page), `SectionMessage` (banners), `Tabs`, `DynamicTable` (small lists), `Tooltip`, `InlineDialog`, `ProgressBar` (clock progress), `EmptyState`, `Spinner`/`Skeleton`, `Toggle`, `Select`, `DatePicker`/`DateTimePicker`, `Form`, `Banner`, `Timeline` (custom, built from ADS primitives). Dense tables (the Obligations wall, the project page, later the Regime Library) use `DataTable`: `DynamicTable` on wider pages, stacked cards on phones (ADR-28; AG Grid was dropped because its row grouping is a paid Enterprise feature).
- **Iconography:** ADS icons. Clock states use distinct icons: `WatchIcon` (running), `WarningIcon` (due soon), `CrossCircleIcon` (overdue), `PauseIcon` (paused), `CheckCircleIcon` (submitted), `LockIcon` (closed), `QuestionCircleIcon` (needs decision).
- **State colour semantics (ADS tokens):**

The one map lives in `packages/ui-shared/src/clock/statePresentation.ts`. ADS lozenge appearances are fixed: `new` is purple, `moved` is yellow, `inprogress` is blue, `removed` is red and `success` is green.

| State                                      | Lozenge appearance  | Tone (meter, runway) | Icon           |
| ------------------------------------------ | ------------------- | -------------------- | -------------- |
| Needs decision                             | `new` (purple)      | discovery            | question       |
| Not started                                | `default`           | neutral              | clock          |
| Running                                    | `inprogress` (blue) | information          | stopwatch      |
| Due soon (<25% remaining or <2h)           | `moved` (yellow)    | warning              | status warning |
| Overdue                                    | `removed` (red)     | danger               | status error   |
| Paused                                     | `default`           | neutral              | pause          |
| Target (soft clock, no statutory deadline) | `inprogress` (blue) | information          | target         |
| Target passed                              | `moved` (yellow)    | warning              | target         |
| Submitted                                  | `success` (green)   | success              | check circle   |
| Amended                                    | `inprogress`        | information          | refresh        |
| Not required (decision outcome)            | `default`           | neutral              | check mark     |
| Upcoming (regime not yet in force)         | `default`           | neutral              | calendar       |

- **Motion:** none decorative. Countdown digits tick without animation. State changes use a 150 ms fade. Respects `prefers-reduced-motion`.
- **Density:** Issue panel is compact (ADS `space.100` rhythm). Global pages are comfortable (`space.200`).

---

## 3. Information architecture

```
Jira Service Management
├─ Incident (work item)                          [jira:issuePanel]  ← primary surface
│   ├─ Summary strip (always visible)
│   └─ Tabs: Clocks · Classify · Impact · Drafts · Evidence
├─ Project → Clockwork                            [jira:projectPage]
│   └─ Incidents with obligations · project readiness
└─ Apps → Clockwork                               [jira:globalPage]
    ├─ Obligations wall (all incidents)
    ├─ Regime Library
    ├─ Entity Profile
    ├─ Drill Mode
    ├─ Metrics (as built: Portfolio, F11)
    └─ Setup (as built, 8 Dec 2026: the admin page's Setup and Roles, for Jira admins)
Jira settings → Apps → Clockwork                  [jira:adminPage]
    ├─ Setup wizard · Roles · Calendars · Demo data · Health
Confluence → space "Regulatory Records"           (generated pages, one per incident)
Rovo → agent "Clockwork"                          (chat in Jira, Confluence, Rovo)
External agents → MCP tools                       (six read/draft actions, user-scoped)
Confluence → "Regulatory Records"                (auditors read here; evidence packs attached)
```

Navigation rule: the incident panel is the home for anything about one incident; the global page is the home for anything across incidents or about configuration of rules; the admin page is the home for installation-level setup. No surface duplicates another's editing capability.

---

## 4. Roles and what each sees

| Capability                           | Responder | Compliance Owner      | Legal Approver | DPO                    | Executive    | Auditor                                          | Jira admin |
| ------------------------------------ | --------- | --------------------- | -------------- | ---------------------- | ------------ | ------------------------------------------------ | ---------- |
| See summary strip and clocks         | ✓         | ✓                     | ✓              | ✓                      | ✓            | —                                                | ✓          |
| Enter facts for classification       | ✓         | ✓                     |                | ✓ (data facts)         |              |                                                  |            |
| Confirm classification / materiality |           | ✓                     | ✓              | ✓ (data-risk decision) |              |                                                  |            |
| View drafts                          |           | ✓                     | ✓              | ✓ (GDPR/HIPAA)         | summary only | ✓ (submitted versions, on the Confluence record) |            |
| Edit drafts                          |           | ✓                     | ✓              | ✓ (own regimes)        |              |                                                  |            |
| Approve                              |           | ✓ (where regime says) | ✓              | ✓ (own regimes)        |              |                                                  |            |
| Record submission                    |           | ✓                     |                | ✓ (own regimes)        |              |                                                  |            |
| Pause / extend a clock               |           | ✓                     | ✓              |                        |              |                                                  |            |
| Export evidence pack                 |           | ✓                     | ✓              | ✓                      | ✓            | ✓ (download from the Confluence record)          |            |
| Edit Entity Profile / regimes        |           | ✓                     |                |                        |              |                                                  | ✓          |
| Roles, calendars, demo seed          |           |                       |                |                        |              |                                                  | ✓          |
| View the Portfolio (F11)             |           | ✓                     |                |                        | ✓            | ✓                                                | ✓          |

Roles are Jira project roles or groups mapped in admin **[call]**. As built (F1.1): the admin page's Roles tab maps Compliance Owner, Legal Approver, DPO and Account Owner, and since F7 Executive and Auditor, whose grant is the evidence record; a role with nothing mapped stays with project administrators for Compliance, Legal and DPO, and Executive and Auditor, like the Account Owner, have no stand-in. Editing the Entity Profile needs a Jira admin or a Compliance Owner granted through a group, since the profile is site-wide and a project role grants a role on one project. A user with no Clockwork role sees the summary strip and clocks (read-only) so the whole response team shares the same truth. A sixth role, **Account Owner**, owns contractual customer notices and has the Compliance Owner's capabilities limited to `customer` obligations. **Auditors** never see a Clockwork surface for an incident they cannot open in Jira; their surface is the restricted Confluence Regulatory Records space, where submitted drafts and evidence packs are attached.

---

## 5. Screens

Wireframes are schematic. Widths: issue panel from about 300 px (Jira on a phone; about 332 px at a 1024 px window) to 720 px; global and admin pages fluid from 280 px.

### S1. Incident panel — summary strip (always visible)

```
┌─ Clockwork ─────────────────────────────────────────────────────────┐
│ ⏱ 4 obligations · next due DORA initial in 2h 14m (05:44 CET)       │
│ [● Needs decision 1] [● Running 3] [● Submitted 0]   Owner: Tomasz  │
│ Classification: DORA major (confirmed 01:44 by T. Nowak)  ⓘ         │
│                                        [Open Clockwork ▾] [Ask Rovo] │
└─────────────────────────────────────────────────────────────────────┘
```

- The strip never shows more than three counts and one next-due item.
- Before classification: "No obligations yet · awareness recorded 01:12 · 2 facts needed to assess DORA" with a `Classify` button.
- When everything is submitted: "All obligations met · final report due in 27d".
- The strip is also what the Jira mobile app and the Rovo agent summarise.
- **Tabs at narrow widths (6 Dec 2026):** Jira's issue panel is about 300 px wide on a phone and about 332 px at a 1024 px window, and Atlaskit's tab list cut every label short there ("Impact" read "Impac"). The panel's tabs are `WrappingTabs` from `ui-shared`: real tabs (one tab in the Tab order, arrow keys, Home and End, a panel visited once stays mounted), with tighter padding below `xs` so all five share one row at 300 px, and a list that wraps onto a second row instead of clipping where they still do not fit. Product call: tabs stay tabs rather than the wall's toggle buttons below `xs`, because the panel is below `xs` almost everywhere in Jira, so buttons would replace its tabs for nearly everyone; the wall keeps its buttons (S10). The catalogue's tabs use the same component.
- **As built (F11, soft guard):** when the incident sits in a Done status while it still owes a statutory deadline now (a decision needed, or a notice running, due soon or overdue), a warning above the strip reads "This incident is closed in Jira, but its obligations are not" and says how many are owed and that closing stops no clock. It counts by the workflow guard's rule (ADR-40): reports waiting on an earlier one, soft targets, paused, filed and not-required obligations do not count.

### S2. Tab: Clocks (Clock Board, per incident)

```
Clocks                                          [Pause] [Add manual obligation]
──────────────────────────────────────────────────────────────────────────────
DORA · Initial notification            ▰▰▰▰▰▰▱▱▱▱  2h 14m left   ● Running
  Due 05:44 CET (04:44 UTC) · anchored on Classification 01:44 ⓘ · Owner Tomasz
  Approvers: Legal (Priya)                                 [Open draft →]
──────────────────────────────────────────────────────────────────────────────
NIS2 · Early warning                   ▰▱▱▱▱▱▱▱▱▱  22h 10m left  ● Running
  Due 01:12 +1d CET · anchored on Awareness 01:12 ⓘ · Owner Tomasz
                                                           [Open draft →]
──────────────────────────────────────────────────────────────────────────────
GDPR · Supervisory authority           —  Needs decision     ● Needs decision
  Waiting for DPO: personal data at risk?                   [Decide →]
──────────────────────────────────────────────────────────────────────────────
Contract · Acme Ltd (24h clause)        ▰▰▱▱▱▱▱▱▱▱  21h 03m left  ● Running
  Source: Contract C-2041 §9.2 ⓘ · Owner Account Owner (J. Lee)   [Open draft →]
──────────────────────────────────────────────────────────────────────────────
GDPR · Data subjects (Art. 34)          target 48h · 46h left     ● Target
  No statutory deadline ("without undue delay") · Owner Daniel      [Open draft →]
──────────────────────────────────────────────────────────────────────────────
SEC · Item 1.05                         —  Not started       ● Needs decision
  Materiality determination not yet made · meeting requested 02:00 [Record →]
```

- **As built (F4.2):**
  - **Clocks before the decision:** rows awaiting a decision show their provisional countdown with "if notifiable" in the time itself ("5h 2m left if notifiable", "Overdue if notifiable: 1d 9h"); the state map is unchanged, and when such a backstop is next the strip reads "Next: decide NIS2 · Early warning (NCSC-IE) — overdue if notifiable" (ADR-17; wording of 8 Dec 2026).
  - **Explain this clock** opens inline under the row: each clock, its anchor, every arithmetic step in the viewer's zone, and the linked source with its rule version.
  - **Next deadlines (below `xs`):** the three soonest running deadlines with their countdowns, where the panel is too narrow for the timeline. From `xs` up the timeline shows instead (9 Dec 2026, product call: Jira's issue panel is about 500 to 720 px on a laptop or wider, so a timeline from `md` would almost never be seen; the twelve-bucket runway it replaced is gone).
  - **Timeline (from `xs` up, 9 Dec 2026):** one lane per legal entity with obligations (no lane label when there is one), soonest deadline first; each dated obligation a bar on a 48-column grid from its anchor (awareness, the decision or the filing it follows) to its due time, in its state's colour and icon (`StateFill`). Lines and labels mark Awareness, First decision and Now; the range runs from the earliest anchor to the latest deadline, capped at 30 days, and a later deadline is pinned at the end and labelled "later". Obligations with no due time get no bar and stay in the list. When the awareness review found an earlier sign that moves deadlines, "Show if awareness was at the earliest sign" adds a dashed ghost bar under each one it moves, its due time beside it, and an Earliest sign line. Each bar is a button named "DORA · Initial notification, Northwind Payments Ltd, due …, Overdue" that focuses its row, unfolding it first if it is folded.
  - **Folding:** waiting and finished rows (not started, submitted, not required) and upcoming regimes fold behind "Show N waiting or closed", so the board leads with what needs someone now.
  - **Change decision:** decided rows offer "Change decision", reusing the decision dialog. Reclassification is a new record, and the dialog offers only the regimes the person may decide.
  - **Degraded:** when Jira will not show a person user names, the board stays and says so ("Names are not available to you"), showing account ids.
  - **After an action:** the success notice is a status region, so its text is announced, and it takes focus where the panel may move it. After a dialog it cannot: the click was in the modal's iframe, and Jira's iframes do not grant `focus-without-user-activation`, so focus stays put and the status region alone announces the result (6 Dec 2026).
  - **Closed-day relief** ("May be met by … (closed-day relief)") shows under a row only while the obligation is open; once it is filed, amended or not required the line goes, and "Explain this clock" still tells it, as part of the deadline's history (6 Dec 2026).
  - **Strip urgency:** shown by a thick coloured start edge plus words and icons. The surface stays neutral so secondary text keeps its contrast.
  - **Dialogs (F4.3):** every legal action opens in a Forge modal over the whole Jira page, not inside the panel, 600 px wide, with its buttons pinned below a scrolling form; Escape cancels. The dialog shows the record it will write and leaves the board behind it untouched. On success the modal closes and the panel shows the new board with its notice; a refusal stays in the dialog with the input kept.
- Each row: regime badge (colour-coded per regime family, but state is carried by the lozenge), obligation kind, progress bar (elapsed/duration), relative time left, absolute due time in regulator time zone and user time zone (tooltip), anchor chip (hover shows the anchor event and evidence link), owner, approvers, primary action.
- Sorting: needs-decision first, then by due time. Overdue rows pin to top with a danger section message.
- Countdown rounding: ≥1 day shows "27d 3h"; ≥1 hour shows "2h 14m"; <1 hour shows "47m"; <5 minutes shows "4m 30s" and updates every second. `aria-live="polite"` region updates at most once per minute unless under 5 minutes.
- Row actions menu: Open draft, Record submission, Pause/extend, Reassign owner, View evidence, Explain this clock (opens an inline explanation with citation).
- Soft clocks (obligations with no statutory period) show a target instead of a due time, a `Target` lozenge and never turn red. Upcoming regimes (not yet in force) appear as a grey row with the effective date and no clock.
- "Add manual obligation" uses the built-in `manual` regime with a generic notice template; it needs a counterpart, a due time and an owner.

### S3. Tab: Classify (Classification Assistant)

As built in F2. The panel's tabs read Clocks · Classify · Impact; the tab's code loads the first time it is opened. Each missing fact is a list item, its full name in text beside a short "Enter" button whose accessible name is "Enter {fact}": a fact named inside its button was cut off in a 300 px panel ("Enter Data compromised by susp…"), and text wraps (6 Dec 2026).

```
DORA major ICT-related incident reporting
Rules v2026.10 · Assessment from the rules, not a decision.
[Criteria met] Meets the criteria: Major ICT-related incident
[Show the 8 tests]  → ✓ Met · Impact in two or more Member States
                       CDR (EU) 2024/1772 Art. 9(4) (geographical spread) ↗ …
Facts that could change this:
  Service downtime                                     [Enter]
  Costs and losses                                     [Enter]
  [Show 8 more]
[Show notes and Clockwork's reading]
[Record decision…]
──────────────────────────────────────────────────────────────────────────────
Facts
 The incident:            Duration · at least 0.53 h · Counted from awareness   [Edit]
 Northwind Payments Ltd:  Service downtime · 3 h · Entered by T. Nowak, 01:40    [Edit]
 [Show 34 more facts]
```

- **Cards lead, facts follow.** Each card shows a short status lozenge with the full verdict beside it (the lozenge never carries the sentence), the tests folded behind "Show the N tests", and the open facts that could change the verdict, those that settle a test on their own first, five at a time.
- **Assessment, never decision** (F2 D12): "Meets the criteria", "Does not meet them on the facts so far", "Facts needed to assess", "Your judgement: these are the factors". GDPR and SEC show the factors and what a met factor points towards.
- **One assessment per distinct result**: GDPR's, which reads the same for both entities, shows once, naming both.
- **Facts list**: known facts with their value (lower bounds read "at least 5") and source ("Derived from the Impact tab", "Entered by …", "Marked unknown by …"); unknown facts fold away, since the cards already ask for the ones that matter.
- **Fact dialog** (Forge modal): "What do you know?" — a value (yes/no, a number with its unit, a choice or a set), Unknown, or "Use what Clockwork derives" — plus an optional note kept with the evidence.
- **Record decision…** opens the decision dialog with the regime and the suggested outcome pre-selected, the checklist assessment, "If you confirm now, this starts: Initial notification to Central Bank of Ireland, due …" (only the ticked entities' clocks, each line naming its entity when several are in scope) and the facts hash; a decision on changed facts is refused (ADR-27). Where the regime counts from an event the decision records (a ransomware payment, ADR-42), a notifiable outcome adds a date and time field labelled with the law's question, empty until filled; a time in the future is refused with the reason under the field. A time before the incident was logged is accepted with a note that the deadline is earlier, and a time later than one already stated gets a note that the clocks stay at the earliest time. The preview counts from the time entered ("72 h from the time you state" until then, and "already passed" when it has), and the record lists the time stated.

### S4. Tab: Impact (Impact Graph)

As built in F3 (REST only). The summary strip stays above the tab bar (`Clocks · Impact`), and the tab's code loads the first time it is opened.

```
Sources: Jira and the Clockwork catalogue              [Refresh] [Edit affected services]
──────────────────────────────────────────────────────────────────────────────
⚠ Part of the picture is missing                   (only when there are gaps)
  No country is recorded for Highland Cycles Ltd, …
──────────────────────────────────────────────────────────────────────────────
Summary
 2 affected services, all critical
   Source: recorded by Tomasz Nowak, 2026-11-14 01:20 GMT (01:20 UTC)
 12 customer organisations in 6 countries, 5 of them EU member states
   Source: Clockwork catalogue · Organizations field
 Data in scope: personal data, cardholder data, authentication credentials
 3 contracts may require a customer notice; if triggered, the first is due 2026-11-15 01:12 GMT
 Regulators in scope: CBI (DORA), DPC (GDPR), NCSC-IE (NIS2), SEC
 Upcoming: FCA/PRA from 2027-03-18
──────────────────────────────────────────────────────────────────────────────
INC-412
│ Affected services
│   auth-gateway [Critical] Personal data · Cardholder data · Authentication credentials
│     [11 customers ▾] → Acme Ltd · Germany [24 h notice] …
│ Named on the incident
│   Initech Ireland Ltd · country unknown
│ Legal entities and regulators
│   Northwind Payments Ltd [CBI · DORA] [DPC · GDPR]   Provides auth-gateway
│   Northwind Holdings Inc. [SEC]   Parent of Northwind Payments Ltd and …
──────────────────────────────────────────────────────────────────────────────
Details (tabs): Services · Customers · Data · Contracts
```

- **The map is a tree, not a canvas** (F3 design D9): nested lists with token border lines, readable from 300 px to 1440 px and navigable by keyboard and screen reader. Customer lists fold per service; the toggle's name starts with its visible text ("11 customers of auth-gateway"). A pannable canvas returns, if ever, when Teamwork Graph adds edges a tree cannot show.
- **Every summary sentence names its source in full**, as text under the sentence rather than a chip that truncates.
- **Gaps are shown, never hidden**: no services recorded (every entity treated as affected), a service no longer in the catalogue, a customer with no country, an organisation named on the incident that the catalogue lacks, an unreadable Organizations field (degraded: the services path still works), a missing regulator. Gaps that hide whom we may owe are warnings; the rest are information.
- **Contracts are possibly owed, never owed** (D15): each shows its trigger wording, channel and "If triggered, due …". `Track as obligation` opens Add obligation pre-filled (label, customer, due time) and the obligation keeps the clause's id, so the contract then shows its state and "Tracked on the Clocks tab" (D8, D16). The Account Owner may track and file contract notices (D17).
- **Edit affected services** opens in the Forge modal: a filterable checklist of catalogue services with criticality and data categories; removing a service asks why. Anyone who can edit the incident may use it (`impact.edit`); each save is an evidence event (ADR-25).
- **Empty catalogue** (as built in F1.2, it also says where to describe them: Apps › Clockwork › Services and customers): "Clockwork does not know your services and customers yet", with `Load demo data (Northwind)` for a Jira admin and who to ask for everyone else.
- Teamwork Graph enrichment (related work, deployments, owners) and its degraded banner arrive with the Tier 2 graph work.

### S5. Tab: Drafts (Notification Composer)

```
Drafts        [DORA initial ▾]   Version 3 (draft) · v2 approved by Priya 02:30 · [Diff v2→v3]
──────────────────────────────────────────────────────────────────────────────
Template: DORA ITS 2025/302 Annex I — initial notification fields          Facts
┌───────────────────────────────────────────────────────────┐  ┌──────────────┐
│ 1.1 Type of report           Initial notification         │  │ Awareness    │
│ 1.2 Entity name              Northwind Payments Ltd  ⓘ    │  │ 01:12 CET    │
│ 2.1 Incident reference       INC-412                 ⓘ    │  │ Services (2) │
│ 2.2 Date/time of detection   2026-11-14 01:12 CET    ⓘ    │  │ Customers 14 │
│ 2.3 Date/time classified     2026-11-14 01:44 CET    ⓘ    │  │ ...          │
│ 2.4 Description              Card authorisation … ⓘ ⓘ ⓘ   │  └──────────────┘
│ 2.5 Classification criteria  Clients ✓ Geography ✓ …  ⓘ   │
│ 2.9 Member states affected   IE, DE, FR, NL, ES      ⓘ    │  Missing facts (1)
│ 2.11 Transactions affected   [MISSING — enter in Classify] │  · Transactions
└───────────────────────────────────────────────────────────┘
Redactions (2): account numbers in description masked · [show]
Approvals: Legal ✓ required                                   [Request approval]
[Regenerate from facts] [Export PDF] [Export JSON] [Record submission…]
```

- Each field value is editable inline; AI-filled values carry a sparkle marker until a human edits them; sources appear as small ⓘ chips listing the incident objects used.
- Missing facts are explicit, never invented; the export button is disabled while required fields are missing and says why.
- Version history is a side panel with author, time and a one-line change summary; the diff view highlights changes field by field, which is what regulators expect between initial, intermediate and final.
- Regenerate never overwrites human-edited fields without a confirm step listing them.
- **As built (F5.1):** the tab shows only to callers who may draft. It lists the incident's notices (deadline, entity, draft status) and reopens on the one being drafted. A notice shows its form and citation, the saved version or "Not saved yet", the required fields still to complete, flagged details and filled values that changed, then each field: the law's number and label, its value, Required / When it applies / Optional, and where the value came from or where to supply it. Optional fields with no value fold away. Edit opens one field in a Forge modal with what the form asks, how to answer and the facts to look at; Save writes a new version, and is enabled only when the value changed. Refill explains what stays, naming those fields, before saving; Compare versions shows the fields that changed between two versions. A flagged field offers "Remove it", which saves a version with the details masked. Values are filled deterministically (ADR-29), so there is no sparkle marker.
- **As built (F5.2):** once a version is saved, "File this notice" sits above the fields: Export PDF, Export JSON and, where the board offers it, Record submission…. Export takes the saved version, with flagged details masked; while a required field is empty both export buttons are disabled and the line above them says so. After an export the file downloads, and a message names the version and file, says how many details were masked and, when the PDF could not write some characters exactly, that the JSON has the exact text; Download again offers the same file. Record submission… opens S7 with "Filed text: Version n of the draft". Once filed, the line reads "Recorded as submitted …, version n of this draft".

### S6. Approval review (modal or full-page from Drafts)

Two columns: left the draft (read-only, field by field), right the facts and sources panel and the regulator checklist for that submission. Top: "What changed since v2" toggle. Bottom: "Approve as Legal" with a required attestation checkbox ("I have reviewed the facts and the draft") and optional comment. The approval is bound to the draft hash shown beside the button.

- **As built (F6.1):** "Review and approve" in the Drafts tab's Approval section opens a medium Forge modal with one column, since 600 px holds two only by truncating: the version, who saved it and its short hash; a checklist (required fields complete, flagged details, filled values changed since, approvals so far); "What changed since version n" (the version last approved, else the one before), else "This is the first version"; every field read-only with its source; then the role choice (only when the person may approve as more than one), "I have reviewed the facts and the draft", an optional comment, and "Approve as Legal Approver". The record lists the notice, version, hash, role, "You" and "When you confirm".
- The Approval section, under the saved line, lists each required role against the latest version ("Legal Approver: approved by Priya Varga, …" or "awaiting approval of version 3"), an earlier approval a newer save replaced ("Priya Varga approved version 2 as Legal Approver. Version 3 has changed since, so it needs approval again."), and either the button or why not: save a version first, complete the required fields, refill onto the current edition of the form, four-eyes ("You wrote part of this text": anyone who saved a version since the last fully approved one), already approved in another role, or the roles approval needs. The notice list marks each notice Approved or Awaiting approval.
- **As built (F6.2):** "Request approval" sits beside Review and approve for anyone who may draft the notice, once its latest version could be approved; the tab then says "Approval requested from Priya Varga." and keeps "Approval requested by Tomasz Nowak, …, from Priya Varga." under the roles (or, when Jira refused the comment, tells the person to reach the approvers directly, and keeps "Tomasz Nowak asked for approval …, but Jira did not post the comment, so nobody was notified." with Request approval offered again). It is refused when nobody else could approve, and repeats wait 10 minutes. Beside your own approval, before filing, "Withdraw my approval" opens a Forge modal that asks why; the section then lists "Priya Varga withdrew approval of version 3 as Legal Approver, …: reason".
- On the Clocks tab the owner line ends "Needs approval: Legal Approver", "Awaiting approval: Legal Approver · version 3" or "Approved by Priya Varga (Legal Approver) · version 3".

### S7. Record submission (modal)

Fields: channel (portal, email, form, other), submitted at (defaults now, editable), submitted by, regulator reference, attach confirmation (optional file). Shows the clock this closes and any dependent clock it starts ("Starts: DORA intermediate, due 72h after this time"). Confirm writes the submission and the evidence event.

- **As built (30 Oct 2026):**
  - **Opening it:** "Record submission" on any row whose clock is running, due soon, overdue, paused or past its target, shown to the Compliance Owner, and to the DPO for data-risk regimes (DESIGN §4). Not offered while the decision is pending, for a clock that has not started, or once submitted.
  - **The form:** how it was sent (regulator portal, email, form, other), the time sent in the viewer's zone (defaults to now, with help text saying Clockwork keeps its own time beside it) and an optional regulator reference. A time in the future, or before the incident became known (before the report it follows, for an intermediate or final report), is refused in the form and on the server, and the error is tied to the time field (ADR-22). A notice filed before its decision was entered in Clockwork is accepted at its true time.
  - **The record** lists the obligation, the time, the channel, the reference and "Starts the clock of …" for each obligation waiting on it.
  - **After it:** the row reads "Submitted 2026-11-14 06:40 CET (05:40 UTC) · Regulator portal · ref CBI-2026-0412 · recorded by Tomasz Nowak", and the dependent clock runs from the stated time.
  - **From the draft (F5.2):** the record also lists "Filed text: Version n of the draft", and the server refuses a version that no longer matches its saved text.
  - **Approvals (F6.1):** when the regime requires approval and the version filed lacks it (always so from the Clocks tab, which names no version), a warning says "Legal Approver has not approved the text filed", and the person must say why it was filed without approval; the record lists "Filed without the approval of" and the reason. The board row then reads "Filed without the approval of Legal Approver: reason". Filed from the Drafts tab with every approval, nothing is asked. When an approved version and a newer, unapproved one exist, the dialog asks "Which version was filed" first, so the record names the text that was sent.
  - **Not yet:** "submitted by" another person, the confirmation file, and amendments. A local time in the hour repeated when clocks go back resolves to its first occurrence; the UTC time in the record shows which.

### S8. Tab: Evidence

```
Evidence                                     [Export evidence pack] [Open Confluence record]
──────────────────────────────────────────────────────────────────────────────
01:12  Incident created · awareness recorded                    system      #a91f…
01:40  Facts captured from Impact Graph (14 orgs, 5 MS)          system      #c0d2…
01:44  Classification: DORA major · T. Nowak · rule 2025.02       decision    #4e77…
01:44  Clocks started: DORA initial (due 05:44), NIS2 EW …        system      #9b10…
01:50  Draft v1 generated (DORA initial)                          draft       #11aa…
02:30  Approved by P. Varga (Legal) · draft v2 hash 7f3e…         approval    #d5c3…
02:41  Submitted via CBI portal · ref CBI-2026-00412 · T. Nowak   submission  #e8e8…
02:41  Clock started: DORA intermediate (due 02:41 +72h)          system      #f001…
──────────────────────────────────────────────────────────────────────────────
Chain verified ✓ (hash of last event 1b2c…)
```

- Each event expands to its payload. Hash chips copy on click. "Verify chain" recomputes client-side and shows a green check.
- **As built (F7.1, F7.2):** the fifth panel tab, for Compliance, Legal, the DPO, Executives and Auditors. Every event, oldest first (the newest 1000, saying how many older ones the pack holds): time, a category lozenge, a title in words, who acted ("Clockwork" for the tick), the shortened hash (copies the full one; its accessible name is what it shows) and Details, which lists the event's details and its recorded data as JSON. A saved notice shows its form, field counts and content hash, never its text (that stays in the Drafts tab). "Verify chain" asks the server, which recomputes every stored hash: the tab says all N matched with the last hash, or names the first broken event and why. "Export evidence pack" downloads a ZIP (the record as a PDF, each filed notice as PDF and JSON, decision records, the full log, a manifest of SHA-256 digests and VERIFY.txt) and records the export as evidence. The wording of every event is one catalogue (`EVIDENCE_COPY`), shared with the PDF and, from F7.3, the Confluence record.
- Exports and evidence packs are attached to the restricted Confluence Regulatory Record; the incident receives a link comment only, so responders without a draft role never see draft content.

### S9. Project page

A table of incidents in this project with: key, summary, classification, open obligations, next due, state lozenge, owner; filters by state and regime. A right-hand "Project readiness" card lists missing configuration (e.g. "Regulatory fields not on the Incident screen — fix in Jira settings").

- **As built (F4.4):** title "Regulatory clocks in {project}". One row per incident with open obligations: incident (key links to it, summary), decisions ("DORA: Major ICT-related incident", or "Decision needed: DORA, GDPR"), worst state, open count, the next deadline with its countdown and due time, and its owner. Filters: worst state (All, Overdue, Needs decision, Due soon) and regime, as toggle buttons. The readiness card checks the entity profile, the impact catalogue and whether the project uses an Incident issue type; it sits beside the table from 1024 px and below it on narrower pages, and still shows when no entity profile exists. Decisions include negative outcomes ("NIS2: Not a significant incident"), naming the entities when a regime was decided per entity; Open counts decided obligations. Roles mapping and the Jira-fields check join with F1 and F12.

### S10. Global page

- **Obligations wall:** AG Grid with grouping by state and regime, columns as in S2 plus incident key and project; row click opens the incident panel in a side drawer. Saved views: Overdue, Due in 24h, Awaiting approval, Awaiting decision.
  - **As built (F4.4):** title "Obligations across incidents". Tabs with counts: _Needs attention_ (default: overdue, due soon, target passed, decisions needed), _Due in 24 h_, _Awaiting decision_, _All open_; grouping became these views plus board order (ADR-28). An incident's undecided obligations collapse into one "Decision needed · DORA, GDPR, NIS2, SEC" row with the earliest provisional deadline, overdue once one has passed, so an unclassified incident is one row, not five; one with no provisional clock (SEC before its determination) waits under _Awaiting decision_ only. A deadline missed before a downgrade stays on the incident's board, not the wall. Columns: incident, obligation (title, counterpart, legal entity), state, time left, due, owner. Filters: regime, project (when there are several) and _Mine_ (what I own or decided). The incident key is a real link; a plain click moves the Jira page there with Forge's router, so the user acts in the full panel (no side drawer: a page cannot host the panel). It covers the incidents the caller can open in Jira, at most 200 recently created and 200 older ones recently active, and says so when a cap is reached. Countdowns tick every second; the data refreshes every 5 minutes and on Refresh. As built (F6.2): an _Awaiting approval_ tab lists open obligations whose latest saved version still lacks an approval, the obligation cell reading "Awaiting approval: Legal Approver · version 2". On compact widths (below `xs`; Jira gives a page only 280 px on a 360 px phone) five tabs do not fit, so the views show instead as a wrapping group of toggle buttons named "View", each with its count and the pressed one announced as pressed; the tab list returns from `xs` up (product call of 5 Dec 2026: buttons over a Select, so every view and its count stay visible and one tap away). The header wraps: "Updated" never breaks inside the word, the time drops below the title and Refresh below the time.
- **Services and customers** (F1.2): a third subpage of the global page. Tabs Services · Customers · Contracts with counts, each a table (stacked cards on phones) with Edit per row and Add above, for Jira admins and for Compliance and Account Owners granted through a group; everyone else reads it and is told who can change it. Add and Edit open the item's form in place: a service's name, criticality, data held (checkboxes), providing entities and customers; a customer's country and JSM organisation (organisations already linked are not offered); a contract's customer, clause, notice hours, trigger and channel. Remove asks first and says what it does: a customer also leaves the services that list it, and one with contracts cannot go until they do. "Change history" lists each version with who, when and what changed. The Setup page links here.
- **Regime Library:** list of regimes with jurisdiction, version, last updated, active toggle; detail view shows the rule in readable form (applicability, triggers, clocks, content fields) with citations, a "View JSON" toggle and a change log. Editing is form-based with validation; custom regimes can be cloned from a built-in one.
  - **As built (F1.3):** a fourth global-page subpage. A table (cards on phones): regime and name, jurisdiction, rule version, in force, and "For your entities" ("Applies to Northwind Payments Ltd", "From 2027-03-18 for …", "Does not apply to your entities", or "No entity profile yet"), with View per row. A regime opens on the same page with "All regimes" to go back: its name and status, then cards for when it applies (the applicability as indented "All of these / Any of these" lines), the decision and its outcomes, the law's tests with their sources, each notice (to whom, when required, owner, approvals, each clock as a sentence with its source and notes, closed-day relief and its exceptions), reminders, sources, and "Show the rule document" (the JSON, wrapped, never scrolling the page). Read-only by design [call]: no active toggle (a regime applies when the profile says so, and the reason for a change belongs in the profile's history), no editing or cloning until custom rules can ship with their own golden tests; the change log arrives with the first rule update. Setup's rule library card links here. A date in the in-force column never breaks inside itself; a line breaks only between "Since" and the date.
- **Entity Profile:** wizard-style form (legal entities, jurisdictions, sector tags, regulators and contacts, calendars, time zone). A "Regimes activated" preview updates live as tags change.
  - **As built (F1.1):** a subpage of the global page ("Entity profile" in the app's sidebar). One card per legal entity: country, zone, business-day calendar, sector, jurisdictions, group parent, turnover, the regimes that apply and those upcoming, and whom it reports to, with a warning for each regulator still to name. Add and Edit open the entity's form in place (Rename edits the profile's name); "Review changes" asks the server what the edit does (the changes, the readiness of every entity, and the obligations of open incidents it adds, removes or moves, as a table) before "Save changes"; a removal of an obligation with a record asks why. The regimes activated show in the review rather than live, because only the server evaluates rules. Ids come from the name when an entity is first saved and never change. "Change history" lists every version with who, when, why and what changed. Responders read it; the page says who can change it.
  - **As built (reporting details, 6 Dec 2026):** after turnover, the entity form asks for the Legal Entity Identifier, the reporting currency, and two fieldsets, "Primary contact" and "Second contact (a person or a team)", each with contact name, email and telephone (with its international prefix; `email` and `tel` keyboards on phones). All optional; a contact left wholly blank is left out. "Review changes" checks them first and says what is wrong beside the field: an LEI whose check digits do not match, a code that is not three letters, a contact missing its name, email or number, or a number without its prefix. The LEI and currency are tidied to capitals. The card lists LEI, reporting currency and, for editors only, each contact on one line ("Name, email, phone", wrapping anywhere). The review and the history name "LEI", "reporting currency" and "regulator contacts" when they change.
- **Drill Mode:** choose a scenario (ransomware, outage, data exfiltration), an entity and a time-compression factor (default 60×); Clockwork creates a sandbox incident tagged DRILL and runs it on a virtual clock, so a four-hour clock elapses in four minutes while escalations, drafts and evidence events really fire; a drill report is produced at the end. Drill artefacts are visually marked (purple "DRILL" banner on every surface) and never counted in metrics.
- **Metrics:** cards for time-to-classify, time-to-first-notification vs deadline, overdue count, regimes triggered, approval latency; date range; export CSV.
  - **As built (F11, ADR-40):** a global-page subpage titled "Portfolio" (route `portfolio`), for Compliance Owners, Executives, Auditors and Jira admins; others see who may grant it. A period filter as toggle buttons (Last 30 days, Last 90 days by default, Last 12 months, This quarter, Last quarter, This year, Last year) in the user's Jira zone. Notes under it say how many incidents were counted, created between which dates and in which zone, that a project-role holder sees only their projects, how many drill incidents were left out and how many demo incidents are counted. Six stat tiles (one per row on a phone, two from 480 px, three from 1024 px), each with its figure in tabular numerals, how it is measured and a "Show the N incidents" toggle: incidents with open obligations ("3 of 4"), time to classify (median, longest), first notification ("1 of 2 on time", median after awareness, median margin "18m late"), statutory deadlines ("1 of 6 met on time", with ten-segment meters for met on time, late or missed, and overdue now, each with its own toggle), approval latency (median, longest, still waiting) and filed without approval. "Regimes most triggered" lists each regime found notifiable with a ten-segment meter and "DORA: 2 of 4 incidents". Colour is never alone: every meter states its count in words. The table below ("Incidents in the period", cards on phones) lists incident (Demo lozenge where it applies), awareness, time to classify, first notice with its filing time and margin, deadlines, approval latency and filings without approval; a chosen figure filters it, its heading becomes "Incidents behind: …" (announced politely) and "Show all incidents" clears it. Export CSV and Export JSON sit in the page actions once there is something to export. States: loading skeleton, "No incidents in this period", "Clockwork is not set up yet", a warning when more than 500 incidents were found, an error with retry, and no access. Countdowns do not appear: every figure is as of the moment the report was made.

### S11. Admin page (setup wizard)

As built (F1.1): the app's admin page, opened from Administration › Connected apps as "Get started" or "Configure" (Jira's settings no longer list app admin pages, ECO-1592; its URL is `/jira/settings/apps/configure/{appId}/{envId}`), and since 8 Dec 2026 also the global page's last subpage, **Apps › Clockwork › Setup**, where an admin finds it (the same page and resolver handlers; anyone who is not a Jira admin sees who can do it), with two tabs (Forge allows no subpages on that page). **Setup** shows items 1–3 and 7 below as a checklist: the entity profile (missing, regulators still to name, or which regimes apply), the roles (who stands in until mapped), the services and customers, and the rule library as a table (regime, jurisdiction, rule version, in force). **Roles** shows each role, what it may do and who holds it, edited one role at a time with a picker of groups and project roles; a group or role Jira no longer has is flagged. Roles lists Executive and Auditor since F7. The Jira fields, the Confluence space, demo data and health beyond the rule library come with F12 and F7.3.

1. Permissions check (scopes granted, Assets available, Teamwork Graph access status from a probe query on the seeded incident, with a link to Connected apps > Permissions where an org admin grants the graph scopes).
2. Entity Profile (or "load demo profile").
3. Roles mapping (Compliance Owner, Legal Approver, DPO, Executive, Auditor → project roles/groups).
4. Jira fields: shows the three app fields and the instruction "Add these fields to the Incident screen" with a deep link, plus a live check that flips green once done.
5. Confluence space: create "Regulatory Records" with restricted permissions, or pick an existing space. As built (F7.3): a "Confluence record" card says whether Clockwork can reach Confluence (and how to connect it), whether the space exists yet (it comes with the first record), who reads it (the groups mapped to the evidence roles; project roles cannot grant Confluence access, and the card says so), and offers "Give me access", which creates the space if needed and makes the Jira admin its admin, and "Open the space". Clockwork never writes to a space it did not create: if anyone made a `CWRR` space first, it creates its own under the next free key (`CWRR2` to `CWRR9`). It adds and removes only the groups it granted, so a group a Confluence admin added keeps its access.
6. Demo data: seed "Northwind Payments" with customers, services, contracts and two past incidents; a "Remove demo data" button. As built (F12): an "Incident project" item first (the JSM projects with an Incident work type, or a form that creates one with the admin as lead, and "Check again"), then a "Northwind demo" card: what it loads, the project to load it into, "Load the demo", each step with its state (Waiting, Working, Done, Nothing to do, Needs you, Failed) and what a person must do, links to the demo's incidents, and "Remove demo data", confirmed in a Forge modal (medium) that lists what will be removed and what is kept. A step Jira refused for a required field shows Jira's own words under it. A "Rovo" item informs, with no ready or missing mark, because Clockwork cannot tell whether Rovo is on. The card polls while the job runs and announces its state politely.
7. Health: last scheduled run, queue backlog, migrations status, rule library version.
8. As built (F11, ADR-40): a "Workflow guard" card on Setup explains the closing guard: why to add it, three numbered steps (Settings › Work items › Workflows, edit the incident work type's workflow; select each transition into a Done status; add the validator "Clockwork – no open regulatory obligations", save and publish), and what it does: it refuses while a statutory deadline is owed now, naming the obligations and pointing to the Clockwork panel; reports waiting on an earlier one, soft targets, paused, filed and not-required obligations, and drills pass; if Clockwork cannot read its data, the transition goes through. Forge cannot add a validator to a workflow, so the card is instructions, not a switch.

### S12. Confluence "Regulatory Record" page

Generated per incident in the restricted space. Sections: header card (incident, classification, decider, timestamps), obligations table with outcomes, submission list with references, approvals, a timeline, and links. Updated by the app on each evidence event (debounced). A footer states "Generated by Clockwork; the evidence chain hash as of this update is …".

- **As built (F7.3):** the page "INC-412 · Regulatory Record" in the `CWRR` space, written by Clockwork from the same record as the pack's PDF: an info panel (a link to the incident in Jira, the incident, awareness, when and by whom it was generated, the number of events, the chain head and the verification), "Obligations and outcomes" as a table, the decision records with the facts they rested on, the timeline with every hash, and the chain-hash footer with the disclaimer. Submissions and approvals appear in the outcomes and the timeline rather than as separate sections. The current evidence pack is attached as one file whose versions Confluence keeps, with each filed notice's PDF beside it. The incident gets one internal comment linking the page. The Evidence tab shows "Open Confluence record", when it was last updated, and "Update now". An incident with a Jira security level gets no Confluence record, and the tab says so.

### S13. Rovo agent conversation design

- **Persona:** precise, brief, never speculative. Answers are lists of obligations with due time, owner and link, or direct answers with the rule citation. It does not give legal opinions; when asked "should we report?", it answers with the trigger test status and who decides.
- **Conversation starters (8):** "What do we owe and when for this incident?", "Which notification is due first and who approves it?", "Does this incident meet DORA's major criteria yet?", "Which customers have contractual notification clauses here?", "Draft the NIS2 early warning", "What changed since the initial notification?", "Show everything overdue across all incidents", "Run a drill: ransomware at our Irish entity".
- **Answer format:** headline sentence, then a compact list; always ends with the next action and its owner. Times shown in the user's time zone with UTC in brackets.
- **Write actions** (`draft_notification`, `simulate`) reply with what was created and a link; they never approve or submit.
- **Errors:** "I can't see that incident" (permissions), "Clockwork isn't set up for this project yet (ask an admin)", "Teamwork Graph is unavailable, I used JSM data only".
- **Follow-up prompt:** suggests the next obligation or missing fact.

---

## 6. Interaction patterns

- **Escalation messages** (Jira comment, visible to the team): one comment per incident per tick, a paragraph per obligation chased, then "The Clockwork panel on this incident has the full board." As built (F4.3): "⏱ DORA · Initial notification to CBI: due 2026-11-14 05:44 GMT (05:44 UTC), in 54 min. 75% of the time has passed. Owner: Compliance Owner, @Tomasz Nowak". Overdue reads "overdue since …". A clock still awaiting its decision reads "a decision is needed. If notifiable, it is due …", and only that once and at overdue. Times are in the regulator's zone, else the entity's (the first entity's for a hand-added deadline), with UTC. The @mention is a real Jira mention, so Jira notifies the person by email and in the product. Comments are internal, never customer-visible on JSM portals. As built (F6.2): after the owner, a paragraph whose rule asks for approval says "Notice: version 3, awaiting approval by Legal Approver.", "Notice: version 3, approved." or "Notice: not drafted yet."; never draft text.
- **Realtime:** when another user acts on the incident, open panels update in place with a quiet notice: "A teammate changed this incident. The board is up to date." Naming the person and the action ("Approved by Priya Varga, 02:30") comes with the activity feed.
- **Loading:** skeleton rows; the summary strip renders first from cached state.
- **Empty states:** panel before setup: "Clockwork is installed but not configured for this project" with an admin link; panel on non-incident issue types: hidden by display condition.
- **Degraded:** banners for Teamwork Graph unavailable, Forge LLMs unavailable ("Drafting is paused; clocks continue"), queue backlog.
- **Destructive or legal actions** (confirm classification, approve, record submission, pause clock, remove demo data) always use a modal with the record preview; none is reversible without a new record.
- **Drill artefacts** carry a persistent purple banner and a `DRILL` prefix in every string the agent produces.

---

## 7. Content and copy

- Plain language, second person, no legal jargon beyond the regime's own terms; regime terms are shown as written in the regulation ("major ICT-related incident", "significant incident", "material").
- Citations format: `DORA Art. 19(4) · CDR (EU) 2025/301 Art. 3 · v2025.02`.
- Timestamps: `2026-11-14 05:44 CET (04:44 UTC)` in the user's time zone; the UTC part carries its own date when it differs. Zone labels are the common abbreviation (`CET`, `BST`, `EST`, `AEDT`), `GMT` for zero-offset civil time, and `UTC+05:30` where no abbreviation exists. Relative times only alongside absolute ones.
- The phrase "Guidance, not legal advice. Rules carry their source and version; confirm with counsel." appears once per surface in a muted footer and on every exported document.
- Never "AI decided"; always "Proposal" and "Confirmed by".

---

## 8. Accessibility

- Target WCAG 2.1 AA (the app is sold to organisations under the EAA and public-sector rules).
- Full keyboard operation; focus order follows reading order; modals trap focus; row action menus are reachable.
- Focus moved by an effect goes through `focusIfAllowed` in `ui-shared`. Jira's Custom UI iframes do not grant `focus-without-user-activation`, so a `focus()` without a gesture in the same document logs a permissions-policy violation and does nothing; the helper skips it there, and whatever it would have announced is announced another way (a dialog named by its title, a status region).
- Countdowns: `aria-live="polite"`, throttled; state communicated by icon + text + colour.
- Contrast via ADS tokens; no custom colours.
- Graph canvas has an equivalent "Details" tab with the same information in tables.
- Reduced motion respected; no auto-playing animation.

---

## 9. Demo seed ("Northwind Payments Ltd")

- Entities (`rules/demo/northwind-profile.json`), so DORA, NIS2, GDPR and SEC fire in one incident without double-counting:
  - **Northwind Payments Ltd**: Irish payment institution with a UK branch. Reports under DORA to the CBI and under GDPR to the DPC; the FCA/PRA regime shows as upcoming (effective 18 Mar 2027).
  - **Northwind Digital Services Ltd**: Irish managed ICT services subsidiary that runs the shared card-processing platform; a NIS2 essential entity reporting to NCSC-IE, and a GDPR controller. NIS2 sits here, not with the payment institution, because DORA applies instead of NIS2 to financial entities (NIS2 Recital 28).
  - **Northwind Holdings Inc.**: the NASDAQ-listed parent, reporting under SEC Form 8-K Item 1.05.
- `Load demo data (Northwind)` (one button on the setup state and on an empty Impact tab, Jira admins only) loads the entity profile, the impact catalogue (`rules/demo/northwind-impact.json`), creates the twelve customers as real JSM organisations on the incident's service desk, links the current incident to auth-gateway and card-vault, and names Acme Ltd in its Organizations field. It is idempotent and never touches a site's own profile or catalogue. When the admin may not create organisations (not an agent on that service desk), the customers stay Clockwork-only and the panel says why. Confluence pages and the two past incidents with evidence chains arrive with F7 and F12.
- Services (4): auth-gateway (critical, cardholder data), card-vault (critical), merchant-portal, reporting.
- Customer organisations (12) across IE, DE, FR, NL, ES and GB with 3 contracts: Acme Ltd (MSA §12.3, 24 h, security incident affecting customer data or availability), Grachten Fietsen BV (SLA §4.2, 24 h, outage over two hours) and Thames Books Ltd (DPA §9.1, 48 h, personal data breach).
- Past incidents (2): one resolved DORA major with a complete evidence chain; one non-major.
- Live demo incident: INC-412 "Card authorisation failures, EU" created by the presenter.

---

## 10. Design QA checklist (Design criterion)

- [ ] Every surface renders within the Jira shell with ADS tokens in light and dark mode.
- [ ] The summary strip answers "are we fine?" in one line on every incident.
- [ ] Every number on screen has a source chip or an anchor chip.
- [ ] Every legal action shows the record it creates before it is taken.
- [ ] Missing facts are shown as missing; nothing is invented.
- [ ] Degraded modes have banners and the clocks keep running.
- [ ] Keyboard-only walkthrough of Journey A passes.
- [ ] Install → seeded demo → first clock in under two minutes.

---

## 11. Open design decisions

- Whether the Clock Board should also exist as a Jira dashboard gadget (Forge `jira:dashboardGadget`) for executives. Deferred **[call]**.
- Whether customers' contractual notifications should be sent via JSM customer notifications directly. v1 drafts only **[call]**.
- Visual treatment of regime families (colour per family vs neutral). Default neutral with a small jurisdiction flag glyph **[call]**.
