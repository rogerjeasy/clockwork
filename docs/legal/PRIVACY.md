# Clockwork privacy policy

Last updated: 11 December 2026

Clockwork is a Forge app for Jira Service Management, built by Jeasy Labs. This policy says what data Clockwork handles and where it goes.

## Where Clockwork runs

Clockwork runs entirely on Atlassian Forge, inside Atlassian's cloud. It declares no external egress and no web trigger, so it cannot send your data to a server outside Atlassian. Jeasy Labs runs no servers of its own for Clockwork and has no access to your data.

## What Clockwork reads

Acting as the signed-in user wherever the platform allows, Clockwork reads:

- the incidents it is shown on, with their fields, comments and links;
- for reports across incidents and for recurring incidents, the other incidents the user can open, and Clockwork's own records of them;
- JSM organisations and Operations alerts;
- Confluence pages;
- Teamwork Graph links to pull requests and deployments.

It reads only what the Forge scopes in its manifest allow, and only when a feature needs that source.

## What Clockwork stores

Clockwork stores the following in your site's Atlassian-hosted Forge storage (Forge SQL):

- **Evidence events** for each incident: facts entered, awareness records, decisions with their rationale, notice versions, approvals, exports and submissions. Each event records the time and the Atlassian account ID of the person who acted. That record of who decided what, and when, is the product's purpose.
- **Your entity profile**: your legal entities, their identifiers, and the regulator and internal contacts you enter. Contacts can include people's names, email addresses and phone numbers.
- **Your catalogue** of services, customers and contracts, plus role mappings, settings, drills and the demo job's progress.

Clockwork also writes internal comments on incidents, such as escalation notices and briefs. If Confluence is connected, it keeps a Regulatory Record page per incident. Jira and Confluence store those under your site's own settings.

## What Clockwork does not do

- It sends nothing to any regulator. A person files each notice outside Clockwork.
- It calls no Forge LLM. The Clockwork Rovo agent runs on your site's own Rovo, under Atlassian's terms for Rovo.
- Its logs carry no incident text, notice content, personal data or tokens: only identifiers, durations and outcomes.

## Retention and deletion

Data stays in your site's app storage until you remove it or uninstall Clockwork. The Setup page's **Remove demo data** removes the demo's data. When the app is uninstalled, Atlassian deletes its Forge storage under Atlassian's Forge data retention rules. Evidence events are append-only by design: no single event can be edited or deleted from inside the app.

## Your rights

Your site's administrators control the data Clockwork stores. Send requests about personal data in a Clockwork record to the organisation that runs the Jira site. Questions for Jeasy Labs go through [Support](SUPPORT.md).

## Changes

Changes to this policy are published with their date.
