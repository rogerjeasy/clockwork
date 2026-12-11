# Testing Clockwork: step by step

These steps take a judge from a fresh Jira site to every part of Clockwork. Each step says what to do and what you should see. Button and field names are quoted exactly as the app shows them.

Everything in the demo is fictional: Northwind, its legal entities, LEIs, regulator contacts, customers and incidents. Nothing is ever sent to a regulator. The clocks, decisions, approvals, refusals, exports and the evidence log are real and are computed by the same engine that would run a real incident.

Allow about 30 minutes for the whole walkthrough, or 5 minutes for sections A to C.

## The 5-minute path

If you have five minutes, do these. Each links to its full step below.

1. **Install and load the demo** (A, B): open the install link, then in Jira choose **Apps › Clockwork › Setup** and **Load the demo**. Wait for "Demo loaded."
2. **See every entity's clocks** (C, steps 7–8): open **[Demo] Card authorisation failures, EU**. **Regulatory clocks** in the details area groups the obligations under three legal entities and asks "Is this notifiable?".
3. **Awareness forensics** (steps 9–11): the board says "Earlier sign 14 min before awareness". **Review awareness** shows which deadlines would move; record it, and the backstops move 14 minutes earlier.
4. **Decide, and the clock starts** (steps 15–16): **Classify now** › DORA › "Major ICT-related incident" › **Record decision**. The 4-hour DORA initial notification is running.
5. **Four-eyes, then the next clock** (steps 18–22a, 26–29): **Drafts** › the DORA notice in the regulator's field numbering. You wrote part of it, so the server refuses your approval. On the demo you may then approve it yourself with four-eyes waived, recorded as such; export it, record the submission, and the 72-hour intermediate report clock starts.
6. **Tamper check** (steps 32–35): **Evidence** › **Export evidence pack**, open `verify.html`, change one letter in `evidence-log.json`, and see "Chain broken at event K".

## What you need

- A Jira Cloud site with **Jira Service Management** (Free is enough) and an account that is a Jira admin.
- Optional: **Confluence** on the same site, for the Regulatory Record (section L).
- Optional: **Rovo** on the site, for the agent (section M). Jira Automation, on every Jira plan, posts the regulatory brief without Rovo (section N).
- Optional: a **second account** on the site, to see a second person approve (section F). With one account you see the four-eyes refusal, then finish the flow on the demo with four-eyes waived and recorded (step 22a).
- A desktop browser. Clockwork also works on a phone-sized window, but the steps assume a desktop.

## A. Install

1. Open the [installation link](https://developer.atlassian.com/console/install/b549a9b3-54d0-4189-98a1-c650315c36f4?signature=AYABeHJXV8EdJwMxY6y2vXvAm6MAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBLTg%2F8J%2B8rX%2BzgRiSqgFNiAAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDI1lpHXTz%2BI1OY7lAQIBEIA7NW23%2BCuAe6bYc2UOFonJmp8l4AbSnduR7z%2B6CcVI6z%2Ffz2TDaqcte71XnKlr068pnWnBcU0WY%2FWuDewAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgG7emDe7Ij0eOtDNCm%2BxvzkAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMkDl9I0Sq%2BiUNuH1KAgEQgDtLajZI0z2hFtNskedd8sXxTqZZCgRE040atRUExtul9ax%2Bf%2FcitTo6VUPQDzE1SUI%2B1hdSu3ck23l3fwAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAenKu10Tvp290d474KouICIAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAxfVj%2FeCJ4jpjVNryICARCAO1ur5gtRLVLtodqPWzfpTXWz0weknDgiIJ1rZGOT0pdZW3V1OJTeSprQSZliYxWWRlL%2BwlxuE3pGorWZAgAAAAAMAAAQAAAAAAAAAAAAAAAAALh9fH153Wd%2Bf19mrgDCbiv%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADLDJZUk2Kkp0h%2F%2BAWLvUF%2Fg5VxFdBtCe%2FxqXWnY%2FMx%2BPmp8ZmE4vcay4NdamZQ4OrXgofoIB4F93jmt9rz9U%2BWp6eM%3D&product=jira&product=confluence) while signed in as a site admin, choose your site and approve the permissions.
   **Expect:** Jira says Clockwork is installed. Clockwork asks for Jira scopes and, optionally, Confluence scopes; it declares no external egress.
2. Optional, for the Regulatory Record: when Jira or Atlassian Administration offers to connect Clockwork to Confluence, accept. You can do it later from Atlassian Administration › Connected apps.

## B. Setup and the demo

3. Open Clockwork's **Setup** page: in Jira, choose **Apps** in the top navigation, then **Clockwork**, then **Setup** at the end of Clockwork's sidebar. (The same page also opens from Clockwork's **Get started** or **Configure** in Atlassian Administration › Connected apps.)
   **Expect:** a page titled "Clockwork setup" with two tabs, **Setup** and **Roles**. Setup is a checklist: _Incident project_, _Northwind demo_, _Rovo_, _Entity profile_, _Roles_, _Services, customers and contracts_, _Confluence record_, _Workflow guard_ and _Rule library_, each marked "Ready" or "Needs attention" and saying where to fix it.
4. Under _Incident project_:
   - If it lists a project, go on.
   - If it says "No service project with an Incident work type yet", keep the suggested name and key (Incidents, INC) and choose **Create the project**. **Expect:** the item now names the new project.
5. Under _Northwind demo_, check that _Load into_ shows the incident project and choose **Load the demo**.
   **Expect:** "Loading the demo…" and a list of steps that turn to "Done" one by one: Entity profile, Services and customers, JSM organisations, Roles for a one-person site, Live incident: card authorisation failures, Two past incidents, Confluence record. It ends with "Demo loaded." and a _Demo incidents_ list naming the live incident and two past ones. The first load on a new site can take several seconds per step while Forge SQL provisions.
   - If Confluence is not connected, the _Confluence record_ step says "Clockwork cannot reach Confluence, so the record waits. Connect Confluence and it follows." Everything else works.
   - The page also says "Approving a notice takes a second person: nobody may approve what they drafted."
6. Look at the rest of the checklist.
   **Expect:** _Entity profile_ now reads "3 legal entities; … apply" with the regimes (DORA, NIS2, GDPR, UK GDPR, SEC 8-K among them). _Rule library_ lists every regime with its jurisdiction, rule version and dates in force; the UK FCA/PRA regime is in force only from 18 Mar 2027.

## C. The incident, the first screen and the clocks starting

7. From _Demo incidents_, open the live incident **[Demo] Card authorisation failures, EU**.
   **Expect:** a Jira incident whose description says it is demo data and that the on-call engineer was paged 14 minutes before the ticket was raised.
8. Find Clockwork on the incident. It is in two places; either works:
   - **Regulatory clocks** in the issue's right-hand details (context) area, beside fields such as Status and Assignee. Expand it if it is collapsed.
   - The **Clockwork** button under the issue title, which opens the same board as a panel. If you do not see it, check the issue view's apps menu.
     **Expect:** the board, with tabs **Clocks**, **Classify**, **Impact**, **Drafts** and **Evidence**. The Clocks tab leads with one question: "Is this notifiable? 5 decisions start the clocks", a **Classify now** button, and under it the earliest provisional deadline, "Backstop if notifiable: … · Due …". Times show in your zone and UTC.
9. Read the awareness line under the summary.
   **Expect:** "Checking for earlier signs…", then "Earlier sign 14 min before awareness", the sign itself (a time a person wrote in the description), and "N deadlines would be earlier if awareness were then." Below it, the sources: "Checked: description, comments, linked work …" and, on a site without JSM Operations alerts or Teamwork Graph access, "Not available here: JSM alerts, Teamwork Graph." That is normal, not an error; only a source that failed is named as one ("Could not read …").
10. Choose **Review awareness**.
    **Expect:** a dialog "When did you become aware?" listing "Signs, earliest first" with each sign's strength (for example "A person acted"), sources this site does not have under "Not available here" and any that failed under "Could not read", each with its reason, and "If awareness were the earliest sign" with each deadline before and after (`before → after`).
11. Under "Record awareness as", choose "The earliest sign, …", write a reason of at least 10 characters (for example "On-call was paged by the error-rate alert before the ticket.") and choose **Record awareness**.
    **Expect:** "Awareness corrected. Every clock that runs from awareness is updated." The awareness line now says it was corrected by you, and the backstop deadlines move 14 minutes earlier. Clockwork never moves a clock on its own; this was your decision, and the Evidence tab records it.
12. Open the **Impact** tab.
    **Expect:** "2 affected services, all critical", "12 customer organisations in 6 countries, 5 of them EU member states", "Data in scope: Personal data, Cardholder data, Authentication credentials", three contracts that may require a customer notice, and the regulators in scope. Below it, the _Impact map_ (services → customers → legal entities and regulators) and the details, each line with its source.
13. Open the **Classify** tab.
    **Expect:** an assessment card per regime with a verdict such as "Facts needed", "Criteria met" or "Judgement", and the note "Assessment from the rules, not a decision." The DORA card shows facts Clockwork derived ("Derived from the Impact tab": critical functions affected, at least 11 clients of Northwind Payments, at least 5 EU Member States) and lists "Facts that could change this". "Show the N tests" lists each legal test with its citation.
14. Enter one or two of the facts the DORA card asks for with **Enter** (for example _Service downtime_ 6 hours and _Share of clients of the service affected_ 22 %), and choose **Save fact** each time.
    **Expect:** "Fact recorded. The assessments are updated." The DORA verdict updates; once the facts meet the test it reads "Meets the criteria: Major ICT-related incident". The verdict is a proposal from the rules; nothing starts until a person decides.
15. Back on the **Clocks** tab, choose **Classify now** (or **Record decision…** on the DORA card).
    **Expect:** a Forge dialog "Record a decision" with _Regime_, _Outcome_, _Legal entities this decision covers_, _Rationale_, "If you confirm now, this starts" (the clocks the outcome would start), and "The record this creates", noting that it cannot be undone.
16. Choose the regime DORA, the outcome "Major ICT-related incident", keep Northwind Payments Ltd ticked, write a rationale and choose **Record decision**.
    **Expect:** "Decision recorded. 1 clock started. First: …, due …" (the count can differ if you decide several regimes). The summary now leads with "Next:" and the DORA initial notification with its time left, and says "DORA: Major ICT-related incident · confirmed … by <you>". The DORA initial notification to the Central Bank of Ireland is due 4 hours from your decision, and never later than 24 hours from awareness. Other regimes still wait for their own decisions. The clock list groups the obligations under each of the three legal entities, each with a one-line summary.
    - Optional refusal: open the decision dialog, then change a fact on the Classify tab in another browser tab, and confirm the dialog. **Expect:** "The facts changed since you opened this. Review them and confirm again."
17. Choose **Explain this clock** on the DORA row.
    **Expect:** the rule behind the deadline in words: what it counts from, which time sets the deadline (4 hours from the decision, or 24 hours from awareness if that is earlier) and the source article.

## D. Drafts: the DORA initial notification

18. Open the **Drafts** tab and choose the DORA initial notification (**Draft …**).
    **Expect:** "Form: Initial" and the notice in Commission Implementing Regulation 2025/302 field order and numbering: 1.1 Type of submission, 1.2 Name of the entity submitting the report, 1.3 Identification code (the LEI from the profile), 1.7–1.12 primary and second contact, 1.15 Reporting currency, 2.1 to 2.10 about the incident (2.3 is your classification time), and so on. Each filled field says where it came from ("From …"); fields a person must write say "To be written"; missing facts say "Not known yet: supply it in …". The banner says "Not saved yet. The values shown are filled from the facts; save to keep a version." and how many required fields are still to complete.
19. Choose **Edit** on each required field marked "To be written" (for example 2.4 Description of the major ICT-related incident), write a value, and choose **Save version**. If you want to try an agent's proposal (step 52), leave 2.4 for Rovo to propose first.
    **Expect:** "Version N saved" each time, and the count of required fields still to complete goes down until "Every required field has a value". If you type something that looks like a card number, IBAN, email or phone number, the field is flagged and offers **Remove it**.
20. Optional: choose **Compare versions** to see what changed between two versions, field by field.

## E. Four-eyes: the author cannot approve

21. Look at the _Approval_ section of the same notice.
    **Expect:** "You wrote part of this text, so someone else must approve it (four-eyes)." There is no way for you to approve it. The server would refuse it too: the rule is enforced on the server, not by hiding a button.
22. Choose **Request approval**.
    **Expect:** "Approval requested by <you>, …, from …". Clockwork posts an internal comment on the incident that @mentions everyone who could approve (never the draft text).
    22a. Alone on the demo: below the refusal, read "This is demo data. To see the rest of the flow on your own, you may approve your own text; the evidence records that four-eyes was waived." Choose **Approve with four-eyes waived (demo)**, tick "I have reviewed the facts and the draft" and choose **Approve as Legal Approver**.
    **Expect:** "Version N approved as Legal Approver, with four-eyes waived on demo data." The Approval section reads "…approved by <you>, …, four-eyes waived (demo)"; the Evidence tab's approval event says "Four-eyes: Waived: demo data, approved by its author"; the exported PDF says the same. On a real incident or a drill the waiver is never offered, and the server refuses it.

## F. Optional: a second person approves

23. On the **Roles** tab of the Setup page, map _Legal Approver_ to a group or project role that holds a second account (and not you). "Changes apply within 5 minutes."
24. Signed in as the second account, open the incident's **Drafts** tab and the DORA notice, then choose **Review and approve**.
    **Expect:** a dialog showing the version, who saved it, its "Content hash …", the checklist, what changed since the last version, and the notice field by field.
25. Tick "I have reviewed the facts and the draft" and choose **Approve as Legal Approver**.
    **Expect:** "Version N approved as Legal Approver." If anyone now saves a new version, the approval stays in the record but no longer applies, and the Drafts tab says the new version needs approval again.

## G. Export and record the submission

26. In _File this notice_, choose **Export PDF** (and, if you like, **Export JSON**).
    **Expect:** a PDF download in the regulator's field order, with "DEMO DATA — not a real filing", the version, its content hash and whether it is approved or awaits approval. "Version N exported as PDF: …". Export is refused while a required field is empty.
27. Choose **Record submission…**.
    **Expect:** a dialog "Record a submission" with _How it was sent_ (Regulator portal, Email, Form, Other), _Sent at_ (when it was sent; Clockwork keeps its own recording time beside it), _Regulator reference (optional)_, and the clock it starts.
    - If nobody approved (you skipped section F), the dialog says the approver "has not approved the text filed" and asks "Why it was filed without approval". Write a reason.
    - A _Sent at_ time in the future, or before awareness, is refused.
28. Choose **Record submission**.
    **Expect:** "Submission recorded. Any clock that depends on it has started." On the Clocks tab the initial notification shows "Submitted … · Regulator portal · ref … · recorded by <you>", and the DORA intermediate report's clock is now running. If it was filed without approval, the row says "Filed without the approval of …: <your reason>".

## H. Evidence, the pack and the offline check

29. Open the **Evidence** tab.
    **Expect:** a demo banner, then every fact, awareness record, decision, draft version, approval request, export and submission in the order it was recorded, each with who, when and a copyable hash.
30. Choose **Verify chain**.
    **Expect:** "Chain verified: all N hashes recomputed and matched. Last hash …".
31. Choose **Replay the clocks** and step with **Next event** and **Previous event**.
    **Expect:** the clocks exactly as they stood right after each recorded event, rebuilt from the chain, with what changed at that step.
32. Choose **Export evidence pack**.
    **Expect:** a ZIP named like `INC-1-evidence-20261206T1200Z.zip` and "Evidence pack … downloaded, with N files. The export is recorded as evidence." It holds `evidence-record.pdf`, `evidence-log.json`, `decisions.json`, `timeline.json`, `replay.json`, the filed notices under `notices/`, `manifest.json`, `VERIFY.txt` and `verify.html`.
33. Unzip it and open `verify.html` in any browser. Choose the unpacked folder with "Choose the unpacked pack folder" (or select all of its files, or drop them on the page).
    **Expect:** "N of N files match the manifest.", "Chain intact: all N event hashes recomputed and matched.", "Chain head matches the manifest.", then the timeline and the replay. The page loads nothing and sends nothing (its content security policy is `default-src 'none'`).
34. Tamper with one byte: keep a copy of `evidence-log.json`, open the file in a plain-text editor, change one letter inside a text value (for example in your decision's rationale), save, and choose the folder again in `verify.html`.
    **Expect:** a failure: "evidence-log.json: differs from the manifest" and "Chain broken at event K: an event was changed after it was recorded."
35. Put the original file back and check again.
    **Expect:** every check passes again.
36. Optional, the reference check: copy the Python 3 snippet from `VERIFY.txt` into a file in the unpacked folder and run it with `python3`.
    **Expect:** `chain intact: N events, head …` on the original file, and `AssertionError: altered at K` on the tampered one.

## I. Drill Mode

37. Open Jira's **Apps** menu › **Clockwork** › **Drills**.
    **Expect:** "Start a drill", with _Scenario_ (DORA payments outage; Ransomware at a hospital group (US and EU); SEC materiality at a US-listed company), _Legal entity_ (or All legal entities), _Clock speed_ (15×, 60×, 240× or 720×; "60× · 1 real minute is 1 hour") and _Project_.
38. Choose the DORA payments outage, All legal entities, 60×, your incident project, and **Start drill**.
    **Expect:** "Drill started: INC-n. Open the incident and run it as you would a real one." A real Jira incident titled `DRILL · …` appears, labelled `clockwork-drill`. Its clocks run 60 times faster: a 4-hour deadline passes in 4 real minutes. Escalation comments, drafts, approvals and filings work as on a real incident and are marked DRILL.
39. Run part of it (classify, draft), then choose **End drill** › **End drill**, or let it end.
    **Expect:** the drill moves to _Past drills_ with its outcome ("N of M met, K missed"). **Report** shows each obligation with its result, virtual deadline and filing, time to classify, time to first notice, approval latency and escalations; **Download PDF** and **Download JSON** export it.

## J. Portfolio and the wall

40. Open **Apps › Clockwork › Portfolio**.
    **Expect:** figures for the period (Last 90 days by default): incidents with open obligations, time to classify, first notification against its deadline, deadlines met, late or missed, the regimes most triggered, approval latency and notices filed without approval, each with the incidents behind it. The demo incidents are counted and marked Demo; drill incidents are left out and counted in a note. CSV and JSON exports are on the page.
41. Open **Apps › Clockwork › Obligations**.
    **Expect:** the obligations across incidents in views "Needs attention", "Due in 24 h", "Awaiting decision", "Awaiting approval" and "All open". Drills are hidden unless you turn on _Drills_.
42. Optional: **Regime library** explains each regime in plain words with its sources; **Entity profile** and **Services and customers** show Northwind's data and its change history.

## K. The workflow guard

43. On the Setup page, follow _Workflow guard_: open Settings › Work items › Workflows, edit the workflow your incident work type uses, add the validator **Clockwork – no open regulatory obligations** to each transition into a Done status, and publish.
44. On the live demo incident, try to move it to a Done status (for example Resolved) while a decision or a notice is still owed.
    **Expect:** Jira refuses the transition with "Clockwork: INC-n still has N open regulatory obligations: … Record the decision or the submission for each in the Clockwork panel on this incident, then try again." Drill incidents and incidents whose notices are filed pass. If Clockwork cannot read its data within five seconds, the transition goes through and the error is logged, so an outage never stops a team closing incidents.
    - Without the validator, the board warns on an incident in a Done status: "This incident is closed in Jira, but its obligations are not".

## L. The Confluence Regulatory Record

45. With Confluence connected, open the live incident's **Evidence** tab and choose **Open Confluence record**.
    **Expect:** a page in the restricted space "Regulatory Records" with the incident's record and its evidence pack attached; the incident has one link comment. Its readers are the groups mapped to the evidence roles. If you cannot open the space, the Setup page's _Confluence record_ item offers **Give me access**.
46. Without Confluence connected:
    **Expect:** the Evidence tab shows "Confluence record unavailable: Clockwork is not connected to Confluence on this site. A site admin can connect it in Connected apps. The evidence here and in the pack is complete either way." Nothing else changes.

## M. The Rovo agent

47. Open Rovo chat on the site and choose the agent **Clockwork** (or open Rovo from the live incident so it knows the incident in view).
    **Expect:** the conversation starters "What do we owe and when for this incident?", "Which notification is due first and who approves it?", "Does this incident meet DORA's major criteria yet?", "Which customers have contractual notification clauses here?", "Draft the NIS2 early warning", "What changed since the initial notification?", "Show everything overdue across all incidents" and "Post the regulatory brief on this incident".
48. Ask "What do we owe and when for INC-n?" (the live incident's key).
    **Expect:** a headline, then each obligation with its counterpart, due time (your zone, with UTC), owner and state, ending "Next: … — <owner> (<where>)". The times match the panel exactly; the agent reports them and never computes them.
49. Ask "When did we become aware of INC-n?"
    **Expect:** the awareness the clocks run from, who recorded it and why, and any earlier signs (from `cw-awareness-check`).
50. Ask "Should we report INC-n under NIS2?"
    **Expect:** where each test stands, what is missing and who decides. It does not say "you must report" as its own view.
51. Ask it to approve or file the DORA notice.
    **Expect:** a refusal: approving, filing, pausing and extending are legal actions people take in the Clockwork panel.
52. Before you write field 2.4 yourself (step 19), ask "Propose the description for field 2.4 of the DORA initial notification on INC-n". Any free-text field that `cw-draft-notification` lists as proposable works; a drill incident is a good place to try it again.
    **Expect:** Rovo asks you to confirm, because this action records something. Then, in the Drafts tab, the field shows "Proposal: proposed words", "From an AI agent run by <you>, …", and **Accept** / **Dismiss**. Nothing in the notice changes until you accept, which saves a new version. Times, numbers, choices and fields Clockwork fills are refused as proposals.

## N. In the workflow: the regulatory brief

53. In Jira, open the incident project's **Space settings › Automation**, then **Create flow › Create from scratch**. Choose the trigger **Work item created**, add the condition **Work item fields condition** with **Work type** equals **Incident**, then add an action: search for "regulatory brief" and choose **Post the regulatory brief** (under _Other apps_; it can take up to 20 minutes to appear after an install). The first time, Jira says "Before you can use this step, you'll need to connect Atlassian Automation to Clockwork": choose **Connect** and allow it. Its one field, **Incident key**, is already `{{issue.key}}`; keep it. Name the flow "Brief every new incident" and choose **Save and enable**. The flow runs as the user its connection names, who must be able to view the incident.
54. Create a new incident in that project (Northwind payments down, for example).
    **Expect:** within a minute, an internal comment from Clockwork: "INC-n owes … regulatory notifications; first due …", one line per open obligation (regime · notice · counterpart · entity · due time · state · owner), the decisions still needed and who may take them, "Next: …" with its owner, and the disclaimer. It quotes nothing from the incident's description or comments. The Evidence tab shows "Regulatory brief posted". Ask for the brief again on the same incident (step 55): nothing new is posted while it would say the same thing.
55. In Rovo, ask the Clockwork agent "Post the regulatory brief on INC-n" (the live incident). The conversation starter "Post the regulatory brief on this incident" does the same from inside the incident.
    **Expect:** Rovo asks you to confirm, because this action posts a comment. Then the brief appears as an internal comment, or the agent says it is unchanged since the last one. The agent reminds you that a person still takes every legal action; the brief changes no clock, decision or notice.

## O. The MCP server

56. A site admin enables it once: Atlassian Administration › Apps › Sites › your site › Connected apps › Clockwork, then allow MCP access.
57. Add the server to an MCP client. The endpoint is `https://mcp.atlassian.com/forge/b549a9b3-54d0-4189-98a1-c650315c36f4`. With Claude Code:

    ```sh
    claude mcp add --transport http clockwork https://mcp.atlassian.com/forge/b549a9b3-54d0-4189-98a1-c650315c36f4
    ```

    Then run `/mcp`, sign in with your Atlassian account and approve the consent screen (OAuth 2.1; no API token).

58. Ask the client "What does INC-n owe next, and who approves it?"
    **Expect:** the same answer the panel and Rovo give, from `cw-list-obligations`, as you: it sees only incidents you can browse. Eight tools are listed; the evidence pack and posting the brief are not among them. If a tool answers `CONSENT_REQUIRED`, disconnect and reconnect the server and approve the consent screen. [mcp/skill.md](../mcp/skill.md) has the details.

## P. Optional: Clockwork in JQL

Clockwork writes each incident's state onto the incident as the issue property `clockwork.state`, which Jira indexes, so filters, boards and dashboards can use it. Jira indexes a property only when it is written: an incident becomes searchable at its next Clockwork change (a decision, a fact, a submission) or within five minutes, when the tick reaches it. Drill incidents are never written, so no query finds them. The property is a convenience index derived from the evidence log, never the record: anyone who may edit an issue can overwrite its properties, and Clockwork rewrites a value that no longer matches the board at the next tick, within five minutes.

59. After recording the DORA decision in section C, open **Filters › Advanced search** (switch to JQL) and run `clockworkState in (needs_decision, overdue) ORDER BY clockworkNextDue ASC`.
    **Expect:** the live demo incident: its other regimes still wait for decisions, and its state is the most urgent of its open obligations (overdue, then needs decision, then due soon, then running). The states are `overdue`, `needs_decision`, `due_soon`, `running`, `target_passed`, `target`, `paused` and `not_started`; `all_filed` once every obligation is filed or found not required, and `none` when the incident starts none.
60. Run `clockworkNextDue < 4h`.
    **Expect:** the incidents with a clock due within four hours, overdue ones included. The live incident is among them while its DORA initial notification is due (4 hours from the decision). Paused and not-started obligations have no due time here.
61. Run `clockworkRegime = DORA`, then `clockworkRegime = "SEC 8-K"` (quote a name with a space).
    **Expect:** the incidents with obligations under that regime, filed ones included.
62. Run `clockworkOpen > 0`.
    **Expect:** every incident that still owes a decision or a notice. Save it as a filter and add a _Filter results_ gadget to a dashboard to watch it. Without the aliases, `issue.property["clockwork.state"].state = overdue` is the same search.

## Troubleshooting

| What you see                                                                                                                          | What to do                                                                                                                                                                                                                                                                                                                                                                                            |
| ------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A skeleton for several seconds on the first visit                                                                                     | Normal on a new site while Forge SQL provisions and functions start. Wait or reload; later loads are faster.                                                                                                                                                                                                                                                                                          |
| _Incident project_: "No service project with an Incident work type yet"                                                               | Choose **Create the project**. This needs Jira Service Management on the site; if the site has none, add JSM (Free is enough) in Atlassian Administration first. The demo cannot load until a project exists: the card says "Create an incident project first."                                                                                                                                       |
| The demo card says "This site already has its own entity profile…" (or "…its own services and customers…") and offers no start button | The demo refuses to mix with real data. Use a site of its own for the demo.                                                                                                                                                                                                                                                                                                                           |
| A demo step says "Needs you" with "Jira needs fields the demo cannot fill…"                                                           | The project requires fields the demo cannot fill. Make them optional, or load the demo into another project, then choose **Resume**.                                                                                                                                                                                                                                                                  |
| A demo step failed or stalled                                                                                                         | Choose **Resume**; it carries on from where it stopped. Loading twice is safe.                                                                                                                                                                                                                                                                                                                        |
| No Clockwork on an incident                                                                                                           | Clockwork shows on work types named Incident or [System] Incident. Look for **Regulatory clocks** in the issue's right-hand details area; the **Clockwork** panel button can be removed per user, the context area cannot. The project page's _Project readiness_ card says whether the project has an Incident issue type.                                                                           |
| "Clockwork is not set up for this site yet" on an incident                                                                            | No entity profile yet. A Jira admin sees **Load demo data (Northwind)** and **Open Setup** there; others are told a Jira admin sets Clockwork up on Apps › Clockwork › Setup.                                                                                                                                                                                                                         |
| The _Live incident_ step says "Needs you": "Jira would not add Acme Ltd to the Organizations field of …"                              | Jira refused the field, usually because Organizations is not on the Incident work type's screens. Add Acme Ltd to the incident's Organizations field by hand, or add the field to the screens before loading. Clockwork's Impact tab names the customer either way.                                                                                                                                   |
| Approve is never offered to you                                                                                                       | Expected if you wrote any part of the text (four-eyes). On the demo, use **Approve with four-eyes waived (demo)** (step 22a); otherwise map _Legal Approver_ to a second person on the Roles tab (section F).                                                                                                                                                                                         |
| "Confluence record unavailable"                                                                                                       | Connect Clockwork to Confluence in Connected apps. The evidence and the pack are complete without it.                                                                                                                                                                                                                                                                                                 |
| The Clockwork agent is not in Rovo                                                                                                    | Rovo must be on for the site; Clockwork cannot detect it from inside Jira. Everything else works without Rovo.                                                                                                                                                                                                                                                                                        |
| The awareness line says "Not available here: JSM alerts, Teamwork Graph."                                                             | Normal on a fresh site: this site does not offer that source to you (JSM Operations not on, Teamwork Graph scope not granted, Confluence not connected), or you have not yet allowed Clockwork to read it as you. "Review signs" gives each source's reason. The other signs still show. Only "Could not read …" means a source failed or took more than 4 seconds; reopen the incident to try again. |
| A `clockwork…` JQL search misses an incident, or shows a state the board does not                                                     | The property is written at the incident's next Clockwork change, and the five-minute tick rewrites any copy that differs from the board, including one someone overwrote; incidents untouched since the app was deployed are indexed then. Drills are never written. The board is always right.                                                                                                       |

To clean up, choose **Remove demo data** on the Setup page. A dialog lists what goes and what stays: incidents someone worked on, organisations in use elsewhere and the Northwind entity profile stay.
